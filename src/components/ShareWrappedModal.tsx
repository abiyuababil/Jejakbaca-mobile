import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Image,
  Share,
} from 'react-native';
import { ReadingStatsResponse } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { BottomSheet } from './BottomSheet';
import { Ionicons } from '@expo/vector-icons';

interface ShareWrappedModalProps {
  visible: boolean;
  data: ReadingStatsResponse['wrapped'] | null;
  onClose: () => void;
}

const SLIDES = ['overview', 'top-book', 'fun-facts', 'archetype'] as const;

const CARD_THEMES = [
  { id: 'emerald', bg: '#0b2217', border: '#1d4d35', accent: '#39E079' },
  { id: 'midnight', bg: '#0f172a', border: '#1e3a8a', accent: '#3b82f6' },
  { id: 'amber', bg: '#2b1608', border: '#78350f', accent: '#f59e0b' },
  { id: 'slate', bg: '#161b18', border: '#2f3d35', accent: '#f4faf6' },
];

export const ShareWrappedModal: React.FC<ShareWrappedModalProps> = ({
  visible,
  data,
  onClose,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [themeIdx, setThemeIdx] = useState(0);

  if (!data) return null;

  const theme = CARD_THEMES[themeIdx];
  const slide = SLIDES[slideIdx];

  const formatMinutes = (minutes: number) => {
    if (minutes < 60) return `${minutes}m`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  };

  const handleNativeShare = async () => {
    const lines = [
      `JejakBaca Wrapped — ${data.periodLabel}`,
      `Total Time: ${formatMinutes(data.stats.totalMinutes)}`,
      `Pages Read: ${data.stats.totalPages} pages (${data.funFacts.bookEquivalent} books equivalent)`,
      `Books Active: ${data.stats.totalBooks}`,
      `Streak: ${data.funFacts.currentStreak} days`,
      `Archetype: ${data.archetype}`,
      data.topBook ? `Top Book: ${data.topBook.title}` : '',
    ].filter(Boolean);

    try {
      await Share.share({
        message: lines.join('\n'),
        title: `JejakBaca Wrapped — ${data.periodLabel}`,
      });
    } catch {}
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      contentStyle={styles.sheet}
      header={
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Reading Wrapped</Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      }
    >

          {/* Progress Dots */}
          <View style={styles.dotsRow}>
            {SLIDES.map((s, idx) => (
              <TouchableOpacity
                key={s}
                style={[styles.dotBar, idx === slideIdx && { backgroundColor: theme.accent }]}
                onPress={() => setSlideIdx(idx)}
              />
            ))}
          </View>

          {/* Slide Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bg, borderColor: theme.border },
            ]}
          >
            <View style={styles.cardTop}>
              <Text style={[styles.brandTag, { color: theme.accent }]}>JEJAKBACA WRAPPED</Text>
              <Text style={styles.periodTag}>{data.periodLabel}</Text>
            </View>

            {slide === 'overview' && (
              <View style={styles.slideBody}>
                <Text style={styles.slideHeading}>Your Reading Summary</Text>
                <View style={styles.metricRow}>
                  <View style={styles.metricBox}>
                    <Text style={[styles.metricValue, { color: theme.accent }]}>
                      {formatMinutes(data.stats.totalMinutes)}
                    </Text>
                    <Text style={styles.metricLabel}>Time Read</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={[styles.metricValue, { color: theme.accent }]}>
                      {data.stats.totalPages}
                    </Text>
                    <Text style={styles.metricLabel}>Pages</Text>
                  </View>
                </View>
                <View style={styles.metricRow}>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricValue}>{data.stats.totalBooks}</Text>
                    <Text style={styles.metricLabel}>Books</Text>
                  </View>
                  <View style={styles.metricBox}>
                    <Text style={styles.metricValue}>{data.funFacts.currentStreak}d</Text>
                    <Text style={styles.metricLabel}>Streak</Text>
                  </View>
                </View>
              </View>
            )}

            {slide === 'top-book' && (
              <View style={styles.slideBody}>
                <Text style={styles.slideHeading}>Top Book</Text>
                {data.topBook ? (
                  <View style={styles.topBookBox}>
                    {data.topBook.coverUrl ? (
                      <Image
                        source={{ uri: data.topBook.coverUrl }}
                        style={styles.topBookCover}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.topBookPlaceholder}>
                        <Ionicons name="book" size={32} color={theme.accent} />
                      </View>
                    )}
                    <Text style={styles.topBookTitle} numberOfLines={2}>
                      {data.topBook.title}
                    </Text>
                    <Text style={styles.topBookAuthor}>{data.topBook.author}</Text>
                    <Text style={[styles.topBookMeta, { color: theme.accent }]}>
                      {formatMinutes(data.topBook.minutes)} • {data.topBook.pages} pages
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.emptySlideText}>
                    Read a book during this period to highlight your top read.
                  </Text>
                )}
              </View>
            )}

            {slide === 'fun-facts' && (
              <View style={styles.slideBody}>
                <Text style={styles.slideHeading}>Reading Pace & Milestone</Text>
                <View style={styles.factRow}>
                  <Text style={styles.factLabel}>Speed Animal</Text>
                  <Text style={[styles.factValue, { color: theme.accent }]}>
                    {data.funFacts.readingAnimal} ({data.funFacts.pagesPerHour} p/hr)
                  </Text>
                </View>
                <View style={styles.factRow}>
                  <Text style={styles.factLabel}>Book Equivalent</Text>
                  <Text style={styles.factValue}>{data.funFacts.bookEquivalent} novels</Text>
                </View>
                <View style={styles.factRow}>
                  <Text style={styles.factLabel}>Milestone</Text>
                  <Text style={styles.factValue}>{data.funFacts.milestone}</Text>
                </View>
              </View>
            )}

            {slide === 'archetype' && (
              <View style={styles.slideBody}>
                <Text style={styles.slideHeading}>Your Reader Archetype</Text>
                <Ionicons
                  name="sparkles"
                  size={44}
                  color={theme.accent}
                  style={{ marginVertical: spacing.md }}
                />
                <Text style={[styles.archetypeName, { color: theme.accent }]}>
                  {data.archetype}
                </Text>
                <Text style={styles.archetypeSub}>
                  Based on when and how consistently you read during {data.periodLabel}.
                </Text>
              </View>
            )}
          </View>

          {/* Slide Navigation */}
          <View style={styles.navRow}>
            <TouchableOpacity
              style={[styles.navBtn, slideIdx === 0 && { opacity: 0.35 }]}
              disabled={slideIdx === 0}
              onPress={() => setSlideIdx((i) => Math.max(0, i - 1))}
            >
              <Ionicons name="chevron-back" size={18} color={colors.text} />
              <Text style={styles.navBtnText}>Prev</Text>
            </TouchableOpacity>

            <View style={styles.themeRow}>
              {CARD_THEMES.map((t, idx) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setThemeIdx(idx)}
                  style={[
                    styles.themeDot,
                    { backgroundColor: t.accent },
                    idx === themeIdx && styles.themeDotActive,
                  ]}
                />
              ))}
            </View>

            <TouchableOpacity
              style={[styles.navBtn, slideIdx === SLIDES.length - 1 && { opacity: 0.35 }]}
              disabled={slideIdx === SLIDES.length - 1}
              onPress={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
            >
              <Text style={styles.navBtnText}>Next</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.shareBtn} onPress={handleNativeShare}>
            <Ionicons name="share-social-outline" size={18} color={colors.primaryForeground} />
            <Text style={styles.shareBtnText}>Share Reading Wrapped</Text>
          </TouchableOpacity>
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
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.md,
  },
  dotBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.xl,
    minHeight: 300,
    justifyContent: 'space-between',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  periodTag: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  slideBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    width: '100%',
  },
  slideHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  metricRow: {
    flexDirection: 'row',
    gap: spacing.md,
    width: '100%',
    marginBottom: spacing.sm,
  },
  metricBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#ffffff',
  },
  metricLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  topBookBox: {
    alignItems: 'center',
    gap: 6,
  },
  topBookCover: {
    width: 84,
    height: 122,
    borderRadius: radius.md,
    marginBottom: 4,
  },
  topBookPlaceholder: {
    width: 84,
    height: 122,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  topBookTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
  },
  topBookAuthor: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  topBookMeta: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  emptySlideText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  factRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  factLabel: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  factValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  archetypeName: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  archetypeSub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  themeDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    opacity: 0.65,
  },
  themeDotActive: {
    opacity: 1,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  shareBtnText: {
    color: colors.primaryForeground,
    fontWeight: '700',
    fontSize: 14,
  },
});
