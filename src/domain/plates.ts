import { kgToLb, lbToKg, roundClean, type WeightUnit } from './units';

export const DEFAULT_AVAILABLE_PLATES_KG: readonly number[] = [
  25, 20, 15, 10, 5, 2.5, 1.25,
];

export const DEFAULT_AVAILABLE_PLATES_LB: readonly number[] = [
  45, 35, 25, 10, 5, 2.5,
];

export const CATALOG_PLATES_KG: readonly number[] = [
  25, 20, 15, 10, 5, 2.5, 1.25, 0.5,
];

export const CATALOG_PLATES_LB: readonly number[] = [45, 35, 25, 10, 5, 2.5];

export const DEFAULT_BARBELL_TARE_KG = 20;
export const DEFAULT_BARBELL_TARE_LB = 45;

export const BARBELL_TARE_PRESETS_KG: readonly number[] = [20, 15, 10, 0];
export const BARBELL_TARE_PRESETS_LB: readonly number[] = [45, 35, 25, 0];

const LEGACY_IMPERIAL_PLATE_SNAP_TARGETS: readonly number[] = [
  55, 45, 35, 25, 15, 10, 5, 2.5, 1.25,
];
const LEGACY_IMPERIAL_TARE_SNAP_TARGETS: readonly number[] = [45, 35, 25, 15, 0];

export interface PlateInventoryByUnit {
  readonly kg: readonly number[];
  readonly lb: readonly number[];
}

export interface BarbellTareByUnit {
  readonly kg: number;
  readonly lb: number;
}

export interface LegacyPlateSettingsMigrationInput {
  readonly weightUnit: WeightUnit;
  readonly legacyAvailablePlatesKg?: readonly number[] | null;
  readonly legacyBarbellTareKg?: number | null;
  readonly existingAvailablePlatesLb?: readonly number[] | null;
  readonly existingBarbellTareLb?: number | null;
}

export interface MigratedPlateSettings {
  readonly availablePlatesKg: number[];
  readonly availablePlatesLb: number[];
  readonly barbellTareKg: number;
  readonly barbellTareLb: number;
  readonly migratedFromLegacyLb: boolean;
}

export function normalizePlateList(plates: readonly number[]): number[] {
  const unique: number[] = [];
  for (const plate of plates) {
    if (typeof plate !== 'number' || !Number.isFinite(plate) || plate <= 0) {
      continue;
    }
    const clean = roundClean(plate, 2);
    if (!unique.some((existing) => Math.abs(existing - clean) < 0.015)) {
      unique.push(clean);
    }
  }
  return unique.sort((a, b) => b - a);
}

export function normalizeBarbellTare(
  tare: number | null | undefined,
  fallback: number,
): number {
  if (typeof tare === 'number' && Number.isFinite(tare) && tare >= 0) {
    return roundClean(tare, 2);
  }
  return fallback;
}

export function getDefaultPlatesForUnit(unit: WeightUnit): number[] {
  return unit === 'lb'
    ? [...DEFAULT_AVAILABLE_PLATES_LB]
    : [...DEFAULT_AVAILABLE_PLATES_KG];
}

export function getCatalogPlatesForUnit(unit: WeightUnit): readonly number[] {
  return unit === 'lb' ? CATALOG_PLATES_LB : CATALOG_PLATES_KG;
}

export function getDefaultBarbellTareForUnit(unit: WeightUnit): number {
  return unit === 'lb' ? DEFAULT_BARBELL_TARE_LB : DEFAULT_BARBELL_TARE_KG;
}

export function getBarbellTarePresetsForUnit(
  unit: WeightUnit,
): readonly number[] {
  return unit === 'lb' ? BARBELL_TARE_PRESETS_LB : BARBELL_TARE_PRESETS_KG;
}

export function getPlatesForUnit(
  inventory: PlateInventoryByUnit,
  unit: WeightUnit,
): number[] {
  return unit === 'lb' ? [...inventory.lb] : [...inventory.kg];
}

export function setPlatesForUnit(
  inventory: PlateInventoryByUnit,
  unit: WeightUnit,
  plates: readonly number[],
): { readonly kg: number[]; readonly lb: number[] } {
  const cleaned = normalizePlateList(plates);
  return unit === 'lb'
    ? { kg: normalizePlateList(inventory.kg), lb: cleaned }
    : { kg: cleaned, lb: normalizePlateList(inventory.lb) };
}

export function togglePlateForUnit(
  inventory: PlateInventoryByUnit,
  unit: WeightUnit,
  plateValue: number,
): { readonly kg: number[]; readonly lb: number[] } {
  if (!Number.isFinite(plateValue) || plateValue <= 0) {
    return {
      kg: normalizePlateList(inventory.kg),
      lb: normalizePlateList(inventory.lb),
    };
  }
  const cleanValue = roundClean(plateValue, 2);
  const current = getPlatesForUnit(inventory, unit);
  const exists = current.some((p) => Math.abs(p - cleanValue) < 0.015);
  const next = exists
    ? current.filter((p) => Math.abs(p - cleanValue) >= 0.015)
    : [...current, cleanValue];
  return setPlatesForUnit(inventory, unit, next);
}

export function getBarbellTareForUnit(
  tares: BarbellTareByUnit,
  unit: WeightUnit,
): number {
  return unit === 'lb' ? tares.lb : tares.kg;
}

export function setBarbellTareForUnit(
  tares: BarbellTareByUnit,
  unit: WeightUnit,
  tareValue: number,
): { readonly kg: number; readonly lb: number } {
  const fallback = getDefaultBarbellTareForUnit(unit);
  const clean = normalizeBarbellTare(tareValue, fallback);
  return unit === 'lb'
    ? { kg: tares.kg, lb: clean }
    : { kg: clean, lb: tares.lb };
}

export function getPlatesInKgForUnit(
  inventory: PlateInventoryByUnit,
  unit: WeightUnit,
): number[] {
  if (unit === 'lb') {
    return normalizePlateList(inventory.lb.map((lb) => lbToKg(lb, 2)));
  }
  return normalizePlateList(inventory.kg);
}

export function getBarbellTareInKgForUnit(
  tares: BarbellTareByUnit,
  unit: WeightUnit,
): number {
  return unit === 'lb' ? lbToKg(tares.lb, 2) : tares.kg;
}

export function convertLegacyKgPlateToLb(plateKg: number): number {
  const rawLb = kgToLb(plateKg, 2);
  const snapped = LEGACY_IMPERIAL_PLATE_SNAP_TARGETS.find(
    (target) => Math.abs(rawLb - target) <= 0.15,
  );
  if (snapped !== undefined) {
    return snapped;
  }
  return roundClean(Math.round(rawLb * 4) / 4, 2);
}

export function convertLegacyKgTareToLb(tareKg: number): number {
  if (tareKg <= 0.05) {
    return 0;
  }
  const rawLb = kgToLb(tareKg, 2);
  const snapped = LEGACY_IMPERIAL_TARE_SNAP_TARGETS.find(
    (target) => Math.abs(rawLb - target) <= 0.25,
  );
  if (snapped !== undefined) {
    return snapped;
  }
  return roundClean(Math.round(rawLb * 2) / 2, 2);
}

/**
 * Retrocompatible migration helper that splits legacy single-key plate/tare settings
 * into separate persistent `kg` and `lb` profiles without losing user customizations.
 * Idempotent: when `existingAvailablePlatesLb` is already present, preserves both profiles as-is.
 */
export function migrateLegacyPlateSettings(
  input: LegacyPlateSettingsMigrationInput,
): MigratedPlateSettings {
  const hasExistingLbPlates = Array.isArray(input.existingAvailablePlatesLb);
  const hasExistingLbTare =
    typeof input.existingBarbellTareLb === 'number' &&
    Number.isFinite(input.existingBarbellTareLb) &&
    input.existingBarbellTareLb >= 0;

  if (hasExistingLbPlates) {
    return {
      availablePlatesKg: Array.isArray(input.legacyAvailablePlatesKg)
        ? normalizePlateList(input.legacyAvailablePlatesKg)
        : [...DEFAULT_AVAILABLE_PLATES_KG],
      availablePlatesLb: normalizePlateList(input.existingAvailablePlatesLb),
      barbellTareKg: normalizeBarbellTare(
        input.legacyBarbellTareKg,
        DEFAULT_BARBELL_TARE_KG,
      ),
      barbellTareLb: hasExistingLbTare
        ? normalizeBarbellTare(
            input.existingBarbellTareLb,
            DEFAULT_BARBELL_TARE_LB,
          )
        : DEFAULT_BARBELL_TARE_LB,
      migratedFromLegacyLb: false,
    };
  }

  if (input.weightUnit === 'lb') {
    const convertedPlatesLb = Array.isArray(input.legacyAvailablePlatesKg)
      ? normalizePlateList(
          input.legacyAvailablePlatesKg.map((kg) => convertLegacyKgPlateToLb(kg)),
        )
      : [...DEFAULT_AVAILABLE_PLATES_LB];

    const convertedTareLb = hasExistingLbTare
      ? normalizeBarbellTare(
          input.existingBarbellTareLb,
          DEFAULT_BARBELL_TARE_LB,
        )
      : typeof input.legacyBarbellTareKg === 'number' &&
          Number.isFinite(input.legacyBarbellTareKg) &&
          input.legacyBarbellTareKg >= 0
        ? convertLegacyKgTareToLb(input.legacyBarbellTareKg)
        : DEFAULT_BARBELL_TARE_LB;

    return {
      availablePlatesKg: [...DEFAULT_AVAILABLE_PLATES_KG],
      availablePlatesLb: convertedPlatesLb,
      barbellTareKg: DEFAULT_BARBELL_TARE_KG,
      barbellTareLb: convertedTareLb,
      migratedFromLegacyLb: true,
    };
  }

  return {
    availablePlatesKg: Array.isArray(input.legacyAvailablePlatesKg)
      ? normalizePlateList(input.legacyAvailablePlatesKg)
      : [...DEFAULT_AVAILABLE_PLATES_KG],
    availablePlatesLb: [...DEFAULT_AVAILABLE_PLATES_LB],
    barbellTareKg: normalizeBarbellTare(
      input.legacyBarbellTareKg,
      DEFAULT_BARBELL_TARE_KG,
    ),
    barbellTareLb: hasExistingLbTare
      ? normalizeBarbellTare(
          input.existingBarbellTareLb,
          DEFAULT_BARBELL_TARE_LB,
        )
      : DEFAULT_BARBELL_TARE_LB,
    migratedFromLegacyLb: false,
  };
}

const UNIT_SCALE = 100; // 0.01 kg precision
const MAX_DP_UNITS = 50_000; // 500 kg per side

export interface PlateAllocation {
  readonly weightKg: number;
  readonly count: number;
}

export interface BarbellPlateResult {
  readonly platesPerSide: readonly PlateAllocation[];
  readonly perSideWeightKg: number;
  readonly achievableWeightKg: number;
  readonly remainderKg: number;
  readonly isExact: boolean;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function solveGreedy(
  targetUnits: number,
  plateUnitsDesc: readonly number[],
): { loadedUnits: number; counts: number[]; totalPlates: number } {
  let remaining = targetUnits;
  let loadedUnits = 0;
  let totalPlates = 0;
  const counts = plateUnitsDesc.map(() => 0);

  for (let i = 0; i < plateUnitsDesc.length; i += 1) {
    const plate = plateUnitsDesc[i];
    const count = Math.floor(remaining / plate);
    if (count > 0) {
      counts[i] = count;
      loadedUnits += count * plate;
      totalPlates += count;
      remaining -= count * plate;
    }
  }

  return { loadedUnits, counts, totalPlates };
}

function solveOptimalBounded(
  targetUnits: number,
  plateUnitsDesc: readonly number[],
): { loadedUnits: number; counts: number[]; totalPlates: number } {
  // Peel off largest plates if target exceeds bounded DP cap
  let prefixCount = 0;
  let reducedTarget = targetUnits;
  const largestPlate = plateUnitsDesc[0];

  if (reducedTarget > MAX_DP_UNITS && largestPlate > 0) {
    const excess = reducedTarget - MAX_DP_UNITS;
    prefixCount = Math.ceil(excess / largestPlate);
    reducedTarget -= prefixCount * largestPlate;
  }

  // Divide by GCD of all plates + target to keep DP table tiny
  let divisor = reducedTarget > 0 ? reducedTarget : plateUnitsDesc[0];
  for (const plate of plateUnitsDesc) {
    divisor = gcd(divisor, plate);
  }

  const cap = Math.floor(reducedTarget / divisor);
  const scaledPlates = plateUnitsDesc.map((p) => Math.round(p / divisor));

  const INF = 1e9;
  const dp = new Int32Array(cap + 1);
  const parentPlateIdx = new Int16Array(cap + 1);
  dp.fill(INF);
  parentPlateIdx.fill(-1);
  dp[0] = 0;

  for (let i = 0; i < scaledPlates.length; i += 1) {
    const plate = scaledPlates[i];
    if (plate <= 0 || plate > cap) {
      continue;
    }
    for (let u = plate; u <= cap; u += 1) {
      const candidate = dp[u - plate] + 1;
      if (candidate < dp[u]) {
        dp[u] = candidate;
        parentPlateIdx[u] = i;
      }
    }
  }

  // Pick the highest achievable sum <= cap
  let bestSum = 0;
  for (let u = cap; u >= 0; u -= 1) {
    if (dp[u] < INF) {
      bestSum = u;
      break;
    }
  }

  const counts = plateUnitsDesc.map(() => 0);
  counts[0] += prefixCount;

  let cursor = bestSum;
  while (cursor > 0) {
    const plateIdx = parentPlateIdx[cursor];
    if (plateIdx < 0) {
      break;
    }
    counts[plateIdx] += 1;
    cursor -= scaledPlates[plateIdx];
  }

  const loadedUnits = prefixCount * largestPlate + bestSum * divisor;
  const totalPlates = prefixCount + (dp[bestSum] < INF ? dp[bestSum] : 0);

  return { loadedUnits, counts, totalPlates };
}

/**
 * Calculates barbell plates per side using exact bounded DP (falling back to greedy tie-break
 * when greedy is equally optimal) so non-canonical plate sets (e.g. [25, 20, 10] for 100 kg)
 * always find exact/optimal combinations.
 */
export function calculateBarbellPlates(
  targetWeightKg: number,
  barbellTareKg: number,
  availablePlatesKg: readonly number[] = DEFAULT_AVAILABLE_PLATES_KG,
): BarbellPlateResult {
  const safeTare =
    Number.isFinite(barbellTareKg) && barbellTareKg > 0 ? barbellTareKg : 0;
  const safeTarget =
    Number.isFinite(targetWeightKg) && targetWeightKg > 0 ? targetWeightKg : 0;

  if (safeTarget <= safeTare) {
    const achievable = roundClean(safeTare, 4);
    const diff = roundClean(Math.max(0, safeTare - safeTarget), 2);
    const isExact = diff < 1e-4;
    return {
      platesPerSide: [],
      perSideWeightKg: 0,
      achievableWeightKg: achievable,
      remainderKg: isExact ? 0 : diff,
      isExact,
    };
  }

  const sortedPlates = Array.from(
    new Set(
      availablePlatesKg.filter((plate) => Number.isFinite(plate) && plate > 0),
    ),
  ).sort((a, b) => b - a);

  if (sortedPlates.length === 0) {
    const achievable = roundClean(safeTare, 4);
    return {
      platesPerSide: [],
      perSideWeightKg: 0,
      achievableWeightKg: achievable,
      remainderKg: roundClean(safeTarget - achievable, 4),
      isExact: false,
    };
  }

  const targetPerSideUnits = Math.round(((safeTarget - safeTare) / 2) * UNIT_SCALE);
  const plateUnitsDesc = sortedPlates.map((p) => Math.round(p * UNIT_SCALE));

  const greedy = solveGreedy(targetPerSideUnits, plateUnitsDesc);
  const optimal = solveOptimalBounded(targetPerSideUnits, plateUnitsDesc);

  // Prefer greedy when it achieves the exact same loaded weight with <= optimal plate count
  const chosen =
    greedy.loadedUnits === optimal.loadedUnits &&
    greedy.totalPlates <= optimal.totalPlates
      ? greedy
      : optimal;

  const platesPerSide: PlateAllocation[] = [];
  for (let i = 0; i < sortedPlates.length; i += 1) {
    const count = chosen.counts[i];
    if (count > 0) {
      platesPerSide.push({
        weightKg: roundClean(sortedPlates[i], 4),
        count,
      });
    }
  }

  const perSideWeightKg = roundClean(chosen.loadedUnits / UNIT_SCALE, 4);
  const achievableWeightKg = roundClean(safeTare + perSideWeightKg * 2, 4);
  const remainderKg = roundClean(
    Math.max(0, safeTarget - achievableWeightKg),
    4,
  );
  const isExact = Math.abs(safeTarget - achievableWeightKg) < 1e-4;

  return {
    platesPerSide,
    perSideWeightKg,
    achievableWeightKg,
    remainderKg,
    isExact,
  };
}
