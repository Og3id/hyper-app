import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { WeeklyMuscleVolumeCard } from '@/components/history/WeeklyMuscleVolumeCard';
import {
  BodyMeasurementsCard,
  BodyMeasurementSheet,
} from '@/components/profile/BodyMeasurementsCard';
import { ExercisePrTrendCard } from '@/components/profile/ExercisePrTrendCard';
import { ProfileOverviewSection } from '@/components/profile/ProfileOverviewSection';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import { PickerDrawer } from '@/components/ui/PickerDrawer';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import {
  deleteMeasurement,
  listMeasurements,
  saveMeasurement,
} from '@/db/repositories/bodyMeasurementRepository';
import {
  getCompletedSessionSnapshots,
  getExercisePrTrend,
  getPerformedExercisesForPrTrend,
  getRecentPersonalRecords,
} from '@/db/repositories/historyRepository';
import type {
  BodyMeasurement,
  ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
import {
  computeCurrentWeekOverview,
  computeProfilePeriodStats,
  type ProfileSessionSnapshot,
  type ProfileSummaryPeriod,
  type RecentPrItem,
} from '@/domain/profileStats';
import {
  EMPTY_PR_TREND_SERIES,
  type ExercisePrTrendSeries,
  type PerformedExerciseSummary,
} from '@/domain/prTrends';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import { getTrainingFocusLabel } from '@/types/domain';

type ProfileSegment = 'overview' | 'analysis' | 'body';

const PROFILE_SEGMENTS: readonly {
  readonly key: ProfileSegment;
  readonly label: string;
}[] = [
  { key: 'overview', label: 'Panoramica' },
  { key: 'analysis', label: 'Analisi' },
  { key: 'body', label: 'Corpo' },
] as const;

function triggerHapticIfEnabled(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const weeklyWorkoutGoal = useSettingsStore(
    (state) => state.settings.weekly_workout_goal,
  );
  const trainingFocus = useSettingsStore(
    (state) => state.settings.training_focus,
  );
  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
  const weeklyMuscleVolume = useActiveSessionStore(
    (state) => state.weeklyMuscleVolume,
  );
  const refreshHistorySummary = useActiveSessionStore(
    (state) => state.refreshHistorySummary,
  );

  const [activeSegment, setActiveSegment] =
    useState<ProfileSegment>('overview');
  const [summaryPeriod, setSummaryPeriod] =
    useState<ProfileSummaryPeriod>('30d');
  const [sessionSnapshots, setSessionSnapshots] = useState<
    ProfileSessionSnapshot[]
  >([]);
  const [recentPrs, setRecentPrs] = useState<RecentPrItem[]>([]);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() =>
    Date.now(),
  );

  const [performedExercises, setPerformedExercises] = useState<
    PerformedExerciseSummary[]
  >([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(
    null,
  );
  const [prTrendSeries, setPrTrendSeries] = useState<ExercisePrTrendSeries>(
    EMPTY_PR_TREND_SERIES,
  );
  const [exercisePickerOpen, setExercisePickerOpen] = useState(false);

  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [measurementSheetOpen, setMeasurementSheetOpen] = useState(false);

  const pushLockRef = useRef(false);
  const selectedExerciseIdRef = useRef<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const loadPrTrendForExercise = (exerciseId: string | null) => {
    if (!exerciseId) {
      setPrTrendSeries(EMPTY_PR_TREND_SERIES);
      return;
    }
    try {
      setPrTrendSeries(getExercisePrTrend(exerciseId, 8));
    } catch {
      setPrTrendSeries(EMPTY_PR_TREND_SERIES);
    }
  };

  useFocusEffect(
    useCallback(() => {
      pushLockRef.current = false;
      setReferenceNowMs(Date.now());
      refreshHistorySummary();
      try {
        setSessionSnapshots(getCompletedSessionSnapshots());
      } catch {
        setSessionSnapshots([]);
      }
      try {
        setRecentPrs(getRecentPersonalRecords(3));
      } catch {
        setRecentPrs([]);
      }
      try {
        const nextExercises = getPerformedExercisesForPrTrend();
        setPerformedExercises(nextExercises);
        const currentSelected = selectedExerciseIdRef.current;
        const resolvedId =
          currentSelected &&
          nextExercises.some((item) => item.exerciseId === currentSelected)
            ? currentSelected
            : (nextExercises[0]?.exerciseId ?? null);
        selectedExerciseIdRef.current = resolvedId;
        setSelectedExerciseId(resolvedId);
        if (resolvedId) {
          setPrTrendSeries(getExercisePrTrend(resolvedId, 8));
        } else {
          setPrTrendSeries(EMPTY_PR_TREND_SERIES);
        }
      } catch {
        setPerformedExercises([]);
        selectedExerciseIdRef.current = null;
        setSelectedExerciseId(null);
        setPrTrendSeries(EMPTY_PR_TREND_SERIES);
      }
      try {
        setMeasurements(listMeasurements(30));
      } catch {
        setMeasurements([]);
      }
    }, [refreshHistorySummary]),
  );

  const handleSelectExercise = (exerciseId: string) => {
    selectedExerciseIdRef.current = exerciseId;
    setSelectedExerciseId(exerciseId);
    loadPrTrendForExercise(exerciseId);
  };

  const handleSaveMeasurement = (input: ValidatedBodyMeasurementInput) => {
    saveMeasurement(input);
    setMeasurements(listMeasurements(30));
    loadPrTrendForExercise(selectedExerciseId);
  };

  const handleDeleteMeasurement = (id: string) => {
    deleteMeasurement(id);
    setMeasurements(listMeasurements(30));
    loadPrTrendForExercise(selectedExerciseId);
  };

  const selectedExercise =
    performedExercises.find((item) => item.exerciseId === selectedExerciseId) ??
    null;

  const weekOverview = computeCurrentWeekOverview(
    sessionSnapshots,
    weeklyWorkoutGoal,
    referenceNowMs,
  );
  const periodStats = computeProfilePeriodStats(
    sessionSnapshots,
    summaryPeriod,
    referenceNowMs,
  );

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.xl);

  const pushOnce = (action: () => void) => {
    if (pushLockRef.current) {
      return;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 700);
    triggerHapticIfEnabled(hapticsEnabled);
    action();
  };

  const handleSwitchSegment = (segment: ProfileSegment) => {
    if (segment === activeSegment) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setActiveSegment(segment);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const dynamicSubtitle = `${weeklyWorkoutGoal} gg/sett · ${getTrainingFocusLabel(trainingFocus)}`;

  return (
    <ScreenBackground glowPlacement="none">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Compact Profile Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              REGISTRO PROGRESSI
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Profilo
            </Text>
            <Pressable
              onPress={() => pushOnce(() => router.push('/settings'))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Obiettivo attuale: ${dynamicSubtitle}. Tocca per modificare nelle impostazioni`}
              style={({ pressed }) => [
                styles.subtitleButton,
                { opacity: pressed ? 0.68 : 1 },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.subtitleText,
                  { color: theme.text.secondary },
                ]}
              >
                {dynamicSubtitle}
              </Text>
              <AppSymbol
                name="chevron.right"
                size={10}
                color={theme.text.muted}
                weight="semibold"
              />
            </Pressable>
          </View>

          <IconButton
            icon="gearshape"
            accessibilityLabel="Apri impostazioni"
            onPress={() => pushOnce(() => router.push('/settings'))}
            variant="glass"
            size="md"
          />
        </View>

        {/* 3-Way Segmented Control: Panoramica | Analisi | Corpo */}
        <View
          accessibilityRole="tablist"
          style={[
            styles.segmentedTrack,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          {PROFILE_SEGMENTS.map((segment) => {
            const selected = activeSegment === segment.key;
            return (
              <Pressable
                key={segment.key}
                onPress={() => handleSwitchSegment(segment.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={segment.label}
                style={({ pressed }) => [
                  styles.segmentedButton,
                  selected && {
                    backgroundColor: theme.brand.primary,
                  },
                  { opacity: pressed && !selected ? 0.72 : 1 },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.segmentedLabel,
                    {
                      color: selected
                        ? theme.brand.onPrimary
                        : theme.text.secondary,
                    },
                  ]}
                >
                  {segment.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Segment View */}
        {activeSegment === 'overview' ? (
          <ProfileOverviewSection
            weekOverview={weekOverview}
            period={summaryPeriod}
            periodStats={periodStats}
            recentPrs={recentPrs}
            weightUnit={weightUnit}
            hapticsEnabled={hapticsEnabled}
            onSelectPeriod={setSummaryPeriod}
            onOpenCurrentWeekHistory={() =>
              pushOnce(() =>
                router.push({
                  pathname: '/history',
                  params: { scope: 'week' },
                }),
              )
            }
            onOpenHistory={() => pushOnce(() => router.push('/history'))}
            onOpenAnalysis={() => handleSwitchSegment('analysis')}
            onOpenSessionDetail={(sessionId) =>
              pushOnce(() =>
                router.push({
                  pathname: '/session-detail',
                  params: { id: sessionId },
                }),
              )
            }
          />
        ) : activeSegment === 'analysis' ? (
          <View style={styles.segmentSection}>
            <WeeklyMuscleVolumeCard items={weeklyMuscleVolume} />
            <ExercisePrTrendCard
              exercises={performedExercises}
              selectedExercise={selectedExercise}
              series={prTrendSeries}
              globalWeightUnit={weightUnit}
              hapticsEnabled={hapticsEnabled}
              onOpenExercisePicker={() => setExercisePickerOpen(true)}
            />
          </View>
        ) : (
          <View style={styles.segmentSection}>
            <BodyMeasurementsCard
              measurements={measurements}
              weightUnit={weightUnit}
              hapticsEnabled={hapticsEnabled}
              onPressAdd={() => setMeasurementSheetOpen(true)}
              onDeleteMeasurement={handleDeleteMeasurement}
            />
          </View>
        )}
      </ScrollView>

      <PickerDrawer
        mode="wheel"
        visible={exercisePickerOpen && performedExercises.length > 0}
        title="Scegli esercizio"
        subtitle="Solo esercizi con serie allenanti salvate"
        options={performedExercises.map((ex) => ({
          value: ex.exerciseId,
          label: ex.exerciseName,
        }))}
        selectedValue={
          selectedExerciseId ?? performedExercises[0]?.exerciseId ?? ''
        }
        onValueChange={handleSelectExercise}
        onClose={() => setExercisePickerOpen(false)}
      />

      <BodyMeasurementSheet
        visible={measurementSheetOpen}
        weightUnit={weightUnit}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setMeasurementSheetOpen(false)}
        onSave={handleSaveMeasurement}
      />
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
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  subtitleButton: {
    marginTop: 2,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  subtitleText: {
    fontVariant: ['tabular-nums'],
  },
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    gap: 4,
  },
  segmentedButton: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentedLabel: {
    fontWeight: '700',
  },
  segmentSection: {
    gap: spacing.lg,
  },
});
