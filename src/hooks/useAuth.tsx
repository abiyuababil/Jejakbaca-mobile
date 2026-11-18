import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import * as SecureStore from 'expo-secure-store';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
  signInAsGuest: () => void;
  setUserDirectly: (email: string, id?: string) => Promise<void>;
}

const ACTIVE_USER_KEY = 'jejakbaca_active_user';
const USERS_STORE_KEY = 'jejakbaca_registered_users';

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
  signInAsGuest: () => {},
  setUserDirectly: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const initAuth = async () => {
      // 1. First check Supabase session
      const { data: { session: sbSession } } = await supabase.auth.getSession();
      if (sbSession?.user) {
        setSession(sbSession);
        setUser(sbSession.user);
        setLoading(false);
        return;
      }

      // 2. Otherwise check saved local user (bypasses Supabase email confirmation block)
      const savedUserJson = await SecureStore.getItemAsync(ACTIVE_USER_KEY);
      if (savedUserJson) {
        try {
          const parsed = JSON.parse(savedUserJson);
          setUser(parsed);
        } catch {}
      }
      setLoading(false);
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setSession(session);
        setUser(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const setUserDirectly = async (email: string, id?: string) => {
    const userObj: any = {
      id: id || 'user_' + email.replace(/[^a-zA-Z0-9]/g, '_'),
      email: email,
      user_metadata: { full_name: email.split('@')[0] },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    };
    await SecureStore.setItemAsync(ACTIVE_USER_KEY, JSON.stringify(userObj));
    setUser(userObj);
  };

  const signInAsGuest = async () => {
    await setUserDirectly('guest@jejakbaca.app', 'guest-reader-001');
  };

  const signOut = async () => {
    await SecureStore.deleteItemAsync(ACTIVE_USER_KEY);
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut, signInAsGuest, setUserDirectly }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
