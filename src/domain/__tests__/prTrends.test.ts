import { describe, expect, it } from 'vitest';

import { estimateE1RM } from '@/domain/prs';
import {
  buildExercisePrTrendSeries,
  type ExerciseTrendSetRow,
} from '@/domain/prTrends';
import type { VolumeExerciseInput } from '@/domain/volume';

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_TS = Date.UTC(2026, 4, 1, 18, 0, 0);

const BENCH_PRESS: VolumeExerciseInput = {
  trackingMode: 'strength',
  dumbbellWeightMode: null,
  primaryMuscle: 'chest',
};

const DB_PRESS_PER_HAND: VolumeExerciseInput = {
  trackingMode: 'dumbbell',
  dumbbellWeightMode: 'per_hand',
  primaryMuscle: 'chest',
};

const PULLUP_BW: VolumeExerciseInput = {
  trackingMode: 'bodyweight',
  dumbbellWeightMode: null,
  primaryMuscle: 'back',
};

function makeSet(
  overrides: Partial<ExerciseTrendSetRow> & {
    sessionId: string;
    startedAtMs: number;
  },
): ExerciseTrendSetRow {
  return {
    sessionTitle: 'Allenamento',
    setType: 'N',
    side: 'both',
    parentSetId: null,
    weightKg: 80,
    reps: 8,
    isCompleted: true,
    ...overrides,
  };
}

describe('buildExercisePrTrendSeries', () => {
  it('excludes warmup (W) and incomplete sets from maxWeight and Epley 1RM', () => {
    const sets: ExerciseTrendSetRow[] = [
      // Heavy warmup set that must be ignored
      makeSet({
        sessionId: 's1',
        startedAtMs: BASE_TS,
        setType: 'W',
        weightKg: 120,
        reps: 5,
        isCompleted: true,
      }),
      // Incomplete working set that must be ignored
      makeSet({
        sessionId: 's1',
        startedAtMs: BASE_TS,
        setType: 'N',
        weightKg: 140,
        reps: 3,
        isCompleted: false,
      }),
      // Actual valid working set
      makeSet({
        sessionId: 's1',
        startedAtMs: BASE_TS,
        setType: 'N',
        weightKg: 80,
        reps: 6,
        isCompleted: true,
      }),
    ];

    const series = buildExercisePrTrendSeries({
      exercise: BENCH_PRESS,
      sets,
    });

    expect(series.points).toHaveLength(1);
    expect(series.points[0].maxWeightKg).toBe(80);
    expect(series.points[0].estimated1rmKg).toBe(estimateE1RM(80, 6));
    expect(series.latestMaxWeightKg).toBe(80);
    expect(series.maxWeightDeltaKg).toBeNull();
  });

  it('sorts sessions chronologically ascending regardless of input order and computes deltas', () => {
    const sets: ExerciseTrendSetRow[] = [
      makeSet({
        sessionId: 's3',
        sessionTitle: 'Push C',
        startedAtMs: BASE_TS + 14 * DAY_MS,
        weightKg: 90,
        reps: 6,
      }),
      makeSet({
        sessionId: 's1',
        sessionTitle: 'Push A',
        startedAtMs: BASE_TS,
        weightKg: 80,
        reps: 5,
      }),
      makeSet({
        sessionId: 's2',
        sessionTitle: 'Push B',
        startedAtMs: BASE_TS + 7 * DAY_MS,
        weightKg: 85,
        reps: 5,
      }),
      // Second set in s2 with higher e1RM than 85x5 (82.5x8 = 104.5 vs 85x5 = 99.17)
      makeSet({
        sessionId: 's2',
        sessionTitle: 'Push B',
        startedAtMs: BASE_TS + 7 * DAY_MS,
        weightKg: 82.5,
        reps: 8,
      }),
    ];

    const series = buildExercisePrTrendSeries({
      exercise: BENCH_PRESS,
      sets,
    });

    expect(series.points.map((p) => p.sessionId)).toEqual(['s1', 's2', 's3']);
    expect(series.points[0].maxWeightKg).toBe(80);
    expect(series.points[0].estimated1rmKg).toBe(estimateE1RM(80, 5));

    expect(series.points[1].maxWeightKg).toBe(85);
    expect(series.points[1].estimated1rmKg).toBe(estimateE1RM(82.5, 8));

    expect(series.points[2].maxWeightKg).toBe(90);
    expect(series.points[2].estimated1rmKg).toBe(estimateE1RM(90, 6));

    expect(series.latestMaxWeightKg).toBe(90);
    expect(series.bestMaxWeightKg).toBe(90);
    expect(series.maxWeightDeltaKg).toBe(10);

    const expectedE1rmDelta = Number(
      ((estimateE1RM(90, 6) ?? 0) - (estimateE1RM(80, 5) ?? 0)).toFixed(2),
    );
    expect(series.estimated1rmDeltaKg).toBeCloseTo(expectedE1rmDelta, 2);
  });

  it('respects Epley 1RM rep cap (1 <= reps <= 15) while retaining maxWeightKg for >15 reps', () => {
    const sets: ExerciseTrendSetRow[] = [
      makeSet({
        sessionId: 's1',
        startedAtMs: BASE_TS,
        weightKg: 60,
        reps: 20, // > 15 -> no e1RM
      }),
      makeSet({
        sessionId: 's2',
        startedAtMs: BASE_TS + 3 * DAY_MS,
        weightKg: 100,
        reps: 1, // 1RM equals weightKg directly
      }),
    ];

    const series = buildExercisePrTrendSeries({
      exercise: BENCH_PRESS,
      sets,
    });

    expect(series.points[0].maxWeightKg).toBe(60);
    expect(series.points[0].estimated1rmKg).toBeNull();

    expect(series.points[1].maxWeightKg).toBe(100);
    expect(series.points[1].estimated1rmKg).toBe(100);

    expect(series.latestMaxWeightKg).toBe(100);
    expect(series.maxWeightDeltaKg).toBe(40);
    expect(series.latestEstimated1rmKg).toBe(100);
    expect(series.estimated1rmDeltaKg).toBeNull();
  });

  it('applies dumbbell per_hand x2 and bodyweight effective loads consistently with prs.ts', () => {
    const dbSeries = buildExercisePrTrendSeries({
      exercise: DB_PRESS_PER_HAND,
      sets: [
        makeSet({
          sessionId: 's1',
          startedAtMs: BASE_TS,
          weightKg: 25,
          reps: 10,
        }),
      ],
    });

    expect(dbSeries.points[0].maxWeightKg).toBe(50);
    expect(dbSeries.points[0].estimated1rmKg).toBe(estimateE1RM(50, 10));

    const bwSeries = buildExercisePrTrendSeries({
      exercise: PULLUP_BW,
      userBodyWeightKg: 80,
      sets: [
        makeSet({
          sessionId: 's1',
          startedAtMs: BASE_TS,
          weightKg: 10,
          reps: 6,
        }),
      ],
    });

    expect(bwSeries.points[0].maxWeightKg).toBe(90);
    expect(bwSeries.points[0].estimated1rmKg).toBe(estimateE1RM(90, 6));
  });

  it('returns empty series for cardio/timed exercises and trims to latest maxPoints', () => {
    const cardioSeries = buildExercisePrTrendSeries({
      exercise: {
        trackingMode: 'cardio',
        dumbbellWeightMode: null,
        primaryMuscle: 'cardio',
      },
      sets: [makeSet({ sessionId: 's1', startedAtMs: BASE_TS, weightKg: 50 })],
    });
    expect(cardioSeries.points).toHaveLength(0);

    const manySets = [1, 2, 3, 4, 5].map((idx) =>
      makeSet({
        sessionId: `s${idx}`,
        startedAtMs: BASE_TS + idx * DAY_MS,
        weightKg: 70 + idx * 2.5,
        reps: 5,
      }),
    );

    const trimmed = buildExercisePrTrendSeries({
      exercise: BENCH_PRESS,
      sets: manySets,
      maxPoints: 3,
    });
    expect(trimmed.points.map((p) => p.sessionId)).toEqual(['s3', 's4', 's5']);
    expect(trimmed.maxWeightDeltaKg).toBe(5);
  });
});
