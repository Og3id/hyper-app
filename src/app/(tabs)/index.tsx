import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  formatCompactSetsNumber,
} from '@/components/history/historyHelpers';
import { WeeklyMuscleVolumeCard } from '@/components/history/WeeklyMuscleVolumeCard';
import {
  formatRoutineLastPerformed,
  isSessionLaunchLocked,
  launchSessionFromRoutine,
  releaseSessionLaunchLock,
  tryAcquireSessionLaunchLock,
} from '@/components/routines/routineHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { formatWeight } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useRoutineStore } from '@/store/routineStore';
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
  const weeklyMuscleVolume = useActiveSessionStore(
    (state) => state.weeklyMuscleVolume,
  );
  const refreshHistorySummary = useActiveSessionStore(
    (state) => state.refreshHistorySummary,
  );
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const startEmptySession = useActiveSessionStore(
    (state) => state.startEmptySession,
  );
  const routines = useRoutineStore((state) => state.routines);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const navLockRef = useRef(false);
  const pushLockRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      navLockRef.current = false;
      pushLockRef.current = false;
      refreshHistorySummary();
    }, [refreshHistorySummary]),
  );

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

  const visibleRecentSessions = recentSessions.slice(0, 3);
  const quickRoutines = [...routines]
    .sort((a, b) => {
      const timeA = a.lastPerformedAtMs ?? 0;
      const timeB = b.lastPerformedAtMs ?? 0;
      if (timeA !== timeB) {
        return timeB - timeA;
      }
      return b.updatedAtMs - a.updatedAtMs;
    })
    .slice(0, 4);

  const lockPushBriefly = (): boolean => {
    if (pushLockRef.current) {
      return false;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 500);
    return true;
  };

  const navigateToActiveSession = () => {
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      navLockRef.current
    ) {
      return;
    }
    navLockRef.current = true;
    setTimeout(() => {
      navLockRef.current = false;
    }, 600);
    router.navigate('/active-session');
  };

  const handleStartFreeSession = () => {
    if (navLockRef.current || !tryAcquireSessionLaunchLock()) {
      return;
    }
    try {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      startEmptySession('Allenamento Libero');
      navLockRef.current = true;
      setTimeout(() => {
        navLockRef.current = false;
      }, 600);
      router.navigate('/active-session');
      releaseSessionLaunchLock(750);
    } catch {
      releaseSessionLaunchLock(0);
    }
  };

  const handleResumeSession = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    navigateToActiveSession();
  };

  const handleQuickStartRoutine = (routineId: string, routineName: string) => {
    if (isSessionLaunchLocked() || navLockRef.current) {
      return;
    }
    launchSessionFromRoutine({
      routineId,
      routineName,
      onNavigateToSession: navigateToActiveSession,
    });
  };

  const handleOpenAllRoutines = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.navigate('/(tabs)/routines');
  };

  const handleCreateFirstRoutine = () => {
    if (!lockPushBriefly()) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.push('/routine-editor');
  };

  const handleOpenHistory = () => {
    if (!lockPushBriefly()) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.push('/history');
  };

  const handleOpenSessionDetail = (sessionId: string) => {
    if (!lockPushBriefly()) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.push({
      pathname: '/session-detail',
      params: { id: sessionId },
    });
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

        {/* Quick Routines Section */}
        <SurfaceCard>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderTextBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                AVVIO DA PROGRAMMA
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Le tue Schede
              </Text>
            </View>

            <Pressable
              onPress={handleOpenAllRoutines}
              accessibilityRole="button"
              accessibilityLabel="Vedi tutte le schede"
              style={({ pressed }) => [
                styles.seeAllButton,
                { opacity: pressed ? 0.68 : 1 },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.seeAllLabel,
                  { color: theme.accent.positive },
                ]}
              >
                Vedi tutte
              </Text>
              <AppSymbol
                name="chevron.right"
                size={12}
                color={theme.accent.positive}
                weight="bold"
              />
            </Pressable>
          </View>

          {quickRoutines.length > 0 ? (
            <View style={styles.quickRoutinesList}>
              {quickRoutines.map((routine, index) => (
                <Pressable
                  key={routine.id}
                  onPress={() =>
                    handleQuickStartRoutine(routine.id, routine.name)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Avvia scheda ${routine.name}`}
                  style={({ pressed }) => [
                    styles.quickRoutineRow,
                    index > 0 && {
                      borderTopColor: theme.surface.border,
                      borderTopWidth: theme.surface.borderWidth,
                      paddingTop: spacing.md,
                    },
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={styles.quickRoutineInfo}>
                    <View style={styles.quickRoutineTitleLine}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.quickRoutineName,
                          { color: theme.text.primary },
                        ]}
                      >
                        {routine.name}
                      </Text>
                      {routine.folderName ? (
                        <View
                          style={[
                            styles.folderTagPill,
                            { backgroundColor: theme.surface.cardSubtle },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.text.secondary },
                            ]}
                          >
                            {routine.folderName}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <MonoText variant="caption" color={theme.text.secondary}>
                      {routine.exerciseCount} esercizi ·{' '}
                      {routine.totalSetsCount} serie ·{' '}
                      {formatRoutineLastPerformed(routine.lastPerformedAtMs)}
                    </MonoText>
                  </View>

                  <View
                    style={[
                      styles.quickPlayBadge,
                      { backgroundColor: theme.accent.positiveSoft },
                    ]}
                  >
                    <AppSymbol
                      name="play.fill"
                      size={13}
                      color={theme.accent.positive}
                      weight="bold"
                    />
                  </View>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.emptyRoutinesRow}>
              <Text
                style={[
                  typography.caption,
                  styles.emptyRoutinesText,
                  { color: theme.text.secondary },
                ]}
              >
                Crea schede riutilizzabili con esercizi, serie target e recuperi
                pronti al tocco.
              </Text>
              <Pressable
                onPress={handleCreateFirstRoutine}
                accessibilityRole="button"
                accessibilityLabel="Crea nuova scheda"
                style={({ pressed }) => [
                  styles.createRoutinePill,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    opacity: pressed ? 0.76 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="plus"
                  size={14}
                  color={theme.accent.positive}
                  weight="bold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.createRoutineLabel,
                    { color: theme.text.primary },
                  ]}
                >
                  Nuova Scheda
                </Text>
              </Pressable>
            </View>
          )}
        </SurfaceCard>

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

        {/* Weekly Muscle Volume Card */}
        <WeeklyMuscleVolumeCard items={weeklyMuscleVolume} />

        {/* Recent Completed Sessions */}
        <SurfaceCard>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderTextBlock}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                STORICO RECENTE
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Ultime Sessioni
              </Text>
            </View>

            <Pressable
              onPress={handleOpenHistory}
              accessibilityRole="button"
              accessibilityLabel="Vedi tutto lo storico"
              style={({ pressed }) => [
                styles.seeAllButton,
                { opacity: pressed ? 0.68 : 1 },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.seeAllLabel,
                  { color: theme.accent.positive },
                ]}
              >
                Vedi tutto lo storico
              </Text>
              <AppSymbol
                name="chevron.right"
                size={12}
                color={theme.accent.positive}
                weight="bold"
              />
            </Pressable>
          </View>

          {visibleRecentSessions.length > 0 ? (
            <View style={styles.recentSessionsList}>
              {visibleRecentSessions.map((item, idx) => (
                <Pressable
                  key={item.id}
                  onPress={() => handleOpenSessionDetail(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Apri dettaglio sessione ${item.title}`}
                  style={({ pressed }) => [
                    styles.recentSessionRow,
                    idx > 0 && {
                      borderTopColor: theme.surface.border,
                      borderTopWidth: theme.surface.borderWidth,
                      paddingTop: spacing.md,
                    },
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={styles.lastSessionTitleRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.body,
                        styles.recentSessionTitle,
                        { color: theme.text.primary },
                      ]}
                    >
                      {item.title}
                    </Text>

                    <View style={styles.recentSessionTopRight}>
                      {item.prCount > 0 ? (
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
                            {item.prCount} PR
                          </MonoText>
                        </View>
                      ) : null}
                      <AppSymbol
                        name="chevron.right"
                        size={12}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                    </View>
                  </View>

                  <MonoText variant="caption" color={theme.text.muted}>
                    {formatSessionDate(item.startedAtMs)}
                  </MonoText>

                  <View style={styles.lastSessionStatsGrid}>
                    <View
                      style={[
                        styles.lastStatChip,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <AppSymbol
                        name="clock"
                        size={12}
                        color={theme.accent.rest}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatDurationMinutes(item.durationSec)}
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
                        size={12}
                        color={theme.text.secondary}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatWeight(item.totalVolumeKg, globalWeightUnit, 0)}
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
                        size={12}
                        color={theme.accent.positive}
                        weight="semibold"
                      />
                      <MonoText variant="caption" color={theme.text.primary}>
                        {formatCompactSetsNumber(item.workingSetsCount)} serie
                      </MonoText>
                    </View>
                  </View>
                </Pressable>
              ))}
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
                primo allenamento per tracciare volumi e PR.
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
  sectionHeaderTextBlock: {
    flex: 1,
    gap: 2,
  },
  seeAllButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  seeAllLabel: {
    fontWeight: '600',
  },
  quickRoutinesList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  quickRoutineRow: {
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  quickRoutineInfo: {
    flex: 1,
    gap: 3,
  },
  quickRoutineTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  quickRoutineName: {
    flexShrink: 1,
    fontWeight: '600',
  },
  folderTagPill: {
    maxWidth: 120,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  quickPlayBadge: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyRoutinesRow: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  emptyRoutinesText: {
    lineHeight: 19,
  },
  createRoutinePill: {
    alignSelf: 'flex-start',
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  createRoutineLabel: {
    fontWeight: '600',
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
  recentSessionsList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  recentSessionRow: {
    minHeight: touchTargets.sessionControl,
    gap: spacing.xs + 2,
  },
  recentSessionTitle: {
    flex: 1,
    fontWeight: '600',
  },
  recentSessionTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  lastSessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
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
