import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../lib/api';
import { colors, radius, spacing } from '../lib/theme';
import { Ionicons } from '@expo/vector-icons';

interface StatsScreenProps {
  onBack: () => void;
}

export const StatsScreen: React.FC<StatsScreenProps> = ({ onBack }) => {
  const [stats, setStats] = useState<{ totalMinutes: number; totalPages: number; totalSessions: number }>({
    totalMinutes: 0,
    totalPages: 0,
    totalSessions: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getStats().then((data) => {
      setStats(data);
      setLoading(false);
    });
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Reading Statistics</Text>
          <View style={{ width: 36 }} />
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
        ) : (
          <View style={styles.content}>
            <View style={styles.banner}>
              <Ionicons name="flame" size={36} color={colors.warning} />
              <Text style={styles.bannerTitle}>Reading Momentum</Text>
              <Text style={styles.bannerSubtitle}>Every page brings you closer to your reading goals.</Text>
            </View>

            <View style={styles.grid}>
              <View style={styles.statCard}>
                <Ionicons name="time-outline" size={24} color={colors.primary} />
                <Text style={styles.statNumber}>{stats.totalMinutes}</Text>
                <Text style={styles.statLabel}>Total Minutes</Text>
              </View>

              <View style={styles.statCard}>
                <Ionicons name="book-outline" size={24} color={colors.success} />
                <Text style={styles.statNumber}>{stats.totalPages}</Text>
                <Text style={styles.statLabel}>Pages Read</Text>
              </View>

              <View style={[styles.statCard, { width: '100%' }]}>
                <Ionicons name="calendar-outline" size={24} color={colors.accent} />
                <Text style={styles.statNumber}>{stats.totalSessions}</Text>
                <Text style={styles.statLabel}>Completed Reading Sessions</Text>
              </View>
            </View>
          </View>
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
  content: {
    paddingTop: spacing.md,
  },
  banner: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  bannerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
    marginTop: spacing.xs,
  },
  bannerSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  statCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statNumber: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.text,
    marginTop: spacing.xs,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    marginTop: 2,
  },
});
