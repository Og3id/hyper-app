import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WeeklyMuscleVolumeCard } from '@/components/history/WeeklyMuscleVolumeCard';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { getLifetimeProfileStats } from '@/db/repositories/historyRepository';
import {
  EMPTY_LIFETIME_PROFILE_STATS,
  type LifetimeProfileStats,
} from '@/domain/profileStats';
import { formatWeight } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

function triggerHapticIfEnabled(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
  const weeklyMuscleVolume = useActiveSessionStore(
    (state) => state.weeklyMuscleVolume,
  );
  const refreshHistorySummary = useActiveSessionStore(
    (state) => state.refreshHistorySummary,
  );

  const [lifetimeStats, setLifetimeStats] = useState<LifetimeProfileStats>(
    EMPTY_LIFETIME_PROFILE_STATS,
  );
  const pushLockRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      pushLockRef.current = false;
      refreshHistorySummary();
      try {
        setLifetimeStats(getLifetimeProfileStats());
      } catch {
        setLifetimeStats(EMPTY_LIFETIME_PROFILE_STATS);
      }
    }, [refreshHistorySummary]),
  );

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  const pushOnce = (path: '/settings' | '/history') => {
    if (pushLockRef.current) {
      return;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 700);
    triggerHapticIfEnabled(hapticsEnabled);
    router.push(path);
  };

  const streakLabel = `${lifetimeStats.weeklyStreakWeeks} sett.`;

  const cellStyle = [
    styles.lifetimeCell,
    {
      backgroundColor: theme.surface.cardSubtle,
      borderColor: theme.surface.border,
      borderWidth: theme.surface.borderWidth,
    },
  ];

  return (
    <ScreenBackground glowPlacement="none">
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              REGISTRO PROGRESSI
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Profilo
            </Text>
          </View>

          <IconButton
            icon="gearshape.fill"
            accessibilityLabel="Apri impostazioni"
            onPress={() => pushOnce('/settings')}
            variant="glass"
            size="md"
          />
        </View>

        <SurfaceCard>
          <Text style={[typography.micro, styles.cardTitle, { color: theme.text.secondary }]}>
            RIEPILOGO LIFETIME
          </Text>

          <View style={styles.lifetimeGrid}>
            <View style={cellStyle}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ALLENAMENTI
              </Text>
              <MonoText variant="h1" color={theme.text.primary}>
                {lifetimeStats.completedSessionsCount}
              </MonoText>
            </View>

            <View style={cellStyle}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                STREAK
              </Text>
              <MonoText
                variant="h1"
                color={
                  lifetimeStats.weeklyStreakWeeks > 0
                    ? theme.accent.positive
                    : theme.text.primary
                }
              >
                {streakLabel}
              </MonoText>
            </View>

            <View style={cellStyle}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                VOLUME TOTALE
              </Text>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatWeight(lifetimeStats.totalVolumeKg, weightUnit, 0)}
              </MonoText>
            </View>

            <View style={cellStyle}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                RECORD PERSONALI
              </Text>
              <MonoText
                variant="h2"
                color={
                  lifetimeStats.totalPrCount > 0
                    ? theme.accent.pr
                    : theme.text.primary
                }
              >
                {lifetimeStats.totalPrCount}
              </MonoText>
            </View>
          </View>
        </SurfaceCard>

        <WeeklyMuscleVolumeCard items={weeklyMuscleVolume} />

        <Pressable
          onPress={() => pushOnce('/history')}
          accessibilityRole="button"
          accessibilityLabel="Apri storico completo e calendario"
          style={({ pressed }) => [
            styles.historyLink,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.76 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.historyIcon,
              { backgroundColor: theme.surface.cardSubtle },
            ]}
          >
            <AppSymbol
              name="calendar"
              size={18}
              color={theme.text.primary}
              weight="semibold"
            />
          </View>
          <View style={styles.historyTextBlock}>
            <Text style={[typography.body, { color: theme.text.primary }]}>
              Storico completo e Calendario
            </Text>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Tutti gli allenamenti, giorno per giorno
            </Text>
          </View>
          <AppSymbol
            name="chevron.right"
            size={13}
            color={theme.text.muted}
            weight="semibold"
          />
        </Pressable>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  headerTextBlock: {
    gap: 2,
  },
  cardTitle: {
    marginBottom: spacing.md,
  },
  lifetimeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  lifetimeCell: {
    width: '48.5%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 6,
  },
  historyLink: {
    minHeight: touchTargets.min + 20,
    borderRadius: radii.cardCompact,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  historyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTextBlock: {
    flex: 1,
    gap: 2,
  },
});
