import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseSessionCard } from '@/components/session/ExerciseSessionCard';
import { SessionSummaryModal } from '@/components/session/SessionSummaryModal';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { LiquidGlassTimerDock } from '@/components/ui/LiquidGlassTimerDock';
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

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

export default function ActiveSessionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const session = useActiveSessionStore((state) => state.session);
  const clock = useActiveSessionStore((state) => state.clock);
  const metrics = useActiveSessionStore((state) => state.metrics);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const lastFinishedSummary = useActiveSessionStore(
    (state) => state.lastFinishedSummary,
  );

  const setSessionScreenOpen = useActiveSessionStore(
    (state) => state.setSessionScreenOpen,
  );
  const removeExercise = useActiveSessionStore((state) => state.removeExercise);
  const reorderExercise = useActiveSessionStore(
    (state) => state.reorderExercise,
  );
  const toggleExerciseSkipped = useActiveSessionStore(
    (state) => state.toggleExerciseSkipped,
  );
  const updateExerciseNotes = useActiveSessionStore(
    (state) => state.updateExerciseNotes,
  );
  const setExerciseWeightUnitOverride = useActiveSessionStore(
    (state) => state.setExerciseWeightUnitOverride,
  );
  const addSet = useActiveSessionStore((state) => state.addSet);
  const deleteSet = useActiveSessionStore((state) => state.deleteSet);
  const updateSetFields = useActiveSessionStore(
    (state) => state.updateSetFields,
  );
  const copyPreviousSetValues = useActiveSessionStore(
    (state) => state.copyPreviousSetValues,
  );
  const toggleSetCompleted = useActiveSessionStore(
    (state) => state.toggleSetCompleted,
  );
  const finishActiveSession = useActiveSessionStore(
    (state) => state.finishActiveSession,
  );
  const clearLastFinishedSummary = useActiveSessionStore(
    (state) => state.clearLastFinishedSummary,
  );
  const discardActiveSession = useActiveSessionStore(
    (state) => state.discardActiveSession,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasExitedRef = useRef(false);

  const exitSessionScreen = useCallback(() => {
    if (hasExitedRef.current) {
      return;
    }
    hasExitedRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      setSessionScreenOpen(true);
      return () => {
        setSessionScreenOpen(false);
      };
    }, [setSessionScreenOpen]),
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

  useEffect(() => {
    if (!session && !lastFinishedSummary) {
      exitSessionScreen();
    }
  }, [session, lastFinishedSummary, exitSessionScreen]);

  const handleMinimize = () => {
    exitSessionScreen();
  };

  const handleOpenPicker = () => {
    triggerLightHaptic();
    router.push('/exercise-picker-modal');
  };

  const handleOpenExerciseDetail = (exerciseId: string) => {
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id: exerciseId },
    });
  };

  const handleDiscard = () => {
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => {},
      );
    }
    Alert.alert(
      'Scarta allenamento',
      'Tutti i dati di questa sessione attiva andranno persi. Sei sicuro?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Scarta',
          style: 'destructive',
          onPress: () => {
            discardActiveSession();
            exitSessionScreen();
          },
        },
      ],
    );
  };

  const handleFinishPress = () => {
    if (!session) {
      return;
    }
    triggerLightHaptic();

    let completedCount = 0;
    let incompleteCount = 0;

    for (const ex of session.exercises) {
      if (ex.isSkipped) {
        continue;
      }
      for (const s of ex.sets) {
        if (s.isCompleted) {
          completedCount += 1;
        } else {
          incompleteCount += 1;
        }
      }
    }

    if (completedCount === 0) {
      Alert.alert(
        'Nessuna serie completata',
        'Spunta almeno una serie prima di salvare, oppure scarta questa sessione.',
        [
          { text: 'Continua', style: 'cancel' },
          {
            text: 'Scarta',
            style: 'destructive',
            onPress: () => {
              discardActiveSession();
              exitSessionScreen();
            },
          },
        ],
      );
      return;
    }

    if (incompleteCount > 0) {
      Alert.alert(
        'Serie non completate',
        incompleteCount === 1
          ? 'C’è 1 serie non spuntata. Vuoi terminare salvando solo le serie completate?'
          : `Ci sono ${incompleteCount} serie non spuntate. Vuoi terminare salvando solo le serie completate?`,
        [
          { text: 'Annulla', style: 'cancel' },
          {
            text: 'Salva completate',
            onPress: () => {
              finishActiveSession({ removeIncompleteSets: true });
            },
          },
        ],
      );
      return;
    }

    finishActiveSession({ removeIncompleteSets: false });
  };

  const handleCloseSummary = () => {
    clearLastFinishedSummary();
    exitSessionScreen();
  };

  const elapsedMs = session ? Math.max(0, nowMs - session.startedAtMs) : 0;
  const dockBottomInset = Math.max(insets.bottom, spacing.md);
  const scrollBottomPadding = dockBottomInset + 168;

  return (
    <ScreenBackground
      ambientState={clock.timerStatus === 'running' ? 'resting' : 'idle'}
      glowPlacement="hero"
    >
      {session ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Compact Top Bar */}
          <View
            style={[
              styles.headerBar,
              {
                paddingTop: insets.top + spacing.sm,
                borderBottomColor: theme.surface.border,
                borderBottomWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <LiquidGlassButton
              variant="circle"
              size="md"
              tone="neutral"
              icon="chevron.down"
              iconSize={17}
              iconWeight="bold"
              accessibilityLabel="Riduci sessione a pillola"
              onPress={handleMinimize}
            />

            <View style={styles.headerCenter}>
              <View style={styles.headerMetricsRow}>
                <MonoText
                  variant="h2"
                  color={theme.text.primary}
                  style={styles.durationDigits}
                >
                  {formatElapsedMs(elapsedMs)}
                </MonoText>
                <View
                  style={[
                    styles.headerDot,
                    { backgroundColor: theme.surface.borderHighlight },
                  ]}
                />
                <MonoText variant="caption" color={theme.text.secondary}>
                  {formatWeight(metrics.totalVolumeKg, globalWeightUnit, 0)}
                </MonoText>
              </View>
              <Text
                numberOfLines={1}
                style={[typography.micro, { color: theme.text.muted }]}
              >
                {session.title.toUpperCase()} • {metrics.workingSetsCount} SERIE
              </Text>
            </View>

            <Pressable
              onPress={handleFinishPress}
              accessibilityRole="button"
              accessibilityLabel="Termina allenamento"
              style={({ pressed }) => [
                styles.finishButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  styles.finishButtonText,
                  { color: theme.button.primaryText },
                ]}
              >
                Termina
              </Text>
            </Pressable>
          </View>

          {/* Main Scrollable Exercise List */}
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: scrollBottomPadding },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {session.exercises.length === 0 ? (
              <SurfaceCard style={styles.emptyCard}>
                <View style={styles.emptyInner}>
                  <View
                    style={[
                      styles.emptyIconCircle,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <AppSymbol
                      name="dumbbell.fill"
                      size={24}
                      color={theme.accent.positive}
                      weight="semibold"
                    />
                  </View>
                  <Text
                    style={[
                      typography.h2,
                      styles.emptyTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    Sessione pronta
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      styles.emptySubtitle,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Aggiungi uno o più esercizi dal catalogo per iniziare a
                    registrare le serie. Ogni dato viene salvato in tempo reale.
                  </Text>

                  <Pressable
                    onPress={handleOpenPicker}
                    accessibilityRole="button"
                    accessibilityLabel="Aggiungi il primo esercizio"
                    style={({ pressed }) => [
                      styles.primaryAddButton,
                      {
                        backgroundColor: theme.button.primaryBg,
                        opacity: pressed ? 0.86 : 1,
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
                        styles.primaryAddLabel,
                        { color: theme.button.primaryText },
                      ]}
                    >
                      Aggiungi Esercizio
                    </Text>
                  </Pressable>
                </View>
              </SurfaceCard>
            ) : (
              session.exercises.map((item, index) => (
                <ExerciseSessionCard
                  key={item.id}
                  item={item}
                  isFirst={index === 0}
                  isLast={index === session.exercises.length - 1}
                  globalWeightUnit={globalWeightUnit}
                  globalDistanceUnit={globalDistanceUnit}
                  onOpenExerciseDetail={handleOpenExerciseDetail}
                  onUpdateNotes={(notes) => updateExerciseNotes(item.id, notes)}
                  onToggleUnitOverride={(unit) =>
                    setExerciseWeightUnitOverride(item.id, unit)
                  }
                  onToggleSkipped={() => toggleExerciseSkipped(item.id)}
                  onMoveUp={() => reorderExercise(item.id, 'up')}
                  onMoveDown={() => reorderExercise(item.id, 'down')}
                  onRemoveExercise={() => removeExercise(item.id)}
                  onAddSet={() => addSet(item.id)}
                  onDeleteSet={(setId) => deleteSet(item.id, setId)}
                  onUpdateSetFields={(setId, patch) =>
                    updateSetFields(item.id, setId, patch)
                  }
                  onCopyPrevious={(setId, prev) =>
                    copyPreviousSetValues(item.id, setId, prev)
                  }
                  onToggleSetCompleted={(setId) =>
                    toggleSetCompleted(item.id, setId)
                  }
                />
              ))
            )}

            {/* Footer Session Actions */}
            <View style={styles.footerActions}>
              {session.exercises.length > 0 ? (
                <Pressable
                  onPress={handleOpenPicker}
                  accessibilityRole="button"
                  accessibilityLabel="Aggiungi esercizio alla sessione"
                  style={({ pressed }) => [
                    styles.primaryAddButton,
                    {
                      backgroundColor: theme.button.primaryBg,
                      opacity: pressed ? 0.86 : 1,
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
                      styles.primaryAddLabel,
                      { color: theme.button.primaryText },
                    ]}
                  >
                    Aggiungi Esercizio
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={handleDiscard}
                accessibilityRole="button"
                accessibilityLabel="Scarta allenamento"
                style={({ pressed }) => [
                  styles.discardButton,
                  {
                    backgroundColor: theme.accent.dangerSoft,
                    borderColor: theme.accent.danger,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="trash"
                  size={15}
                  color={theme.accent.danger}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.body,
                    styles.discardLabel,
                    { color: theme.accent.danger },
                  ]}
                >
                  Scarta Allenamento
                </Text>
              </Pressable>
            </View>
          </ScrollView>

          {/* Anchored UTC Liquid Glass Timer / Stopwatch Dock */}
          <View
            pointerEvents="box-none"
            style={[styles.dockOverlay, { bottom: dockBottomInset }]}
          >
            <LiquidGlassTimerDock />
          </View>
        </KeyboardAvoidingView>
      ) : null}

      <SessionSummaryModal
        summary={lastFinishedSummary}
        weightUnit={globalWeightUnit}
        onClose={handleCloseSummary}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.sm + 2,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  headerMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  durationDigits: {
    fontWeight: '700',
  },
  headerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  finishButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishButtonText: {
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.lg,
    gap: spacing.lg,
  },
  emptyCard: {
    marginTop: spacing.sm,
  },
  emptyInner: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 290,
    marginBottom: spacing.md,
  },
  footerActions: {
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  primaryAddButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl + 2,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  primaryAddLabel: {
    fontWeight: '700',
  },
  discardButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  discardLabel: {
    fontWeight: '600',
  },
  dockOverlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 35,
  },
});
