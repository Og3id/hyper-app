import { describe, expect, it } from 'vitest';

import { DEFAULT_AVAILABLE_PLATES_KG } from '../plates';
import {
  computeProgressiveWarmupRestSec,
  generateWarmupPlan,
} from '../warmup';

describe('warmup generator', () => {
  it('generates progressive barbell warmup sets snapped to available plates for heavy barbell loads', () => {
    const plan = generateWarmupPlan({
      targetWorkingWeightKg: 120,
      targetReps: 5,
      trackingMode: 'strength',
      equipment: 'barbell',
      barbellTareKg: 20,
      availablePlatesKg: DEFAULT_AVAILABLE_PLATES_KG,
      workingRestSec: 120,
    });

    expect(plan.reason).toBeUndefined();
    expect(plan.sets.length).toBe(4);
    expect(plan.sets.every((s) => s.setType === 'W')).toBe(true);
    expect(plan.sets[0]).toMatchObject({ weightKg: 20, reps: 10 });
    expect(plan.sets[1]).toMatchObject({ weightKg: 60, reps: 8 });
    expect(plan.sets[2]).toMatchObject({ weightKg: 82.5, reps: 5 });
    expect(plan.sets[3]).toMatchObject({ weightKg: 100, reps: 2 });

    for (let i = 1; i < plan.sets.length; i += 1) {
      expect(plan.sets[i].weightKg).toBeGreaterThan(plan.sets[i - 1].weightKg);
      expect(plan.sets[i].weightKg).toBeLessThan(120);
      expect(plan.sets[i].restSec).toBeGreaterThan(plan.sets[i - 1].restSec);
      expect(plan.sets[i].restSec).toBeLessThanOrEqual(120);
    }
  });

  it('does NOT apply 20 kg barbell tare to cable or machine strength exercises below 20 kg', () => {
    const cablePlan = generateWarmupPlan({
      targetWorkingWeightKg: 15,
      targetReps: 12,
      trackingMode: 'strength',
      equipment: 'cable',
      barbellTareKg: 20,
    });

    expect(cablePlan.reason).toBeUndefined();
    expect(cablePlan.sets.length).toBeGreaterThanOrEqual(2);
    expect(
      cablePlan.sets.every(
        (s) => s.setType === 'W' && s.weightKg > 0 && s.weightKg < 15,
      ),
    ).toBe(true);

    const machinePlan = generateWarmupPlan({
      targetWorkingWeightKg: 18,
      targetReps: 10,
      trackingMode: 'strength',
      equipment: 'machine',
      barbellTareKg: 20,
    });
    expect(machinePlan.reason).toBeUndefined();
    expect(machinePlan.sets.length).toBeGreaterThanOrEqual(2);
  });

  it('returns empty list with clear reason for invalid targets across modes', () => {
    const lowLoad = generateWarmupPlan({
      targetWorkingWeightKg: 20,
      targetReps: 10,
      trackingMode: 'strength',
      equipment: 'barbell',
      barbellTareKg: 20,
    });
    expect(lowLoad.sets).toEqual([]);
    expect(lowLoad.reason).toBeTruthy();

    const emptyCardio = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 0,
      trackingMode: 'cardio',
      targetDurationSec: 0,
      targetIntensityValue: null,
    });
    expect(emptyCardio.sets).toEqual([]);
    expect(emptyCardio.reason).toBeTruthy();

    const shortTimed = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 1,
      trackingMode: 'timed',
      targetDurationSec: 5,
    });
    expect(shortTimed.sets).toEqual([]);
    expect(shortTimed.reason).toBeTruthy();
  });

  it('generates progressive warmups for dumbbell exercises without barbell tare constraint', () => {
    const dbPlan = generateWarmupPlan({
      targetWorkingWeightKg: 30,
      targetReps: 10,
      trackingMode: 'dumbbell',
      equipment: 'dumbbell',
    });

    expect(dbPlan.sets.length).toBeGreaterThanOrEqual(2);
    expect(dbPlan.sets.every((s) => s.weightKg < 30 && s.setType === 'W')).toBe(
      true,
    );
  });

  it('generates progressive rep sets for pure bodyweight (0 kg) exercises', () => {
    const bwPlan = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 12,
      trackingMode: 'bodyweight',
      equipment: 'bodyweight',
      workingRestSec: 90,
    });

    expect(bwPlan.reason).toBeUndefined();
    expect(bwPlan.sets.length).toBe(3);
    expect(bwPlan.sets.every((s) => s.setType === 'W' && s.weightKg === 0)).toBe(
      true,
    );
    expect(bwPlan.sets.every((s) => s.reps >= 2 && s.reps < 12)).toBe(true);
    for (let i = 1; i < bwPlan.sets.length; i += 1) {
      expect(bwPlan.sets[i].reps).toBeGreaterThan(bwPlan.sets[i - 1].reps);
      expect(bwPlan.sets[i].restSec).toBeGreaterThan(bwPlan.sets[i - 1].restSec);
    }
  });

  it('generates progressive load sets for weighted and assisted bodyweight exercises', () => {
    const weightedPlan = generateWarmupPlan({
      targetWorkingWeightKg: 20,
      targetReps: 8,
      trackingMode: 'bodyweight',
      equipment: 'bodyweight',
    });

    expect(weightedPlan.reason).toBeUndefined();
    expect(weightedPlan.sets.length).toBe(3);
    expect(weightedPlan.sets[0].weightKg).toBe(0);
    expect(weightedPlan.sets[1].weightKg).toBeGreaterThan(0);
    expect(weightedPlan.sets[2].weightKg).toBeGreaterThan(
      weightedPlan.sets[1].weightKg,
    );
    expect(weightedPlan.sets[2].weightKg).toBeLessThan(20);

    const assistedPlan = generateWarmupPlan({
      targetWorkingWeightKg: -20,
      targetReps: 10,
      trackingMode: 'bodyweight',
      equipment: 'machine',
      userBodyWeightKg: 80,
    });

    expect(assistedPlan.reason).toBeUndefined();
    expect(assistedPlan.sets.length).toBeGreaterThanOrEqual(2);
    // More negative = easier, progressing toward -20
    expect(assistedPlan.sets[0].weightKg).toBeLessThan(-20);
    expect(assistedPlan.sets[1].weightKg).toBeGreaterThan(
      assistedPlan.sets[0].weightKg,
    );
    expect(assistedPlan.sets[1].weightKg).toBeLessThan(-20);
  });

  it('generates progressive 5s-rounded activations for timed exercises', () => {
    const timedPlan = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 1,
      trackingMode: 'timed',
      equipment: 'bodyweight',
      targetDurationSec: 60,
      workingRestSec: 60,
    });

    expect(timedPlan.reason).toBeUndefined();
    expect(timedPlan.sets.length).toBe(3);
    for (let i = 0; i < timedPlan.sets.length; i += 1) {
      const dur = timedPlan.sets[i].durationSec ?? 0;
      expect(dur).toBeGreaterThan(0);
      expect(dur).toBeLessThan(60);
      expect(dur % 5).toBe(0);
      if (i > 0) {
        expect(dur).toBeGreaterThan(timedPlan.sets[i - 1].durationSec ?? 0);
      }
    }
  });

  it('generates progressive ramp-up steps for cardio exercises (duration + intensity)', () => {
    const cardioPlan = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 0,
      trackingMode: 'cardio',
      equipment: 'cardio_machine',
      targetDurationSec: 1200,
      targetIntensityValue: 10,
      workingRestSec: 60,
    });

    expect(cardioPlan.reason).toBeUndefined();
    expect(cardioPlan.sets.length).toBe(3);
    for (let i = 0; i < cardioPlan.sets.length; i += 1) {
      const s = cardioPlan.sets[i];
      expect(s.setType).toBe('W');
      expect(s.durationSec).toBeGreaterThan(0);
      expect(s.durationSec).toBeLessThan(1200);
      expect(s.intensityValue).toBeGreaterThan(0);
      expect(s.intensityValue).toBeLessThan(10);
      if (i > 0) {
        expect(s.durationSec!).toBeGreaterThan(
          cardioPlan.sets[i - 1].durationSec!,
        );
        expect(s.intensityValue!).toBeGreaterThan(
          cardioPlan.sets[i - 1].intensityValue!,
        );
      }
    }
  });
});

describe('computeProgressiveWarmupRestSec', () => {
  it('increases progressively in multiples of 5s for 3 and 4 warmup sets at 120s working rest', () => {
    const seq3 = [0, 1, 2].map((i) => computeProgressiveWarmupRestSec(i, 3, 120));
    expect(seq3).toEqual([30, 45, 75]);
    expect(seq3.every((v) => v % 5 === 0 && v <= 120)).toBe(true);

    const seq4 = [0, 1, 2, 3].map((i) =>
      computeProgressiveWarmupRestSec(i, 4, 120),
    );
    expect(seq4).toEqual([25, 40, 60, 80]);
    expect(seq4.every((v) => v % 5 === 0 && v <= 120)).toBe(true);
  });

  it('scales coherently across workingRestSec values without ever exceeding workingRestSec', () => {
    for (const workingRest of [15, 30, 60, 90, 150, 180, 240, 300]) {
      const seq = [0, 1, 2].map((i) =>
        computeProgressiveWarmupRestSec(i, 3, workingRest),
      );
      expect(seq[0]).toBeGreaterThan(0);
      expect(seq[1]).toBeGreaterThan(seq[0]);
      expect(seq[2]).toBeGreaterThan(seq[1]);
      expect(seq[2]).toBeLessThanOrEqual(workingRest);
      expect(seq.every((v) => v % 5 === 0)).toBe(true);
    }
  });

  it('returns 0 when working rest or baseWarmupRestSec is 0, and respects upper validation limit', () => {
    expect(computeProgressiveWarmupRestSec(0, 3, 0)).toBe(0);
    expect(computeProgressiveWarmupRestSec(1, 3, 120, 0)).toBe(0);
    expect(computeProgressiveWarmupRestSec(2, 3, 5000)).toBeLessThanOrEqual(
      1800,
    );
  });
});
