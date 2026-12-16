import { roundClean } from './units';

export type DomainTrackingMode =
  | 'strength'
  | 'dumbbell'
  | 'bodyweight'
  | 'timed'
  | 'cardio';

export type DomainDumbbellWeightMode = 'per_hand' | 'total_pair' | null;

export type DomainSetType = 'N' | 'W' | 'D' | 'F' | 'M';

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

/**
 * Computes the effective load in kg for a single set based on the exercise tracking model.
 * Never returns negative values (even for assisted bodyweight loads like -20 kg).
 */
export function getEffectiveLoadKg(
  set: Pick<VolumeSetInput, 'weightKg'>,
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
      const multiplier = exercise.dumbbellWeightMode === 'per_hand' ? 2 : 1;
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
 * - workingSetsCount: completed sets with setType !== 'W' and no parentSetId.
 * - completedSetsCount: all completed sets (including 'W' and drops).
 * - weeklySetsByMuscle: map from primaryMuscle to workingSetsCount.
 */
export function calculateSessionMetrics(
  exercisesWithSets: readonly ExerciseWithSetsInput[],
  userBodyWeightKg?: number | null,
): SessionMetrics {
  let totalVolumeKg = 0;
  let workingSetsCount = 0;
  let completedSetsCount = 0;
  const weeklySetsByMuscle: Record<string, number> = {};

  for (const entry of exercisesWithSets) {
    for (const set of entry.sets) {
      if (!set.isCompleted) {
        continue;
      }

      completedSetsCount += 1;

      if (set.setType === 'W') {
        continue;
      }

      totalVolumeKg += calculateSetVolumeKg(
        set,
        entry.exercise,
        userBodyWeightKg,
      );

      const isWorkingSet = !set.parentSetId;
      if (isWorkingSet) {
        workingSetsCount += 1;
        const muscle = entry.exercise.primaryMuscle;
        if (muscle) {
          weeklySetsByMuscle[muscle] = (weeklySetsByMuscle[muscle] ?? 0) + 1;
        }
      }
    }
  }

  return {
    totalVolumeKg: roundClean(totalVolumeKg, 2),
    workingSetsCount,
    completedSetsCount,
    weeklySetsByMuscle,
  };
}
