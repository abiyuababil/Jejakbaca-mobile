import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Book } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { Ionicons } from '@expo/vector-icons';

interface BookCardProps {
  book: Book;
  viewMode?: 'list' | 'grid';
  onPress: () => void;
  onFavoriteToggle: () => void;
  onMorePress: () => void;
}

export const BookCard: React.FC<BookCardProps> = ({
  book,
  viewMode = 'list',
  onPress,
  onFavoriteToggle,
  onMorePress,
}) => {
  const progress = book.reading_progress?.[0];
  const currentPage = progress?.current_page || 0;
  const totalPages = book.total_pages || 1;
  const percentage = Math.min(100, Math.round((currentPage / totalPages) * 100));
  const isCompleted = percentage >= 100 || progress?.status === 'completed';
  const isGrid = viewMode === 'grid';

  return (
    <TouchableOpacity
      style={[styles.card, isGrid && styles.cardGrid]}
      activeOpacity={0.8}
      onPress={onPress}
      onLongPress={onMorePress}
      delayLongPress={320}
    >
      <View style={[styles.coverContainer, isGrid && styles.coverContainerGrid]}>
        {book.cover_url ? (
          <Image source={{ uri: book.cover_url }} style={styles.coverImage} resizeMode="cover" />
        ) : (
          <View style={styles.placeholderCover}>
            <View style={styles.bookSpineBar} />
            <Ionicons
              name={book.pdf_url ? 'document-text' : 'book'}
              size={isGrid ? 22 : 26}
              color={colors.primary}
              style={{ marginBottom: 6 }}
            />
            <Text style={styles.placeholderTitle} numberOfLines={2}>
              {book.title}
            </Text>
            {book.author ? (
              <Text style={styles.placeholderAuthor} numberOfLines={1}>
                {book.author}
              </Text>
            ) : null}
          </View>
        )}

        {isCompleted && (
          <View style={styles.badgeCompleted}>
            <Text style={styles.badgeText}>COMPLETED</Text>
          </View>
        )}

        {!book.pdf_url && (
          <View style={styles.badgeNoPdf}>
            <Text style={styles.badgeNoPdfText}>PHYSICAL</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.favButton}
          onPress={(e) => {
            e.stopPropagation?.();
            onFavoriteToggle();
          }}
        >
          <Ionicons
            name={book.is_favorite ? 'heart' : 'heart-outline'}
            size={16}
            color={book.is_favorite ? colors.destructive : '#ffffff'}
          />
        </TouchableOpacity>
      </View>

      <View style={[styles.info, isGrid && styles.infoGrid]}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, isGrid && styles.titleGrid]} numberOfLines={1}>
            {book.title}
          </Text>
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation?.();
              onMorePress();
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="ellipsis-vertical" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <Text style={styles.author} numberOfLines={1}>
          {book.author || 'Unknown Author'}
        </Text>

        <View style={styles.progressContainer}>
          <View style={styles.progressBarBg}>
            <View
              style={[
                styles.progressBarFill,
                {
                  width: `${percentage}%`,
                  backgroundColor: isCompleted ? colors.success : colors.primary,
                },
              ]}
            />
          </View>
          <View style={styles.progressTextRow}>
            <Text style={[styles.progressPercent, isCompleted && { color: colors.success }]}>
              {percentage}%
            </Text>
            <Text style={styles.progressPages}>
              {currentPage}/{totalPages} p
            </Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  cardGrid: {
    flex: 1,
    marginBottom: spacing.md,
  },
  coverContainer: {
    height: 150,
    backgroundColor: colors.surfaceSubtle,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  coverContainerGrid: {
    height: 168,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  placeholderCover: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  bookSpineBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
    backgroundColor: colors.primary,
  },
  placeholderTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f4f4f5',
    textAlign: 'center',
    lineHeight: 17,
  },
  placeholderAuthor: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  badgeCompleted: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.primary,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.primaryForeground,
  },
  badgeNoPdf: {
    position: 'absolute',
    bottom: spacing.sm,
    left: spacing.sm,
    backgroundColor: 'rgba(245, 158, 11, 0.92)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  badgeNoPdfText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#000000',
  },
  favButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.48)',
    padding: 6,
    borderRadius: radius.full,
  },
  info: {
    padding: spacing.md,
  },
  infoGrid: {
    padding: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
    marginRight: spacing.xs,
  },
  titleGrid: {
    fontSize: 13,
  },
  author: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  progressContainer: {
    marginTop: 2,
  },
  progressBarBg: {
    height: 5,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  progressPercent: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  progressPages: {
    fontSize: 10,
    color: colors.textMuted,
  },
});
