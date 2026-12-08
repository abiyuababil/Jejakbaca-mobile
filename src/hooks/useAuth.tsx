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
}

const GUEST_USER_KEY = 'jejakbaca_guest_mode';

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
  signInAsGuest: () => {},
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

      // 2. Otherwise check explicit offline guest mode
      const isGuest = await SecureStore.getItemAsync(GUEST_USER_KEY);
      if (isGuest === 'true') {
        setUser({
          id: 'guest-reader-001',
          email: 'guest@jejakbaca.app',
          user_metadata: { full_name: 'Guest Reader' },
          aud: 'offline',
          created_at: new Date().toISOString(),
        } as any);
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

  const signInAsGuest = async () => {
    await SecureStore.setItemAsync(GUEST_USER_KEY, 'true');
    setUser({
      id: 'guest-reader-001',
      email: 'guest@jejakbaca.app',
      user_metadata: { full_name: 'Guest Reader' },
      aud: 'offline',
      created_at: new Date().toISOString(),
    } as any);
  };

  const signOut = async () => {
    await SecureStore.deleteItemAsync(GUEST_USER_KEY);
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut, signInAsGuest }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
