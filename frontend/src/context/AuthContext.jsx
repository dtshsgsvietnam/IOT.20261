import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, loadStoredAuth, saveStoredAuth } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState(() => loadStoredAuth());
  const [initializing, setInitializing] = useState(() => Boolean(loadStoredAuth()?.token));
  const [notice, setNotice] = useState('');

  const clearSession = useCallback((message = '') => {
    saveStoredAuth(null);
    setAuth(null);
    if (message) setNotice(message);
  }, []);

  useEffect(() => {
    const onExpired = (e) => {
      setAuth(null);
      setNotice(e.detail || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  useEffect(() => {
    const stored = loadStoredAuth();
    if (!stored?.token) {
      setInitializing(false);
      return;
    }
    let cancelled = false;
    api
      .me()
      .then((me) => {
        if (cancelled) return;
        const merged = {
          ...stored,
          id: me.id,
          username: me.username,
          role: me.role,
          customerId: me.customer_id ?? null,
        };
        saveStoredAuth(merged);
        setAuth(merged);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401 || err.status === 403) {
          clearSession('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        }
      })
      .finally(() => {
        if (!cancelled) setInitializing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async (username, password) => {
    setNotice('');
    const res = await api.login({ username, password });
    const session = {
      token: res.token,
      tokenType: res.tokenType || 'Bearer',
      role: res.role,
      username: res.username,
      expiresAt: res.expiresAt,
    };
    saveStoredAuth(session);
    setAuth(session);
    return session;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (loadStoredAuth()?.token) {
        await api.logout();
      }
    } catch {
      // Vẫn xóa phiên ở client kể cả khi mạng lỗi hoặc token đã hết hạn
    } finally {
      saveStoredAuth(null);
      setAuth(null);
      setNotice('');
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        auth,
        isAuthenticated: Boolean(auth?.token),
        initializing,
        notice,
        setNotice,
        login,
        logout,
        clearSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
