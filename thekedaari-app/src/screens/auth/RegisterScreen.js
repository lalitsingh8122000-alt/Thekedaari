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

export default function RegisterScreen({ navigation }) {
  const { sendOtp, verifyOtp, retryOtp } = useAuth();
  const { lang, switchLang, t } = useLanguage();
  const insets = useSafeAreaInsets();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  // OTP state
  const [otpSent, setOtpSent] = useState(false);
  const [reqId, setReqId] = useState('');
  const [otp, setOtp] = useState('');
  const [countdown, setCountdown] = useState(0);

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

    if (!name.trim() || name.trim().length < 2) {
      setError(t('nameTooShort') || 'Name must be at least 2 characters');
      return;
    }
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

  const handleVerifyAndRegister = async () => {
    if (loading) return;
    setError('');
    if (!otp.trim() || otp.trim().length < 4) {
      setError(t('otpPlaceholder') || 'Please enter 4-digit OTP');
      return;
    }

    setLoading(true);
    try {
      await verifyOtp(reqId, otp.trim(), name.trim());
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Registration failed. Please check OTP.');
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
            <Image
              source={require('../../../assets/logo.png')}
              style={styles.logoBig}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>
              {otpSent
                ? (t('enterOtpSentTo') || 'Enter OTP sent to your phone')
                : (t('registerSubtitle') || 'Create your account in 30 seconds')}
            </Text>

            {/* Error Message */}
            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={Colors.red} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {!otpSent ? (
              // Step 1: Name and Phone Number
              <View style={{ width: '100%' }}>
                {/* Name */}
                <View style={styles.inputWrap}>
                  <Ionicons name="person-outline" size={20} color={Colors.primary} style={styles.inputIcon} />
                  <TextInput
                    style={styles.inputInner}
                    value={name}
                    onChangeText={setName}
                    placeholder={t('namePlaceholder') || 'Your Name / Contractor Name'}
                    placeholderTextColor="#94a3b8"
                    returnKeyType="next"
                  />
                </View>

                {/* Phone */}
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

                {/* Submit Send OTP */}
                <TouchableOpacity
                  style={[styles.submitBtn, (loading || phone.length !== 10 || name.trim().length < 2) && { opacity: 0.7 }]}
                  onPress={handleSendOtp}
                  disabled={loading || phone.length !== 10 || name.trim().length < 2}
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
              // Step 2: Verify OTP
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

                {/* 4-digit OTP */}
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
                    onSubmitEditing={handleVerifyAndRegister}
                  />
                </View>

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

                {/* Verify & Create Account Button */}
                <TouchableOpacity
                  style={[styles.submitBtn, (loading || otp.length < 4) && { opacity: 0.7 }]}
                  onPress={handleVerifyAndRegister}
                  disabled={loading || otp.length < 4}
                  activeOpacity={0.8}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color={Colors.white} />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={20} color={Colors.white} />
                      <Text style={styles.submitText}>
                        {t('verifyAndRegister') || 'Verify & Create Account'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.divider} />

            {/* Link to Login */}
            <TouchableOpacity
              onPress={() => navigation.navigate('Login')}
              style={styles.linkRow}
              activeOpacity={0.7}
            >
              <Text style={styles.linkText}>
                {t('haveAccount') || 'Already have an account?'}{' '}
                <Text style={styles.linkAccent}>{t('login') || 'Login'}</Text>
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>{t('tagline') || 'Attendance & Finance Management for Contractors'}</Text>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Language Modal */}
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
