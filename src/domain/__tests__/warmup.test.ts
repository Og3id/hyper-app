import { describe, expect, it } from 'vitest';

import { DEFAULT_AVAILABLE_PLATES_KG } from '../plates';
import { generateWarmupPlan } from '../warmup';

describe('warmup generator', () => {
  it('generates progressive barbell warmup sets snapped to available plates for heavy barbell loads', () => {
    const plan = generateWarmupPlan({
      targetWorkingWeightKg: 120,
      targetReps: 5,
      trackingMode: 'strength',
      equipment: 'barbell',
      barbellTareKg: 20,
      availablePlatesKg: DEFAULT_AVAILABLE_PLATES_KG,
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

  it('returns empty list with clear reason for barbell loads <= tare and for cardio/timed', () => {
    const lowLoad = generateWarmupPlan({
      targetWorkingWeightKg: 20,
      targetReps: 10,
      trackingMode: 'strength',
      equipment: 'barbell',
      barbellTareKg: 20,
    });
    expect(lowLoad.sets).toEqual([]);
    expect(lowLoad.reason).toBeTruthy();

    const cardio = generateWarmupPlan({
      targetWorkingWeightKg: 0,
      targetReps: 0,
      trackingMode: 'cardio',
    });
    expect(cardio.sets).toEqual([]);
    expect(cardio.reason).toBeTruthy();

    const timed = generateWarmupPlan({
      targetWorkingWeightKg: 15,
      targetReps: 1,
      trackingMode: 'timed',
    });
    expect(timed.sets).toEqual([]);
    expect(timed.reason).toBeTruthy();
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
});
