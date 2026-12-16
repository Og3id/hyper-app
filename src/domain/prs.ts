import { roundClean } from './units';
import {
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type VolumeExerciseInput,
  type VolumeSetInput,
} from './volume';

export const MAX_E1RM_REPS = 15;
export const PR_COMPARISON_EPSILON = 1e-4;

export interface HistoricalBest {
  readonly hasHistory: boolean;
  /** Best historical effective load in kg (after dumbbell x2 / bodyweight calculation). */
  readonly maxEffectiveLoadKg: number | null;
  readonly maxE1rmKg: number | null;
  readonly maxSetVolumeKg: number | null;
}

export interface EvaluateSetPROptions {
  readonly treatFirstAsPR?: boolean;
}

export interface SetPREvaluation {
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
  readonly effectiveLoadKg: number;
  readonly e1rmKg: number | null;
  readonly setVolumeKg: number;
}

/**
 * Epley 1RM estimation formula:
 * - Returns null for weightKg <= 0, reps < 1, or reps > 15.
 * - Returns weightKg for reps === 1.
 * - Returns weightKg * (1 + reps / 30) for 2 <= reps <= 15.
 */
export function estimateE1RM(weightKg: number, reps: number): number | null {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(reps) ||
    weightKg <= 0 ||
    reps < 1 ||
    reps > MAX_E1RM_REPS
  ) {
    return null;
  }

  if (reps === 1) {
    return roundClean(weightKg, 2);
  }

  return roundClean(weightKg * (1 + reps / 30), 2);
}

/**
 * Evaluates effective-load, estimated 1RM, and single-set volume PRs against historical bests.
 * Uses PR_COMPARISON_EPSILON to prevent false PRs from kg <-> lb conversion drift.
 * Always excludes warmup ('W'), incomplete, timed, and cardio sets.
 * When historicalBest.hasHistory is false, PR flags stay false unless treatFirstAsPR is true.
 */
export function evaluateSetPRs(
  candidateSet: VolumeSetInput,
  exercise: VolumeExerciseInput,
  historicalBest: HistoricalBest,
  userBodyWeightKg?: number | null,
  options?: EvaluateSetPROptions,
): SetPREvaluation {
  if (
    !candidateSet.isCompleted ||
    candidateSet.setType === 'W' ||
    exercise.trackingMode === 'timed' ||
    exercise.trackingMode === 'cardio'
  ) {
    return {
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
      effectiveLoadKg: 0,
      e1rmKg: null,
      setVolumeKg: 0,
    };
  }

  const reps =
    candidateSet.reps !== null && Number.isFinite(candidateSet.reps)
      ? candidateSet.reps
      : 0;

  if (reps <= 0) {
    return {
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
      effectiveLoadKg: 0,
      e1rmKg: null,
      setVolumeKg: 0,
    };
  }

  const effectiveLoadKg = getEffectiveLoadKg(
    candidateSet,
    exercise,
    userBodyWeightKg,
  );
  const e1rmKg = estimateE1RM(effectiveLoadKg, reps);
  const setVolumeKg = roundClean(
    calculateSetVolumeKg(candidateSet, exercise, userBodyWeightKg),
    2,
  );

  const treatFirstAsPR = options?.treatFirstAsPR ?? false;
  if (!historicalBest.hasHistory && !treatFirstAsPR) {
    return {
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
      effectiveLoadKg,
      e1rmKg,
      setVolumeKg,
    };
  }

  const isPrWeight =
    effectiveLoadKg > PR_COMPARISON_EPSILON &&
    (historicalBest.maxEffectiveLoadKg === null ||
      effectiveLoadKg >
        historicalBest.maxEffectiveLoadKg + PR_COMPARISON_EPSILON);

  const isPrE1rm =
    e1rmKg !== null &&
    e1rmKg > PR_COMPARISON_EPSILON &&
    (historicalBest.maxE1rmKg === null ||
      e1rmKg > historicalBest.maxE1rmKg + PR_COMPARISON_EPSILON);

  const isPrSetVolume =
    setVolumeKg > PR_COMPARISON_EPSILON &&
    (historicalBest.maxSetVolumeKg === null ||
      setVolumeKg > historicalBest.maxSetVolumeKg + PR_COMPARISON_EPSILON);

  return {
    isPrWeight,
    isPrE1rm,
    isPrSetVolume,
    effectiveLoadKg,
    e1rmKg,
    setVolumeKg,
  };
}
