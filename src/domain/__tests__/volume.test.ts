import { describe, expect, it } from 'vitest';

import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
} from '../volume';

describe('volume', () => {
  it('computes effective load for strength, dumbbell (per_hand, null/undefined default, total_pair), timed, and cardio', () => {
    expect(
      getEffectiveLoadKg({ weightKg: 100 }, { trackingMode: 'strength' }),
    ).toBe(100);

    expect(
      getEffectiveLoadKg(
        { weightKg: 24 },
        { trackingMode: 'dumbbell', dumbbellWeightMode: 'per_hand' },
      ),
    ).toBe(48);

    // Null or undefined dumbbellWeightMode defaults to 'per_hand' (x2)
    expect(
      getEffectiveLoadKg(
        { weightKg: 24 },
        { trackingMode: 'dumbbell', dumbbellWeightMode: null },
      ),
    ).toBe(48);
    expect(
      getEffectiveLoadKg({ weightKg: 24 }, { trackingMode: 'dumbbell' }),
    ).toBe(48);

    expect(
      getEffectiveLoadKg(
        { weightKg: 24 },
        { trackingMode: 'dumbbell', dumbbellWeightMode: 'total_pair' },
      ),
    ).toBe(24);

    expect(
      getEffectiveLoadKg({ weightKg: 20 }, { trackingMode: 'timed' }),
    ).toBe(0);
    expect(
      getEffectiveLoadKg({ weightKg: 20 }, { trackingMode: 'cardio' }),
    ).toBe(0);
  });

  it('does NOT multiply by 2 on unilateral single-side (left/right) dumbbell sets and counts them as 0.5 working sets each', () => {
    const dbExercise = {
      trackingMode: 'dumbbell' as const,
      dumbbellWeightMode: 'per_hand' as const,
      primaryMuscle: 'back_lats',
    };

    // Single arm left & right: 24 kg each (NOT 48 kg)
    expect(
      getEffectiveLoadKg({ weightKg: 24, side: 'left' }, dbExercise),
    ).toBe(24);
    expect(
      getEffectiveLoadKg({ weightKg: 24, side: 'right' }, dbExercise),
    ).toBe(24);

    // SX (10 reps) + DX (10 reps) = 240 + 240 = 480 kg total, 0.5 + 0.5 = 1 working set
    const metrics = calculateSessionMetrics([
      {
        exercise: dbExercise,
        sets: [
          {
            setType: 'N',
            weightKg: 24,
            reps: 10,
            isCompleted: true,
            side: 'left',
          },
          {
            setType: 'N',
            weightKg: 24,
            reps: 10,
            isCompleted: true,
            side: 'right',
          },
          // One extra left set -> total 1.5 working sets
          {
            setType: 'N',
            weightKg: 24,
            reps: 10,
            isCompleted: true,
            side: 'left',
          },
        ],
      },
    ]);

    expect(metrics.totalVolumeKg).toBe(720);
    expect(metrics.workingSetsCount).toBe(1.5);
    expect(metrics.weeklySetsByMuscle).toEqual({ back_lats: 1.5 });
  });

  it('handles bodyweight positive added load and assisted negative load (-20 kg) without negative volume', () => {
    expect(
      getEffectiveLoadKg(
        { weightKg: -20 },
        { trackingMode: 'bodyweight' },
        80,
      ),
    ).toBe(60);

    expect(
      getEffectiveLoadKg(
        { weightKg: -95 },
        { trackingMode: 'bodyweight' },
        80,
      ),
    ).toBe(0);

    expect(
      getEffectiveLoadKg({ weightKg: -20 }, { trackingMode: 'bodyweight' }),
    ).toBe(0);
    expect(
      getEffectiveLoadKg({ weightKg: 15 }, { trackingMode: 'bodyweight' }),
    ).toBe(15);

    expect(
      calculateSetVolumeKg(
        { setType: 'N', weightKg: -20, reps: 10, isCompleted: true },
        { trackingMode: 'bodyweight' },
        80,
      ),
    ).toBe(600);

    expect(
      calculateSetVolumeKg(
        { setType: 'N', weightKg: -20, reps: 10, isCompleted: true },
        { trackingMode: 'bodyweight' },
      ),
    ).toBe(0);
  });

  it('excludes W, D (even without parentSetId), cardio, timed, and zero/null reps from workingSetsCount and weeklySetsByMuscle', () => {
    const metrics = calculateSessionMetrics(
      [
        {
          exercise: {
            trackingMode: 'strength',
            primaryMuscle: 'chest',
          },
          sets: [
            { setType: 'W', weightKg: 50, reps: 10, isCompleted: true },
            { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
            // Drop set WITH parentSetId
            {
              setType: 'D',
              weightKg: 60,
              reps: 10,
              isCompleted: true,
              parentSetId: 'parent-1',
            },
            // Standalone drop set WITHOUT parentSetId -> still excluded from workingSetsCount
            {
              setType: 'D',
              weightKg: 40,
              reps: 10,
              isCompleted: true,
            },
            // Zero reps & null reps -> excluded from workingSetsCount
            { setType: 'N', weightKg: 80, reps: 0, isCompleted: true },
            { setType: 'N', weightKg: 80, reps: null, isCompleted: true },
            // Incomplete -> ignored everywhere
            { setType: 'N', weightKg: 80, reps: 8, isCompleted: false },
          ],
        },
        {
          exercise: {
            trackingMode: 'timed',
            primaryMuscle: 'abs',
          },
          sets: [{ setType: 'N', weightKg: 10, reps: 1, isCompleted: true }],
        },
        {
          exercise: {
            trackingMode: 'cardio',
            primaryMuscle: 'cardio_full',
          },
          sets: [{ setType: 'N', weightKg: null, reps: 1, isCompleted: true }],
        },
      ],
      80,
    );

    expect(metrics.totalVolumeKg).toBe(1640); // 640 + 600 + 400
    expect(metrics.workingSetsCount).toBe(1); // Only the single barbell N set
    expect(metrics.completedSetsCount).toBe(8);
    expect(metrics.weeklySetsByMuscle).toEqual({
      chest: 1,
    });
  });

  it('never reports positive historical volume with 0 working sets (excludes W, incomplete, zero reps, and aligns orphaned D sets)', () => {
    // 1. Only warmup, incomplete, and zero-rep sets -> strictly 0 kg and 0 working sets
    const zeroMetrics = calculateSessionMetrics([
      {
        exercise: {
          trackingMode: 'strength',
          primaryMuscle: 'quads',
        },
        sets: [
          { setType: 'W', weightKg: 50, reps: 10, isCompleted: true },
          { setType: 'N', weightKg: 80, reps: 8, isCompleted: false },
          { setType: 'N', weightKg: 50, reps: 0, isCompleted: true },
        ],
      },
    ]);

    expect(zeroMetrics.totalVolumeKg).toBe(0);
    expect(zeroMetrics.workingSetsCount).toBe(0);
    expect(zeroMetrics.weeklySetsByMuscle).toEqual({});

    // 2. Orphaned completed drop set (5 kg x 10 = 50 kg) with no completed N/F/M parent
    const orphanDropMetrics = calculateSessionMetrics([
      {
        exercise: {
          trackingMode: 'strength',
          primaryMuscle: 'biceps',
        },
        sets: [
          { setType: 'W', weightKg: 10, reps: 10, isCompleted: true },
          { setType: 'N', weightKg: 15, reps: 10, isCompleted: false },
          { setType: 'D', weightKg: 5, reps: 10, isCompleted: true },
        ],
      },
    ]);

    expect(orphanDropMetrics.totalVolumeKg).toBe(50);
    expect(orphanDropMetrics.workingSetsCount).toBe(1);
    expect(orphanDropMetrics.weeklySetsByMuscle).toEqual({ biceps: 1 });
  });
});
