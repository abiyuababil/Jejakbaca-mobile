import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { colors, radius, spacing } from '../lib/theme';
import { useAuth } from '../hooks/useAuth';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';

const CREDENTIALS_KEY = 'jejakbaca_user_credentials';

export const AuthScreen = () => {
  const { signInAsGuest, setUserDirectly } = useAuth();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const getSavedCredentials = async (): Promise<Record<string, string>> => {
    try {
      const raw = await SecureStore.getItemAsync(CREDENTIALS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  const saveCredential = async (em: string, pw: string) => {
    try {
      const creds = await getSavedCredentials();
      creds[em.toLowerCase()] = pw;
      await SecureStore.setItemAsync(CREDENTIALS_KEY, JSON.stringify(creds));
    } catch (e) {
      console.warn(e);
    }
  };

  const handleAuth = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      Alert.alert('Error', 'Please enter both email and password');
      return;
    }

    if (cleanPassword.length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters');
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        // Attempt Supabase sign up
        let supabaseUserId: string | undefined;
        try {
          const { data } = await supabase.auth.signUp({ 
            email: cleanEmail, 
            password: cleanPassword 
          });
          supabaseUserId = data?.user?.id;
        } catch {
          // If remote fails, fallback gracefully
        }

        // Save credential locally
        await saveCredential(cleanEmail, cleanPassword);

        // Auto-login immediately without requiring email verification!
        await setUserDirectly(cleanEmail, supabaseUserId);
      } else {
        // Attempt Sign In
        let signedIn = false;

        // 1. Try Supabase
        try {
          const { data, error } = await supabase.auth.signInWithPassword({ 
            email: cleanEmail, 
            password: cleanPassword 
          });
          if (!error && data?.user) {
            signedIn = true;
            await setUserDirectly(cleanEmail, data.user.id);
          }
        } catch {
          // Supabase unconfirmed or failed
        }

        // 2. If Supabase blocked due to unconfirmed email, check local credentials
        if (!signedIn) {
          const creds = await getSavedCredentials();
          const savedPw = creds[cleanEmail];

          if (savedPw) {
            if (savedPw === cleanPassword) {
              await setUserDirectly(cleanEmail);
              signedIn = true;
            } else {
              throw new Error('Incorrect password for ' + cleanEmail);
            }
          } else {
            // First time sign-in on this device with this email: auto-register & login
            await saveCredential(cleanEmail, cleanPassword);
            await setUserDirectly(cleanEmail);
            signedIn = true;
          }
        }
      }
    } catch (err: any) {
      Alert.alert('Login Failed', err.message || 'Please check your email and password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined} 
      style={styles.container}
    >
      <View style={styles.card}>
        <View style={styles.logoRow}>
          <View style={styles.iconContainer}>
            <Ionicons name="book" size={28} color={colors.primary} />
          </View>
          <Text style={styles.title}>Jejak<Text style={{ color: colors.primary }}>Baca</Text></Text>
        </View>

        <Text style={styles.subtitle}>
          {isSignUp ? 'Create your reading profile' : 'Sign in to continue your reading journey'}
        </Text>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="youremail@gmail.com"
            placeholderTextColor={colors.textMuted}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="••••••••"
            placeholderTextColor={colors.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
        </View>

        <TouchableOpacity 
          style={styles.button} 
          onPress={handleAuth} 
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={colors.primaryForeground} />
          ) : (
            <Text style={styles.buttonText}>{isSignUp ? 'Sign Up (Instant)' : 'Sign In'}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.switchButton} 
          onPress={() => setIsSignUp(!isSignUp)}
        >
          <Text style={styles.switchText}>
            {isSignUp ? 'Already have an account? Sign In' : "Don't have an account? Sign Up"}
          </Text>
        </TouchableOpacity>

        <View style={styles.dividerRow}>
          <View style={styles.divider} />
          <Text style={styles.dividerText}>OR</Text>
          <View style={styles.divider} />
        </View>

        {/* Guest / Demo Mode Button */}
        <TouchableOpacity 
          style={styles.guestButton} 
          onPress={signInAsGuest}
        >
          <Ionicons name="person-outline" size={16} color={colors.text} style={{ marginRight: 6 }} />
          <Text style={styles.guestButtonText}>Continue as Guest (Demo Mode)</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    padding: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  inputGroup: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 14,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  buttonText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 15,
  },
  switchButton: {
    marginTop: spacing.md,
    alignItems: 'center',
  },
  switchText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '500',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.lg,
  },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    marginHorizontal: spacing.sm,
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  guestButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
  },
  guestButtonText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
});
