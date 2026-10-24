'use client';
import { createContext, useContext, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const savedToken = localStorage.getItem('thekedaar_token');
    const savedUser = localStorage.getItem('thekedaar_user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser));
      api.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
    }
    setLoading(false);
  }, []);

  const handleAuthSuccess = (t, u) => {
    setToken(t);
    setUser(u);
    localStorage.setItem('thekedaar_token', t);
    localStorage.setItem('thekedaar_user', JSON.stringify(u));
    api.defaults.headers.common['Authorization'] = `Bearer ${t}`;
    router.push('/dashboard');
  };

  const login = async (phone, password) => {
    const res = await api.post('/auth/login', { phone, password });
    const { token: t, user: u } = res.data;
    handleAuthSuccess(t, u);
  };

  const registerUser = async (name, phone, password, confirmPassword) => {
    const res = await api.post('/auth/register', { name, phone, password, confirmPassword });
    const { token: t, user: u } = res.data;
    handleAuthSuccess(t, u);
  };

  const sendOtp = async (phone) => {
    const res = await api.post('/auth/otp/send', { phone });
    return res.data;
  };

  const retryOtp = async (reqId, retryChannel = 11) => {
    const res = await api.post('/auth/otp/retry', { reqId, retryChannel });
    return res.data;
  };

  const verifyOtp = async (reqId, otp, name = '') => {
    const res = await api.post('/auth/otp/verify', { reqId, otp, name });
    const { token: t, user: u } = res.data;
    handleAuthSuccess(t, u);
    return res.data;
  };

  const verifyOtpToken = async (accessToken, name = '') => {
    const res = await api.post('/auth/otp/verify-token', { accessToken, name });
    const { token: t, user: u } = res.data;
    handleAuthSuccess(t, u);
    return res.data;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('thekedaar_token');
    localStorage.removeItem('thekedaar_user');
    delete api.defaults.headers.common['Authorization'];
    router.push('/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        registerUser,
        sendOtp,
        retryOtp,
        verifyOtp,
        verifyOtpToken,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

