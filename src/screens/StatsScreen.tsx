import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { ReadingStatsResponse } from '../types';
import { colors, radius, spacing } from '../lib/theme';
import { ShareWrappedModal } from '../components/ShareWrappedModal';
import { Ionicons } from '@expo/vector-icons';

interface StatsScreenProps {
  onBack: () => void;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const StatsScreen: React.FC<StatsScreenProps> = ({ onBack }) => {
  const now = new Date();
  const [period, setPeriod] = useState<'7days' | 'monthly'>('7days');
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [stats, setStats] = useState<ReadingStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);

  const availableYears = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear()];

  const loadStats = async (isPullRefresh = false) => {
    if (isPullRefresh) setRefreshing(true);
    else setLoading(true);

    const today = new Date();
    let startDate: Date;
    let endDate: Date;

    if (period === '7days') {
      endDate = today;
      startDate = new Date(today);
      startDate.setDate(startDate.getDate() - 6);
    } else {
      startDate = new Date(selectedYear, selectedMonth, 1);
      endDate = new Date(selectedYear, selectedMonth + 1, 0);
      if (selectedYear === today.getFullYear() && selectedMonth === today.getMonth()) {
        endDate = today;
      }
    }

    const days = Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000) + 1;

    try {
      const res = await api.getStats({ days, startDate, endDate });
      setStats(res);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadStats(false);
  }, [period, selectedYear, selectedMonth]);

  const formatMinutes = (minutes: number) => {
    if (minutes < 60) return `${minutes}m`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  };

  const formatDayLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (period === '7days') {
      return d.toLocaleDateString('en-US', { weekday: 'short' });
    }
    return String(d.getDate());
  };

  const maxMinutes = Math.max(...(stats?.daily.map((d) => d.minutes) || [1]), 1);
  const hasData = (stats?.totals.minutes || 0) > 0 || (stats?.totals.sessions || 0) > 0;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Reading Statistics</Text>
          {hasData ? (
            <TouchableOpacity style={styles.shareHeaderBtn} onPress={() => setShareVisible(true)}>
              <Ionicons name="share-outline" size={16} color={colors.primary} />
              <Text style={styles.shareHeaderText}>Wrapped</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 64 }} />
          )}
        </View>

        {/* Period Toggle */}
        <View style={styles.periodRow}>
          <TouchableOpacity
            style={[styles.periodBtn, period === '7days' && styles.periodBtnActive]}
            onPress={() => setPeriod('7days')}
          >
            <Text style={[styles.periodText, period === '7days' && styles.periodTextActive]}>
              Last 7 Days
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.periodBtn, period === 'monthly' && styles.periodBtnActive]}
            onPress={() => setPeriod('monthly')}
          >
            <Text style={[styles.periodText, period === 'monthly' && styles.periodTextActive]}>
              Monthly
            </Text>
          </TouchableOpacity>
        </View>

        {/* Month & Year Selectors */}
        {period === 'monthly' && (
          <View style={styles.monthPickerBlock}>
            <View style={styles.yearRow}>
              {availableYears.map((yr) => (
                <TouchableOpacity
                  key={yr}
                  style={[styles.yearPill, selectedYear === yr && styles.yearPillActive]}
                  onPress={() => setSelectedYear(yr)}
                >
                  <Text style={[styles.yearText, selectedYear === yr && styles.yearTextActive]}>
                    {yr}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.monthScroll}>
              {MONTHS.map((m, idx) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.monthPill, selectedMonth === idx && styles.monthPillActive]}
                  onPress={() => setSelectedMonth(idx)}
                >
                  <Text
                    style={[styles.monthText, selectedMonth === idx && styles.monthTextActive]}
                  >
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {loading ? (
          <ActivityIndicator style={{ marginTop: 48 }} color={colors.primary} />
        ) : stats ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadStats(true)}
                tintColor={colors.primary}
              />
            }
          >
            {/* Summary Cards */}
            <View style={styles.grid}>
              <View style={styles.statCard}>
                <Ionicons name="time-outline" size={20} color={colors.primary} />
                <Text style={styles.statNumber}>{formatMinutes(stats.totals.minutes)}</Text>
                <Text style={styles.statLabel}>Total Time</Text>
              </View>

              <View style={styles.statCard}>
                <Ionicons name="book-outline" size={20} color={colors.success} />
                <Text style={styles.statNumber}>{stats.totals.pages}</Text>
                <Text style={styles.statLabel}>Pages Read</Text>
              </View>

              <View style={styles.statCard}>
                <Ionicons name="flame-outline" size={20} color={colors.warning} />
                <Text style={styles.statNumber}>{stats.wrapped.funFacts.currentStreak}d</Text>
                <Text style={styles.statLabel}>Current Streak</Text>
              </View>

              <View style={styles.statCard}>
                <Ionicons name="calendar-outline" size={20} color={colors.accent} />
                <Text style={styles.statNumber}>
                  {formatMinutes(stats.totals.averageMinutesPerDay)}
                </Text>
                <Text style={styles.statLabel}>Avg / Day</Text>
              </View>
            </View>

            {/* Daily Activity Chart */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Daily Reading Activity</Text>
                <Text style={styles.sectionSub}>{stats.totals.sessions} sessions</Text>
              </View>

              {period === '7days' ? (
                <View style={styles.chartRowFull}>
                  {stats.daily.map((day) => {
                    const heightPct =
                      day.minutes > 0 ? Math.max(10, (day.minutes / maxMinutes) * 100) : 4;
                    return (
                      <View key={day.date} style={styles.barColFull}>
                        <Text style={styles.barValue}>
                          {day.minutes > 0 ? `${day.minutes}m` : ''}
                        </Text>
                        <View style={styles.barTrack}>
                          <View
                            style={[
                              styles.barFill,
                              {
                                height: `${heightPct}%`,
                                backgroundColor:
                                  day.minutes > 0 ? colors.primary : colors.surfaceSubtle,
                              },
                            ]}
                          />
                        </View>
                        <Text style={styles.barLabel}>{formatDayLabel(day.date)}</Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.chartRow}>
                    {stats.daily.map((day) => {
                      const heightPct =
                        day.minutes > 0 ? Math.max(10, (day.minutes / maxMinutes) * 100) : 4;
                      return (
                        <View key={day.date} style={styles.barCol}>
                          <Text style={styles.barValue}>
                            {day.minutes > 0 ? `${day.minutes}m` : ''}
                          </Text>
                          <View style={styles.barTrack}>
                            <View
                              style={[
                                styles.barFill,
                                {
                                  height: `${heightPct}%`,
                                  backgroundColor:
                                    day.minutes > 0 ? colors.primary : colors.surfaceSubtle,
                                },
                              ]}
                            />
                          </View>
                          <Text style={styles.barLabel}>{formatDayLabel(day.date)}</Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              )}
            </View>

            {/* Empty State or Reader Insights */}
            {!hasData ? (
              <View style={styles.emptyCard}>
                <Ionicons name="bar-chart-outline" size={34} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No reading sessions in this period</Text>
                <Text style={styles.emptySub}>
                  Open a book and read for at least 5 seconds to start tracking your stats.
                </Text>
              </View>
            ) : (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Reader Insights</Text>
                <View style={styles.insightRow}>
                  <Text style={styles.insightLabel}>Archetype</Text>
                  <Text style={styles.insightValue}>{stats.wrapped.archetype}</Text>
                </View>
                <View style={styles.insightRow}>
                  <Text style={styles.insightLabel}>Reading Speed</Text>
                  <Text style={styles.insightValue}>
                    {stats.wrapped.funFacts.readingAnimal} ({stats.wrapped.funFacts.pagesPerHour} p/hr)
                  </Text>
                </View>
                <View style={styles.insightRow}>
                  <Text style={styles.insightLabel}>Book Equivalent</Text>
                  <Text style={styles.insightValue}>
                    {stats.wrapped.funFacts.bookEquivalent} novels
                  </Text>
                </View>
                <View style={[styles.insightRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.insightLabel}>Milestone</Text>
                  <Text style={styles.insightValue}>{stats.wrapped.funFacts.milestone}</Text>
                </View>
              </View>
            )}

            {/* Recent Book Activity */}
            {stats.wrapped.recentActivity.length > 0 && (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>Books Read in Period</Text>
                {stats.wrapped.recentActivity.map((item) => (
                  <View key={item.id} style={styles.bookRow}>
                    {item.coverUrl ? (
                      <Image source={{ uri: item.coverUrl }} style={styles.bookThumb} />
                    ) : (
                      <View style={styles.bookThumbPlaceholder}>
                        <Ionicons name="book-outline" size={16} color={colors.textMuted} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bookRowTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.bookRowAuthor} numberOfLines={1}>
                        {item.author}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.bookRowMinutes}>{formatMinutes(item.minutes)}</Text>
                      <Text style={styles.bookRowPages}>{item.pages} p</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        ) : null}

        <ShareWrappedModal
          visible={shareVisible}
          data={stats?.wrapped || null}
          onClose={() => setShareVisible(false)}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  backBtn: {
    padding: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  shareHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.primaryMuted,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  shareHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  periodRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: 3,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  periodBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  periodBtnActive: {
    backgroundColor: colors.primary,
  },
  periodText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  periodTextActive: {
    color: colors.primaryForeground,
  },
  monthPickerBlock: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  yearRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  yearPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  yearPillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryMuted,
  },
  yearText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  yearTextActive: {
    color: colors.primary,
  },
  monthScroll: {
    marginTop: 4,
  },
  monthPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
  },
  monthPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  monthText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  monthTextActive: {
    color: colors.primaryForeground,
  },
  scrollContent: {
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statCard: {
    width: '48.5%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statNumber: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.text,
    marginTop: 4,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  sectionSub: {
    fontSize: 11,
    color: colors.textMuted,
  },
  chartRowFull: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 130,
    paddingTop: 14,
  },
  barColFull: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    height: 130,
    paddingTop: 14,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: spacing.xs,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginTop: spacing.xs,
  },
  emptySub: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  barCol: {
    width: 24,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  barValue: {
    fontSize: 9,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  barTrack: {
    width: 14,
    height: 82,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 5,
  },
  insightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  insightLabel: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  insightValue: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  bookThumb: {
    width: 34,
    height: 48,
    borderRadius: radius.sm,
  },
  bookThumbPlaceholder: {
    width: 34,
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookRowTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  bookRowAuthor: {
    fontSize: 11,
    color: colors.textMuted,
  },
  bookRowMinutes: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  bookRowPages: {
    fontSize: 10,
    color: colors.textMuted,
  },
});
