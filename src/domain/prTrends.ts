import { estimateE1RM } from '@/domain/prs';
import { roundClean, type WeightUnit } from '@/domain/units';
import {
  getEffectiveLoadKg,
  type VolumeExerciseInput,
} from '@/domain/volume';
import type {
  DumbbellWeightMode,
  SetType,
  Side,
  TrackingMode,
} from '@/types/domain';

export type PrTrendMetric = 'e1rm' | 'maxWeight';

export interface PerformedExerciseSummary {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly trackingMode: TrackingMode;
  readonly dumbbellWeightMode: DumbbellWeightMode;
  readonly weightUnitOverride: WeightUnit | null;
  readonly sessionsCount: number;
  readonly lastPerformedAtMs: number;
  readonly isFavorite?: boolean;
  readonly prCount?: number;
}

export interface ExerciseTrendSetRow {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly startedAtMs: number;
  readonly setType: SetType;
  readonly side: Side;
  readonly parentSetId: string | null;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly isCompleted: boolean;
}

export interface ExercisePrTrendPoint {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly dateMs: number;
  readonly maxWeightKg: number | null;
  readonly estimated1rmKg: number | null;
}

export interface ExercisePrTrendSeries {
  readonly points: readonly ExercisePrTrendPoint[];
  readonly latestMaxWeightKg: number | null;
  readonly maxWeightDeltaKg: number | null;
  readonly bestMaxWeightKg: number | null;
  readonly latestEstimated1rmKg: number | null;
  readonly estimated1rmDeltaKg: number | null;
  readonly bestEstimated1rmKg: number | null;
}

export const EMPTY_PR_TREND_SERIES: ExercisePrTrendSeries = {
  points: [],
  latestMaxWeightKg: null,
  maxWeightDeltaKg: null,
  bestMaxWeightKg: null,
  latestEstimated1rmKg: null,
  estimated1rmDeltaKg: null,
  bestEstimated1rmKg: null,
};

export interface BuildExercisePrTrendInput {
  readonly exercise: VolumeExerciseInput;
  readonly sets: readonly ExerciseTrendSetRow[];
  readonly userBodyWeightKg?: number | null;
  readonly maxPoints?: number;
}

/**
 * Builds a chronological per-session PR trend series for an exercise:
 * - Strictly excludes warmup ('W') and incomplete sets.
 * - Excludes 'timed' and 'cardio' exercises.
 * - Computes effective load (respecting dumbbell per_hand x2 and bodyweight)
 *   and Epley estimated 1RM (via estimateE1RM, valid only for 1 <= reps <= 15).
 * - Orders points chronologically ascending by session date.
 */
export function buildExercisePrTrendSeries(
  input: BuildExercisePrTrendInput,
): ExercisePrTrendSeries {
  const { exercise, sets, userBodyWeightKg, maxPoints } = input;

  if (
    exercise.trackingMode === 'timed' ||
    exercise.trackingMode === 'cardio' ||
    sets.length === 0
  ) {
    return EMPTY_PR_TREND_SERIES;
  }

  const bySession = new Map<
    string,
    {
      sessionId: string;
      sessionTitle: string;
      dateMs: number;
      maxWeightKg: number | null;
      estimated1rmKg: number | null;
    }
  >();

  for (const s of sets) {
    if (!s.isCompleted || s.setType === 'W') {
      continue;
    }
    if (s.reps === null || !Number.isFinite(s.reps) || s.reps <= 0) {
      continue;
    }

    const effectiveLoadKg = getEffectiveLoadKg(
      {
        weightKg: s.weightKg,
        side: s.side,
      },
      exercise,
      userBodyWeightKg,
    );

    if (!Number.isFinite(effectiveLoadKg) || effectiveLoadKg <= 0) {
      continue;
    }

    const roundedLoad = roundClean(effectiveLoadKg, 2);
    const e1rm = estimateE1RM(effectiveLoadKg, s.reps);

    let bucket = bySession.get(s.sessionId);
    if (!bucket) {
      bucket = {
        sessionId: s.sessionId,
        sessionTitle: s.sessionTitle,
        dateMs: s.startedAtMs,
        maxWeightKg: roundedLoad,
        estimated1rmKg: e1rm,
      };
      bySession.set(s.sessionId, bucket);
    } else {
      if (s.startedAtMs < bucket.dateMs) {
        bucket.dateMs = s.startedAtMs;
      }
      if (bucket.maxWeightKg === null || roundedLoad > bucket.maxWeightKg) {
        bucket.maxWeightKg = roundedLoad;
      }
      if (
        e1rm !== null &&
        (bucket.estimated1rmKg === null || e1rm > bucket.estimated1rmKg)
      ) {
        bucket.estimated1rmKg = e1rm;
      }
    }
  }

  const allPoints: ExercisePrTrendPoint[] = Array.from(bySession.values())
    .filter(
      (item) => item.maxWeightKg !== null || item.estimated1rmKg !== null,
    )
    .sort((a, b) => {
      if (a.dateMs !== b.dateMs) {
        return a.dateMs - b.dateMs;
      }
      return a.sessionId.localeCompare(b.sessionId);
    });

  if (allPoints.length === 0) {
    return EMPTY_PR_TREND_SERIES;
  }

  const points =
    maxPoints !== undefined &&
    Number.isFinite(maxPoints) &&
    Math.floor(maxPoints) > 0 &&
    allPoints.length > Math.floor(maxPoints)
      ? allPoints.slice(-Math.floor(maxPoints))
      : allPoints;

  let firstMaxWeight: number | null = null;
  let latestMaxWeight: number | null = null;
  let bestMaxWeight: number | null = null;
  let maxWeightCount = 0;

  let firstE1rm: number | null = null;
  let latestE1rm: number | null = null;
  let bestE1rm: number | null = null;
  let e1rmCount = 0;

  for (const point of points) {
    if (point.maxWeightKg !== null) {
      if (firstMaxWeight === null) {
        firstMaxWeight = point.maxWeightKg;
      }
      latestMaxWeight = point.maxWeightKg;
      if (bestMaxWeight === null || point.maxWeightKg > bestMaxWeight) {
        bestMaxWeight = point.maxWeightKg;
      }
      maxWeightCount += 1;
    }

    if (point.estimated1rmKg !== null) {
      if (firstE1rm === null) {
        firstE1rm = point.estimated1rmKg;
      }
      latestE1rm = point.estimated1rmKg;
      if (bestE1rm === null || point.estimated1rmKg > bestE1rm) {
        bestE1rm = point.estimated1rmKg;
      }
      e1rmCount += 1;
    }
  }

  return {
    points,
    latestMaxWeightKg: latestMaxWeight,
    maxWeightDeltaKg:
      maxWeightCount >= 2 &&
      firstMaxWeight !== null &&
      latestMaxWeight !== null
        ? roundClean(latestMaxWeight - firstMaxWeight, 2)
        : null,
    bestMaxWeightKg: bestMaxWeight,
    latestEstimated1rmKg: latestE1rm,
    estimated1rmDeltaKg:
      e1rmCount >= 2 && firstE1rm !== null && latestE1rm !== null
        ? roundClean(latestE1rm - firstE1rm, 2)
        : null,
    bestEstimated1rmKg: bestE1rm,
  };
}
