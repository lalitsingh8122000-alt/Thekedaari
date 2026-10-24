const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { PrismaClient } = require('@prisma/client');
const auth = require('../middleware/auth');
const { normalizeString, normalizePhone, isValidPhone } = require('../utils/validation');
const { ensureDefaultContractTrades } = require('../utils/defaultContractTrades');
const { ensureDefaultRoles } = require('../utils/defaultRoles');
const { sendRouteError } = require('../utils/serverError');
const {
  initialAccessForNewUser,
  resolveAccess,
} = require('../services/subscriptionService');
const otpService = require('../services/otpService');

const router = express.Router();
const prisma = new PrismaClient();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress || '127.0.0.1';
}

/** Shape the client stores in localStorage. Access fields ride along so the UI can gate instantly. */
function publicUser(user) {
  const access = resolveAccess(user);
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    createdAt: user.createdAt,
    planExpiresAt: user.planExpiresAt || null,
    planStatus: access.status,
    isLegacyUser: access.isLegacyUser,
    currentPlanCode: access.currentPlanCode,
    subscriptionActive: access.isActive,
    isTrial: access.isTrial,
  };
}

/** Helper to create a user and grant initial subscription, trades, and roles */
async function createNewUserWithAccess({ name, phone, password }) {
  const finalPassword = password || crypto.randomBytes(32).toString('hex');
  const hashedPassword = await bcrypt.hash(finalPassword, 10);
  const access = initialAccessForNewUser();

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        name,
        phone,
        password: hashedPassword,
        planExpiresAt: access.planExpiresAt,
        planStatus: access.planStatus,
        isLegacyUser: access.isLegacyUser,
      },
    });
    if (access.planExpiresAt) {
      await tx.subscription.create({
        data: {
          userId: u.id,
          status: 'active',
          source: access.isLegacyUser ? 'legacy' : 'trial',
          startsAt: u.createdAt,
          endsAt: access.planExpiresAt,
          amountInPaise: 0,
          notes: access.isLegacyUser ? 'Founder member — free access window' : 'Free trial',
        },
      });
    }
    await ensureDefaultContractTrades(tx, u.id);
    await ensureDefaultRoles(tx, u.id);
    return u;
  });

  return user;
}

// ── OTP Endpoints (MSG91 Widget) ─────────────────────────────────────────────

/**
 * Returns public widget credentials for frontend / app initialization.
 * Notice: MSG91 AuthKey is NEVER returned here.
 */
router.get('/otp/config', (req, res) => {
  res.json({
    widgetId: otpService.MSG91_WIDGET_ID,
    widgetToken: otpService.MSG91_WIDGET_TOKEN,
  });
});

/**
 * Step 1: Send OTP to mobile number.
 * Protected by strict IP & phone rate limits in otpService.
 */
router.post('/otp/send', async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const clientIp = getClientIp(req);

    const result = await otpService.sendOtp(phone, clientIp);

    // Check if this phone number is already registered
    const existing = await prisma.user.findUnique({
      where: { phone },
      select: { id: true, name: true, phone: true },
    });

    res.json({
      success: true,
      reqId: result.reqId,
      phone: result.phone,
      userExists: !!existing,
      existingName: existing ? existing.name : null,
      cooldownSeconds: result.cooldownSeconds,
      message: result.message,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({
        error: err.message,
        retryAfter: err.retryAfter || null,
      });
    }
    sendRouteError(res, err, 'auth otp send');
  }
});

/**
 * Resend OTP to mobile number.
 */
router.post('/otp/retry', async (req, res) => {
  try {
    const reqId = String(req.body.reqId || '').trim();
    const retryChannel = req.body.retryChannel || 11; // 11 = SMS, 12 = WhatsApp, 4 = Voice
    const clientIp = getClientIp(req);

    const result = await otpService.retryOtp(reqId, retryChannel, clientIp);
    res.json(result);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    sendRouteError(res, err, 'auth otp retry');
  }
});

/**
 * Step 2: Verify OTP and log in / register the user.
 * Calls MSG91 verifyOtp and verifyAccessToken under the hood.
 */
router.post('/otp/verify', async (req, res) => {
  try {
    const reqId = String(req.body.reqId || '').trim();
    const otp = String(req.body.otp || '').trim();
    const rawName = normalizeString(req.body.name);
    const clientIp = getClientIp(req);

    if (!reqId || !otp) {
      return res.status(400).json({ error: 'Request ID and OTP are required' });
    }

    // 1. Verify OTP with MSG91 and get verified phone
    const verification = await otpService.verifyOtp(reqId, otp, clientIp);
    const phone = verification.phone;

    // 2. Check if user already exists
    let user = await prisma.user.findUnique({ where: { phone } });

    if (user) {
      // Existing user: log in immediately!
      const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });
      return res.json({
        success: true,
        token,
        user: publicUser(user),
        isNewUser: false,
      });
    }

    // New user registration
    const name = rawName || 'Thekedaar';
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
    }

    user = await createNewUserWithAccess({ name, phone });
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({
      success: true,
      token,
      user: publicUser(user),
      isNewUser: true,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    sendRouteError(res, err, 'auth otp verify');
  }
});

/**
 * Verify Access Token directly (when MSG91 widget runs in web browser or external client).
 * Uses verifyAccessToken API as requested by user.
 */
router.post('/otp/verify-token', async (req, res) => {
  try {
    const accessToken = String(req.body.accessToken || req.body['access-token'] || '').trim();
    const rawName = normalizeString(req.body.name);
    const clientIp = getClientIp(req);

    if (!accessToken) {
      return res.status(400).json({ error: 'Access token is required' });
    }

    const verification = await otpService.verifyAccessToken(accessToken, clientIp);
    const phone = verification.phone;

    let user = await prisma.user.findUnique({ where: { phone } });

    if (user) {
      const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });
      return res.json({
        success: true,
        token,
        user: publicUser(user),
        isNewUser: false,
      });
    }

    const name = rawName || 'Thekedaar';
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
    }

    user = await createNewUserWithAccess({ name, phone });
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({
      success: true,
      token,
      user: publicUser(user),
      isNewUser: true,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    sendRouteError(res, err, 'auth otp verify-token');
  }
});

// ── Legacy Password Endpoints (Preserved for backward compatibility) ─────────

router.post('/register', async (req, res) => {
  try {
    const name = normalizeString(req.body.name);
    const phone = normalizePhone(req.body.phone);
    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (!name || !phone || !password || !confirmPassword) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }
    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({ error: 'Password must be between 6 and 72 characters' });
    }

    const existing = await prisma.user.findUnique({ where: { phone } });
    if (existing) {
      return res.status(400).json({ error: 'Phone number already registered' });
    }

    const user = await createNewUserWithAccess({ name, phone, password });
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) {
    sendRouteError(res, err, 'auth register');
  }
});

router.post('/login', async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const password = String(req.body.password || '');

    if (!phone || !password) {
      return res.status(400).json({ error: 'Phone and password are required' });
    }
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }

    const rawPhone = String(req.body.phone || '').trim();
    let user = await prisma.user.findUnique({ where: { phone } });
    if (!user && rawPhone !== phone) {
      user = await prisma.user.findUnique({ where: { phone: rawPhone } });
    }
    if (!user) {
      return res.status(400).json({ error: 'Invalid phone number or password' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(400).json({ error: 'Invalid phone number or password' });
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    res.json({ token, user: publicUser(user) });
  } catch (err) {
    sendRouteError(res, err, 'auth login');
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Phone number must be exactly 10 digits' });
    }

    const user = await prisma.user.findUnique({ where: { phone }, select: { id: true, name: true, phone: true } });

    await prisma.forgotPasswordRequest.create({
      data: {
        phone,
        userId:       user ? user.id   : null,
        userName:     user ? user.name : null,
        isRegistered: !!user,
      },
    });

    res.json({ success: true });
  } catch (err) {
    sendRouteError(res, err, 'auth forgot-password');
  }
});

router.get('/me', auth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: {
        id: true,
        name: true,
        phone: true,
        createdAt: true,
        planExpiresAt: true,
        planStatus: true,
        isLegacyUser: true,
        currentPlanCode: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(publicUser(user));
  } catch (err) {
    sendRouteError(res, err, 'auth me');
  }
});

module.exports = router;

