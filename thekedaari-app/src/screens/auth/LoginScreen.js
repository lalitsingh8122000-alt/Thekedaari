import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, Image, Modal, Pressable, ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { Colors } from '../../theme/colors';
import { SUPPORTED_LANGUAGES } from '../../i18n/translations';

export default function LoginScreen({ navigation }) {
  const { login, sendOtp, verifyOtp, retryOtp } = useAuth();
  const { lang, switchLang, t } = useLanguage();
  const insets = useSafeAreaInsets();

  // Mode: 'otp' | 'password'
  const [authMode, setAuthMode] = useState('otp');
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

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [langOpen, setLangOpen] = useState(false);

  const otpInputRef = useRef(null);

  // Countdown timer for resend OTP
  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setInterval(() => {
        setCountdown((c) => (c > 1 ? c - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  const cleanPhone = (val) => val.replace(/\D/g, '').slice(0, 10);

  const handleSendOtp = async () => {
    if (loading) return;
    setError('');
    const p = cleanPhone(phone);
    if (p.length !== 10) {
      setError(t('phoneTenDigits') || 'Please enter a valid 10-digit mobile number');
      return;
    }
    setLoading(true);
    try {
      const data = await sendOtp(p);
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
      setError(err.response?.data?.error || err.message || 'Failed to resend OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (loading) return;
    setError('');
    if (!otp.trim() || otp.trim().length < 4) {
      setError(t('otpPlaceholder') || 'Please enter 4-digit OTP');
      return;
    }
    if (needsName && name.trim().length < 2) {
      setError(t('nameTooShort') || 'Please enter your name (at least 2 letters)');
      return;
    }

    setLoading(true);
    try {
      await verifyOtp(reqId, otp.trim(), name.trim());
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Verification failed. Please check OTP.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async () => {
    if (loading) return;
    setError('');
    const p = cleanPhone(phone);
    if (p.length !== 10 || !password) {
      setError(t('phoneRequired') || 'Enter phone number and password');
      return;
    }
    setLoading(true);
    try {
      await login(p, password);
    } catch (err) {
      setError(err.response?.data?.error || t('loginError') || 'Login failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const currentLangLabel = SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.label || 'English';

  return (
    <View style={{ flex: 1 }}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <View style={styles.topBarLeft}>
          <View style={styles.logoSmallWrap}>
            <Image
              source={require('../../../assets/logo.png')}
              style={styles.logoSmall}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.topBarTitle}>Thekedaari</Text>
        </View>
        <TouchableOpacity
          style={styles.langBtn}
          onPress={() => setLangOpen(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.langBtnText}>{currentLangLabel}</Text>
        </TouchableOpacity>
      </View>

      {/* Main Content */}
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            {/* Logo */}
            <Image
              source={require('../../../assets/logo.png')}
              style={styles.logoBig}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>
              {authMode === 'otp'
                ? (otpSent ? t('enterOtpSentTo') || 'Enter OTP sent to your phone' : t('loginSubtitle') || 'Enter 10-digit mobile number')
                : (t('loginSubtitle') || 'Enter phone number and password')}
            </Text>

            {/* Error Banner */}
            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={Colors.red} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* ── OTP LOGIN FLOW ─────────────────────────────────────────── */}
            {authMode === 'otp' ? (
              !otpSent ? (
                // Step 1: Enter Phone Number
                <View style={{ width: '100%' }}>
                  <View style={styles.inputWrap}>
                    <Text style={styles.prefixText}>+91</Text>
                    <TextInput
                      style={styles.inputInner}
                      value={phone}
                      onChangeText={(val) => setPhone(cleanPhone(val))}
                      keyboardType="phone-pad"
                      placeholder={t('phonePlaceholder') || '10-digit mobile number'}
                      placeholderTextColor="#94a3b8"
                      maxLength={10}
                      returnKeyType="done"
                      onSubmitEditing={handleSendOtp}
                    />
                  </View>

                  <TouchableOpacity
                    style={[styles.submitBtn, (loading || phone.length !== 10) && { opacity: 0.7 }]}
                    onPress={handleSendOtp}
                    disabled={loading || phone.length !== 10}
                    activeOpacity={0.8}
                  >
                    {loading ? (
                      <ActivityIndicator size="small" color={Colors.white} />
                    ) : (
                      <>
                        <Ionicons name="paper-plane-outline" size={20} color={Colors.white} />
                        <Text style={styles.submitText}>{t('sendOtp') || 'Send OTP'}</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              ) : (
                // Step 2: Enter OTP & Verify
                <View style={{ width: '100%' }}>
                  {/* Phone Pill + Change Button */}
                  <View style={styles.phonePill}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="call" size={15} color={Colors.primary} />
                      <Text style={styles.phonePillText}>+91 {phone}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setOtpSent(false);
                        setOtp('');
                        setError('');
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.changePhoneText}>{t('changeNumber') || 'Change'}</Text>
                    </TouchableOpacity>
                  </View>

                  {/* 4-Digit OTP Input */}
                  <View style={[styles.inputWrap, { justifyContent: 'center' }]}>
                    <Ionicons name="key-outline" size={20} color={Colors.primary} style={styles.inputIcon} />
                    <TextInput
                      ref={otpInputRef}
                      style={[styles.inputInner, styles.otpInput]}
                      value={otp}
                      onChangeText={(val) => setOtp(val.replace(/\D/g, '').slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder={t('otpPlaceholder') || '4-digit OTP'}
                      placeholderTextColor="#94a3b8"
                      maxLength={6}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={handleVerifyOtp}
                    />
                  </View>

                  {/* Name field if brand new user */}
                  {needsName && (
                    <View style={styles.inputWrap}>
                      <Ionicons name="person-outline" size={20} color={Colors.primary} style={styles.inputIcon} />
                      <TextInput
                        style={styles.inputInner}
                        value={name}
                        onChangeText={setName}
                        placeholder={t('namePlaceholder') || 'Your Name / Contractor Name'}
                        placeholderTextColor="#94a3b8"
                        returnKeyType="done"
                      />
                    </View>
                  )}

                  {/* Resend Timer & Button */}
                  <View style={styles.resendRow}>
                    {countdown > 0 ? (
                      <Text style={styles.countdownText}>
                        {t('resendIn') ? t('resendIn').replace('{sec}', countdown) : `Resend OTP in ${countdown}s`}
                      </Text>
                    ) : (
                      <TouchableOpacity onPress={handleResendOtp} disabled={loading}>
                        <Text style={styles.resendBtnText}>{t('resendOtp') || 'Resend OTP'}</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Verify & Login Button */}
                  <TouchableOpacity
                    style={[styles.submitBtn, (loading || otp.length < 4) && { opacity: 0.7 }]}
                    onPress={handleVerifyOtp}
                    disabled={loading || otp.length < 4}
                    activeOpacity={0.8}
                  >
                    {loading ? (
                      <ActivityIndicator size="small" color={Colors.white} />
                    ) : (
                      <>
                        <Ionicons name="shield-checkmark-outline" size={20} color={Colors.white} />
                        <Text style={styles.submitText}>
                          {needsName ? (t('verifyAndRegister') || 'Complete Setup') : (t('verifyAndLogin') || 'Verify & Login')}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )
            ) : (
              // ── PASSWORD LOGIN FLOW (Fallback) ───────────────────────────
              <View style={{ width: '100%' }}>
                {/* Phone */}
                <View style={styles.inputWrap}>
                  <Ionicons name="call-outline" size={20} color={Colors.primary} style={styles.inputIcon} />
                  <TextInput
                    style={styles.inputInner}
                    value={phone}
                    onChangeText={(val) => setPhone(cleanPhone(val))}
                    keyboardType="phone-pad"
                    placeholder={t('phonePlaceholder') || '10-digit mobile number'}
                    placeholderTextColor="#94a3b8"
                    maxLength={10}
                    returnKeyType="next"
                  />
                </View>

                {/* Password */}
                <View style={styles.inputWrap}>
                  <Ionicons name="lock-closed-outline" size={20} color={Colors.primary} style={styles.inputIcon} />
                  <TextInput
                    style={styles.inputInner}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    placeholder={t('password') || 'Password'}
                    placeholderTextColor="#94a3b8"
                    returnKeyType="done"
                    onSubmitEditing={handlePasswordLogin}
                  />
                  <TouchableOpacity onPress={() => setShowPassword((v) => !v)} style={styles.eyeBtn}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={Colors.gray400}
                    />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  onPress={() => navigation.navigate('ForgotPassword')}
                  style={{ alignSelf: 'flex-end', marginBottom: 16 }}
                >
                  <Text style={{ fontSize: 13, color: Colors.primary, fontWeight: '600' }}>
                    Forgot Password?
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.submitBtn, loading && { opacity: 0.7 }]}
                  onPress={handlePasswordLogin}
                  disabled={loading}
                  activeOpacity={0.8}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color={Colors.white} />
                  ) : (
                    <>
                      <Ionicons name="log-in-outline" size={20} color={Colors.white} />
                      <Text style={styles.submitText}>{t('loginBtn') || 'Login'}</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {/* Toggle Mode Button */}
            <TouchableOpacity
              onPress={() => {
                setError('');
                setAuthMode((m) => (m === 'otp' ? 'password' : 'otp'));
              }}
              style={styles.modeToggleBtn}
              activeOpacity={0.7}
            >
              <Ionicons
                name={authMode === 'otp' ? 'lock-closed-outline' : 'chatbox-ellipses-outline'}
                size={16}
                color={Colors.primary}
              />
              <Text style={styles.modeToggleText}>
                {authMode === 'otp'
                  ? (t('loginWithPassword') || 'Login with Password')
                  : (t('loginWithOtp') || 'Login with OTP')}
              </Text>
            </TouchableOpacity>

            <View style={styles.divider} />

            {/* Link to Register */}
            <TouchableOpacity
              onPress={() => navigation.navigate('Register')}
              style={styles.linkRow}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>
                {t('noAccount') || "Don't have an account?"}{' '}
                <Text style={styles.linkAccent}>{t('registerLink') || 'Register Free'}</Text>
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>{t('tagline') || 'Attendance & Finance Management for Contractors'}</Text>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Language Selection Modal */}
      <Modal
        visible={langOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setLangOpen(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setLangOpen(false)}>
          <Pressable style={styles.langModalSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.langModalHeader}>
              <Text style={styles.langModalTitle}>{t('language') || 'Language'}</Text>
              <TouchableOpacity onPress={() => setLangOpen(false)}>
                <Ionicons name="close" size={24} color={Colors.gray800} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.langList} showsVerticalScrollIndicator={false}>
              {SUPPORTED_LANGUAGES.map((l) => (
                <TouchableOpacity
                  key={l.code}
                  style={[styles.langItem, lang === l.code && styles.langItemActive]}
                  activeOpacity={0.7}
                  onPress={() => {
                    switchLang(l.code);
                    setLangOpen(false);
                  }}
                >
                  <Text style={[styles.langItemText, lang === l.code && styles.langItemTextActive]}>
                    {l.label}
                  </Text>
                  {lang === l.code && (
                    <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                  )}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
  },
  topBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoSmallWrap: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 5,
  },
  logoSmall: { width: 32, height: 32 },
  topBarTitle: { fontSize: 22, fontWeight: '800', color: Colors.white, letterSpacing: -0.3 },
  langBtn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
  langBtnText: { color: Colors.white, fontWeight: '700', fontSize: 13 },

  kav: { flex: 1, backgroundColor: Colors.background },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 32,
    paddingBottom: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: Colors.white,
    borderRadius: 20,
    padding: 24,
    paddingTop: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    borderWidth: 1,
    borderColor: Colors.gray200,
    alignItems: 'center',
  },
  logoBig: { width: 130, height: 86, marginBottom: 6 },
  subtitle: {
    fontSize: 14,
    color: Colors.gray500,
    marginBottom: 20,
    textAlign: 'center',
    fontWeight: '500',
    lineHeight: 20,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fee2e2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    width: '100%',
  },
  errorText: { color: Colors.red, fontSize: 13, flex: 1, lineHeight: 18, fontWeight: '500' },

  phonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
    width: '100%',
  },
  phonePillText: { fontSize: 15, fontWeight: '700', color: Colors.primary },
  changePhoneText: { fontSize: 13, fontWeight: '700', color: Colors.primaryDark },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    paddingHorizontal: 14,
    marginBottom: 14,
    width: '100%',
  },
  prefixText: { fontSize: 16, fontWeight: '700', color: Colors.gray600, marginRight: 8 },
  inputIcon: { marginRight: 8 },
  inputInner: { flex: 1, paddingVertical: 13, fontSize: 16, color: Colors.gray800 },
  otpInput: { letterSpacing: 8, fontSize: 20, fontWeight: '700', textAlign: 'center' },
  eyeBtn: { padding: 4 },

  resendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    width: '100%',
  },
  countdownText: { fontSize: 13, color: Colors.gray500, fontWeight: '500' },
  resendBtnText: { fontSize: 14, color: Colors.primary, fontWeight: '700' },

  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    width: '100%',
    marginBottom: 16,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  submitText: { color: Colors.white, fontSize: 16, fontWeight: '700' },

  modeToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  modeToggleText: { fontSize: 14, color: Colors.primary, fontWeight: '600' },

  divider: { width: '100%', height: 1, backgroundColor: Colors.gray100, marginBottom: 16 },
  linkRow: { alignItems: 'center' },
  linkText: { fontSize: 14, color: Colors.gray600, textAlign: 'center' },
  linkAccent: { color: Colors.primary, fontWeight: '700' },

  footer: { fontSize: 12, color: Colors.gray400, textAlign: 'center', marginTop: 20 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  langModalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '65%',
    paddingBottom: 24,
  },
  langModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: Colors.gray100,
  },
  langModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.gray900,
  },
  langList: {
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  langItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: Colors.gray100,
    borderWidth: 1.5,
    borderColor: Colors.gray100,
  },
  langItemActive: {
    backgroundColor: Colors.primaryLight,
    borderColor: Colors.primary,
  },
  langItemText: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.gray700,
  },
  langItemTextActive: {
    fontWeight: '700',
    color: Colors.primaryDark,
  },
});
