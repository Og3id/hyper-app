import { roundClean } from './units';

export const DEFAULT_AVAILABLE_PLATES_KG: readonly number[] = [
  25, 20, 15, 10, 5, 2.5, 1.25,
];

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
