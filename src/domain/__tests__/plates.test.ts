import { describe, expect, it } from 'vitest';

import {
  DEFAULT_AVAILABLE_PLATES_KG,
  DEFAULT_AVAILABLE_PLATES_LB,
  DEFAULT_BARBELL_TARE_KG,
  DEFAULT_BARBELL_TARE_LB,
  calculateBarbellPlates,
  getBarbellTareForUnit,
  getPlatesForUnit,
  migrateLegacyPlateSettings,
  setBarbellTareForUnit,
  togglePlateForUnit,
} from '../plates';
import { lbToKg } from '../units';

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

  it('calculates imperial 225 lb on a 45 lb barbell directly using lb plate inventory', () => {
    const result = calculateBarbellPlates(
      225,
      DEFAULT_BARBELL_TARE_LB,
      DEFAULT_AVAILABLE_PLATES_LB,
    );
    expect(result.isExact).toBe(true);
    expect(result.perSideWeightKg).toBe(90);
    expect(result.achievableWeightKg).toBe(225);
    expect(result.platesPerSide).toEqual([{ weightKg: 45, count: 2 }]);
  });
});

describe('plates per-unit persistence & kg <-> lb switching (R13)', () => {
  it('preserves customized kg and lb plate inventories & barbell tares across kg -> lb -> kg switches', () => {
    let inventory = {
      kg: [...DEFAULT_AVAILABLE_PLATES_KG],
      lb: [...DEFAULT_AVAILABLE_PLATES_LB],
    };
    let tares = {
      kg: DEFAULT_BARBELL_TARE_KG,
      lb: DEFAULT_BARBELL_TARE_LB,
    };

    // Customize KG profile: remove 25 kg & 1.25 kg, add 0.5 kg, set tare 15 kg
    inventory = togglePlateForUnit(inventory, 'kg', 25);
    inventory = togglePlateForUnit(inventory, 'kg', 1.25);
    inventory = togglePlateForUnit(inventory, 'kg', 0.5);
    tares = setBarbellTareForUnit(tares, 'kg', 15);

    expect(getPlatesForUnit(inventory, 'kg')).toEqual([20, 15, 10, 5, 2.5, 0.5]);
    expect(getBarbellTareForUnit(tares, 'kg')).toBe(15);

    // Switch to LB: default imperial plates and tare are intact
    expect(getPlatesForUnit(inventory, 'lb')).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(getBarbellTareForUnit(tares, 'lb')).toBe(45);

    // Customize LB profile: remove 35 lb & 2.5 lb, set tare 35 lb
    inventory = togglePlateForUnit(inventory, 'lb', 35);
    inventory = togglePlateForUnit(inventory, 'lb', 2.5);
    tares = setBarbellTareForUnit(tares, 'lb', 35);

    expect(getPlatesForUnit(inventory, 'lb')).toEqual([45, 25, 10, 5]);
    expect(getBarbellTareForUnit(tares, 'lb')).toBe(35);

    // Switch back to KG -> LB -> KG: zero loss on either profile
    expect(getPlatesForUnit(inventory, 'kg')).toEqual([20, 15, 10, 5, 2.5, 0.5]);
    expect(getBarbellTareForUnit(tares, 'kg')).toBe(15);
    expect(getPlatesForUnit(inventory, 'lb')).toEqual([45, 25, 10, 5]);
    expect(getBarbellTareForUnit(tares, 'lb')).toBe(35);
  });

  it('migrates legacy single-key kg settings without losing customizations and initializes lb defaults', () => {
    const migrated = migrateLegacyPlateSettings({
      weightUnit: 'kg',
      legacyAvailablePlatesKg: [20, 10, 5, 2.5],
      legacyBarbellTareKg: 15,
    });

    expect(migrated.migratedFromLegacyLb).toBe(false);
    expect(migrated.availablePlatesKg).toEqual([20, 10, 5, 2.5]);
    expect(migrated.barbellTareKg).toBe(15);
    expect(migrated.availablePlatesLb).toEqual([...DEFAULT_AVAILABLE_PLATES_LB]);
    expect(migrated.barbellTareLb).toBe(DEFAULT_BARBELL_TARE_LB);
  });

  it('migrates legacy lb settings stored in kg columns cleanly into lb profile and stays idempotent', () => {
    const legacyLbPlatesAsKg = [45, 25, 10, 5].map((lb) => lbToKg(lb, 2));
    const legacyLbTareAsKg = lbToKg(35, 2);

    const firstPass = migrateLegacyPlateSettings({
      weightUnit: 'lb',
      legacyAvailablePlatesKg: legacyLbPlatesAsKg,
      legacyBarbellTareKg: legacyLbTareAsKg,
    });

    expect(firstPass.migratedFromLegacyLb).toBe(true);
    expect(firstPass.availablePlatesLb).toEqual([45, 25, 10, 5]);
    expect(firstPass.barbellTareLb).toBe(35);
    expect(firstPass.availablePlatesKg).toEqual([...DEFAULT_AVAILABLE_PLATES_KG]);
    expect(firstPass.barbellTareKg).toBe(DEFAULT_BARBELL_TARE_KG);

    // Re-running migration when lb keys already exist is strictly idempotent
    const secondPass = migrateLegacyPlateSettings({
      weightUnit: 'lb',
      legacyAvailablePlatesKg: [20, 10, 5],
      legacyBarbellTareKg: 15,
      existingAvailablePlatesLb: firstPass.availablePlatesLb,
      existingBarbellTareLb: firstPass.barbellTareLb,
    });

    expect(secondPass.migratedFromLegacyLb).toBe(false);
    expect(secondPass.availablePlatesKg).toEqual([20, 10, 5]);
    expect(secondPass.barbellTareKg).toBe(15);
    expect(secondPass.availablePlatesLb).toEqual([45, 25, 10, 5]);
    expect(secondPass.barbellTareLb).toBe(35);
  });
});
