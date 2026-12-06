import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { refreshSession, setAccessToken, setSessionExpiredHandler } from '../api/client';
import { authApi } from '../api/endpoints';
import { can as canRole } from '../utils/permissions';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  // On first load try to resume the session from the httpOnly refresh cookie
  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then(({ user: u }) => !cancelled && setUser(u))
      .catch(() => !cancelled && setUser(null))
      .finally(() => !cancelled && setBooting(false));

    setSessionExpiredHandler(() => setUser(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const startSession = useCallback(({ user: u, accessToken }) => {
    setAccessToken(accessToken);
    setUser(u);
    return u;
  }, []);

  const login = useCallback(async (email, password) => startSession(await authApi.login({ email, password })), [startSession]);

  const register = useCallback(async (body) => startSession(await authApi.register(body)), [startSession]);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
      localStorage.removeItem('tl-project');
    }
  }, []);

  const can = useCallback((permission) => canRole(user?.role, permission), [user?.role]);

  const value = useMemo(
    () => ({ user, booting, isAuthenticated: Boolean(user), login, register, logout, can }),
    [user, booting, login, register, logout, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
