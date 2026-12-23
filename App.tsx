import React, { useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import { DialogProvider } from './src/components/AppDialog';
import { AuthScreen } from './src/screens/AuthScreen';
import { LibraryScreen } from './src/screens/LibraryScreen';
import { ReaderScreen } from './src/screens/ReaderScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { Book } from './src/types';
import { colors } from './src/lib/theme';

const MainNavigation = () => {
  const { user, loading } = useAuth();
  const [cachedBook, setCachedBook] = useState<Book | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [libraryRefreshKey, setLibraryRefreshKey] = useState(0);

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

  const handleOpenBook = (book: Book) => {
    // If opening the exact same book, keep the mounted ReaderScreen instance warm (0ms instant!)
    if (cachedBook && cachedBook.id === book.id) {
      setReaderOpen(true);
      return;
    }
    setCachedBook(book);
    setReaderOpen(true);
  };

  const handleCloseReader = () => {
    setReaderOpen(false);
    setLibraryRefreshKey((k) => k + 1);
  };

  return (
    <View style={styles.root}>
      {/* Home / Stats layer */}
      <View style={[styles.layer, readerOpen && styles.hiddenLayer]}>
        {showStats ? (
          <StatsScreen onBack={() => setShowStats(false)} />
        ) : (
          <LibraryScreen
            refreshSignal={libraryRefreshKey}
            onOpenBook={handleOpenBook}
            onOpenStats={() => setShowStats(true)}
          />
        )}
      </View>

      {/* Keep last opened ReaderScreen mounted in memory for 0ms instant re-open */}
      {cachedBook && (
        <View
          style={[styles.layer, !readerOpen && styles.hiddenLayer]}
          pointerEvents={readerOpen ? 'auto' : 'none'}
        >
          <ReaderScreen
            key={cachedBook.id}
            book={cachedBook}
            isActive={readerOpen}
            onBack={handleCloseReader}
          />
        </View>
      )}
    </View>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <DialogProvider>
          <StatusBar style="light" />
          <MainNavigation />
        </DialogProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  hiddenLayer: {
    opacity: 0,
    zIndex: -1,
  },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
