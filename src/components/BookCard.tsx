import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Book } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { Ionicons } from '@expo/vector-icons';

interface BookCardProps {
  book: Book;
  onPress: () => void;
  onFavoriteToggle: () => void;
  onMorePress: () => void;
}

export const BookCard: React.FC<BookCardProps> = ({
  book,
  onPress,
  onFavoriteToggle,
  onMorePress,
}) => {
  const progress = book.reading_progress?.[0];
  const currentPage = progress?.current_page || 0;
  const totalPages = book.total_pages || 1;
  const percentage = Math.min(100, Math.round((currentPage / totalPages) * 100));
  const isCompleted = percentage >= 100 || progress?.status === 'completed';

  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.8} onPress={onPress}>
      <View style={styles.coverContainer}>
        {book.cover_url ? (
          <Image source={{ uri: book.cover_url }} style={styles.coverImage} resizeMode="cover" />
        ) : (
          <View style={styles.placeholderCover}>
            <View style={styles.bookSpineBar} />
            <Ionicons name="document-text" size={26} color={colors.primary} style={{ marginBottom: 6 }} />
            <Text style={styles.placeholderTitle} numberOfLines={2}>{book.title}</Text>
            {book.author ? (
              <Text style={styles.placeholderAuthor} numberOfLines={1}>{book.author}</Text>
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
            <Text style={styles.badgeNoPdfText}>MANUAL</Text>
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
            name={book.is_favorite ? "heart" : "heart-outline"} 
            size={18} 
            color={book.is_favorite ? colors.destructive : '#ffffff'} 
          />
        </TouchableOpacity>
      </View>

      <View style={styles.info}>
        <View style={styles.headerRow}>
          <Text style={styles.title} numberOfLines={1}>{book.title}</Text>
          <TouchableOpacity onPress={onMorePress} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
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
                  backgroundColor: isCompleted ? colors.success : colors.primary 
                }
              ]} 
            />
          </View>
          <View style={styles.progressTextRow}>
            <Text style={styles.progressPercent}>{percentage}%</Text>
            <Text style={styles.progressPages}>{currentPage}/{totalPages} p</Text>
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
  coverContainer: {
    height: 150,
    backgroundColor: colors.surfaceSubtle,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  placeholderCover: {
    width: '100%',
    height: '100%',
    backgroundColor: '#141416',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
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
    fontSize: 13,
    fontWeight: '700',
    color: '#f4f4f5',
    textAlign: 'center',
    lineHeight: 18,
  },
  placeholderAuthor: {
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  badgeCompleted: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: 'rgba(34, 197, 94, 0.9)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#ffffff',
  },
  badgeNoPdf: {
    position: 'absolute',
    bottom: spacing.sm,
    left: spacing.sm,
    backgroundColor: 'rgba(245, 158, 11, 0.9)',
    paddingHorizontal: spacing.sm,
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
    backgroundColor: 'rgba(0,0,0,0.45)',
    padding: 6,
    borderRadius: radius.full,
  },
  info: {
    padding: spacing.md,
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
  author: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  progressContainer: {
    marginTop: 4,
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
