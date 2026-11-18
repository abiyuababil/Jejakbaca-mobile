import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Book } from '../types';
import { api } from '../lib/api';
import { colors, radius, spacing } from '../lib/theme';
import { BookCard } from '../components/BookCard';
import { UploadModal } from '../components/UploadModal';
import { useAuth } from '../hooks/useAuth';
import { Ionicons } from '@expo/vector-icons';

interface LibraryScreenProps {
  onOpenBook: (book: Book) => void;
  onOpenStats: () => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ onOpenBook, onOpenStats }) => {
  const { signOut, user } = useAuth();
  const [books, setBooks] = useState<Book[]>([]);
  const [filteredBooks, setFilteredBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'reading' | 'completed' | 'favorite'>('all');
  const [uploadVisible, setUploadVisible] = useState(false);

  const fetchBooks = async () => {
    setLoading(true);
    try {
      const data = await api.getBooks();
      setBooks(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBooks();
  }, []);

  useEffect(() => {
    let result = [...books];

    // Filter by tab
    if (filter === 'reading') {
      result = result.filter((b) => {
        const prog = b.reading_progress?.[0];
        return prog && prog.status === 'reading' && prog.current_page > 0;
      });
    } else if (filter === 'completed') {
      result = result.filter((b) => {
        const prog = b.reading_progress?.[0];
        return prog && prog.status === 'completed';
      });
    } else if (filter === 'favorite') {
      result = result.filter((b) => b.is_favorite);
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((b) => 
        b.title.toLowerCase().includes(q) || (b.author && b.author.toLowerCase().includes(q))
      );
    }

    setFilteredBooks(result);
  }, [books, filter, searchQuery]);

  const handleToggleFavorite = async (book: Book) => {
    try {
      await api.toggleFavorite(book.id, !book.is_favorite);
      setBooks(books.map((b) => (b.id === book.id ? { ...b, is_favorite: !b.is_favorite } : b)));
    } catch (err) {
      Alert.alert('Error', 'Failed to toggle favorite');
    }
  };

  const handleMorePress = (book: Book) => {
    Alert.alert(
      book.title,
      'Choose an action',
      [
        {
          text: 'Delete Book',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteBook(book.id);
              setBooks(books.filter((b) => b.id !== book.id));
            } catch (err) {
              Alert.alert('Error', 'Failed to delete book');
            }
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.logoText}>Jejak<Text style={{ color: colors.primary }}>Baca</Text></Text>
            <Text style={styles.welcomeText}>{user?.email?.split('@')[0] || 'Reader'}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.iconBtn} onPress={onOpenStats}>
              <Ionicons name="bar-chart-outline" size={20} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={() => setUploadVisible(true)}>
              <Ionicons name="add" size={24} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={signOut}>
              <Ionicons name="log-out-outline" size={20} color={colors.destructive} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Search Input */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={16} color={colors.textMuted} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search titles or authors..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabs}>
          {(['all', 'reading', 'completed', 'favorite'] as const).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, filter === tab && styles.tabActive]}
              onPress={() => setFilter(tab)}
            >
              <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Book List */}
        <FlatList
          data={filteredBooks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={fetchBooks} tintColor={colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="library-outline" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No books found</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery ? 'Try another search term' : 'Add your first book to get started'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <BookCard
              book={item}
              onPress={() => onOpenBook(item)}
              onFavoriteToggle={() => handleToggleFavorite(item)}
              onMorePress={() => handleMorePress(item)}
            />
          )}
        />

        <UploadModal
          visible={uploadVisible}
          onClose={() => setUploadVisible(false)}
          onSuccess={fetchBooks}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    paddingHorizontal: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  logoText: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.text,
  },
  welcomeText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  headerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 42,
    marginVertical: spacing.sm,
  },
  searchIcon: {
    marginRight: spacing.sm,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
  },
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tab: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tabText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.primaryForeground,
  },
  list: {
    paddingBottom: spacing.xxl,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: spacing.xs,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginTop: spacing.sm,
  },
  emptySubtitle: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
