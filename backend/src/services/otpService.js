const crypto = require('crypto');
const { normalizePhone, isValidPhone } = require('../utils/validation');

const MSG91_AUTH_KEY = process.env.MSG91_AUTH_KEY || '581999AIYGwTru6ad1fd6cP1';
const MSG91_WIDGET_ID = process.env.MSG91_WIDGET_ID || '366a716b6846333031373535';
const MSG91_WIDGET_TOKEN = process.env.MSG91_WIDGET_TOKEN || '581999TzpvxZtUg6ad35798P1';

// ── Rate Limiting & Abuse Prevention Stores (In-Memory with TTL) ──────────────
// 1. Phone rate limiting: cooldown + hourly + daily caps to protect MSG91 credit limits
const phoneLimits = new Map(); // phone -> { lastSent: number, hourCount: number, hourStart: number, dayCount: number, dayStart: number }

// 2. IP rate limiting: prevents automated bots flooding from single IP
const ipLimits = new Map(); // ip -> { count: number, windowStart: number }

// 3. Active OTP sessions: reqId -> { phone: string, attempts: number, createdAt: number }
const activeSessions = new Map();

// 4. Token replay protection: prevents reuse of an already validated access-token
const usedAccessTokens = new Map(); // tokenHash -> timestamp

// Periodic cleanup every 10 minutes to prevent memory leaks
setInterval(() => {
  const now = Date.now();

  // Cleanup phone limits older than 24 hours
  for (const [phone, data] of phoneLimits.entries()) {
    if (now - data.dayStart > 24 * 60 * 60 * 1000) {
      phoneLimits.delete(phone);
    }
  }

  // Cleanup IP limits older than 10 minutes
  for (const [ip, data] of ipLimits.entries()) {
    if (now - data.windowStart > 10 * 60 * 1000) {
      ipLimits.delete(ip);
    }
  }

  // Cleanup sessions older than 15 minutes
  for (const [reqId, session] of activeSessions.entries()) {
    if (now - session.createdAt > 15 * 60 * 1000) {
      activeSessions.delete(reqId);
    }
  }

  // Cleanup used tokens older than 24 hours
  for (const [hash, ts] of usedAccessTokens.entries()) {
    if (now - ts > 24 * 60 * 60 * 1000) {
      usedAccessTokens.delete(hash);
    }
  }
}, 10 * 60 * 1000).unref();

/**
 * Strict Indian mobile number validator.
 * Must be 10 digits starting with 6, 7, 8, or 9.
 */
function isValidIndianMobile(phone) {
  if (!isValidPhone(phone)) return false;
  return /^[6-9]\d{9}$/.test(phone);
}

/**
 * Check and enforce rate limits for sending OTP.
 * Protects MSG91 SMS limits and prevents SMS bombing.
 */
function enforceSendRateLimit(phone, ip) {
  const now = Date.now();

  // 1. Check IP limits (Max 6 send requests per 10 minutes per IP)
  const ipData = ipLimits.get(ip) || { count: 0, windowStart: now };
  if (now - ipData.windowStart > 10 * 60 * 1000) {
    ipData.count = 0;
    ipData.windowStart = now;
  }
  if (ipData.count >= 6) {
    const waitMins = Math.ceil((10 * 60 * 1000 - (now - ipData.windowStart)) / 60000);
    const err = new Error(`Too many requests from this network. Please wait ${waitMins} minute(s).`);
    err.status = 429;
    throw err;
  }

  // 2. Check Phone limits
  const pData = phoneLimits.get(phone) || {
    lastSent: 0,
    hourCount: 0,
    hourStart: now,
    dayCount: 0,
    dayStart: now,
  };

  // Cooldown check (Minimum 30 seconds between requests for the same phone)
  const timeSinceLast = now - pData.lastSent;
  if (timeSinceLast < 30 * 1000) {
    const waitSec = Math.ceil((30 * 1000 - timeSinceLast) / 1000);
    const err = new Error(`Please wait ${waitSec} second(s) before requesting a new OTP.`);
    err.status = 429;
    err.retryAfter = waitSec;
    throw err;
  }

  // Hourly limit check (Max 4 OTPs per hour)
  if (now - pData.hourStart > 60 * 60 * 1000) {
    pData.hourCount = 0;
    pData.hourStart = now;
  }
  if (pData.hourCount >= 4) {
    const waitMins = Math.ceil((60 * 60 * 1000 - (now - pData.hourStart)) / 60000);
    const err = new Error(`Hourly OTP limit reached for this number. Please try after ${waitMins} minute(s).`);
    err.status = 429;
    throw err;
  }

  // Daily limit check (Max 8 OTPs per 24 hours)
  if (now - pData.dayStart > 24 * 60 * 60 * 1000) {
    pData.dayCount = 0;
    pData.dayStart = now;
  }
  if (pData.dayCount >= 8) {
    const err = new Error('Daily OTP limit reached for this mobile number. Please try again tomorrow.');
    err.status = 429;
    throw err;
  }

  // Record this attempt
  ipData.count += 1;
  ipLimits.set(ip, ipData);

  pData.lastSent = now;
  pData.hourCount += 1;
  pData.dayCount += 1;
  phoneLimits.set(phone, pData);
}

/**
 * Sends an OTP to the given phone number via MSG91 OTP Widget.
 */
async function sendOtp(rawPhone, ip = '127.0.0.1') {
  const phone = normalizePhone(rawPhone);
  if (!isValidIndianMobile(phone)) {
    const err = new Error('Please enter a valid 10-digit Indian mobile number.');
    err.status = 400;
    throw err;
  }

  enforceSendRateLimit(phone, ip);

  const payload = {
    widgetId: MSG91_WIDGET_ID,
    tokenAuth: MSG91_WIDGET_TOKEN,
    identifier: `91${phone}`,
  };

  const response = await fetch('https://control.msg91.com/api/v5/widget/sendOtp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      tokenAuth: MSG91_WIDGET_TOKEN,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (data.type !== 'success') {
    const msg = data.message || 'Failed to send OTP. Please check the mobile number.';
    const err = new Error(msg);
    err.status = 400;
    throw err;
  }

  const reqId = data.message;
  activeSessions.set(reqId, {
    phone,
    attempts: 0,
    createdAt: Date.now(),
    lastResend: Date.now(),
  });

  return {
    success: true,
    reqId,
    phone,
    message: 'OTP sent successfully',
    cooldownSeconds: 30,
  };
}

/**
 * Resends an OTP for an active request ID.
 * Channels: 11 = SMS, 12 = WhatsApp, 4 = Voice
 */
async function retryOtp(reqId, retryChannel = 11, ip = '127.0.0.1') {
  if (!reqId || typeof reqId !== 'string') {
    const err = new Error('Invalid request ID');
    err.status = 400;
    throw err;
  }

  const session = activeSessions.get(reqId);
  if (!session) {
    const err = new Error('OTP session expired. Please request a new OTP.');
    err.status = 400;
    throw err;
  }

  const now = Date.now();
  if (now - (session.lastResend || session.createdAt) < 25 * 1000) {
    const waitSec = Math.ceil((25 * 1000 - (now - session.lastResend)) / 1000);
    const err = new Error(`Please wait ${waitSec} second(s) before resending OTP.`);
    err.status = 429;
    throw err;
  }

  const payload = {
    widgetId: MSG91_WIDGET_ID,
    tokenAuth: MSG91_WIDGET_TOKEN,
    reqId,
    retryChannel: Number(retryChannel) || 11,
  };

  const response = await fetch('https://control.msg91.com/api/v5/widget/retryOtp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      tokenAuth: MSG91_WIDGET_TOKEN,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (data.type !== 'success') {
    const err = new Error(data.message || 'Failed to resend OTP.');
    err.status = 400;
    throw err;
  }

  session.lastResend = now;
  activeSessions.set(reqId, session);

  return {
    success: true,
    message: 'OTP resent successfully',
    cooldownSeconds: 30,
  };
}

/**
 * Verifies an OTP with MSG91 widget verifyOtp,
 * and immediately verifies the returned access-token via verifyAccessToken.
 */
async function verifyOtp(reqId, rawOtp, ip = '127.0.0.1') {
  if (!reqId || typeof reqId !== 'string') {
    const err = new Error('Invalid request ID');
    err.status = 400;
    throw err;
  }

  const session = activeSessions.get(reqId);
  if (!session) {
    const err = new Error('OTP session expired or invalid. Please request a new OTP.');
    err.status = 400;
    throw err;
  }

  const otp = String(rawOtp || '').trim();
  if (!/^\d{4,6}$/.test(otp)) {
    const err = new Error('Please enter a valid numeric OTP.');
    err.status = 400;
    throw err;
  }

  // Brute force defense: Max 5 attempts
  if (session.attempts >= 5) {
    activeSessions.delete(reqId);
    const err = new Error('Too many invalid attempts. This OTP session has been locked. Please request a new OTP.');
    err.status = 429;
    throw err;
  }

  const payload = {
    widgetId: MSG91_WIDGET_ID,
    tokenAuth: MSG91_WIDGET_TOKEN,
    reqId,
    otp,
  };

  const response = await fetch('https://control.msg91.com/api/v5/widget/verifyOtp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      tokenAuth: MSG91_WIDGET_TOKEN,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (data.type !== 'success') {
    session.attempts += 1;
    activeSessions.set(reqId, session);
    const remaining = 5 - session.attempts;
    const err = new Error(
      remaining > 0
        ? `Invalid OTP. You have ${remaining} attempt(s) remaining.`
        : 'Too many invalid attempts. Please request a new OTP.'
    );
    err.status = 400;
    throw err;
  }

  // Access token returned by MSG91 upon successful verification
  const accessToken =
    data.message ||
    data['access-token'] ||
    (data.data && data.data['access-token']) ||
    (data.data && data.data.token);

  if (!accessToken) {
    const err = new Error('Verification completed but access token was not received from provider.');
    err.status = 500;
    throw err;
  }

  // Verify access token with MSG91 verifyAccessToken API
  const verified = await verifyAccessToken(accessToken, ip);

  // Invalidate OTP session so it cannot be reused
  activeSessions.delete(reqId);

  return {
    success: true,
    phone: verified.phone,
    accessToken,
  };
}

/**
 * Validates the MSG91 JWT access token against https://control.msg91.com/api/v5/widget/verifyAccessToken.
 * This is the exact endpoint provided in the specification.
 */
async function verifyAccessToken(accessToken, ip = '127.0.0.1') {
  if (!accessToken || typeof accessToken !== 'string') {
    const err = new Error('Access token is required.');
    err.status = 400;
    throw err;
  }

  // Token replay prevention: Hash token and check if already used
  const tokenHash = crypto.createHash('sha256').update(accessToken).digest('hex');
  if (usedAccessTokens.has(tokenHash)) {
    const err = new Error('This verification token has already been used. Please request a new OTP.');
    err.status = 400;
    throw err;
  }

  const payload = {
    authkey: MSG91_AUTH_KEY,
    'access-token': accessToken,
  };

  const response = await fetch('https://control.msg91.com/api/v5/widget/verifyAccessToken', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      authkey: MSG91_AUTH_KEY,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (data.type === 'error' || data.status === 'error' || response.status >= 400) {
    const err = new Error(data.message || 'Invalid or expired access token.');
    err.status = 400;
    throw err;
  }

  // Extract verified mobile number from response
  const rawMobile =
    data.data?.mobile ||
    data.data?.phone ||
    data.data?.identifier ||
    data.mobile ||
    (typeof data.message === 'string' && /^\d+$/.test(data.message) ? data.message : null);

  const phone = normalizePhone(rawMobile);
  if (!isValidIndianMobile(phone)) {
    const err = new Error('Could not extract a valid 10-digit mobile number from token.');
    err.status = 400;
    throw err;
  }

  // Mark token as used to prevent replay
  usedAccessTokens.set(tokenHash, Date.now());

  return {
    success: true,
    phone,
    details: data.data || {},
  };
}

module.exports = {
  MSG91_WIDGET_ID,
  MSG91_WIDGET_TOKEN,
  sendOtp,
  retryOtp,
  verifyOtp,
  verifyAccessToken,
  isValidIndianMobile,
};
