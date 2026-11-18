import React, { useState } from 'react';
import { View, ActivityIndicator, StyleSheet, StatusBar } from 'react-native';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import { AuthScreen } from './src/screens/AuthScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { ReaderScreen } from './src/screens/ReaderScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { Book } from './src/types';
import { colors } from './src/lib/theme';

const MainNavigation = () => {
  const { user, loading } = useAuth();
  const [activeBook, setActiveBook] = useState<Book | null>(null);
  const [showStats, setShowStats] = useState(false);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (activeBook) {
    return <ReaderScreen book={activeBook} onBack={() => setActiveBook(null)} />;
  }

  if (showStats) {
    return <StatsScreen onBack={() => setShowStats(false)} />;
  }

  return (
    <LibraryScreen
      onOpenBook={(book) => setActiveBook(book)}
      onOpenStats={() => setShowStats(true)}
    />
  );
};

export default function App() {
  return (
    <AuthProvider>
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />
      <MainNavigation />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
