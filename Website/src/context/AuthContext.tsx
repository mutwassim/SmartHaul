'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import { api, ApiError } from '../services/api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (identifier: string, password: string, role: UserRole, emailCode?: string) => Promise<void>;
  /** Uses the session that registration has just opened, so no second sign-in is needed. */
  startSession: (user: User) => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  login: async () => {},
  startSession: () => {},
  logout: async () => {},
  refreshProfile: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchProfile = async () => {
    try {
      const data = await api.get<User>('/users/me');
      setUser(data);
    } catch (err) {
      if (!(err instanceof ApiError) || err.statusCode !== 401) return;
      localStorage.removeItem('smarthaul_signed_in');
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const initial = window.setTimeout(() => {
      localStorage.removeItem('smarthaul_token');
      const signedIn = localStorage.getItem('smarthaul_signed_in');
      if (signedIn) {
        fetchProfile();
      } else {
        setIsLoading(false);
      }
    }, 0);
    return () => window.clearTimeout(initial);
  }, []);

  const startSession = (signedIn: User) => {
    localStorage.setItem('smarthaul_signed_in', 'yes');
    setUser(signedIn);
  };

  const login = async (identifier: string, password: string, role: UserRole, emailCode?: string) => {
    const data = await api.post<{ user: User }>('/auth/login', {
      identifier,
      password,
      role,
      platform: 'web', emailCode,
    });

    startSession(data.user);
  };

  useEffect(() => {
    if (!user) return;
    let refreshed = Date.now();
    const onActivity = async () => {
      if (Date.now() - refreshed < 60000) return;
      refreshed = Date.now();
      try {
        await api.post('/auth/refresh', {});
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 401) {
          localStorage.removeItem('smarthaul_signed_in');
          setUser(null);
        }
      }
    };
    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [user]);

  const logout = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // Ignore
    } finally {
      localStorage.removeItem('smarthaul_signed_in');
      setUser(null);
    }
  };

  const refreshProfile = async () => {
    await fetchProfile();
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, startSession, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
