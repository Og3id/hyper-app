import { roundClean } from './units';

export const DEFAULT_AVAILABLE_PLATES_KG: readonly number[] = [
  25, 20, 15, 10, 5, 2.5, 1.25,
];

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

/**
 * Calculates barbell plates per side using a descending greedy algorithm over available plates.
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
    const isExact = Math.abs(safeTarget - safeTare) < 1e-4;
    return {
      platesPerSide: [],
      perSideWeightKg: 0,
      achievableWeightKg: achievable,
      remainderKg: 0,
      isExact,
    };
  }

  const sortedPlates = Array.from(
    new Set(
      availablePlatesKg.filter((plate) => Number.isFinite(plate) && plate > 0),
    ),
  ).sort((a, b) => b - a);

  let remainingPerSide = (safeTarget - safeTare) / 2;
  let loadedPerSide = 0;
  const platesPerSide: PlateAllocation[] = [];

  for (const plateWeight of sortedPlates) {
    const count = Math.floor((remainingPerSide + 1e-6) / plateWeight);
    if (count > 0) {
      platesPerSide.push({
        weightKg: roundClean(plateWeight, 4),
        count,
      });
      const added = count * plateWeight;
      loadedPerSide += added;
      remainingPerSide = Math.max(0, remainingPerSide - added);
    }
  }

  const perSideWeightKg = roundClean(loadedPerSide, 4);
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
