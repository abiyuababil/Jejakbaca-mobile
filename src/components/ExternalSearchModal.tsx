import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Image,
} from 'react-native';
import { ExternalBookResult } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { api } from '../lib/api';
import { useDialog } from './AppDialog';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface ExternalSearchModalProps {
  visible: boolean;
  onClose: () => void;
  onImported: () => void;
}

export const ExternalSearchModal: React.FC<ExternalSearchModalProps> = ({
  visible,
  onClose,
  onImported,
}) => {
  const { showDialog, showToast } = useDialog();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ExternalBookResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async () => {
    const q = query.trim();
    if (!q) return;

    setSearching(true);
    setHasSearched(true);
    try {
      const data = await api.searchExternalBooks(q);
      setResults(data);
    } catch (err: any) {
      showDialog({
        title: 'Search Error',
        message: err?.message || 'Failed to search external libraries.',
        variant: 'error',
      });
    } finally {
      setSearching(false);
    }
  };

  const handleImport = async (item: ExternalBookResult, forceMetadataOnly = false) => {
    setImportingId(item.id);
    try {
      const res = await api.importExternalBook({
        iaId: item.iaId,
        title: item.title,
        author: item.author,
        coverUrl: item.coverUrl,
        forceMetadataOnly,
      });

      if (res.restricted) {
        showDialog({
          title: 'Restricted PDF',
          message:
            res.message ||
            'No direct PDF is available. Add this book for manual progress tracking?',
          variant: 'warning',
          actions: [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Add as Manual Book',
              onPress: () => handleImport(item, true),
            },
          ],
        });
        return;
      }

      if (res.book) {
        showToast(
          `Imported "${item.title}"${res.book.pdf_url ? ' with PDF' : ' (manual tracking)'}`
        );
        onImported();
        onClose();
      }
    } catch (err: any) {
      showDialog({
        title: 'Import Failed',
        message: err?.message || 'Could not import book.',
        variant: 'error',
      });
    } finally {
      setImportingId(null);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheet}
      header={
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Discover & Import Books</Text>
            <Text style={styles.subtitle}>Open Library & Internet Archive</Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >

          <View style={styles.searchRow}>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search title, author, or topic..."
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={handleSearch}
                returnKeyType="search"
              />
            </View>
            <TouchableOpacity
              style={styles.searchBtn}
              onPress={handleSearch}
              disabled={searching || !query.trim()}
            >
              {searching ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={styles.searchBtnText}>Search</Text>
              )}
            </TouchableOpacity>
          </View>

          {searching ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.helperText}>Searching Open Library & Internet Archive...</Text>
            </View>
          ) : (
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Ionicons name="globe-outline" size={40} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>
                    {hasSearched ? 'No matching books found' : 'Search public domain & archive books'}
                  </Text>
                  <Text style={styles.helperText}>
                    {hasSearched
                      ? 'Try a different title or author keyword.'
                      : 'Import PDFs directly or add books for manual tracking.'}
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const isImporting = importingId === item.id;
                return (
                  <View style={styles.resultCard}>
                    <Image source={{ uri: item.coverUrl }} style={styles.cover} resizeMode="cover" />
                    <View style={styles.info}>
                      <Text style={styles.bookTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.bookAuthor} numberOfLines={1}>
                        {item.author}
                        {item.year ? ` • ${item.year}` : ''}
                      </Text>
                      <View style={styles.metaRow}>
                        <View style={styles.sourceBadge}>
                          <Text style={styles.sourceText}>{item.source}</Text>
                        </View>
                        <TouchableOpacity
                          style={[styles.importBtn, isImporting && { opacity: 0.7 }]}
                          onPress={() => handleImport(item)}
                          disabled={importingId !== null}
                        >
                          {isImporting ? (
                            <ActivityIndicator size="small" color={colors.primaryForeground} />
                          ) : (
                            <>
                              <Ionicons name="download-outline" size={14} color={colors.primaryForeground} />
                              <Text style={styles.importBtnText}>Import</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              }}
            />
          )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    height: '86%',
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  searchRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 42,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    height: 42,
  },
  searchBtnText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 13,
  },
  list: {
    paddingBottom: spacing.xxl,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 52,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  helperText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  resultCard: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  cover: {
    width: 60,
    height: 88,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  info: {
    flex: 1,
    justifyContent: 'space-between',
  },
  bookTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  bookAuthor: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  sourceBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sourceText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  importBtnText: {
    color: colors.primaryForeground,
    fontSize: 11,
    fontWeight: '700',
  },
});
