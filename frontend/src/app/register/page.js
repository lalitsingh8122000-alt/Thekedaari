'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { User, Phone, AlertCircle, ShieldCheck, Send, RotateCw, UserPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { normalizePhone, sanitizePhoneInput, isValidPhone, PHONE_LENGTH } from '@/lib/validation';
import AuthBrandHeader from '@/components/AuthBrandHeader';
import AuthPageLayout from '@/components/AuthPageLayout';

export default function RegisterPage() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [reqId, setReqId] = useState('');
  const [otp, setOtp] = useState('');
  const [countdown, setCountdown] = useState(0);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { sendOtp, verifyOtp, retryOtp, user, loading: authLoading } = useAuth();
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

    if (name.trim().length < 2) {
      setError(t('name_too_short') || 'Name must be at least 2 characters');
      return;
    }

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

  const handleVerifyAndRegister = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');

    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length < 4) {
      setError(t('otp_placeholder') || 'Please enter 4-digit OTP');
      return;
    }

    setLoading(true);
    try {
      await verifyOtp(reqId, cleanOtp, name.trim());
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Registration failed. Please check OTP.');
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
      <AuthBrandHeader subtitle={otpSent ? (t('otp_sent_to') || 'Enter OTP sent to your phone') : (t('register_subtitle') || 'Create your account in 30 seconds')} />

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 text-left bg-red-50 text-red-800 border border-red-100 px-3 py-2.5 rounded-xl text-sm font-medium"
        >
          <AlertCircle className="flex-shrink-0 text-red-500 mt-0.5" size={16} aria-hidden />
          <span>{error}</span>
        </div>
      )}

      {!otpSent ? (
        <form onSubmit={handleSendOtp} className="w-full mt-5 space-y-3.5">
          {/* Contractor Name */}
          <div className="relative">
            <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-primary-600/50 pointer-events-none" size={20} />
            <input
              type="text"
              placeholder={t('name') || 'Your Name / Contractor Name'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="auth-field pl-11"
              autoComplete="name"
              required
            />
          </div>

          {/* Phone Number */}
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
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading || phone.length !== 10 || name.trim().length < 2}
            className="auth-submit disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send size={18} />
            {loading ? (t('sending_otp') || 'Sending OTP...') : (t('send_otp') || 'Send OTP')}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyAndRegister} className="w-full mt-5 space-y-3.5">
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
            <UserPlus size={20} />
            {loading ? (t('verifying') || 'Creating account...') : (t('verify_and_register') || 'Verify & Create Account')}
          </button>
        </form>
      )}

      <p className="text-center text-gray-600 text-[0.9375rem] sm:text-base pt-4 mt-3 border-t border-gray-100">
        {t('have_account')}{' '}
        <button
          type="button"
          onClick={() => router.push('/login')}
          className="auth-link py-1 px-0.5 rounded hover:bg-primary-50 transition-colors"
        >
          {t('login')}
        </button>
      </p>
    </AuthPageLayout>
  );
}
