import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { create } from 'zustand';

import {
  deleteCompletedSession as deleteCompletedSessionDb,
  getCompletedSessionDetail,
  getWeeklyMuscleVolume,
  updateCompletedSessionDuration as updateCompletedSessionDurationDb,
  updateCompletedSessionNotes as updateCompletedSessionNotesDb,
  updateSessionMetadata as updateSessionMetadataDb,
  type UpdateSessionMetadataPatch,
} from '@/db/repositories/historyRepository';
import { getRoutineById } from '@/db/repositories/routineRepository';
import {
  addDropSetChild as addDropSetChildDb,
  addExercisesToSession,
  addMyoRepSet as addMyoRepSetDb,
  addSessionSet,
  applyDeloadToSessionAtomic,
  deleteSessionSetAtomic,
  discardSession,
  finishSession,
  getActiveSession,
  getHistoricalBestForExercise,
  getLatestBodyWeightKg,
  getPreviousSessionNotesForExerciseAsync,
  getRecentCompletedSessions,
  getWeeklyCompletedSummary,
  insertWarmupSets as insertWarmupSetsDb,
  linkSuperset as linkSupersetDb,
  removeSessionExercise,
  reorderSessionExercise,
  reorderSessionExercises,
  replaceSessionExercise as replaceSessionExerciseDb,
  restoreSessionSetAtomic,
  saveClockState,
  saveExerciseNotesByScopeAtomic,
  setSessionExerciseSkipped,
  startEmptySession as startEmptySessionDb,
  startSessionFromPastSession as startSessionFromPastSessionDb,
  startSessionFromRoutine as startSessionFromRoutineDb,
  unlinkSuperset as unlinkSupersetDb,
  type StartSessionFromRoutineOptions,
  type WarmupSetInsertInput,
  updateSessionExerciseNotes,
  updateSessionExerciseRestSec as updateSessionExerciseRestSecDb,
  updateSessionExerciseWeightUnit,
  updateSessionSetAtomic,
  updateSessionTotals,
  type SessionPrFlagsPatch,
  type SessionSetUpdatePatch,
} from '@/db/repositories/sessionRepository';
import {
  splitScopedNotesForStorage,
  type ScopedExerciseNote,
} from '@/domain/exerciseNotes';
import type { WeeklyMuscleVolumeItem } from '@/domain/history';
import { planSessionDeloadAdjustments } from '@/domain/mesocycleProgression';
import {
  adjustRestTimer,
  createInitialClockState,
  getTimerSnapshot,
  pauseRestTimer,
  pauseStopwatch,
  resetStopwatch,
  resolveAutoStartRest,
  resumeRestTimer,
  skipRestTimer,
  startRestTimer,
  startStopwatch,
  type ActiveClockState,
  type ClockMode,
  type SupersetPeerProgress,
} from '@/domain/clock';
import {
  estimateE1RM,
  evaluateSetPRs,
  type HistoricalBest,
} from '@/domain/prs';
import {
  computeRoutineDiff,
  type RoutineDiffResult,
} from '@/domain/routineDiff';
import {
  resolveDropClusterPendingState,
  resolveInitialSessionSetPrefill,
} from '@/domain/sessionTools';
import {
  resolveExerciseWeightUnit,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type SessionMetrics,
  type VolumeExerciseInput,
} from '@/domain/volume';
import {
  normalizeExerciseNotesForStorage,
  propagateRepsToFollowingSets,
  propagateWeightToFollowingSets,
  validateDistanceM,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
  validateRir,
} from '@/domain/validation';
import { computeProgressiveWarmupRestSec } from '@/domain/warmup';
import {
  cancelRestTimerNotification,
  playTimerCompleteFeedback,
  scheduleRestTimerNotification,
} from '@/services/timerFeedback';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import type {
  ActiveWorkoutSession,
  CompletedSessionSummary,
  PreviousSetReference,
  SessionExerciseItem,
  SessionSet,
  Side,
  WeeklySummaryStats,
} from '@/types/domain';

const EMPTY_METRICS: SessionMetrics = {
  totalVolumeKg: 0,
  workingSetsCount: 0,
  completedSetsCount: 0,
  weeklySetsByMuscle: {},
};

const EMPTY_WEEKLY: WeeklySummaryStats = {
  sessionsCount: 0,
  workingSetsCount: 0,
  totalVolumeKg: 0,
  prCount: 0,
};

export interface ToggleSetCompletedResult {
  readonly completed: boolean;
  readonly prLabels: readonly string[];
  readonly validationError?: string;
}

export interface DeletedSetUndoSnapshot {
  readonly sessionExerciseId: string;
  readonly exerciseName: string;
  readonly setSnapshot: SessionSet;
}

export type SetFieldPatch = Pick<
  SessionSetUpdatePatch,
  | 'setType'
  | 'side'
  | 'weightKg'
  | 'reps'
  | 'rir'
  | 'durationSec'
  | 'distanceM'
  | 'intensityValue'
  | 'parentSetId'
>;

export interface UpdateSetFieldsOptions {
  readonly propagateWeightDown?: boolean;
  readonly propagateRepsDown?: boolean;
}

interface ActiveSessionState {
  session: ActiveWorkoutSession | null;
  clock: ActiveClockState;
  metrics: SessionMetrics;
  isHydrated: boolean;
  isSessionScreenOpen: boolean;
  isMinimized: boolean;
  isSessionExiting: boolean;
  recentSessions: CompletedSessionSummary[];
  weeklySummary: WeeklySummaryStats;
  weeklyMuscleVolume: WeeklyMuscleVolumeItem[];
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  userBodyWeightKg: number | null;
  autoStartRest: boolean;
  hapticsEnabled: boolean;
  restWarningSec: number;
  myoRepRestSeconds: number;
  lastFinishedSummary: CompletedSessionSummary | null;
  lastFinishedRoutineDiff: RoutineDiffResult | null;
  lastFinishedRoutineName: string | null;
  deloadAppliedSessionId: string | null;

  hydrateActiveSession: () => void;
  refreshHistorySummary: () => void;
  setSessionScreenOpen: (open: boolean) => void;
  setMinimized: (minimized: boolean) => void;
  setSessionExiting: (exiting: boolean) => void;
  applyDeloadToActiveSession: (
    loadModifier?: number,
    setDelta?: number,
  ) => boolean;

  startEmptySession: (name?: string) => ActiveWorkoutSession;
  startSessionFromRoutine: (
    routineId: string,
    options?: StartSessionFromRoutineOptions,
  ) => ActiveWorkoutSession;
  startSessionFromPastSession: (
    pastSessionId: string,
    options?: StartSessionFromRoutineOptions,
  ) => ActiveWorkoutSession;
  addExercises: (exerciseIds: readonly string[]) => void;
  removeExercise: (sessionExerciseId: string) => void;
  reorderExercise: (sessionExerciseId: string, direction: 'up' | 'down') => void;
  reorderExercises: (orderedExerciseIds: readonly string[]) => readonly string[];
  replaceSessionExercise: (
    sessionExerciseId: string,
    newExerciseId: string,
  ) => boolean;
  toggleExerciseSkipped: (sessionExerciseId: string) => void;
  updateExerciseNotes: (
    sessionExerciseId: string,
    notes: string | readonly string[] | null,
  ) => void;
  updateExerciseScopedNotes: (
    sessionExerciseId: string,
    notes: readonly Pick<ScopedExerciseNote, 'scope' | 'text'>[],
  ) => void;
  refreshPreviousSessionNotesAsync: () => Promise<void>;
  setExerciseWeightUnitOverride: (
    sessionExerciseId: string,
    unit: WeightUnit | null,
  ) => void;
  updateExerciseRestSec: (sessionExerciseId: string, restSec: number) => void;
  linkSuperset: (exerciseAId: string, exerciseBId: string) => void;
  unlinkSuperset: (sessionExerciseId: string) => void;
  insertWarmupSets: (
    sessionExerciseId: string,
    warmupSets: readonly WarmupSetInsertInput[],
    replaceUncompletedWarmups: boolean,
  ) => void;

  addSet: (sessionExerciseId: string) => void;
  addDropSetChild: (sessionExerciseId: string, parentSetId: string) => void;
  addMyoRepSet: (sessionExerciseId: string, parentSetId: string) => void;
  deleteSet: (
    sessionExerciseId: string,
    setId: string,
  ) => DeletedSetUndoSnapshot | null;
  restoreSet: (snapshot: DeletedSetUndoSnapshot) => boolean;
  updateSetFields: (
    sessionExerciseId: string,
    setId: string,
    patch: SetFieldPatch,
    options?: UpdateSetFieldsOptions,
  ) => void;
  copyPreviousSetValues: (
    sessionExerciseId: string,
    setId: string,
    prev: PreviousSetReference,
  ) => void;
  toggleSetCompleted: (
    sessionExerciseId: string,
    setId: string,
  ) => ToggleSetCompletedResult;

  setClockMode: (mode: ClockMode) => void;
  startTimer: (durationSec?: number) => void;
  toggleTimerPause: () => void;
  adjustTimer: (deltaSec: number) => void;
  skipTimer: (resetToSec?: number) => void;
  completeTimerCountdown: () => void;
  toggleStopwatch: () => void;
  resetStopwatchAction: () => void;

  finishActiveSession: (options?: {
    notes?: string | null;
    removeIncompleteSets?: boolean;
    sessionDateIso?: string | null;
    gymName?: string | null;
    visibility?: import('@/domain/sessionMetadata').SessionVisibility;
    photoUri?: string | null;
  }) => CompletedSessionSummary | null;
  saveCompletedSessionNotes: (sessionId: string, notes: string | null) => void;
  saveCompletedSessionDuration: (sessionId: string, durationSec: number) => void;
  saveCompletedSessionMetadata: (
    sessionId: string,
    patch: UpdateSessionMetadataPatch,
  ) => void;
  deleteCompletedSession: (sessionId: string) => void;
  clearLastFinishedSummary: () => void;
  discardActiveSession: () => void;
}

function computeMetricsForSession(
  session: ActiveWorkoutSession | null,
  userBodyWeightKg: number | null,
): SessionMetrics {
  if (!session) {
    return EMPTY_METRICS;
  }

  return calculateSessionMetrics(
    session.exercises
      .filter((item) => !item.isSkipped)
      .map((item) => ({
        exercise: {
          trackingMode: item.exercise.trackingMode,
          dumbbellWeightMode: item.exercise.dumbbellWeightMode,
          primaryMuscle: item.exercise.primaryMuscle,
        },
        sets: item.sets.map((s) => ({
          setType: s.setType,
          weightKg: s.weightKg,
          reps: s.reps,
          isCompleted: s.isCompleted,
          parentSetId: s.parentSetId,
          side: s.side,
        })),
      })),
    userBodyWeightKg,
  );
}

function validateSetBeforeComplete(
  setItem: SessionSet,
  exerciseItem: SessionExerciseItem,
  userBodyWeightKg: number | null,
): string | null {
  const trackingMode = exerciseItem.exercise.trackingMode;
  switch (trackingMode) {
    case 'strength':
    case 'dumbbell': {
      const loadCheck = validateLoadKg(setItem.weightKg, {
        trackingMode,
        userBodyWeightKg,
      });
      const repsCheck = validateReps(setItem.reps);
      if (!loadCheck.ok || !repsCheck.ok) {
        return !loadCheck.ok && setItem.weightKg !== null
          ? loadCheck.error
          : !repsCheck.ok && setItem.reps !== null
            ? repsCheck.error
            : 'Inserisci carico e ripetizioni prima di completare la serie.';
      }
      return null;
    }

    case 'bodyweight': {
      if (setItem.weightKg !== null) {
        const loadCheck = validateLoadKg(setItem.weightKg, {
          trackingMode,
          userBodyWeightKg,
        });
        if (!loadCheck.ok) {
          return loadCheck.error;
        }
      }
      const repsCheck = validateReps(setItem.reps);
      if (!repsCheck.ok) {
        return setItem.reps !== null
          ? repsCheck.error
          : 'Inserisci le ripetizioni prima di completare la serie.';
      }
      return null;
    }

    case 'timed': {
      if (setItem.weightKg !== null) {
        const loadCheck = validateLoadKg(setItem.weightKg, {
          trackingMode,
          userBodyWeightKg,
        });
        if (!loadCheck.ok) {
          return loadCheck.error;
        }
      }
      const durCheck = validateDurationSec(setItem.durationSec);
      if (!durCheck.ok) {
        return setItem.durationSec !== null
          ? durCheck.error
          : 'Inserisci la durata in secondi prima di completare la serie.';
      }
      return null;
    }

    case 'cardio': {
      const durCheck =
        setItem.durationSec !== null
          ? validateDurationSec(setItem.durationSec)
          : null;
      const distCheck =
        setItem.distanceM !== null
          ? validateDistanceM(setItem.distanceM)
          : null;
      if (durCheck && !durCheck.ok) {
        return durCheck.error;
      }
      if (distCheck && !distCheck.ok) {
        return distCheck.error;
      }
      if (!durCheck?.ok && !distCheck?.ok) {
        return 'Inserisci durata o distanza prima di completare la serie.';
      }
      return null;
    }
  }
}

function buildEffectiveHistoricalBest(
  session: ActiveWorkoutSession,
  exerciseItem: SessionExerciseItem,
  excludeSetId: string,
  userBodyWeightKg: number | null,
): HistoricalBest {
  const exerciseMeta: VolumeExerciseInput = {
    trackingMode: exerciseItem.exercise.trackingMode,
    dumbbellWeightMode: exerciseItem.exercise.dumbbellWeightMode,
    primaryMuscle: exerciseItem.exercise.primaryMuscle,
  };

  const baseBest = getHistoricalBestForExercise(
    exerciseItem.exerciseId,
    session.id,
    exerciseMeta,
    userBodyWeightKg,
  );

  if (!baseBest.hasHistory) {
    return baseBest;
  }

  let maxEffectiveLoadKg = baseBest.maxEffectiveLoadKg;
  let maxE1rmKg = baseBest.maxE1rmKg;
  let maxSetVolumeKg = baseBest.maxSetVolumeKg;

  for (const ex of session.exercises) {
    if (ex.exerciseId !== exerciseItem.exerciseId || ex.isSkipped) {
      continue;
    }
    for (const s of ex.sets) {
      if (s.id === excludeSetId || !s.isCompleted || s.setType === 'W') {
        continue;
      }
      const reps = s.reps !== null && Number.isFinite(s.reps) ? s.reps : 0;
      if (reps <= 0) {
        continue;
      }

      const effLoad = getEffectiveLoadKg(s, exerciseMeta, userBodyWeightKg);
      const e1rm = estimateE1RM(effLoad, reps);
      const vol = roundClean(
        calculateSetVolumeKg(s, exerciseMeta, userBodyWeightKg),
        2,
      );

      if (
        effLoad > 0 &&
        (maxEffectiveLoadKg === null || effLoad > maxEffectiveLoadKg)
      ) {
        maxEffectiveLoadKg = effLoad;
      }
      if (e1rm !== null && (maxE1rmKg === null || e1rm > maxE1rmKg)) {
        maxE1rmKg = e1rm;
      }
      if (vol > 0 && (maxSetVolumeKg === null || vol > maxSetVolumeKg)) {
        maxSetVolumeKg = vol;
      }
    }
  }

  return {
    hasHistory: true,
    maxEffectiveLoadKg,
    maxE1rmKg,
    maxSetVolumeKg,
  };
}

function isSingleSide(side: Side): boolean {
  return side === 'left' || side === 'right';
}

function countWorkingSetsInExercise(item: SessionExerciseItem): number {
  if (
    item.exercise.trackingMode === 'cardio' ||
    item.exercise.trackingMode === 'timed'
  ) {
    return 0;
  }

  let total = 0;
  for (const s of item.sets) {
    if (!s.isCompleted || s.setType === 'W' || s.setType === 'D' || s.parentSetId) {
      continue;
    }
    const hasPositiveReps =
      s.reps !== null && Number.isFinite(s.reps) && s.reps > 0;
    if (!hasPositiveReps) {
      continue;
    }
    total += isSingleSide(s.side) ? 0.5 : 1;
  }
  return roundClean(total, 1);
}

function countPlannedWorkingSetsInExercise(item: SessionExerciseItem): number {
  if (
    item.exercise.trackingMode === 'cardio' ||
    item.exercise.trackingMode === 'timed'
  ) {
    return 0;
  }

  let total = 0;
  for (const s of item.sets) {
    if (s.setType === 'W' || s.setType === 'D' || s.parentSetId) {
      continue;
    }
    total += isSingleSide(s.side) ? 0.5 : 1;
  }
  return roundClean(total, 1);
}

interface PrFlags {
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
}

function recalculateExercisePRsInSession(
  session: ActiveWorkoutSession,
  exerciseId: string,
  exerciseMeta: VolumeExerciseInput,
  userBodyWeightKg: number | null,
): {
  nextSession: ActiveWorkoutSession;
  changedFlagsBySetId: Map<string, PrFlags>;
} {
  const historicalBest = getHistoricalBestForExercise(
    exerciseId,
    session.id,
    exerciseMeta,
    userBodyWeightKg,
  );

  interface OrderedCompletedSet {
    readonly set: SessionSet;
    readonly exSortOrder: number;
  }

  const completedSets: OrderedCompletedSet[] = [];
  for (const ex of session.exercises) {
    if (ex.exerciseId !== exerciseId || ex.isSkipped) {
      continue;
    }
    for (const s of ex.sets) {
      if (s.isCompleted) {
        completedSets.push({ set: s, exSortOrder: ex.sortOrder });
      }
    }
  }

  completedSets.sort((a, b) => {
    const timeA = a.set.completedAtMs ?? Number.MAX_SAFE_INTEGER;
    const timeB = b.set.completedAtMs ?? Number.MAX_SAFE_INTEGER;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    if (a.exSortOrder !== b.exSortOrder) {
      return a.exSortOrder - b.exSortOrder;
    }
    return a.set.setOrder - b.set.setOrder;
  });

  let runningMaxLoad = historicalBest.maxEffectiveLoadKg;
  let runningMaxE1rm = historicalBest.maxE1rmKg;
  let runningMaxSetVolume = historicalBest.maxSetVolumeKg;

  const computedFlagsBySetId = new Map<string, PrFlags>();
  const changedFlagsBySetId = new Map<string, PrFlags>();

  for (const entry of completedSets) {
    const s = entry.set;
    const runningBest: HistoricalBest = {
      hasHistory: historicalBest.hasHistory,
      maxEffectiveLoadKg: runningMaxLoad,
      maxE1rmKg: runningMaxE1rm,
      maxSetVolumeKg: runningMaxSetVolume,
    };

    const prEval = evaluateSetPRs(
      {
        setType: s.setType,
        weightKg: s.weightKg,
        reps: s.reps,
        isCompleted: true,
        parentSetId: s.parentSetId,
        side: s.side,
      },
      exerciseMeta,
      runningBest,
      userBodyWeightKg,
    );

    const nextFlags: PrFlags = {
      isPrWeight: prEval.isPrWeight,
      isPrE1rm: prEval.isPrE1rm,
      isPrSetVolume: prEval.isPrSetVolume,
    };
    computedFlagsBySetId.set(s.id, nextFlags);

    if (
      s.isPrWeight !== nextFlags.isPrWeight ||
      s.isPrE1rm !== nextFlags.isPrE1rm ||
      s.isPrSetVolume !== nextFlags.isPrSetVolume
    ) {
      changedFlagsBySetId.set(s.id, nextFlags);
    }

    if (historicalBest.hasHistory && s.setType !== 'W') {
      if (
        prEval.effectiveLoadKg > 0 &&
        (runningMaxLoad === null || prEval.effectiveLoadKg > runningMaxLoad)
      ) {
        runningMaxLoad = prEval.effectiveLoadKg;
      }
      if (
        prEval.e1rmKg !== null &&
        (runningMaxE1rm === null || prEval.e1rmKg > runningMaxE1rm)
      ) {
        runningMaxE1rm = prEval.e1rmKg;
      }
      if (
        prEval.setVolumeKg > 0 &&
        (runningMaxSetVolume === null ||
          prEval.setVolumeKg > runningMaxSetVolume)
      ) {
        runningMaxSetVolume = prEval.setVolumeKg;
      }
    }
  }

  if (changedFlagsBySetId.size === 0) {
    return { nextSession: session, changedFlagsBySetId };
  }

  const nextSession: ActiveWorkoutSession = {
    ...session,
    exercises: session.exercises.map((ex) => {
      if (ex.exerciseId !== exerciseId || ex.isSkipped) {
        return ex;
      }
      return {
        ...ex,
        sets: ex.sets.map((s) => {
          const updatedFlags = computedFlagsBySetId.get(s.id);
          if (!updatedFlags) {
            return s;
          }
          return {
            ...s,
            isPrWeight: updatedFlags.isPrWeight,
            isPrE1rm: updatedFlags.isPrE1rm,
            isPrSetVolume: updatedFlags.isPrSetVolume,
          };
        }),
      };
    }),
  };

  return { nextSession, changedFlagsBySetId };
}

function triggerImpactHaptic(
  enabled: boolean,
  style: Haptics.ImpactFeedbackStyle,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(style).catch(() => {});
}

function triggerNotificationHaptic(
  enabled: boolean,
  type: Haptics.NotificationFeedbackType,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.notificationAsync(type).catch(() => {});
}

export const useActiveSessionStore = create<ActiveSessionState>((set, get) => {
  const persistClock = (nextClock: ActiveClockState) => {
    set({ clock: nextClock });
    if (get().session) {
      try {
        saveClockState(nextClock);
      } catch {
        // Ignore transient write issues
      }
    }
  };

  return {
    session: null,
    clock: createInitialClockState({ defaultTimerSec: 90 }),
    metrics: EMPTY_METRICS,
    isHydrated: false,
    isSessionScreenOpen: false,
    isMinimized: true,
    isSessionExiting: false,
    recentSessions: [],
    weeklySummary: EMPTY_WEEKLY,
    weeklyMuscleVolume: [],
    globalWeightUnit: 'kg',
    globalDistanceUnit: 'km',
    userBodyWeightKg: null,
    autoStartRest: true,
    hapticsEnabled: true,
    restWarningSec: 3,
    myoRepRestSeconds: 15,
    lastFinishedSummary: null,
    lastFinishedRoutineDiff: null,
    lastFinishedRoutineName: null,
    deloadAppliedSessionId: null,

    hydrateActiveSession: () => {
      const settings = useSettingsStore.getState().settings;
      const globalWeightUnit = settings.weight_unit;
      const globalDistanceUnit = settings.distance_unit;
      const autoStartRest = settings.auto_start_rest;
      const hapticsEnabled = settings.haptics_enabled;
      const restWarningSec = settings.rest_countdown_warning_sec;
      const myoRepRestSeconds = settings.myo_rep_rest_sec;
      const defaultRestSec =
        settings.default_rest_sec > 0 ? settings.default_rest_sec : 120;
      const userBodyWeightKg =
        settings.user_bodyweight_kg ?? getLatestBodyWeightKg();

      const hydrated = getActiveSession();
      const recentSessions = getRecentCompletedSessions(5);
      const weeklySummary = getWeeklyCompletedSummary();
      const weeklyMuscleVolume = getWeeklyMuscleVolume();

      if (!hydrated) {
        cancelRestTimerNotification().catch(() => {});
        set({
          session: null,
          clock: createInitialClockState({ defaultTimerSec: defaultRestSec }),
          metrics: EMPTY_METRICS,
          isHydrated: true,
          recentSessions,
          weeklySummary,
          weeklyMuscleVolume,
          globalWeightUnit,
          globalDistanceUnit,
          userBodyWeightKg,
          autoStartRest,
          hapticsEnabled,
          restWarningSec,
          myoRepRestSeconds,
          deloadAppliedSessionId: null,
        });
        return;
      }

      const nowMs = Date.now();
      let resolvedClock = hydrated.clock;
      if (resolvedClock.timerStatus === 'running') {
        const snapshot = getTimerSnapshot(resolvedClock, nowMs, restWarningSec);
        if (snapshot.isFinished) {
          resolvedClock = skipRestTimer(resolvedClock, nowMs);
          saveClockState(resolvedClock);
          cancelRestTimerNotification().catch(() => {});
        } else {
          scheduleRestTimerNotification(
            resolvedClock.timerTargetEndAtMs,
            settings.notifications_enabled,
          ).catch(() => {});
        }
      } else {
        cancelRestTimerNotification().catch(() => {});
      }

      const metrics = computeMetricsForSession(
        hydrated.session,
        userBodyWeightKg,
      );

      const prevSessionId = get().session?.id ?? null;
      set({
        session: hydrated.session,
        clock: resolvedClock,
        metrics,
        isHydrated: true,
        recentSessions,
        weeklySummary,
        weeklyMuscleVolume,
        globalWeightUnit,
        globalDistanceUnit,
        userBodyWeightKg,
        autoStartRest,
        hapticsEnabled,
        restWarningSec,
        myoRepRestSeconds,
        ...(prevSessionId !== hydrated.session.id
          ? {
              deloadAppliedSessionId: null,
            }
          : {}),
      });
    },

    refreshHistorySummary: () => {
      set({
        recentSessions: getRecentCompletedSessions(5),
        weeklySummary: getWeeklyCompletedSummary(),
        weeklyMuscleVolume: getWeeklyMuscleVolume(),
      });
    },

    setSessionScreenOpen: (open) => {
      const state = get();
      const nextMinimized = !open;
      const nextExiting = open ? false : state.isSessionExiting;
      if (
        state.isSessionScreenOpen === open &&
        state.isMinimized === nextMinimized &&
        state.isSessionExiting === nextExiting
      ) {
        return;
      }
      set({
        isSessionScreenOpen: open,
        isMinimized: nextMinimized,
        isSessionExiting: nextExiting,
      });
    },

    setMinimized: (minimized) => {
      const state = get();
      const nextOpen = !minimized;
      const nextExiting = !minimized ? false : state.isSessionExiting;
      if (
        state.isMinimized === minimized &&
        state.isSessionScreenOpen === nextOpen &&
        state.isSessionExiting === nextExiting
      ) {
        return;
      }
      set({
        isMinimized: minimized,
        isSessionScreenOpen: nextOpen,
        isSessionExiting: nextExiting,
      });
    },

    setSessionExiting: (exiting) => {
      const state = get();
      const nextMinimized = exiting ? true : state.isMinimized;
      const nextOpen = exiting ? false : state.isSessionScreenOpen;
      if (
        state.isSessionExiting === exiting &&
        state.isMinimized === nextMinimized &&
        state.isSessionScreenOpen === nextOpen
      ) {
        return;
      }
      set({
        isSessionExiting: exiting,
        isMinimized: nextMinimized,
        isSessionScreenOpen: nextOpen,
      });
    },

    applyDeloadToActiveSession: (loadModifier, setDelta) => {
      const state = get();
      const current = state.session;
      if (!current || state.deloadAppliedSessionId === current.id) {
        return false;
      }

      const plan = planSessionDeloadAdjustments({
        exercises: current.exercises.map((ex) => ({
          id: ex.id,
          isSkipped: ex.isSkipped,
          weightUnitOverride: ex.weightUnitOverride,
          trackingMode: ex.exercise.trackingMode,
          sets: ex.sets.map((s) => ({
            id: s.id,
            setType: s.setType,
            parentSetId: s.parentSetId,
            weightKg: s.weightKg,
            isCompleted: s.isCompleted,
          })),
          previousSets: ex.previousSets,
        })),
        globalWeightUnit: state.globalWeightUnit,
        loadModifier,
        setDelta,
      });

      const updatedSession =
        plan.weightUpdates.length > 0 || plan.removeSetIds.length > 0
          ? applyDeloadToSessionAtomic(current.id, plan)
          : current;

      const metrics = computeMetricsForSession(
        updatedSession,
        state.userBodyWeightKg,
      );

      set({
        session: updatedSession,
        metrics,
        deloadAppliedSessionId: current.id,
      });

      triggerNotificationHaptic(
        state.hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );
      useUiPreviewStore.getState().showToast({
        title: 'Deload applicato',
        subtitle: '-15% carico · -1 serie',
        symbol: 'arrow.down.circle.fill',
        tone: 'neutral',
      });
      return true;
    },

    startEmptySession: (name) => {
      const hydrated = startEmptySessionDb(name);
      const userBodyWeightKg = getLatestBodyWeightKg();
      const metrics = computeMetricsForSession(
        hydrated.session,
        userBodyWeightKg,
      );

      set({
        session: hydrated.session,
        clock: hydrated.clock,
        metrics,
        userBodyWeightKg,
        isSessionExiting: false,
        lastFinishedSummary: null,
        lastFinishedRoutineDiff: null,
        lastFinishedRoutineName: null,
        deloadAppliedSessionId: null,
      });

      return hydrated.session;
    },

    startSessionFromRoutine: (routineId, options) => {
      const hydrated = startSessionFromRoutineDb(routineId, options);
      const userBodyWeightKg = getLatestBodyWeightKg();
      const metrics = computeMetricsForSession(
        hydrated.session,
        userBodyWeightKg,
      );

      set({
        session: hydrated.session,
        clock: hydrated.clock,
        metrics,
        userBodyWeightKg,
        isSessionExiting: false,
        lastFinishedSummary: null,
        lastFinishedRoutineDiff: null,
        lastFinishedRoutineName: null,
        deloadAppliedSessionId: null,
      });

      return hydrated.session;
    },

    startSessionFromPastSession: (pastSessionId, options) => {
      const hydrated = startSessionFromPastSessionDb(pastSessionId, options);
      const userBodyWeightKg = getLatestBodyWeightKg();
      const metrics = computeMetricsForSession(
        hydrated.session,
        userBodyWeightKg,
      );

      set({
        session: hydrated.session,
        clock: hydrated.clock,
        metrics,
        userBodyWeightKg,
        isSessionExiting: false,
        lastFinishedSummary: null,
        lastFinishedRoutineDiff: null,
        lastFinishedRoutineName: null,
        deloadAppliedSessionId: null,
      });

      return hydrated.session;
    },

    addExercises: (exerciseIds) => {
      const current = get().session;
      if (!current || exerciseIds.length === 0) {
        return;
      }
      const updated = addExercisesToSession(current.id, exerciseIds);
      const metrics = computeMetricsForSession(
        updated,
        get().userBodyWeightKg,
      );
      set({ session: updated, metrics });
    },

    removeExercise: (sessionExerciseId) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const updated = removeSessionExercise(current.id, sessionExerciseId);
      const metrics = computeMetricsForSession(
        updated,
        get().userBodyWeightKg,
      );
      updateSessionTotals(
        updated.id,
        metrics.totalVolumeKg,
        metrics.workingSetsCount,
      );
      set({ session: updated, metrics });
    },

    reorderExercise: (sessionExerciseId, direction) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const updated = reorderSessionExercise(
        current.id,
        sessionExerciseId,
        direction,
      );
      set({ session: updated });
    },

    reorderExercises: (orderedExerciseIds) => {
      const state = get();
      const current = state.session;
      if (!current || orderedExerciseIds.length === 0) {
        return [];
      }
      const result = reorderSessionExercises(current.id, orderedExerciseIds);
      set({ session: result.session });
      if (result.detachedSupersetGroupIds.length > 0) {
        useUiPreviewStore.getState().showToast({
          title: 'Ordine aggiornato',
          subtitle: 'Superserie non adiacente scollegata',
          symbol: 'link',
          tone: 'neutral',
        });
      }
      return result.detachedSupersetGroupIds;
    },

    replaceSessionExercise: (sessionExerciseId, newExerciseId) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return false;
      }
      const existingItem = current.exercises.find(
        (ex) => ex.id === sessionExerciseId,
      );
      if (!existingItem || existingItem.exerciseId === newExerciseId) {
        return false;
      }

      const updated = replaceSessionExerciseDb(
        current.id,
        sessionExerciseId,
        newExerciseId,
        state.userBodyWeightKg,
      );
      const metrics = computeMetricsForSession(updated, state.userBodyWeightKg);
      updateSessionTotals(
        updated.id,
        metrics.totalVolumeKg,
        metrics.workingSetsCount,
      );
      set({
        session: updated,
        metrics,
      });

      const replacedItem = updated.exercises.find(
        (ex) => ex.id === sessionExerciseId,
      );
      triggerNotificationHaptic(
        state.hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );
      useUiPreviewStore.getState().showToast({
        title: 'Esercizio sostituito',
        subtitle: replacedItem?.exercise.name,
        symbol: 'arrow.triangle.2.circlepath',
        tone: 'positive',
      });
      return true;
    },

    toggleExerciseSkipped: (sessionExerciseId) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const target = current.exercises.find((e) => e.id === sessionExerciseId);
      if (!target) {
        return;
      }
      const nextSkipped = !target.isSkipped;
      setSessionExerciseSkipped(current.id, sessionExerciseId, nextSkipped);

      const nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: Date.now(),
        exercises: current.exercises.map((item) =>
          item.id === sessionExerciseId
            ? { ...item, isSkipped: nextSkipped }
            : item,
        ),
      };
      const metrics = computeMetricsForSession(
        nextSession,
        get().userBodyWeightKg,
      );
      updateSessionTotals(
        current.id,
        metrics.totalVolumeKg,
        metrics.workingSetsCount,
      );
      set({ session: nextSession, metrics });
    },

    updateExerciseNotes: (sessionExerciseId, notes) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const normalized = normalizeExerciseNotesForStorage(notes);
      updateSessionExerciseNotes(current.id, sessionExerciseId, normalized);

      set({
        session: {
          ...current,
          updatedAtMs: Date.now(),
          exercises: current.exercises.map((item) =>
            item.id === sessionExerciseId
              ? { ...item, notes: normalized }
              : item,
          ),
        },
      });
    },

    updateExerciseScopedNotes: (sessionExerciseId, notes) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const target = current.exercises.find(
        (ex) => ex.id === sessionExerciseId,
      );
      if (!target) {
        return;
      }

      const canPersistTemplate =
        current.templateDayId !== null &&
        Boolean(target.templateExerciseId);

      const serialized = splitScopedNotesForStorage(notes, {
        allowTemplateScope: canPersistTemplate,
      });

      saveExerciseNotesByScopeAtomic({
        sessionId: current.id,
        sessionExerciseId,
        exerciseId: target.exerciseId,
        templateExerciseId: target.templateExerciseId ?? null,
        pinnedNotes: serialized.pinnedNotes,
        templateNotes: serialized.templateNotes,
        sessionNotes: serialized.sessionNotes,
        persistTemplateNotes: canPersistTemplate,
      });

      const templateChanged =
        canPersistTemplate &&
        (target.templateNotes ?? null) !== serialized.templateNotes;

      set({
        session: {
          ...current,
          updatedAtMs: Date.now(),
          exercises: current.exercises.map((item) => {
            if (item.id === sessionExerciseId) {
              return {
                ...item,
                notes: serialized.sessionNotes,
                pinnedNotes: serialized.pinnedNotes,
                templateNotes: canPersistTemplate
                  ? serialized.templateNotes
                  : (item.templateNotes ?? null),
                exercise: {
                  ...item.exercise,
                  pinnedNotes: serialized.pinnedNotes,
                },
              };
            }
            if (item.exerciseId === target.exerciseId) {
              return {
                ...item,
                pinnedNotes: serialized.pinnedNotes,
                exercise: {
                  ...item.exercise,
                  pinnedNotes: serialized.pinnedNotes,
                },
              };
            }
            return item;
          }),
        },
      });

      if (templateChanged) {
        useRoutineStore.getState().reloadRoutines();
      }
    },

    refreshPreviousSessionNotesAsync: async () => {
      const current = get().session;
      if (!current || current.exercises.length === 0) {
        return;
      }
      const sessionId = current.id;
      const entries = await Promise.all(
        current.exercises.map(async (ex) => ({
          id: ex.id,
          notes: await getPreviousSessionNotesForExerciseAsync(
            ex.exerciseId,
            sessionId,
          ),
        })),
      );
      const latest = get().session;
      if (!latest || latest.id !== sessionId) {
        return;
      }
      const notesById = new Map(entries.map((entry) => [entry.id, entry.notes]));
      set({
        session: {
          ...latest,
          exercises: latest.exercises.map((item) => {
            const fetched = notesById.get(item.id);
            if (!fetched) {
              return item;
            }
            return {
              ...item,
              previousSessionNotes: fetched,
            };
          }),
        },
      });
    },

    setExerciseWeightUnitOverride: (sessionExerciseId, unit) => {
      const current = get().session;
      if (!current) {
        return;
      }
      updateSessionExerciseWeightUnit(current.id, sessionExerciseId, unit);

      set({
        session: {
          ...current,
          updatedAtMs: Date.now(),
          exercises: current.exercises.map((item) =>
            item.id === sessionExerciseId
              ? { ...item, weightUnitOverride: unit }
              : item,
          ),
        },
      });
    },

    updateExerciseRestSec: (sessionExerciseId, restSec) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const safeRestSec = Math.max(0, Math.round(restSec));
      updateSessionExerciseRestSecDb(current.id, sessionExerciseId, safeRestSec);

      set({
        session: {
          ...current,
          updatedAtMs: Date.now(),
          exercises: current.exercises.map((item) =>
            item.id === sessionExerciseId
              ? { ...item, restSec: safeRestSec }
              : item,
          ),
        },
      });
    },

    linkSuperset: (exerciseAId, exerciseBId) => {
      const current = get().session;
      if (!current || exerciseAId === exerciseBId) {
        return;
      }
      const updated = linkSupersetDb(current.id, exerciseAId, exerciseBId);
      set({ session: updated });
      triggerImpactHaptic(
        get().hapticsEnabled,
        Haptics.ImpactFeedbackStyle.Medium,
      );
      useUiPreviewStore.getState().showToast({
        title: 'Superserie collegata',
        subtitle: 'Il recupero partirà a fine giro',
        symbol: 'link',
        tone: 'positive',
      });
    },

    unlinkSuperset: (sessionExerciseId) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const updated = unlinkSupersetDb(current.id, sessionExerciseId);
      set({ session: updated });
      triggerImpactHaptic(
        get().hapticsEnabled,
        Haptics.ImpactFeedbackStyle.Light,
      );
      useUiPreviewStore.getState().showToast({
        title: 'Superserie scollegata',
        symbol: 'link',
        tone: 'neutral',
      });
    },

    insertWarmupSets: (
      sessionExerciseId,
      warmupSets,
      replaceUncompletedWarmups,
    ) => {
      const current = get().session;
      if (!current || warmupSets.length === 0) {
        return;
      }
      const updated = insertWarmupSetsDb(
        current.id,
        sessionExerciseId,
        warmupSets,
        replaceUncompletedWarmups,
      );
      const metrics = computeMetricsForSession(
        updated,
        get().userBodyWeightKg,
      );
      set({ session: updated, metrics });
      triggerNotificationHaptic(
        get().hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );
    },

    addSet: (sessionExerciseId) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const exItem = current.exercises.find((e) => e.id === sessionExerciseId);
      if (!exItem) {
        return;
      }

      const lastSet = exItem.sets[exItem.sets.length - 1];
      let nextSide: Side = 'both';
      if (exItem.exercise.isUnilateral) {
        nextSide = lastSet?.side === 'left' ? 'right' : 'left';
      }

      const existingWorkingSets = exItem.sets.filter(
        (s) => s.setType !== 'W' && s.parentSetId === null,
      );
      const prevWorkingSets = exItem.previousSets.filter(
        (p) => p.setType !== 'W',
      );
      const matchedPrev = prevWorkingSets[existingWorkingSets.length];
      const lastWorkingSet =
        existingWorkingSets[existingWorkingSets.length - 1];
      const prefill = resolveInitialSessionSetPrefill({
        trackingMode: exItem.exercise.trackingMode,
        previousWeightKg:
          matchedPrev?.weightKg ?? lastWorkingSet?.weightKg ?? null,
        previousReps: matchedPrev?.reps,
      });

      const created = addSessionSet(current.id, sessionExerciseId, {
        setType: 'N',
        side: nextSide,
        weightKg: prefill.weightKg,
        reps: prefill.reps,
      });

      const nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: Date.now(),
        exercises: current.exercises.map((item) =>
          item.id === sessionExerciseId
            ? { ...item, sets: [...item.sets, created] }
            : item,
        ),
      };

      set({ session: nextSession });
    },

    addDropSetChild: (sessionExerciseId, parentSetId) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return;
      }
      const exItem = current.exercises.find((e) => e.id === sessionExerciseId);
      if (!exItem) {
        return;
      }
      const effectiveUnit = resolveExerciseWeightUnit(
        exItem.weightUnitOverride,
        state.globalWeightUnit,
      );
      const updated = addDropSetChildDb(
        current.id,
        sessionExerciseId,
        parentSetId,
        effectiveUnit,
      );
      set({ session: updated });
      triggerImpactHaptic(
        state.hapticsEnabled,
        Haptics.ImpactFeedbackStyle.Light,
      );
    },

    addMyoRepSet: (sessionExerciseId, parentSetId) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return;
      }
      const updated = addMyoRepSetDb(
        current.id,
        sessionExerciseId,
        parentSetId,
      );
      set({ session: updated });
      triggerImpactHaptic(
        state.hapticsEnabled,
        Haptics.ImpactFeedbackStyle.Light,
      );
    },

    deleteSet: (sessionExerciseId, setId) => {
      const current = get().session;
      if (!current) {
        return null;
      }

      const targetEx = current.exercises.find(
        (e) => e.id === sessionExerciseId,
      );
      const targetSet = targetEx?.sets.find((s) => s.id === setId);
      if (!targetEx || !targetSet) {
        return null;
      }

      const deletedAnyCompleted = targetEx.sets.some(
        (s) => (s.id === setId || s.parentSetId === setId) && s.isCompleted,
      );

      let nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: Date.now(),
        exercises: current.exercises.map((item) => {
          if (item.id !== sessionExerciseId) {
            return item;
          }
          const filtered = item.sets
            .filter((s) => s.id !== setId && s.parentSetId !== setId)
            .map((s, idx) => ({ ...s, setOrder: idx }));
          return { ...item, sets: filtered };
        }),
      };

      const userBodyWeightKg = get().userBodyWeightKg;
      const siblingPrUpdates: { setId: string; flags: SessionPrFlagsPatch }[] =
        [];

      if (deletedAnyCompleted) {
        const exerciseMeta: VolumeExerciseInput = {
          trackingMode: targetEx.exercise.trackingMode,
          dumbbellWeightMode: targetEx.exercise.dumbbellWeightMode,
          primaryMuscle: targetEx.exercise.primaryMuscle,
        };
        const {
          nextSession: recalculatedSession,
          changedFlagsBySetId,
        } = recalculateExercisePRsInSession(
          nextSession,
          targetEx.exerciseId,
          exerciseMeta,
          userBodyWeightKg,
        );
        nextSession = recalculatedSession;
        for (const [changedId, flags] of changedFlagsBySetId.entries()) {
          siblingPrUpdates.push({ setId: changedId, flags });
        }
      }

      const metrics = computeMetricsForSession(nextSession, userBodyWeightKg);

      deleteSessionSetAtomic({
        sessionId: current.id,
        sessionExerciseId,
        setId,
        siblingPrUpdates,
        totals: {
          totalVolumeKg: metrics.totalVolumeKg,
          workingSetsCount: metrics.workingSetsCount,
        },
      });

      set({
        session: nextSession,
        metrics,
      });

      return {
        sessionExerciseId,
        exerciseName: targetEx.exercise.name,
        setSnapshot: { ...targetSet },
      };
    },

    restoreSet: (snapshot) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return false;
      }

      const targetEx = current.exercises.find(
        (e) => e.id === snapshot.sessionExerciseId,
      );
      if (!targetEx) {
        return false;
      }

      if (targetEx.sets.some((s) => s.id === snapshot.setSnapshot.id)) {
        return false;
      }

      const safeParentSetId =
        snapshot.setSnapshot.parentSetId !== null &&
        targetEx.sets.some((s) => s.id === snapshot.setSnapshot.parentSetId)
          ? snapshot.setSnapshot.parentSetId
          : null;

      const insertIndex = Math.max(
        0,
        Math.min(snapshot.setSnapshot.setOrder, targetEx.sets.length),
      );
      const restoredBase: SessionSet = {
        ...snapshot.setSnapshot,
        parentSetId: safeParentSetId,
        setOrder: insertIndex,
      };

      const nextSets = [...targetEx.sets];
      nextSets.splice(insertIndex, 0, restoredBase);
      const reindexedSets = nextSets.map((s, idx) => ({ ...s, setOrder: idx }));
      const orderedSetIds = reindexedSets.map((s) => s.id);

      let nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: Date.now(),
        exercises: current.exercises.map((item) =>
          item.id === snapshot.sessionExerciseId
            ? { ...item, sets: reindexedSets }
            : item,
        ),
      };

      const userBodyWeightKg = state.userBodyWeightKg;
      const siblingPrUpdates: { setId: string; flags: SessionPrFlagsPatch }[] =
        [];
      let finalRestoredSet: SessionSet = {
        ...restoredBase,
        setOrder: insertIndex,
      };

      if (restoredBase.isCompleted) {
        const exerciseMeta: VolumeExerciseInput = {
          trackingMode: targetEx.exercise.trackingMode,
          dumbbellWeightMode: targetEx.exercise.dumbbellWeightMode,
          primaryMuscle: targetEx.exercise.primaryMuscle,
        };
        const {
          nextSession: recalculatedSession,
          changedFlagsBySetId,
        } = recalculateExercisePRsInSession(
          nextSession,
          targetEx.exerciseId,
          exerciseMeta,
          userBodyWeightKg,
        );
        nextSession = recalculatedSession;

        const restoredFlags = changedFlagsBySetId.get(restoredBase.id);
        if (restoredFlags) {
          finalRestoredSet = {
            ...finalRestoredSet,
            isPrWeight: restoredFlags.isPrWeight,
            isPrE1rm: restoredFlags.isPrE1rm,
            isPrSetVolume: restoredFlags.isPrSetVolume,
          };
        }

        for (const [changedId, flags] of changedFlagsBySetId.entries()) {
          if (changedId !== restoredBase.id) {
            siblingPrUpdates.push({ setId: changedId, flags });
          }
        }
      }

      const metrics = computeMetricsForSession(nextSession, userBodyWeightKg);

      restoreSessionSetAtomic({
        sessionId: current.id,
        sessionExerciseId: snapshot.sessionExerciseId,
        setSnapshot: finalRestoredSet,
        orderedSetIds,
        siblingPrUpdates,
        totals: {
          totalVolumeKg: metrics.totalVolumeKg,
          workingSetsCount: metrics.workingSetsCount,
        },
      });

      set({ session: nextSession, metrics });
      triggerImpactHaptic(
        state.hapticsEnabled,
        Haptics.ImpactFeedbackStyle.Light,
      );
      return true;
    },

    updateSetFields: (sessionExerciseId, setId, patch, options) => {
      const current = get().session;
      if (!current) {
        return;
      }
      const exItem = current.exercises.find((e) => e.id === sessionExerciseId);
      const existingSet = exItem?.sets.find((s) => s.id === setId);
      if (!exItem || !existingSet) {
        return;
      }

      const mergedSet: SessionSet = {
        ...existingSet,
        ...(patch.setType !== undefined ? { setType: patch.setType } : {}),
        ...(patch.side !== undefined ? { side: patch.side } : {}),
        ...(patch.weightKg !== undefined ? { weightKg: patch.weightKg } : {}),
        ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
        ...(patch.rir !== undefined ? { rir: patch.rir } : {}),
        ...(patch.durationSec !== undefined
          ? { durationSec: patch.durationSec }
          : {}),
        ...(patch.distanceM !== undefined
          ? { distanceM: patch.distanceM }
          : {}),
        ...(patch.intensityValue !== undefined
          ? { intensityValue: patch.intensityValue }
          : {}),
        ...(patch.parentSetId !== undefined
          ? { parentSetId: patch.parentSetId }
          : {}),
      };

      let dbPatch: SessionSetUpdatePatch = { ...patch };
      let finalSet: SessionSet = mergedSet;

      if (mergedSet.isCompleted) {
        const validationError = validateSetBeforeComplete(
          mergedSet,
          exItem,
          get().userBodyWeightKg,
        );
        if (validationError !== null) {
          dbPatch = {
            ...dbPatch,
            isCompleted: false,
            completedAtMs: null,
            isPrWeight: false,
            isPrE1rm: false,
            isPrSetVolume: false,
          };
          finalSet = {
            ...mergedSet,
            isCompleted: false,
            completedAtMs: null,
            isPrWeight: false,
            isPrE1rm: false,
            isPrSetVolume: false,
          };
        }
      }

      let workingSets: SessionSet[] = exItem.sets.map((s) =>
        s.id === setId ? finalSet : s,
      );
      const extraUpdatesBySetId = new Map<string, SessionSetUpdatePatch>();

      if (
        options?.propagateWeightDown === true &&
        patch.weightKg !== undefined
      ) {
        const weightProp = propagateWeightToFollowingSets(
          workingSets,
          setId,
          patch.weightKg,
        );
        workingSets = weightProp.sets;
        for (const targetId of weightProp.cascadedSetIds) {
          const prevPatch = extraUpdatesBySetId.get(targetId) ?? {};
          extraUpdatesBySetId.set(targetId, {
            ...prevPatch,
            weightKg: patch.weightKg,
          });
        }
      }

      if (options?.propagateRepsDown === true && patch.reps !== undefined) {
        const repsProp = propagateRepsToFollowingSets(
          workingSets,
          setId,
          patch.reps,
        );
        workingSets = repsProp.sets;
        for (const targetId of repsProp.cascadedSetIds) {
          const prevPatch = extraUpdatesBySetId.get(targetId) ?? {};
          extraUpdatesBySetId.set(targetId, {
            ...prevPatch,
            reps: patch.reps,
          });
        }
      }

      const extraSetUpdates =
        extraUpdatesBySetId.size > 0
          ? Array.from(extraUpdatesBySetId.entries()).map(
              ([targetId, targetPatch]) => ({
                setId: targetId,
                patch: targetPatch,
              }),
            )
          : undefined;

      const nowMs = Date.now();
      let nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: nowMs,
        exercises: current.exercises.map((item) =>
          item.id === sessionExerciseId
            ? {
                ...item,
                sets: workingSets,
              }
            : item,
        ),
      };

      const userBodyWeightKg = get().userBodyWeightKg;
      const affectsTotalsOrPrs =
        existingSet.isCompleted || finalSet.isCompleted;
      const siblingPrUpdates: { setId: string; flags: SessionPrFlagsPatch }[] =
        [];

      if (affectsTotalsOrPrs) {
        const exerciseMeta: VolumeExerciseInput = {
          trackingMode: exItem.exercise.trackingMode,
          dumbbellWeightMode: exItem.exercise.dumbbellWeightMode,
          primaryMuscle: exItem.exercise.primaryMuscle,
        };
        const {
          nextSession: recalculatedSession,
          changedFlagsBySetId,
        } = recalculateExercisePRsInSession(
          nextSession,
          exItem.exerciseId,
          exerciseMeta,
          userBodyWeightKg,
        );
        nextSession = recalculatedSession;

        const editedSetPrFlags = changedFlagsBySetId.get(setId);
        if (editedSetPrFlags) {
          dbPatch = {
            ...dbPatch,
            isPrWeight: editedSetPrFlags.isPrWeight,
            isPrE1rm: editedSetPrFlags.isPrE1rm,
            isPrSetVolume: editedSetPrFlags.isPrSetVolume,
          };
        }

        for (const [changedId, flags] of changedFlagsBySetId.entries()) {
          if (changedId !== setId) {
            siblingPrUpdates.push({ setId: changedId, flags });
          }
        }
      }

      const metrics = computeMetricsForSession(nextSession, userBodyWeightKg);

      updateSessionSetAtomic({
        sessionId: current.id,
        setId,
        patch: dbPatch,
        extraSetUpdates,
        siblingPrUpdates,
        totals: affectsTotalsOrPrs
          ? {
              totalVolumeKg: metrics.totalVolumeKg,
              workingSetsCount: metrics.workingSetsCount,
            }
          : undefined,
      });

      set({
        session: nextSession,
        metrics,
      });
    },

    copyPreviousSetValues: (sessionExerciseId, setId, prev) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return;
      }
      const exItem = current.exercises.find((e) => e.id === sessionExerciseId);
      const existingSet = exItem?.sets.find((s) => s.id === setId);
      if (!exItem || !existingSet || existingSet.isCompleted) {
        return;
      }

      const trackingMode = exItem.exercise.trackingMode;
      const validatedPatch: SetFieldPatch = {};

      if (trackingMode !== 'cardio') {
        if (prev.weightKg === null) {
          validatedPatch.weightKg = null;
        } else {
          const loadRes = validateLoadKg(prev.weightKg, {
            trackingMode,
            userBodyWeightKg: state.userBodyWeightKg,
          });
          if (loadRes.ok) {
            validatedPatch.weightKg = loadRes.value;
          }
        }
      }

      if (
        trackingMode === 'strength' ||
        trackingMode === 'dumbbell' ||
        trackingMode === 'bodyweight'
      ) {
        if (prev.reps === null) {
          validatedPatch.reps = null;
        } else {
          const repsRes = validateReps(prev.reps);
          if (repsRes.ok) {
            validatedPatch.reps = repsRes.value;
          }
        }
      }

      if (trackingMode === 'timed' || trackingMode === 'cardio') {
        if (prev.durationSec === null) {
          validatedPatch.durationSec = null;
        } else {
          const durRes = validateDurationSec(prev.durationSec);
          if (durRes.ok) {
            validatedPatch.durationSec = durRes.value;
          }
        }
      }

      if (trackingMode === 'cardio') {
        if (prev.distanceM === null) {
          validatedPatch.distanceM = null;
        } else {
          const distRes = validateDistanceM(prev.distanceM);
          if (distRes.ok) {
            validatedPatch.distanceM = distRes.value;
          }
        }

        if (prev.intensityValue === null) {
          validatedPatch.intensityValue = null;
        } else {
          const intRes = validateIntensity(prev.intensityValue);
          if (intRes.ok) {
            validatedPatch.intensityValue = intRes.value;
          }
        }
      }

      if (prev.rir === null) {
        validatedPatch.rir = null;
      } else {
        const rirRes = validateRir(prev.rir);
        if (rirRes.ok) {
          validatedPatch.rir = rirRes.value;
        }
      }

      get().updateSetFields(sessionExerciseId, setId, validatedPatch);
    },

    toggleSetCompleted: (sessionExerciseId, setId) => {
      const state = get();
      const current = state.session;
      if (!current) {
        return { completed: false, prLabels: [] };
      }

      const exItem = current.exercises.find((e) => e.id === sessionExerciseId);
      const setIndex = exItem?.sets.findIndex((s) => s.id === setId) ?? -1;
      if (!exItem || setIndex < 0) {
        return { completed: false, prLabels: [] };
      }
      const targetSet = exItem.sets[setIndex];

      // Toggle OFF
      if (targetSet.isCompleted) {
        let nextSession: ActiveWorkoutSession = {
          ...current,
          updatedAtMs: Date.now(),
          exercises: current.exercises.map((item) =>
            item.id === sessionExerciseId
              ? {
                  ...item,
                  sets: item.sets.map((s) =>
                    s.id === setId
                      ? {
                          ...s,
                          isCompleted: false,
                          completedAtMs: null,
                          isPrWeight: false,
                          isPrE1rm: false,
                          isPrSetVolume: false,
                        }
                      : s,
                  ),
                }
              : item,
          ),
        };

        const exerciseMeta: VolumeExerciseInput = {
          trackingMode: exItem.exercise.trackingMode,
          dumbbellWeightMode: exItem.exercise.dumbbellWeightMode,
          primaryMuscle: exItem.exercise.primaryMuscle,
        };
        const {
          nextSession: recalculatedSession,
          changedFlagsBySetId,
        } = recalculateExercisePRsInSession(
          nextSession,
          exItem.exerciseId,
          exerciseMeta,
          state.userBodyWeightKg,
        );
        nextSession = recalculatedSession;

        const siblingPrUpdates: {
          setId: string;
          flags: SessionPrFlagsPatch;
        }[] = [];
        for (const [changedId, flags] of changedFlagsBySetId.entries()) {
          if (changedId !== setId) {
            siblingPrUpdates.push({ setId: changedId, flags });
          }
        }

        const metrics = computeMetricsForSession(
          nextSession,
          state.userBodyWeightKg,
        );

        updateSessionSetAtomic({
          sessionId: current.id,
          setId,
          patch: {
            isCompleted: false,
            completedAtMs: null,
            isPrWeight: false,
            isPrE1rm: false,
            isPrSetVolume: false,
          },
          siblingPrUpdates,
          totals: {
            totalVolumeKg: metrics.totalVolumeKg,
            workingSetsCount: metrics.workingSetsCount,
          },
        });

        set({ session: nextSession, metrics });
        triggerImpactHaptic(
          state.hapticsEnabled,
          Haptics.ImpactFeedbackStyle.Light,
        );
        return { completed: false, prLabels: [] };
      }

      // Toggle ON — validate first
      const validationError = validateSetBeforeComplete(
        targetSet,
        exItem,
        state.userBodyWeightKg,
      );
      if (validationError) {
        triggerNotificationHaptic(
          state.hapticsEnabled,
          Haptics.NotificationFeedbackType.Warning,
        );
        return { completed: false, prLabels: [], validationError };
      }

      const nowMs = Date.now();
      const effectiveBest = buildEffectiveHistoricalBest(
        current,
        exItem,
        setId,
        state.userBodyWeightKg,
      );

      const prEval = evaluateSetPRs(
        {
          setType: targetSet.setType,
          weightKg: targetSet.weightKg,
          reps: targetSet.reps,
          isCompleted: true,
          parentSetId: targetSet.parentSetId,
          side: targetSet.side,
        },
        {
          trackingMode: exItem.exercise.trackingMode,
          dumbbellWeightMode: exItem.exercise.dumbbellWeightMode,
          primaryMuscle: exItem.exercise.primaryMuscle,
        },
        effectiveBest,
        state.userBodyWeightKg,
      );

      const updatedSet: SessionSet = {
        ...targetSet,
        isCompleted: true,
        completedAtMs: nowMs,
        isPrWeight: prEval.isPrWeight,
        isPrE1rm: prEval.isPrE1rm,
        isPrSetVolume: prEval.isPrSetVolume,
      };

      const nextSession: ActiveWorkoutSession = {
        ...current,
        updatedAtMs: nowMs,
        exercises: current.exercises.map((item) =>
          item.id === sessionExerciseId
            ? {
                ...item,
                sets: item.sets.map((s) => (s.id === setId ? updatedSet : s)),
              }
            : item,
        ),
      };

      const metrics = computeMetricsForSession(
        nextSession,
        state.userBodyWeightKg,
      );

      // Evaluate auto-start rest timer
      const updatedExerciseItem = nextSession.exercises.find(
        (e) => e.id === sessionExerciseId,
      )!;
      const hasPendingDropChildren = resolveDropClusterPendingState(
        updatedExerciseItem.sets,
        setId,
      );

      let supersetPeers: SupersetPeerProgress[] | undefined;
      if (updatedExerciseItem.supersetGroupId) {
        supersetPeers = nextSession.exercises
          .filter(
            (item) =>
              item.supersetGroupId === updatedExerciseItem.supersetGroupId,
          )
          .map((item) => ({
            sessionExerciseId: item.id,
            isSkipped: item.isSkipped,
            completedWorkingSetsCount: countWorkingSetsInExercise(item),
            plannedWorkingSetsCount: countPlannedWorkingSetsInExercise(item),
          }));
      }

      let effectiveWarmupRestSec = updatedExerciseItem.warmupRestSec;
      if (updatedSet.setType === 'W') {
        const warmupSets = updatedExerciseItem.sets.filter(
          (s) => s.setType === 'W',
        );
        const warmupStepIndex = warmupSets.findIndex(
          (s) => s.id === updatedSet.id,
        );
        effectiveWarmupRestSec = computeProgressiveWarmupRestSec(
          warmupStepIndex >= 0 ? warmupStepIndex : 0,
          Math.max(1, warmupSets.length),
          updatedExerciseItem.restSec,
          updatedExerciseItem.warmupRestSec,
        );
      }

      const restDecision = resolveAutoStartRest({
        autoStartEnabled: state.autoStartRest,
        setType: updatedSet.setType,
        restSec: updatedExerciseItem.restSec,
        warmupRestSec: effectiveWarmupRestSec,
        myoRestSec: state.myoRepRestSeconds,
        hasPendingDropChildren,
        supersetGroupId: updatedExerciseItem.supersetGroupId,
        currentExerciseId: updatedExerciseItem.id,
        currentCompletedWorkingSetsCount:
          countWorkingSetsInExercise(updatedExerciseItem),
        supersetPeers,
      });

      let nextClock = state.clock;
      let shouldPersistClock = false;
      if (restDecision.shouldStart && restDecision.durationSec > 0) {
        nextClock = startRestTimer(
          { ...state.clock, sessionId: current.id },
          restDecision.durationSec,
          nowMs,
        );
        shouldPersistClock = true;
      }

      updateSessionSetAtomic({
        sessionId: current.id,
        setId,
        patch: {
          isCompleted: true,
          completedAtMs: nowMs,
          isPrWeight: prEval.isPrWeight,
          isPrE1rm: prEval.isPrE1rm,
          isPrSetVolume: prEval.isPrSetVolume,
        },
        totals: {
          totalVolumeKg: metrics.totalVolumeKg,
          workingSetsCount: metrics.workingSetsCount,
        },
        clock: shouldPersistClock ? nextClock : undefined,
      });

      set({
        session: nextSession,
        metrics,
        clock: nextClock,
      });

      if (shouldPersistClock && nextClock.timerStatus === 'running') {
        const { notifications_enabled } = useSettingsStore.getState().settings;
        scheduleRestTimerNotification(
          nextClock.timerTargetEndAtMs,
          notifications_enabled,
        ).catch(() => {});
      }

      const prLabels: string[] = [];
      if (prEval.isPrWeight) {
        prLabels.push('Peso Max');
      }
      if (prEval.isPrE1rm) {
        prLabels.push('1RM Stimato');
      }
      if (prEval.isPrSetVolume) {
        prLabels.push('Volume Serie');
      }

      if (prLabels.length > 0) {
        triggerNotificationHaptic(
          state.hapticsEnabled,
          Haptics.NotificationFeedbackType.Success,
        );
        useUiPreviewStore.getState().showToast({
          title: `Nuovo PR • ${exItem.exercise.name}`,
          subtitle: prLabels.join(' · '),
          symbol: 'trophy.fill',
          tone: 'pr',
        });
      } else {
        triggerImpactHaptic(
          state.hapticsEnabled,
          Haptics.ImpactFeedbackStyle.Medium,
        );
      }

      return { completed: true, prLabels };
    },

    setClockMode: (mode) => {
      const currentClock = get().clock;
      if (currentClock.mode === mode) {
        return;
      }
      const nextClock: ActiveClockState = {
        ...currentClock,
        mode,
        updatedAtMs: Date.now(),
      };
      persistClock(nextClock);
    },

    startTimer: (durationSec) => {
      const state = get();
      const settings = useSettingsStore.getState().settings;
      const nowMs = Date.now();
      const defaultRestSec =
        settings.default_rest_sec > 0 ? settings.default_rest_sec : 120;
      const targetSec =
        durationSec !== undefined
          ? durationSec
          : state.clock.timerTotalSec > 0
            ? state.clock.timerTotalSec
            : defaultRestSec;
      const nextClock = startRestTimer(
        { ...state.clock, sessionId: state.session?.id ?? state.clock.sessionId },
        targetSec,
        nowMs,
      );
      persistClock(nextClock);
      scheduleRestTimerNotification(
        nextClock.timerTargetEndAtMs,
        settings.notifications_enabled,
      ).catch(() => {});
    },

    toggleTimerPause: () => {
      const state = get();
      const settings = useSettingsStore.getState().settings;
      const nowMs = Date.now();

      if (state.clock.timerStatus === 'running') {
        persistClock(pauseRestTimer(state.clock, nowMs));
        cancelRestTimerNotification().catch(() => {});
        return;
      }

      if (state.clock.timerStatus === 'paused') {
        const resumed = resumeRestTimer(state.clock, nowMs);
        if (resumed.timerStatus === 'running') {
          persistClock(resumed);
          scheduleRestTimerNotification(
            resumed.timerTargetEndAtMs,
            settings.notifications_enabled,
          ).catch(() => {});
          return;
        }
      }

      const defaultRestSec =
        settings.default_rest_sec > 0 ? settings.default_rest_sec : 120;
      const fallbackSec =
        state.clock.timerTotalSec > 0 ? state.clock.timerTotalSec : defaultRestSec;
      const started = startRestTimer(
        {
          ...state.clock,
          sessionId: state.session?.id ?? state.clock.sessionId,
        },
        fallbackSec,
        nowMs,
      );
      persistClock(started);
      scheduleRestTimerNotification(
        started.timerTargetEndAtMs,
        settings.notifications_enabled,
      ).catch(() => {});
    },

    adjustTimer: (deltaSec) => {
      const state = get();
      const settings = useSettingsStore.getState().settings;
      const nowMs = Date.now();
      if (state.clock.timerStatus === 'idle') {
        const nextTotal = Math.max(5, state.clock.timerTotalSec + deltaSec);
        persistClock({
          ...state.clock,
          timerTotalSec: nextTotal,
          updatedAtMs: nowMs,
        });
        return;
      }
      const adjusted = adjustRestTimer(state.clock, deltaSec, nowMs);
      persistClock(adjusted);
      if (adjusted.timerStatus === 'running') {
        scheduleRestTimerNotification(
          adjusted.timerTargetEndAtMs,
          settings.notifications_enabled,
        ).catch(() => {});
      } else {
        cancelRestTimerNotification().catch(() => {});
      }
    },

    skipTimer: (resetToSec) => {
      const state = get();
      const nowMs = Date.now();
      const skipped = skipRestTimer(state.clock, nowMs);
      const nextClock: ActiveClockState =
        resetToSec !== undefined
          ? { ...skipped, timerTotalSec: Math.max(5, Math.round(resetToSec)) }
          : skipped;
      persistClock(nextClock);
      cancelRestTimerNotification().catch(() => {});
    },

    completeTimerCountdown: () => {
      const state = get();
      if (state.clock.timerStatus !== 'running') {
        return;
      }
      const settings = useSettingsStore.getState().settings;
      const nowMs = Date.now();
      const nextClock = skipRestTimer(state.clock, nowMs);
      persistClock(nextClock);
      cancelRestTimerNotification().catch(() => {});

      playTimerCompleteFeedback({
        soundEnabled: settings.sound_enabled,
        audioDuckingEnabled: settings.audio_ducking_enabled,
        hapticsEnabled: settings.haptics_enabled,
      });
      useUiPreviewStore.getState().showToast({
        title: 'Recupero completato',
        subtitle: 'Pronto per la prossima serie',
        symbol: 'timer',
        tone: 'positive',
      });
    },

    toggleStopwatch: () => {
      const state = get();
      const nowMs = Date.now();
      if (state.clock.stopwatchStatus === 'running') {
        persistClock(pauseStopwatch(state.clock, nowMs));
      } else {
        persistClock(
          startStopwatch(
            {
              ...state.clock,
              sessionId: state.session?.id ?? state.clock.sessionId,
            },
            nowMs,
          ),
        );
      }
    },

    resetStopwatchAction: () => {
      const state = get();
      persistClock(resetStopwatch(state.clock, Date.now()));
    },

    finishActiveSession: (options) => {
      const state = get();
      if (!state.session) {
        return null;
      }

      const summary = finishSession(state.session.id, {
        notes: options?.notes,
        removeIncompleteSets: options?.removeIncompleteSets,
        userBodyWeightKg: state.userBodyWeightKg,
        sessionDateIso: options?.sessionDateIso,
        gymName: options?.gymName,
        visibility: options?.visibility,
        photoUri: options?.photoUri,
      });

      const recentSessions = getRecentCompletedSessions(5);
      const weeklySummary = getWeeklyCompletedSummary();
      const weeklyMuscleVolume = getWeeklyMuscleVolume();

      let lastFinishedRoutineDiff: RoutineDiffResult | null = null;
      let lastFinishedRoutineName: string | null = null;
      if (summary.templateDayId) {
        const originRoutine = getRoutineById(summary.templateDayId);
        const completedDetail = getCompletedSessionDetail(summary.id);
        if (originRoutine && completedDetail) {
          lastFinishedRoutineDiff = computeRoutineDiff(
            originRoutine,
            completedDetail,
          );
          lastFinishedRoutineName = originRoutine.name;
        }
      }

      const defaultRestSec =
        useSettingsStore.getState().settings.default_rest_sec || 120;
      cancelRestTimerNotification().catch(() => {});

      set({
        session: null,
        clock: createInitialClockState({ defaultTimerSec: defaultRestSec }),
        metrics: EMPTY_METRICS,
        recentSessions,
        weeklySummary,
        weeklyMuscleVolume,
        lastFinishedSummary: summary,
        lastFinishedRoutineDiff,
        lastFinishedRoutineName,
        deloadAppliedSessionId: null,
      });

      triggerNotificationHaptic(
        state.hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );

      useRoutineStore.getState().reloadRoutines();

      return summary;
    },

    saveCompletedSessionNotes: (sessionId, notes) => {
      const normalized =
        notes && notes.trim().length > 0 ? notes.trim() : null;
      updateCompletedSessionNotesDb(sessionId, normalized);
      const currentSummary = get().lastFinishedSummary;
      const nextSummary =
        currentSummary && currentSummary.id === sessionId
          ? { ...currentSummary, notes: normalized }
          : currentSummary;

      set({
        lastFinishedSummary: nextSummary,
        recentSessions: getRecentCompletedSessions(5),
      });
    },

    saveCompletedSessionDuration: (sessionId, durationSec) => {
      const safeDurationSec = Math.max(60, Math.round(durationSec));
      updateCompletedSessionDurationDb(sessionId, safeDurationSec);
      const currentSummary = get().lastFinishedSummary;
      const nextSummary =
        currentSummary && currentSummary.id === sessionId
          ? {
              ...currentSummary,
              durationSec: safeDurationSec,
              endedAtMs: currentSummary.startedAtMs + safeDurationSec * 1000,
            }
          : currentSummary;

      set({
        lastFinishedSummary: nextSummary,
        recentSessions: getRecentCompletedSessions(5),
        weeklySummary: getWeeklyCompletedSummary(),
      });
    },

    saveCompletedSessionMetadata: (sessionId, patch) => {
      const updated = updateSessionMetadataDb(sessionId, patch);
      if (!updated) {
        return;
      }
      const currentSummary = get().lastFinishedSummary;
      const nextSummary =
        currentSummary && currentSummary.id === sessionId
          ? {
              ...currentSummary,
              startedAtMs: updated.startedAtMs,
              endedAtMs: updated.endedAtMs,
              durationSec: updated.durationSec,
              gymName: updated.gymName,
              visibility: updated.visibility,
              photoUri: updated.photoUri,
            }
          : currentSummary;

      set({
        lastFinishedSummary: nextSummary,
        recentSessions: getRecentCompletedSessions(5),
        weeklySummary: getWeeklyCompletedSummary(),
        weeklyMuscleVolume: getWeeklyMuscleVolume(),
      });
    },

    deleteCompletedSession: (sessionId) => {
      deleteCompletedSessionDb(sessionId);
      const currentSummary = get().lastFinishedSummary;
      const nextSummary =
        currentSummary && currentSummary.id === sessionId
          ? null
          : currentSummary;

      set({
        lastFinishedSummary: nextSummary,
        recentSessions: getRecentCompletedSessions(5),
        weeklySummary: getWeeklyCompletedSummary(),
        weeklyMuscleVolume: getWeeklyMuscleVolume(),
      });

      useRoutineStore.getState().reloadRoutines();
    },

    clearLastFinishedSummary: () => {
      set({
        lastFinishedSummary: null,
        lastFinishedRoutineDiff: null,
        lastFinishedRoutineName: null,
      });
    },

    discardActiveSession: () => {
      const state = get();
      if (!state.session) {
        return;
      }
      discardSession(state.session.id);
      const defaultRestSec =
        useSettingsStore.getState().settings.default_rest_sec || 120;
      cancelRestTimerNotification().catch(() => {});

      set({
        session: null,
        clock: createInitialClockState({ defaultTimerSec: defaultRestSec }),
        metrics: EMPTY_METRICS,
        isSessionScreenOpen: false,
        isMinimized: true,
        isSessionExiting: false,
        lastFinishedSummary: null,
        lastFinishedRoutineDiff: null,
        lastFinishedRoutineName: null,
        deloadAppliedSessionId: null,
      });
    },
  };
});

// Keep activeSessionStore reactively synchronized with centralized settingsStore.
useSettingsStore.subscribe((nextSettingsState, prevSettingsState) => {
  const next = nextSettingsState.settings;
  const prev = prevSettingsState.settings;
  const sessionState = useActiveSessionStore.getState();

  const effectiveBodyWeightKg =
    next.user_bodyweight_kg !== null
      ? next.user_bodyweight_kg
      : next.user_bodyweight_kg !== prev.user_bodyweight_kg
        ? getLatestBodyWeightKg()
        : sessionState.userBodyWeightKg;

  const patch: Partial<ActiveSessionState> = {};
  let hasChanges = false;

  if (sessionState.globalWeightUnit !== next.weight_unit) {
    patch.globalWeightUnit = next.weight_unit;
    hasChanges = true;
  }
  if (sessionState.globalDistanceUnit !== next.distance_unit) {
    patch.globalDistanceUnit = next.distance_unit;
    hasChanges = true;
  }
  if (sessionState.autoStartRest !== next.auto_start_rest) {
    patch.autoStartRest = next.auto_start_rest;
    hasChanges = true;
  }
  if (sessionState.hapticsEnabled !== next.haptics_enabled) {
    patch.hapticsEnabled = next.haptics_enabled;
    hasChanges = true;
  }
  if (sessionState.restWarningSec !== next.rest_countdown_warning_sec) {
    patch.restWarningSec = next.rest_countdown_warning_sec;
    hasChanges = true;
  }
  if (sessionState.myoRepRestSeconds !== next.myo_rep_rest_sec) {
    patch.myoRepRestSeconds = next.myo_rep_rest_sec;
    hasChanges = true;
  }
  if (sessionState.userBodyWeightKg !== effectiveBodyWeightKg) {
    patch.userBodyWeightKg = effectiveBodyWeightKg;
    if (sessionState.session) {
      patch.metrics = computeMetricsForSession(
        sessionState.session,
        effectiveBodyWeightKg,
      );
    }
    hasChanges = true;
  }

  if (hasChanges) {
    useActiveSessionStore.setState(patch);
  }

  if (next.notifications_enabled !== prev.notifications_enabled) {
    if (!next.notifications_enabled) {
      cancelRestTimerNotification().catch(() => {});
    } else if (
      sessionState.clock.timerStatus === 'running' &&
      sessionState.clock.timerTargetEndAtMs !== null
    ) {
      scheduleRestTimerNotification(
        sessionState.clock.timerTargetEndAtMs,
        true,
      ).catch(() => {});
    }
  }
});
