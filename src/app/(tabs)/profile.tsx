import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BodyHeatmapCard } from '@/components/profile/BodyHeatmapCard';
import { BodyCheckInSheet } from '@/components/profile/BodyCheckInSheet';
import { BodyMeasurementsCard } from '@/components/profile/BodyMeasurementsCard';
import { EditProfileSheet } from '@/components/profile/EditProfileSheet';
import { MesocycleSheet } from '@/components/mesocycle/MesocycleSheet';
import {
  ExercisePrPickerSheet,
  ExercisePrTrendCard,
} from '@/components/profile/ExercisePrTrendCard';
import { MuscleBalanceCard } from '@/components/profile/MuscleBalanceCard';
import {
  MuscleVolumeAnalysisCard,
  MuscleVolumeDrilldownSheet,
} from '@/components/profile/MuscleVolumeAnalysisCard';
import { PrBoardCard } from '@/components/profile/PrBoardCard';
import { ProfileOverviewSection } from '@/components/profile/ProfileOverviewSection';
import { ProgressPhotoCompareSheet } from '@/components/profile/ProgressPhotoCompareSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import {
  deleteMeasurement,
  listMeasurements,
  saveMeasurement,
} from '@/db/repositories/bodyMeasurementRepository';
import {
  getCompletedSessionSnapshots,
  getExercisePrTrend,
  getMuscleVolumeAnalysisSource,
  getPerformedExercisesForPrTrend,
  getPrBoardCandidates,
  getRecentPersonalRecords,
} from '@/db/repositories/historyRepository';
import type { BodyCheckInEntry } from '@/domain/bodyCheckIn';
import type {
  BodyMeasurement,
  ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
import {
  resolveLengthUnit,
  shouldSyncBodyweightToSettings,
} from '@/domain/bodyMetrics';
import {
  computeMuscleBalanceRatios,
  resolveHeatmapZoneLevels,
} from '@/domain/muscleBalance';
import {
  computeCurrentWeekOverview,
  computeMuscleVolumeAnalysis,
  computeProfilePeriodStats,
  getMuscleVolumeTarget,
  selectPrBoardEntries,
  TRACKED_VOLUME_MUSCLE_KEYS,
  type MuscleVolumeAnalysisItem,
  type MuscleVolumePeriod,
  type MuscleVolumeSessionExerciseInput,
  type PrBoardCandidate,
  type ProfileSessionSnapshot,
  type ProfileSummaryPeriod,
  type RecentPrItem,
} from '@/domain/profileStats';
import {
  EMPTY_PR_TREND_SERIES,
  type ExercisePrTrendSeries,
  type PerformedExerciseSummary,
} from '@/domain/prTrends';
import {
  getLocalIsoDate,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useProfileStore } from '@/store/profileStore';
import { useProgressPhotoStore } from '@/store/progressPhotoStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSocialStore } from '@/store/socialStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  spacing,
  typography,
} from '@/theme/tokens';
import { getMuscleLabel, getTrainingFocusLabel } from '@/types/domain';

type ProfileSegment = 'overview' | 'analysis' | 'body';

const PROFILE_SEGMENTS: readonly SlidingSegmentedOption<ProfileSegment>[] = [
  { value: 'overview', label: 'Panoramica' },
  { value: 'analysis', label: 'Analisi' },
  { value: 'body', label: 'Corpo' },
] as const;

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
  const isSegmentedInteracting = useIsSegmentedInteracting();

  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const ownPostsCount = useSocialStore((state) => state.ownPostsCount);
  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const distanceUnit = useSettingsStore(
    (state) => state.settings.distance_unit,
  );
  const lengthUnit = resolveLengthUnit(distanceUnit);
  const weeklyWorkoutGoal = useSettingsStore(
    (state) => state.settings.weekly_workout_goal,
  );
  const trainingFocus = useSettingsStore(
    (state) => state.settings.training_focus,
  );
  const setUserBodyWeightKg = useSettingsStore(
    (state) => state.setUserBodyWeightKg,
  );
  const pillVisible = useActiveSessionStore((state) => state.session !== null);
  const refreshHistorySummary = useActiveSessionStore(
    (state) => state.refreshHistorySummary,
  );
  const activeMesocycle = useMesocycleStore((state) => state.activeMesocycle);
  const userProfile = useProfileStore((state) => state.profile);
  const progressPhotos = useProgressPhotoStore((state) => state.photos);
  const addProgressPhoto = useProgressPhotoStore(
    (state) => state.addProgressPhoto,
  );
  const deleteProgressPhoto = useProgressPhotoStore(
    (state) => state.deleteProgressPhoto,
  );

  const [activeSegment, setActiveSegment] =
    useState<ProfileSegment>('overview');
  const [editProfileSheetOpen, setEditProfileSheetOpen] = useState(false);
  const [mesocycleSheetOpen, setMesocycleSheetOpen] = useState(false);
  const [summaryPeriod, setSummaryPeriod] =
    useState<ProfileSummaryPeriod>('30d');
  const [volumePeriod, setVolumePeriod] =
    useState<MuscleVolumePeriod>('week');
  const [selectedAnalysisMuscleKey, setSelectedAnalysisMuscleKey] = useState<
    string | null
  >(null);
  const [sessionSnapshots, setSessionSnapshots] = useState<
    ProfileSessionSnapshot[]
  >([]);
  const [recentPrs, setRecentPrs] = useState<RecentPrItem[]>([]);
  const [referenceNowMs, setReferenceNowMs] = useState<number>(() =>
    Date.now(),
  );

  const [muscleVolumeEntries, setMuscleVolumeEntries] = useState<
    MuscleVolumeSessionExerciseInput[]
  >([]);
  const [latestBodyWeightKg, setLatestBodyWeightKg] = useState<number | null>(
    null,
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
  const [prTrendExpanded, setPrTrendExpanded] = useState(false);
  const [exercisePickerOpen, setExercisePickerOpen] = useState(false);

  const [prBoardCandidates, setPrBoardCandidates] = useState<
    PrBoardCandidate[]
  >([]);

  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [checkInSheetOpen, setCheckInSheetOpen] = useState(false);
  const [editingCheckInEntry, setEditingCheckInEntry] =
    useState<BodyCheckInEntry | null>(null);

  const [photoCompareSheetOpen, setPhotoCompareSheetOpen] = useState(false);
  const [photoCompareInitialPose, setPhotoCompareInitialPose] = useState<
    ProgressPhotoPose | undefined
  >(undefined);
  const [photoCompareInitialPhotoId, setPhotoCompareInitialPhotoId] = useState<
    string | null
  >(null);

  const pushLockRef = useRef(false);
  const selectedExerciseIdRef = useRef<string | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const analysisSectionOffsetYRef = useRef(0);
  const prTrendOffsetYRef = useRef(0);

  const loadPrTrendForExercise = (exerciseId: string | null) => {
    if (!exerciseId) {
      setPrTrendSeries(EMPTY_PR_TREND_SERIES);
      return;
    }
    try {
      setPrTrendSeries(getExercisePrTrend(exerciseId));
    } catch {
      setPrTrendSeries(EMPTY_PR_TREND_SERIES);
    }
  };

  const refreshAnalysisDatasets = useCallback((nowMs: number) => {
    try {
      const volumeSource = getMuscleVolumeAnalysisSource(35, nowMs);
      setMuscleVolumeEntries(volumeSource.entries);
      setLatestBodyWeightKg(volumeSource.userBodyWeightKg);
    } catch {
      setMuscleVolumeEntries([]);
      setLatestBodyWeightKg(null);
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
        setPrTrendSeries(getExercisePrTrend(resolvedId));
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
      setPrBoardCandidates(getPrBoardCandidates());
    } catch {
      setPrBoardCandidates([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      pushLockRef.current = false;
      const nowMs = Date.now();
      setReferenceNowMs(nowMs);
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
      refreshAnalysisDatasets(nowMs);
      try {
        setMeasurements(listMeasurements());
      } catch {
        setMeasurements([]);
      }
    }, [refreshHistorySummary, refreshAnalysisDatasets]),
  );

  const handleSelectExercise = (exerciseId: string) => {
    selectedExerciseIdRef.current = exerciseId;
    setSelectedExerciseId(exerciseId);
    loadPrTrendForExercise(exerciseId);
  };

  const handleSelectExerciseFromBoard = (exerciseId: string) => {
    handleSelectExercise(exerciseId);
    setPrTrendExpanded(true);
    const targetY =
      analysisSectionOffsetYRef.current + prTrendOffsetYRef.current;
    if (targetY > 0) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, targetY - spacing.md),
        animated: true,
      });
    }
  };

  const handleOpenAddCheckIn = () => {
    setEditingCheckInEntry(null);
    setCheckInSheetOpen(true);
  };

  const handleOpenEditCheckIn = (entry: BodyCheckInEntry) => {
    setEditingCheckInEntry(entry);
    setCheckInSheetOpen(true);
  };

  const handleCloseCheckInSheet = () => {
    setCheckInSheetOpen(false);
    setEditingCheckInEntry(null);
  };

  const handleSaveMeasurement = (
    input: ValidatedBodyMeasurementInput,
    existingId?: string,
  ) => {
    const entryDate = getLocalIsoDate(input.recordedAtMs);
    const shouldSyncWeight = shouldSyncBodyweightToSettings({
      entryDate,
      entryWeightKg: input.weightKg,
      existingMeasurements: measurements,
      excludeMeasurementId: existingId,
    });
    saveMeasurement(existingId ? { ...input, id: existingId } : input);
    if (shouldSyncWeight && input.weightKg !== null) {
      setUserBodyWeightKg(input.weightKg);
    }
    setMeasurements(listMeasurements());
    refreshAnalysisDatasets(Date.now());
  };

  const handleDeleteMeasurement = (id: string) => {
    deleteMeasurement(id);
    setMeasurements(listMeasurements());
    refreshAnalysisDatasets(Date.now());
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
  const muscleVolumeAnalysis = computeMuscleVolumeAnalysis({
    entries: muscleVolumeEntries,
    period: volumePeriod,
    resolveMuscleLabel: getMuscleLabel,
    nowMs: referenceNowMs,
    userBodyWeightKg: latestBodyWeightKg,
  });
  const heatmapZoneLevels = resolveHeatmapZoneLevels(
    muscleVolumeAnalysis.activeMuscles,
    volumePeriod,
  );
  const activeHeatmapMusclesCount = TRACKED_VOLUME_MUSCLE_KEYS.filter(
    (key) => heatmapZoneLevels[key] !== 'none',
  ).length;
  const muscleBalanceRatios = computeMuscleBalanceRatios(
    muscleVolumeAnalysis.activeMuscles,
  );
  const selectedAnalysisMuscleItem: MuscleVolumeAnalysisItem | null =
    selectedAnalysisMuscleKey === null
      ? null
      : (muscleVolumeAnalysis.activeMuscles.find(
          (item) => item.muscleKey === selectedAnalysisMuscleKey,
        ) ?? {
          muscleKey: selectedAnalysisMuscleKey,
          label: getMuscleLabel(selectedAnalysisMuscleKey),
          workingSets: 0,
          weeklyEquivalentSets: 0,
          totalVolumeKg: 0,
          target: getMuscleVolumeTarget(selectedAnalysisMuscleKey),
          zone: 'zero',
          exercises: [],
        });
  const prBoardSelection = selectPrBoardEntries(prBoardCandidates, 6);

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
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setActiveSegment(segment);
  };

  const dynamicSubtitle = `${weeklyWorkoutGoal} gg/sett · ${getTrainingFocusLabel(trainingFocus)}`;

  return (
    <ScreenBackground glowPlacement="none">
      <View style={styles.screenRoot}>
        {/* Anchored Profile Header + 3-Way Segmented Control */}
        <View
          style={[
            styles.anchoredHeader,
            {
              paddingTop: insets.top + spacing.md,
              backgroundColor: theme.bg.canvas,
              borderBottomColor: theme.surface.divider,
              borderBottomWidth: theme.surface.borderWidth,
            },
          ]}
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
          <SlidingSegmentedControl
            options={PROFILE_SEGMENTS}
            value={activeSegment}
            onChange={handleSwitchSegment}
            size="md"
            surface="card"
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="tablist"
            itemAccessibilityRole="tab"
          />
        </View>

        <ScrollView
          key={activeSegment}
          ref={scrollRef}
          scrollEnabled={!isSegmentedInteracting}
          style={styles.scrollView}
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: spacing.md,
              paddingBottom: bottomPadding,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Active Segment View */}
        {activeSegment === 'overview' ? (
          <ProfileOverviewSection
            userProfile={userProfile}
            postsCount={ownPostsCount}
            onPressEditProfile={() => {
              triggerHapticIfEnabled(hapticsEnabled);
              setEditProfileSheetOpen(true);
            }}
            weekOverview={weekOverview}
            period={summaryPeriod}
            periodStats={periodStats}
            recentPrs={recentPrs}
            weightUnit={weightUnit}
            hapticsEnabled={hapticsEnabled}
            activeMesocycle={activeMesocycle}
            onOpenMesocycle={() => {
              triggerHapticIfEnabled(hapticsEnabled);
              setMesocycleSheetOpen(true);
            }}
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
          <View
            style={styles.segmentSection}
            onLayout={(event) => {
              analysisSectionOffsetYRef.current = event.nativeEvent.layout.y;
            }}
          >
            <BodyHeatmapCard
              zoneLevels={heatmapZoneLevels}
              period={volumePeriod}
              activeMusclesCount={activeHeatmapMusclesCount}
              selectedMuscleKey={selectedAnalysisMuscleKey}
              hapticsEnabled={hapticsEnabled}
              onSelectPeriod={setVolumePeriod}
              onSelectMuscle={setSelectedAnalysisMuscleKey}
            />

            <MuscleBalanceCard
              ratios={muscleBalanceRatios}
              period={volumePeriod}
              hapticsEnabled={hapticsEnabled}
            />

            <MuscleVolumeAnalysisCard
              analysis={muscleVolumeAnalysis}
              period={volumePeriod}
              weightUnit={weightUnit}
              hapticsEnabled={hapticsEnabled}
              onSelectPeriod={setVolumePeriod}
              showPeriodSelector={false}
              onSelectMuscle={setSelectedAnalysisMuscleKey}
            />

            <View
              onLayout={(event) => {
                prTrendOffsetYRef.current = event.nativeEvent.layout.y;
              }}
            >
              <ExercisePrTrendCard
                exercises={performedExercises}
                selectedExercise={selectedExercise}
                series={prTrendSeries}
                referenceNowMs={referenceNowMs}
                globalWeightUnit={weightUnit}
                hapticsEnabled={hapticsEnabled}
                expanded={prTrendExpanded}
                onToggleExpanded={setPrTrendExpanded}
                onOpenExercisePicker={() => setExercisePickerOpen(true)}
              />
            </View>

            <PrBoardCard
              selection={prBoardSelection}
              selectedExerciseId={selectedExerciseId}
              globalWeightUnit={weightUnit}
              hapticsEnabled={hapticsEnabled}
              onSelectExercise={handleSelectExerciseFromBoard}
            />
          </View>
        ) : (
          <View style={styles.segmentSection}>
            <BodyMeasurementsCard
              measurements={measurements}
              photos={progressPhotos}
              weightUnit={weightUnit}
              lengthUnit={lengthUnit}
              hapticsEnabled={hapticsEnabled}
              referenceNowMs={referenceNowMs}
              onPressAddCheckIn={handleOpenAddCheckIn}
              onEditCheckIn={handleOpenEditCheckIn}
              onPressCompare={(defaultPose, focusPhotoId) => {
                setPhotoCompareInitialPose(defaultPose);
                setPhotoCompareInitialPhotoId(focusPhotoId ?? null);
                setPhotoCompareSheetOpen(true);
              }}
              onDeletePhoto={deleteProgressPhoto}
            />
          </View>
        )}
        </ScrollView>
      </View>

      <ExercisePrPickerSheet
        visible={exercisePickerOpen && performedExercises.length > 0}
        exercises={performedExercises}
        selectedExerciseId={selectedExerciseId}
        hapticsEnabled={hapticsEnabled}
        onSelectExercise={handleSelectExercise}
        onClose={() => setExercisePickerOpen(false)}
      />

      <BodyCheckInSheet
        visible={checkInSheetOpen}
        measurements={measurements}
        photos={progressPhotos}
        weightUnit={weightUnit}
        lengthUnit={lengthUnit}
        hapticsEnabled={hapticsEnabled}
        initialEntry={editingCheckInEntry}
        onClose={handleCloseCheckInSheet}
        onSaveMeasurement={handleSaveMeasurement}
        onSavePhoto={addProgressPhoto}
        onDeletePhoto={deleteProgressPhoto}
        onDeleteMeasurement={handleDeleteMeasurement}
      />

      <ProgressPhotoCompareSheet
        visible={photoCompareSheetOpen}
        photos={progressPhotos}
        weightUnit={weightUnit}
        hapticsEnabled={hapticsEnabled}
        initialPose={photoCompareInitialPose}
        initialPhotoId={photoCompareInitialPhotoId}
        onClose={() => {
          setPhotoCompareSheetOpen(false);
          setPhotoCompareInitialPhotoId(null);
        }}
      />

      <MesocycleSheet
        visible={mesocycleSheetOpen}
        onClose={() => setMesocycleSheetOpen(false)}
      />

      <EditProfileSheet
        visible={editProfileSheetOpen}
        profile={userProfile}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setEditProfileSheetOpen(false)}
      />

      <MuscleVolumeDrilldownSheet
        item={selectedAnalysisMuscleItem}
        period={volumePeriod}
        isWeeklyAverage={muscleVolumeAnalysis.isWeeklyAverage}
        weightUnit={weightUnit}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setSelectedAnalysisMuscleKey(null)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  anchoredHeader: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  scrollView: {
    flex: 1,
  },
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
  segmentSection: {
    gap: spacing.lg,
  },
});
