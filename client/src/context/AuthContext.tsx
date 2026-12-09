import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut as firebaseSignOut, User } from 'firebase/auth';
import { apiRequest } from '../lib/api';
import { firebaseAuth, isClientFirebaseConfigured } from '../lib/firebase';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  firebaseReady: boolean;
  unreadNotifications: number;
  refreshProfile: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshProfile = useCallback(async () => {
    if (!firebaseAuth?.currentUser) {
      setProfile(null);
      return;
    }
    try {
      const res = await apiRequest<{ profile: UserProfile }>('/profile/me');
      setProfile(res.profile);
    } catch {
      // Profile initializes lazily on first request
    }
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!firebaseAuth?.currentUser) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await apiRequest<{ unreadCount: number }>('/notifications');
      setUnreadNotifications(res.unreadCount);
    } catch {
      // Ignore if backend unconfigured
    }
  }, []);

  useEffect(() => {
    if (!firebaseAuth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(firebaseAuth, (nextUser) => {
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        void refreshProfile();
        void refreshUnreadCount();
      } else {
        setProfile(null);
        setUnreadNotifications(0);
      }
    });

    return () => unsubscribe();
  }, [refreshProfile, refreshUnreadCount]);

  // Efficient polling for unread notification badge (every 30s when tab active)
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshUnreadCount();
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [user, refreshUnreadCount]);

  const signOut = useCallback(async () => {
    if (firebaseAuth) {
      await firebaseSignOut(firebaseAuth);
    }
    setUser(null);
    setProfile(null);
    setUnreadNotifications(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        firebaseReady: isClientFirebaseConfigured,
        unreadNotifications,
        refreshProfile,
        refreshUnreadCount,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
