import { roundClean } from './units';

export type DomainTrackingMode =
  | 'strength'
  | 'dumbbell'
  | 'bodyweight'
  | 'timed'
  | 'cardio';

export type DomainDumbbellWeightMode = 'per_hand' | 'total_pair' | null;

export type DomainSetType = 'N' | 'W' | 'D' | 'F' | 'M';

export type DomainSetSide = 'both' | 'left' | 'right';

export interface VolumeExerciseInput {
  readonly trackingMode: DomainTrackingMode;
  readonly dumbbellWeightMode?: DomainDumbbellWeightMode;
  readonly primaryMuscle?: string;
}

export interface VolumeSetInput {
  readonly setType: DomainSetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly isCompleted: boolean;
  readonly parentSetId?: string | null;
  readonly side?: DomainSetSide | null;
}

export interface ExerciseWithSetsInput {
  readonly exercise: VolumeExerciseInput;
  readonly sets: readonly VolumeSetInput[];
}

export interface SessionMetrics {
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly completedSetsCount: number;
  readonly weeklySetsByMuscle: Record<string, number>;
}

function isUnilateralSingleSide(side?: DomainSetSide | null): boolean {
  return side === 'left' || side === 'right';
}

/**
 * Computes the effective load in kg for a single set based on the exercise tracking model.
 * - dumbbell with null/undefined dumbbellWeightMode defaults to 'per_hand' (x2),
 *   EXCEPT when side is 'left' or 'right' (single hand -> x1).
 * - Never returns negative values (even for assisted bodyweight loads like -20 kg).
 */
export function getEffectiveLoadKg(
  set: Pick<VolumeSetInput, 'weightKg' | 'side'>,
  exercise: Pick<VolumeExerciseInput, 'trackingMode' | 'dumbbellWeightMode'>,
  userBodyWeightKg?: number | null,
): number {
  const rawWeight =
    set.weightKg !== null && Number.isFinite(set.weightKg) ? set.weightKg : 0;

  switch (exercise.trackingMode) {
    case 'strength':
      return roundClean(Math.max(0, rawWeight), 4);

    case 'dumbbell': {
      const base = Math.max(0, rawWeight);
      const effectiveMode = exercise.dumbbellWeightMode ?? 'per_hand';
      const isSingleSide = isUnilateralSingleSide(set.side);
      const multiplier =
        effectiveMode === 'per_hand' && !isSingleSide ? 2 : 1;
      return roundClean(base * multiplier, 4);
    }

    case 'bodyweight': {
      const hasValidBodyWeight =
        userBodyWeightKg !== null &&
        userBodyWeightKg !== undefined &&
        Number.isFinite(userBodyWeightKg) &&
        userBodyWeightKg > 0;

      if (hasValidBodyWeight) {
        return roundClean(Math.max(0, userBodyWeightKg + rawWeight), 4);
      }
      return roundClean(Math.max(0, rawWeight), 4);
    }

    case 'timed':
    case 'cardio':
      return 0;
  }
}

/**
 * Computes volume in kg for a single set.
 * Excludes incomplete sets, warmup sets ('W'), non-positive reps, and timed/cardio exercises.
 */
export function calculateSetVolumeKg(
  set: VolumeSetInput,
  exercise: VolumeExerciseInput,
  userBodyWeightKg?: number | null,
): number {
  if (!set.isCompleted || set.setType === 'W') {
    return 0;
  }

  const reps = set.reps !== null && Number.isFinite(set.reps) ? set.reps : 0;
  if (reps <= 0) {
    return 0;
  }

  const effectiveLoadKg = getEffectiveLoadKg(set, exercise, userBodyWeightKg);
  if (effectiveLoadKg <= 0) {
    return 0;
  }

  return roundClean(effectiveLoadKg * reps, 4);
}

/**
 * Computes aggregate metrics for a session:
 * - totalVolumeKg: sum of all completed non-'W' set volumes (including drop sets).
 * - workingSetsCount: completed resistance sets (non-'W', non-'D', non-child, non-cardio/timed, reps > 0).
 *   Unilateral single-side sets ('left' | 'right') count as 0.5 each (SX + DX = 1).
 * - completedSetsCount: all completed sets (including 'W', 'D', cardio, timed).
 * - weeklySetsByMuscle: map from primaryMuscle to workingSetsCount (rounded to 1 decimal).
 */
export function calculateSessionMetrics(
  exercisesWithSets: readonly ExerciseWithSetsInput[],
  userBodyWeightKg?: number | null,
): SessionMetrics {
  let totalVolumeKg = 0;
  let workingSetsCount = 0;
  let completedSetsCount = 0;
  const rawWeeklySetsByMuscle: Record<string, number> = {};

  for (const entry of exercisesWithSets) {
    const isResistanceTracking =
      entry.exercise.trackingMode !== 'cardio' &&
      entry.exercise.trackingMode !== 'timed';

    let exerciseWorkingSetsCount = 0;
    let exerciseDropVolumeKg = 0;
    let exerciseCompletedDropWeight = 0;

    for (const set of entry.sets) {
      if (!set.isCompleted) {
        continue;
      }

      completedSetsCount += 1;

      if (set.setType === 'W') {
        continue;
      }

      const setVolumeKg = calculateSetVolumeKg(
        set,
        entry.exercise,
        userBodyWeightKg,
      );
      totalVolumeKg += setVolumeKg;

      const hasPositiveReps =
        set.reps !== null && Number.isFinite(set.reps) && set.reps > 0;
      const sideWeight = isUnilateralSingleSide(set.side) ? 0.5 : 1;
      const isDropOrChildSet = set.setType === 'D' || Boolean(set.parentSetId);
      const isWorkingSet =
        isResistanceTracking && hasPositiveReps && !isDropOrChildSet;

      if (isWorkingSet) {
        exerciseWorkingSetsCount += sideWeight;
      } else if (isResistanceTracking && hasPositiveReps && isDropOrChildSet) {
        exerciseDropVolumeKg += setVolumeKg;
        exerciseCompletedDropWeight += sideWeight;
      }
    }

    // If an exercise has completed drop/child sets contributing volume without
    // any completed primary working set (N/F/M), count the orphaned drop effort
    // coherently so history never reports positive volume with 0 working sets.
    const effectiveExerciseWorkingSets =
      exerciseWorkingSetsCount > 0
        ? exerciseWorkingSetsCount
        : exerciseCompletedDropWeight > 0 && exerciseDropVolumeKg > 0
          ? Math.min(1, exerciseCompletedDropWeight)
          : 0;

    if (effectiveExerciseWorkingSets > 0) {
      workingSetsCount += effectiveExerciseWorkingSets;

      const muscle = entry.exercise.primaryMuscle;
      if (muscle) {
        rawWeeklySetsByMuscle[muscle] =
          (rawWeeklySetsByMuscle[muscle] ?? 0) + effectiveExerciseWorkingSets;
      }
    }
  }

  const weeklySetsByMuscle: Record<string, number> = {};
  for (const [muscle, count] of Object.entries(rawWeeklySetsByMuscle)) {
    weeklySetsByMuscle[muscle] = roundClean(count, 1);
  }

  return {
    totalVolumeKg: roundClean(totalVolumeKg, 2),
    workingSetsCount: roundClean(workingSetsCount, 1),
    completedSetsCount,
    weeklySetsByMuscle,
  };
}
