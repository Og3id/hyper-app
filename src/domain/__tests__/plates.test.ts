import { describe, expect, it } from 'vitest';

import {
  DEFAULT_AVAILABLE_PLATES_KG,
  calculateBarbellPlates,
} from '../plates';

describe('plates calculator', () => {
  it('calculates 100 kg on a 20 kg barbell accurately with standard plates', () => {
    const result = calculateBarbellPlates(100, 20, DEFAULT_AVAILABLE_PLATES_KG);

    expect(result.isExact).toBe(true);
    expect(result.perSideWeightKg).toBe(40);
    expect(result.achievableWeightKg).toBe(100);
    expect(result.remainderKg).toBe(0);
    expect(result.platesPerSide).toEqual([
      { weightKg: 25, count: 1 },
      { weightKg: 15, count: 1 },
    ]);
  });

  it('finds exact optimal 20 + 20 per side for 100 kg with non-canonical plates [25, 20, 10]', () => {
    const result = calculateBarbellPlates(100, 20, [25, 20, 10]);

    expect(result.isExact).toBe(true);
    expect(result.perSideWeightKg).toBe(40);
    expect(result.achievableWeightKg).toBe(100);
    expect(result.remainderKg).toBe(0);
    expect(result.platesPerSide).toEqual([{ weightKg: 20, count: 2 }]);
  });

  it('handles 67.5 kg with and without 1.25 kg microplates', () => {
    const withMicro = calculateBarbellPlates(
      67.5,
      20,
      DEFAULT_AVAILABLE_PLATES_KG,
    );
    expect(withMicro.isExact).toBe(true);
    expect(withMicro.perSideWeightKg).toBe(23.75);
    expect(withMicro.achievableWeightKg).toBe(67.5);
    expect(withMicro.remainderKg).toBe(0);
    expect(withMicro.platesPerSide).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 2.5, count: 1 },
      { weightKg: 1.25, count: 1 },
    ]);

    const withoutMicro = calculateBarbellPlates(
      67.5,
      20,
      [25, 20, 15, 10, 5, 2.5],
    );
    expect(withoutMicro.isExact).toBe(false);
    expect(withoutMicro.perSideWeightKg).toBe(22.5);
    expect(withoutMicro.achievableWeightKg).toBe(65);
    expect(withoutMicro.remainderKg).toBe(2.5);
    expect(withoutMicro.platesPerSide).toEqual([
      { weightKg: 20, count: 1 },
      { weightKg: 2.5, count: 1 },
    ]);
  });

  it('handles target <= barbell tare (explicit non-zero remainder when below tare) and zero-tare machines', () => {
    const equalTare = calculateBarbellPlates(20, 20);
    expect(equalTare.platesPerSide).toEqual([]);
    expect(equalTare.achievableWeightKg).toBe(20);
    expect(equalTare.remainderKg).toBe(0);
    expect(equalTare.isExact).toBe(true);

    const belowTare = calculateBarbellPlates(15, 20);
    expect(belowTare.platesPerSide).toEqual([]);
    expect(belowTare.achievableWeightKg).toBe(20);
    expect(belowTare.remainderKg).toBe(5);
    expect(belowTare.isExact).toBe(false);

    const zeroTare = calculateBarbellPlates(80, 0);
    expect(zeroTare.isExact).toBe(true);
    expect(zeroTare.perSideWeightKg).toBe(40);
    expect(zeroTare.achievableWeightKg).toBe(80);
    expect(zeroTare.platesPerSide).toEqual([
      { weightKg: 25, count: 1 },
      { weightKg: 15, count: 1 },
    ]);
  });
});
