import { describe, expect, it } from 'vitest';

import {
  LB_PER_KG,
  formatWeight,
  kgToLb,
  lbToKg,
  metersToKm,
  metersToMi,
  resolveExerciseWeightUnit,
  roundClean,
} from '../units';

describe('units', () => {
  it('exposes accurate LB_PER_KG constant and converts kg <-> lb cleanly', () => {
    expect(LB_PER_KG).toBe(2.2046226218);
    expect(kgToLb(100)).toBe(220.46);
    expect(kgToLb(100, 1)).toBe(220.5);
    expect(lbToKg(220.46226218, 2)).toBe(100);
    expect(lbToKg(45, 2)).toBe(20.41);
  });

  it('converts meters to km and miles', () => {
    expect(metersToKm(5000)).toBe(5);
    expect(metersToKm(1250)).toBe(1.25);
    expect(metersToMi(1609.344)).toBe(1);
    expect(metersToMi(5000)).toBe(3.11);
  });

  it('eliminates floating-point drift, -0, and non-finite inputs in roundClean', () => {
    expect(roundClean(0.1 + 0.2, 2)).toBe(0.3);
    expect(Object.is(roundClean(-0.0001, 2), 0)).toBe(true);
    expect(roundClean(Number.NaN, 2)).toBe(0);
    expect(roundClean(Number.POSITIVE_INFINITY, 2)).toBe(0);
  });

  it('formats weights cleanly in kg and lb', () => {
    expect(formatWeight(80, 'kg')).toBe('80 kg');
    expect(formatWeight(82.5, 'kg')).toBe('82.5 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
    expect(formatWeight(100, 'lb', 0)).toBe('220 lb');
  });

  it('resolves per-exercise weight unit override over global setting', () => {
    expect(resolveExerciseWeightUnit('lb', 'kg')).toBe('lb');
    expect(resolveExerciseWeightUnit('kg', 'lb')).toBe('kg');
    expect(resolveExerciseWeightUnit(null, 'kg')).toBe('kg');
    expect(resolveExerciseWeightUnit(undefined, 'lb')).toBe('lb');
  });
});
