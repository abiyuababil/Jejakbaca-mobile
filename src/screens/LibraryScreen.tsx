import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Book } from '../types';
import { api } from '../lib/api';
import { colors, radius, spacing } from '../lib/theme';
import { BookCard } from '../components/BookCard';
import { UploadModal } from '../components/UploadModal';
import { EditBookModal } from '../components/EditBookModal';
import { ExternalSearchModal } from '../components/ExternalSearchModal';
import { ReviewModal } from '../components/ReviewModal';
import { useDialog } from '../components/AppDialog';
import { useAuth } from '../hooks/useAuth';
import { Ionicons } from '@expo/vector-icons';

interface LibraryScreenProps {
  refreshSignal?: number;
  onOpenBook: (book: Book) => void;
  onOpenStats: () => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  refreshSignal = 0,
  onOpenBook,
  onOpenStats,
}) => {
  const { signOut, user } = useAuth();
  const { showDialog, showActionSheet, showToast } = useDialog();
  const [books, setBooks] = useState<Book[]>([]);
  const [filteredBooks, setFilteredBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'reading' | 'completed' | 'favorite'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [uploadVisible, setUploadVisible] = useState(false);
  const [externalSearchVisible, setExternalSearchVisible] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [reviewingBook, setReviewingBook] = useState<Book | null>(null);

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
  }, [refreshSignal]);

  useEffect(() => {
    let result = [...books];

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

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (b) =>
          b.title.toLowerCase().includes(q) || (b.author && b.author.toLowerCase().includes(q))
      );
    }

    setFilteredBooks(result);
  }, [books, filter, searchQuery]);

  const handleToggleFavorite = async (book: Book) => {
    try {
      const next = !book.is_favorite;
      await api.toggleFavorite(book.id, next);
      setBooks(books.map((b) => (b.id === book.id ? { ...b, is_favorite: next } : b)));
      showToast(next ? 'Added to favorites' : 'Removed from favorites');
    } catch {
      showDialog({ title: 'Error', message: 'Failed to update favorite.', variant: 'error' });
    }
  };

  const confirmDeleteBook = (book: Book) => {
    showDialog({
      title: 'Delete Book',
      message: `Are you sure you want to delete "${book.title}"? Reading progress and notes will also be removed.`,
      variant: 'warning',
      actions: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteBook(book.id);
              setBooks((prev) => prev.filter((b) => b.id !== book.id));
              showToast('Book deleted');
            } catch {
              showDialog({ title: 'Error', message: 'Failed to delete book.', variant: 'error' });
            }
          },
        },
      ],
    });
  };

  const handleMorePress = (book: Book) => {
    showActionSheet({
      title: book.title,
      subtitle: book.author || 'Unknown Author',
      options: [
        {
          text: 'Edit Book Info',
          icon: 'create-outline',
          onPress: () => setEditingBook(book),
        },
        {
          text: 'Rate & Review',
          icon: 'star-outline',
          onPress: () => setReviewingBook(book),
        },
        {
          text: 'Delete Book',
          icon: 'trash-outline',
          style: 'destructive',
          onPress: () => confirmDeleteBook(book),
        },
      ],
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandIconBox}>
              <Ionicons name="book-outline" size={18} color="#18181b" />
            </View>
            <View>
              <Text style={styles.logoText}>
                Jejak<Text style={{ color: '#f4a261' }}>Baca</Text>
              </Text>
              <Text style={styles.welcomeText}>{user?.email?.split('@')[0] || 'Reader'}</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setExternalSearchVisible(true)}
              accessibilityLabel="Discover external books"
            >
              <Ionicons name="globe-outline" size={20} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={onOpenStats}
              accessibilityLabel="Reading statistics"
            >
              <Ionicons name="bar-chart-outline" size={20} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setUploadVisible(true)}
              accessibilityLabel="Add book"
            >
              <Ionicons name="add" size={24} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={signOut}
              accessibilityLabel="Sign out"
            >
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

        {/* Filter Tabs & View Toggle */}
        <View style={styles.filterRow}>
          <View style={styles.tabs}>
            {(['all', 'reading', 'completed', 'favorite'] as const).map((tab) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tab, filter === tab && styles.tabActive]}
                onPress={() => setFilter(tab)}
              >
                <Text style={[styles.tabText, filter === tab && styles.tabTextActive]}>
                  {tab === 'favorite' ? 'Favorites' : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={styles.viewToggleBtn}
            onPress={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
          >
            <Ionicons
              name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
              size={18}
              color={colors.textSecondary}
            />
          </TouchableOpacity>
        </View>

        {/* Book List / Grid */}
        <FlatList
          key={viewMode}
          data={filteredBooks}
          numColumns={viewMode === 'grid' ? 2 : 1}
          columnWrapperStyle={viewMode === 'grid' ? styles.gridRow : undefined}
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
                {searchQuery
                  ? 'Try another search term'
                  : 'Upload a PDF, add a physical book, or discover online books'}
              </Text>
              {!searchQuery && (
                <View style={styles.emptyActions}>
                  <TouchableOpacity
                    style={styles.emptyPrimaryBtn}
                    onPress={() => setUploadVisible(true)}
                  >
                    <Ionicons name="add" size={16} color={colors.primaryForeground} />
                    <Text style={styles.emptyPrimaryBtnText}>Add Book</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.emptySecondaryBtn}
                    onPress={() => setExternalSearchVisible(true)}
                  >
                    <Ionicons name="globe-outline" size={16} color={colors.text} />
                    <Text style={styles.emptySecondaryBtnText}>Discover Online</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <BookCard
              book={item}
              viewMode={viewMode}
              onPress={() => onOpenBook(item)}
              onFavoriteToggle={() => handleToggleFavorite(item)}
              onMorePress={() => handleMorePress(item)}
            />
          )}
        />

        {/* Floating Add Book Button (Bottom-Right) */}
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setUploadVisible(true)}
          activeOpacity={0.85}
          accessibilityLabel="Add new book"
        >
          <Ionicons name="add" size={28} color={colors.primaryForeground} />
        </TouchableOpacity>

        <UploadModal
          visible={uploadVisible}
          onClose={() => setUploadVisible(false)}
          onSuccess={fetchBooks}
        />

        <ExternalSearchModal
          visible={externalSearchVisible}
          onClose={() => setExternalSearchVisible(false)}
          onImported={fetchBooks}
        />

        <EditBookModal
          visible={!!editingBook}
          book={editingBook}
          onClose={() => setEditingBook(null)}
          onSuccess={(updated) => {
            setBooks((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
          }}
        />

        {reviewingBook && (
          <ReviewModal
            visible={!!reviewingBook}
            bookId={reviewingBook.id}
            bookTitle={reviewingBook.title}
            onClose={() => setReviewingBook(null)}
            onSuccess={() => setReviewingBook(null)}
          />
        )}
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
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  brandIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#f4a261',
    justifyContent: 'center',
    alignItems: 'center',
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
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    flex: 1,
  },
  tab: {
    paddingVertical: 6,
    paddingHorizontal: 11,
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
  viewToggleBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gridRow: {
    gap: spacing.md,
  },
  list: {
    paddingBottom: 96,
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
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
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.md,
  },
  emptyPrimaryBtnText: {
    color: colors.primaryForeground,
    fontSize: 12,
    fontWeight: '700',
  },
  emptySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.md,
  },
  emptySecondaryBtnText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
});
