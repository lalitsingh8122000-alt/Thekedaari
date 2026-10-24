'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Phone, Lock, LogIn, AlertCircle, Eye, EyeOff, ShieldCheck, Send, RotateCw, User } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizePhone, sanitizePhoneInput, isValidPhone, PHONE_LENGTH } from '@/lib/validation';
import AuthBrandHeader from '@/components/AuthBrandHeader';
import AuthPageLayout from '@/components/AuthPageLayout';

export default function LoginPage() {
  const [authMode, setAuthMode] = useState('otp'); // 'otp' | 'password'
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [reqId, setReqId] = useState('');
  const [otp, setOtp] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [needsName, setNeedsName] = useState(false);
  const [name, setName] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, sendOtp, verifyOtp, retryOtp, user, loading: authLoading } = useAuth();
  const { t, lang, switchLang } = useLanguage();
  const router = useRouter();

  const otpInputRef = useRef(null);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace('/dashboard');
    }
  }, [user, authLoading, router]);

  // Countdown timer for resend
  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setInterval(() => {
        setCountdown((c) => (c > 1 ? c - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const cleanedPhone = normalizePhone(phone);
    if (!isValidPhone(cleanedPhone)) {
      setError(t('phone_ten_digits') || 'Phone number must be exactly 10 digits');
      return;
    }

    setLoading(true);
    try {
      const data = await sendOtp(cleanedPhone);
      setReqId(data.reqId);
      setOtpSent(true);
      setOtp('');
      setCountdown(data.cooldownSeconds || 30);
      setTimeout(() => otpInputRef.current?.focus(), 250);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to send OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (loading || countdown > 0) return;
    setError('');
    setLoading(true);
    try {
      await retryOtp(reqId, 11);
      setCountdown(30);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to resend OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length < 4) {
      setError(t('otp_placeholder') || 'Please enter 4-digit OTP');
      return;
    }

    if (needsName && name.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }

    setLoading(true);
    try {
      await verifyOtp(reqId, cleanOtp, name.trim());
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Invalid OTP. Please check and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const cleanedPhone = normalizePhone(phone);
    if (!isValidPhone(cleanedPhone)) {
      setError(t('phone_ten_digits') || 'Phone number must be exactly 10 digits');
      return;
    }
    if (!password) {
      setError('Password is required');
      return;
    }

    setLoading(true);
    try {
      await login(cleanedPhone, password);
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f0f4f8]">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <AuthPageLayout
      onSwitchLang={() => switchLang(lang === 'en' ? 'hi' : 'en')}
      langLabel={lang === 'en' ? 'हिंदी' : 'English'}
    >
      <AuthBrandHeader subtitle={otpSent ? (t('otp_sent_to') || 'Enter OTP sent to your phone') : (t('login_subtitle') || 'Enter phone number')} />

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 text-left bg-red-50 text-red-800 border border-red-100 px-3 py-2.5 rounded-xl text-sm font-medium"
        >
          <AlertCircle className="flex-shrink-0 text-red-500 mt-0.5" size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {/* ── OTP LOGIN FLOW ─────────────────────────────────────────── */}
      {authMode === 'otp' ? (
        !otpSent ? (
          <form onSubmit={handleSendOtp} className="w-full mt-5 space-y-3.5">
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-primary-700 font-bold text-sm select-none pointer-events-none">
                +91
              </span>
              <input
                type="tel"
                placeholder={t('phone') || '10-digit mobile number'}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                className="auth-field pl-12 text-base font-medium tracking-wide"
                inputMode="numeric"
                autoComplete="tel"
                pattern="\d{10}"
                maxLength={PHONE_LENGTH}
                autoFocus
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading || phone.length !== 10}
              className="auth-submit disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send size={18} />
              {loading ? (t('sending_otp') || 'Sending OTP...') : (t('send_otp') || 'Send OTP')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="w-full mt-5 space-y-3.5">
            {/* Phone pill */}
            <div className="flex items-center justify-between bg-blue-50/70 border border-blue-200/60 rounded-xl px-3.5 py-2">
              <span className="text-sm font-semibold text-primary-800">
                +91 {phone}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOtpSent(false);
                  setOtp('');
                  setError('');
                }}
                className="text-xs font-bold text-primary-700 hover:text-primary-800 hover:underline"
              >
                {t('change_number') || 'Change'}
              </button>
            </div>

            {/* OTP input */}
            <div className="relative">
              <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-600/50 pointer-events-none" size={20} />
              <input
                ref={otpInputRef}
                type="text"
                placeholder={t('otp_placeholder') || '4-digit OTP'}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="auth-field pl-11 text-center font-bold tracking-[0.4em] text-lg"
                inputMode="numeric"
                pattern="\d{4,6}"
                maxLength={6}
                autoFocus
                required
              />
            </div>

            {/* Name input if new user */}
            {needsName && (
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-600/50 pointer-events-none" size={20} />
                <input
                  type="text"
                  placeholder={t('name') || 'Your Name / Contractor Name'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="auth-field pl-11"
                  required
                />
              </div>
            )}

            {/* Resend row */}
            <div className="flex items-center justify-center text-sm">
              {countdown > 0 ? (
                <span className="text-gray-500 font-medium">
                  {t('resend_in') ? t('resend_in').replace('{sec}', countdown) : `Resend in ${countdown}s`}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 font-bold text-primary-600 hover:text-primary-700"
                >
                  <RotateCw size={14} />
                  {t('resend_otp') || 'Resend OTP'}
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || otp.length < 4}
              className="auth-submit disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <LogIn size={20} />
              {loading
                ? (t('verifying') || 'Verifying...')
                : needsName
                ? (t('verify_and_register') || 'Complete Setup')
                : (t('verify_and_login') || 'Verify & Login')}
            </button>
          </form>
        )
      ) : (
        /* ── PASSWORD LOGIN FLOW (Fallback) ─────────────────────────── */
        <form onSubmit={handlePasswordLogin} className="w-full mt-5 space-y-3.5">
          <div className="relative">
            <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-600/50 pointer-events-none" size={20} />
            <input
              type="tel"
              placeholder={t('phone')}
              value={phone}
              onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
              className="auth-field"
              inputMode="numeric"
              autoComplete="tel"
              pattern="\d{10}"
              maxLength={PHONE_LENGTH}
              required
            />
          </div>

          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-600/50 pointer-events-none" size={20} />
            <input
              type={showPassword ? 'text' : 'password'}
              placeholder={t('password')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="auth-field pr-12"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-primary-600/60 hover:text-primary-700"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>

          <div className="text-right">
            <button
              type="button"
              onClick={() => router.push('/forgot-password')}
              className="text-primary-600 hover:text-primary-700 text-xs font-semibold hover:underline"
            >
              {t('forgot_password')}
            </button>
          </div>

          <button type="submit" disabled={loading} className="auth-submit">
            <LogIn size={22} strokeWidth={2.25} />
            {loading ? t('loading') : t('login')}
          </button>
        </form>
      )}

      {/* Switch between OTP and Password login */}
      <div className="mt-4 text-center">
        <button
          type="button"
          onClick={() => {
            setError('');
            setAuthMode((m) => (m === 'otp' ? 'password' : 'otp'));
          }}
          className="text-xs sm:text-sm font-semibold text-primary-600 hover:text-primary-700 hover:underline transition-colors py-1"
        >
          {authMode === 'otp'
            ? (t('login_with_password') || 'Login with Password')
            : (t('login_with_otp') || 'Login with OTP')}
        </button>
      </div>

      <p className="text-center text-gray-600 text-[0.9375rem] sm:text-base pt-4 mt-3 border-t border-gray-100">
        {t('no_account')}{' '}
        <button
          type="button"
          onClick={() => router.push('/register')}
          className="auth-link py-1 px-0.5 rounded hover:bg-primary-50 transition-colors"
        >
          {t('register')}
        </button>
      </p>
    </AuthPageLayout>
  );
}
