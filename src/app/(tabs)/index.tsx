import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { formatWeight } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

function formatElapsedMs(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationMinutes(durationSec: number): string {
  const totalMin = Math.max(1, Math.round(durationSec / 60));
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${totalMin} min`;
}

function formatSessionDate(timestampMs: number): string {
  const date = new Date(timestampMs);
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeLabel = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (isSameDay) {
    return `Oggi · ${timeLabel}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return `Ieri · ${timeLabel}`;
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month} · ${timeLabel}`;
}

export default function WorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme, toggleMode } = useAppTheme();

  const session = useActiveSessionStore((state) => state.session);
  const metrics = useActiveSessionStore((state) => state.metrics);
  const isSessionScreenOpen = useActiveSessionStore(
    (state) => state.isSessionScreenOpen,
  );
  const recentSessions = useActiveSessionStore((state) => state.recentSessions);
  const weeklySummary = useActiveSessionStore((state) => state.weeklySummary);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const startEmptySession = useActiveSessionStore(
    (state) => state.startEmptySession,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastNavigateAtRef = useRef(0);

  useEffect(() => {
    if (!session) {
      return;
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [session]);

  const pillVisible = session !== null && !isSessionScreenOpen;
  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  const lastCompleted = recentSessions[0] ?? null;

  const navigateToActiveSession = () => {
    const now = Date.now();
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      now - lastNavigateAtRef.current < 600
    ) {
      return;
    }
    lastNavigateAtRef.current = now;
    router.navigate('/active-session');
  };

  const handleStartFreeSession = () => {
    const now = Date.now();
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      now - lastNavigateAtRef.current < 600
    ) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    startEmptySession('Allenamento Libero');
    lastNavigateAtRef.current = now;
    router.navigate('/active-session');
  };

  const handleResumeSession = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigateToActiveSession();
  };

  return (
    <ScreenBackground ambientState="idle" glowPlacement="hero">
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
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              HYPER
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Allenamento
            </Text>
          </View>

          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon={mode === 'obsidian' ? 'sun.max' : 'moon.fill'}
            accessibilityLabel="Alterna tema Obsidian e High Contrast"
            onPress={toggleMode}
          />
        </View>

        {/* Active Minimized Session Card OR Start Free Workout CTA */}
        {session ? (
          <SurfaceCard highlighted>
            <View style={styles.resumeTopRow}>
              <View style={styles.resumeTitleGroup}>
                <View
                  style={[
                    styles.livePill,
                    { backgroundColor: theme.accent.positiveSoft },
                  ]}
                >
                  <AppSymbol
                    name="bolt.fill"
                    size={11}
                    color={theme.accent.positive}
                    weight="bold"
                  />
                  <Text
                    style={[typography.micro, { color: theme.accent.positive }]}
                  >
                    SESSIONE IN CORSO
                  </Text>
                </View>

                <Text
                  style={[
                    typography.h2,
                    styles.resumeTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  {session.title}
                </Text>
              </View>

              <MonoText variant="h2" color={theme.accent.positive}>
                {formatElapsedMs(Math.max(0, nowMs - session.startedAtMs))}
              </MonoText>
            </View>

            <View
              style={[
                styles.liveStatsRow,
                {
                  borderTopColor: theme.surface.border,
                  borderTopWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View style={styles.liveStatItem}>
                <MonoText variant="body" color={theme.text.primary}>
                  {formatWeight(metrics.totalVolumeKg, globalWeightUnit, 0)}
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Volume live
                </Text>
              </View>

              <View
                style={[
                  styles.statDivider,
                  { backgroundColor: theme.surface.border },
                ]}
              />

              <View style={styles.liveStatItem}>
                <MonoText variant="body" color={theme.text.primary}>
                  {metrics.workingSetsCount}
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Serie allenanti
                </Text>
              </View>

              <View
                style={[
                  styles.statDivider,
                  { backgroundColor: theme.surface.border },
                ]}
              />

              <View style={styles.liveStatItem}>
                <MonoText variant="body" color={theme.text.primary}>
                  {session.exercises.length}
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Esercizi
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleResumeSession}
              accessibilityRole="button"
              accessibilityLabel="Riprendi allenamento attivo"
              style={({ pressed }) => [
                styles.primaryPillButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="play.fill"
                size={15}
                color={theme.button.primaryText}
                weight="bold"
              />
              <Text
                style={[
                  typography.body,
                  styles.primaryPillLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Riprendi
              </Text>
            </Pressable>
          </SurfaceCard>
        ) : (
          <SurfaceCard>
            <View style={styles.heroHeader}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                AVVIO RAPIDO
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Sessione Libera
              </Text>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Registra esercizi, serie e recuperi UTC con salvataggio continuo
                su database locale.
              </Text>
            </View>

            <Pressable
              onPress={handleStartFreeSession}
              accessibilityRole="button"
              accessibilityLabel="Avvia allenamento libero"
              style={({ pressed }) => [
                styles.primaryPillButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="plus"
                size={16}
                color={theme.button.primaryText}
                weight="bold"
              />
              <Text
                style={[
                  typography.body,
                  styles.primaryPillLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Avvia Allenamento Libero
              </Text>
            </Pressable>
          </SurfaceCard>
        )}

        {/* Weekly Summary Card */}
        <SurfaceCard>
          <View style={styles.sectionHeaderRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              QUESTA SETTIMANA
            </Text>
            {weeklySummary.prCount > 0 ? (
              <View
                style={[
                  styles.prBadge,
                  { backgroundColor: theme.accent.prSoft },
                ]}
              >
                <AppSymbol
                  name="trophy.fill"
                  size={11}
                  color={theme.accent.pr}
                  weight="semibold"
                />
                <MonoText variant="micro" color={theme.accent.pr}>
                  {weeklySummary.prCount} PR
                </MonoText>
              </View>
            ) : null}
          </View>

          <View style={styles.weeklyMetricsRow}>
            <View style={styles.weeklyMetricCell}>
              <MonoText variant="h1" color={theme.text.primary}>
                {weeklySummary.sessionsCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Sessioni
              </Text>
            </View>

            <View
              style={[
                styles.weeklyDivider,
                { backgroundColor: theme.surface.border },
              ]}
            />

            <View style={styles.weeklyMetricCell}>
              <MonoText variant="h1" color={theme.accent.positive}>
                {weeklySummary.workingSetsCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Serie
              </Text>
            </View>

            <View
              style={[
                styles.weeklyDivider,
                { backgroundColor: theme.surface.border },
              ]}
            />

            <View style={styles.weeklyMetricCell}>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
              >
                {formatWeight(weeklySummary.totalVolumeKg, globalWeightUnit, 0)}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Volume
              </Text>
            </View>
          </View>
        </SurfaceCard>

        {/* Last Completed Session */}
        <SurfaceCard>
          <View style={styles.sectionHeaderRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              ULTIMA SESSIONE
            </Text>
            {lastCompleted ? (
              <MonoText variant="caption" color={theme.text.muted}>
                {formatSessionDate(lastCompleted.endedAtMs)}
              </MonoText>
            ) : null}
          </View>

          {lastCompleted ? (
            <View style={styles.lastSessionBody}>
              <View style={styles.lastSessionTitleRow}>
                <Text
                  numberOfLines={1}
                  style={[
                    typography.h2,
                    styles.lastSessionTitle,
                    { color: theme.text.primary },
                  ]}
                >
                  {lastCompleted.title}
                </Text>

                {lastCompleted.prCount > 0 ? (
                  <View
                    style={[
                      styles.prBadge,
                      { backgroundColor: theme.accent.prSoft },
                    ]}
                  >
                    <AppSymbol
                      name="trophy.fill"
                      size={11}
                      color={theme.accent.pr}
                      weight="semibold"
                    />
                    <MonoText variant="micro" color={theme.accent.pr}>
                      {lastCompleted.prCount} PR
                    </MonoText>
                  </View>
                ) : null}
              </View>

              <View style={styles.lastSessionStatsGrid}>
                <View
                  style={[
                    styles.lastStatChip,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="clock"
                    size={13}
                    color={theme.accent.rest}
                    weight="semibold"
                  />
                  <MonoText variant="caption" color={theme.text.primary}>
                    {formatDurationMinutes(lastCompleted.durationSec)}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.lastStatChip,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="scalemass"
                    size={13}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <MonoText variant="caption" color={theme.text.primary}>
                    {formatWeight(
                      lastCompleted.totalVolumeKg,
                      globalWeightUnit,
                      0,
                    )}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.lastStatChip,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="flame"
                    size={13}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                  <MonoText variant="caption" color={theme.text.primary}>
                    {lastCompleted.workingSetsCount} serie
                  </MonoText>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.emptyHistoryBox}>
              <AppSymbol
                name="figure.strengthtraining.traditional"
                size={20}
                color={theme.text.muted}
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.emptyHistoryText,
                  { color: theme.text.secondary },
                ]}
              >
                Nessuna sessione conclusa nello storico locale. Avvia il tuo
                primo allenamento libero per tracciare volumi e PR.
              </Text>
            </View>
          )}
        </SurfaceCard>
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
  heroHeader: {
    gap: spacing.xs + 2,
    marginBottom: spacing.xl,
  },
  resumeTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  resumeTitleGroup: {
    flex: 1,
    gap: spacing.xs + 2,
  },
  livePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  resumeTitle: {
    marginTop: 2,
  },
  liveStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    marginBottom: spacing.xl,
  },
  liveStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  primaryPillButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  primaryPillLabel: {
    fontWeight: '700',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  weeklyMetricsRow: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weeklyMetricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 2,
  },
  weeklyDivider: {
    width: 1,
    height: 36,
  },
  prBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  lastSessionBody: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  lastSessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  lastSessionTitle: {
    flex: 1,
  },
  lastSessionStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  lastStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  emptyHistoryBox: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyHistoryText: {
    flex: 1,
  },
});
