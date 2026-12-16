import { describe, expect, it } from 'vitest';

import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
} from '../volume';

describe('volume', () => {
  it('computes effective load for strength, dumbbell per_hand vs total_pair, timed, and cardio', () => {
    expect(
      getEffectiveLoadKg({ weightKg: 100 }, { trackingMode: 'strength' }),
    ).toBe(100);

    expect(
      getEffectiveLoadKg(
        { weightKg: 24 },
        { trackingMode: 'dumbbell', dumbbellWeightMode: 'per_hand' },
      ),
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

  it('handles bodyweight positive added load and assisted negative load (-20 kg) without negative volume', () => {
    // User weighs 80 kg, assisted by -20 kg -> effective load 60 kg
    expect(
      getEffectiveLoadKg(
        { weightKg: -20 },
        { trackingMode: 'bodyweight' },
        80,
      ),
    ).toBe(60);

    // Extreme negative assistance exceeding bodyweight -> clamped to 0, never negative
    expect(
      getEffectiveLoadKg(
        { weightKg: -95 },
        { trackingMode: 'bodyweight' },
        80,
      ),
    ).toBe(0);

    // Without recorded user body weight: negative assistance produces 0, positive overload counts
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

  it('excludes warmup sets (W), incomplete sets, and non-positive reps from set volume', () => {
    const barbell = { trackingMode: 'strength' as const };

    expect(
      calculateSetVolumeKg(
        { setType: 'W', weightKg: 60, reps: 10, isCompleted: true },
        barbell,
      ),
    ).toBe(0);

    expect(
      calculateSetVolumeKg(
        { setType: 'N', weightKg: 80, reps: 8, isCompleted: false },
        barbell,
      ),
    ).toBe(0);

    expect(
      calculateSetVolumeKg(
        { setType: 'N', weightKg: 80, reps: 0, isCompleted: true },
        barbell,
      ),
    ).toBe(0);

    expect(
      calculateSetVolumeKg(
        { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
        barbell,
      ),
    ).toBe(640);
  });

  it('aggregates session metrics excluding W and child drop-sets (parentSetId) from workingSetsCount and weeklySetsByMuscle', () => {
    const metrics = calculateSessionMetrics(
      [
        {
          exercise: {
            trackingMode: 'strength',
            primaryMuscle: 'chest',
          },
          sets: [
            // Warmup: completed, excluded from volume and working sets
            { setType: 'W', weightKg: 50, reps: 10, isCompleted: true },
            // Normal working set: 80 * 8 = 640
            { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
            // Child drop-set linked to parent: adds 60 * 10 = 600 to volume, NOT counted as extra working set
            {
              setType: 'D',
              weightKg: 60,
              reps: 10,
              isCompleted: true,
              parentSetId: 'parent-1',
            },
            // Incomplete set: ignored
            { setType: 'N', weightKg: 80, reps: 8, isCompleted: false },
          ],
        },
        {
          exercise: {
            trackingMode: 'dumbbell',
            dumbbellWeightMode: 'per_hand',
            primaryMuscle: 'chest',
          },
          sets: [
            // 20 kg per hand => 40 kg * 10 = 400
            { setType: 'N', weightKg: 20, reps: 10, isCompleted: true },
          ],
        },
        {
          exercise: {
            trackingMode: 'bodyweight',
            primaryMuscle: 'back_lats',
          },
          sets: [
            // 80 kg BW - 20 kg assisted = 60 kg * 10 = 600
            { setType: 'N', weightKg: -20, reps: 10, isCompleted: true },
          ],
        },
      ],
      80,
    );

    expect(metrics.totalVolumeKg).toBe(2240); // 640 + 600 + 400 + 600
    expect(metrics.workingSetsCount).toBe(3); // 1 barbell N + 1 dumbbell N + 1 bodyweight N
    expect(metrics.completedSetsCount).toBe(5); // includes W and D child
    expect(metrics.weeklySetsByMuscle).toEqual({
      chest: 2,
      back_lats: 1,
    });
  });
});
