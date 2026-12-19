export const LB_PER_KG = 2.2046226218;
export const METERS_PER_KM = 1000;
export const METERS_PER_MILE = 1609.344;

export type WeightUnit = 'kg' | 'lb';
export type DistanceUnit = 'km' | 'mi';

/**
 * Rounds a number cleanly to the requested decimal places, eliminating -0 and floating-point drift.
 */
export function roundClean(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const safeDecimals = Math.max(0, Math.min(8, Math.floor(decimals)));
  const factor = 10 ** safeDecimals;
  const scaled = value * factor;
  const adjusted =
    scaled >= 0 ? scaled + Number.EPSILON * 10 : scaled - Number.EPSILON * 10;
  const rounded = Math.round(adjusted) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function kgToLb(weightKg: number, decimals = 2): number {
  return roundClean(weightKg * LB_PER_KG, decimals);
}

export function lbToKg(weightLb: number, decimals = 2): number {
  return roundClean(weightLb / LB_PER_KG, decimals);
}

export function metersToKm(meters: number, decimals = 2): number {
  return roundClean(meters / METERS_PER_KM, decimals);
}

export function metersToMi(meters: number, decimals = 2): number {
  return roundClean(meters / METERS_PER_MILE, decimals);
}

export function kmToMeters(km: number, decimals = 2): number {
  return roundClean(km * METERS_PER_KM, decimals);
}

export function miToMeters(miles: number, decimals = 2): number {
  return roundClean(miles * METERS_PER_MILE, decimals);
}

export function metersToDistance(
  meters: number,
  unit: DistanceUnit,
  decimals = 2,
): number {
  const safeMeters = Number.isFinite(meters) ? Math.max(0, meters) : 0;
  return unit === 'mi'
    ? metersToMi(safeMeters, decimals)
    : metersToKm(safeMeters, decimals);
}

export function distanceToMeters(
  distance: number,
  unit: DistanceUnit,
  decimals = 2,
): number {
  const safeDistance = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return unit === 'mi'
    ? miToMeters(safeDistance, decimals)
    : kmToMeters(safeDistance, decimals);
}

export function formatDistance(
  meters: number,
  unit: DistanceUnit,
  decimals = 2,
): string {
  const converted = metersToDistance(meters, unit, decimals);
  return `${String(converted)} ${unit}`;
}

export function formatWeight(
  weightKg: number,
  unit: WeightUnit,
  decimals?: number,
): string {
  const safeKg = Number.isFinite(weightKg) ? weightKg : 0;
  const resolvedDecimals = decimals ?? (unit === 'lb' ? 1 : 2);
  const converted =
    unit === 'lb'
      ? kgToLb(safeKg, resolvedDecimals)
      : roundClean(safeKg, resolvedDecimals);
  return `${String(converted)} ${unit}`;
}

export function resolveExerciseWeightUnit(
  overrideUnit: WeightUnit | null | undefined,
  globalUnit: WeightUnit,
): WeightUnit {
  if (overrideUnit === 'kg' || overrideUnit === 'lb') {
    return overrideUnit;
  }
  return globalUnit;
}
