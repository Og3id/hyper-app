import { roundClean, type WeightUnit } from '@/domain/units';
import {
  validateBodyWeightKg,
  validateOptionalCircumferenceCm,
  type NumericInput,
} from '@/domain/validation';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_MEASUREMENT_NOTE_LENGTH = 160;

export interface BodyMeasurement {
  readonly id: string;
  readonly recordedAtMs: number;
  readonly weightKg: number;
  readonly waistCm: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly thighCm: number | null;
  readonly note: string | null;
  readonly createdAtMs: number;
}

export interface BodyMeasurementDraftInput {
  readonly weightInput: NumericInput;
  readonly weightUnit: WeightUnit;
  readonly waistCmInput?: NumericInput;
  readonly chestCmInput?: NumericInput;
  readonly armCmInput?: NumericInput;
  readonly thighCmInput?: NumericInput;
  readonly note?: string | null;
  readonly recordedAtMs?: number;
}

export interface ValidatedBodyMeasurementInput {
  readonly recordedAtMs: number;
  readonly weightKg: number;
  readonly waistCm: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly thighCm: number | null;
  readonly note: string | null;
}

export type BodyMeasurementField =
  | 'weight'
  | 'waist'
  | 'chest'
  | 'arm'
  | 'thigh'
  | 'note';

export type BodyMeasurementValidationResult =
  | { readonly ok: true; readonly value: ValidatedBodyMeasurementInput }
  | {
      readonly ok: false;
      readonly error: string;
      readonly field: BodyMeasurementField;
    };

export interface LatestCircumferences {
  readonly waistCm: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly thighCm: number | null;
}

export interface BodyWeightSevenDayTrend {
  readonly latestWeightKg: number | null;
  readonly latestRecordedAtMs: number | null;
  readonly rolling7dAvgKg: number | null;
  readonly currentWindowCount: number;
  readonly previous7dAvgKg: number | null;
  readonly previousWindowCount: number;
  readonly deltaKg: number | null;
  readonly latestCircumferences: LatestCircumferences;
}

export const EMPTY_BODY_WEIGHT_TREND: BodyWeightSevenDayTrend = {
  latestWeightKg: null,
  latestRecordedAtMs: null,
  rolling7dAvgKg: null,
  currentWindowCount: 0,
  previous7dAvgKg: null,
  previousWindowCount: 0,
  deltaKg: null,
  latestCircumferences: {
    waistCm: null,
    chestCm: null,
    armCm: null,
    thighCm: null,
  },
};

function sanitizeNote(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Validates all fields of a body measurement entry using centralized domain rules:
 * - body weight: mandatory, 25–300 kg (or equivalent lb), normalized to kg
 * - optional circumferences (waist, chest, arm, thigh): 15–200 cm
 * - optional note: max 160 chars
 */
export function validateBodyMeasurementInput(
  input: BodyMeasurementDraftInput,
): BodyMeasurementValidationResult {
  const weightResult = validateBodyWeightKg(input.weightInput, input.weightUnit);
  if (!weightResult.ok) {
    return { ok: false, error: weightResult.error, field: 'weight' };
  }

  const waistResult = validateOptionalCircumferenceCm(
    input.waistCmInput,
    'Vita',
  );
  if (!waistResult.ok) {
    return { ok: false, error: waistResult.error, field: 'waist' };
  }

  const chestResult = validateOptionalCircumferenceCm(
    input.chestCmInput,
    'Petto',
  );
  if (!chestResult.ok) {
    return { ok: false, error: chestResult.error, field: 'chest' };
  }

  const armResult = validateOptionalCircumferenceCm(
    input.armCmInput,
    'Braccio',
  );
  if (!armResult.ok) {
    return { ok: false, error: armResult.error, field: 'arm' };
  }

  const thighResult = validateOptionalCircumferenceCm(
    input.thighCmInput,
    'Coscia',
  );
  if (!thighResult.ok) {
    return { ok: false, error: thighResult.error, field: 'thigh' };
  }

  const note = sanitizeNote(input.note);
  if (note !== null && note.length > MAX_MEASUREMENT_NOTE_LENGTH) {
    return {
      ok: false,
      error: `Nota: massimo ${MAX_MEASUREMENT_NOTE_LENGTH} caratteri.`,
      field: 'note',
    };
  }

  const recordedAtMs =
    input.recordedAtMs !== undefined &&
    Number.isFinite(input.recordedAtMs) &&
    input.recordedAtMs > 0
      ? Math.round(input.recordedAtMs)
      : Date.now();

  return {
    ok: true,
    value: {
      recordedAtMs,
      weightKg: weightResult.value,
      waistCm: waistResult.value,
      chestCm: chestResult.value,
      armCm: armResult.value,
      thighCm: thighResult.value,
      note,
    },
  };
}

/**
 * Computes the 7-day rolling average body weight and its delta against the
 * immediately preceding 7-day window:
 * - Current window: (anchorMs - 7d, anchorMs]
 * - Previous window: (anchorMs - 14d, anchorMs - 7d]
 *
 * When `anchorMs` is omitted, anchors to the most recent recorded measurement so
 * historical weigh-ins still produce a meaningful 7-day trend.
 * Safely handles 0, 1, or multiple measurements.
 */
export function computeBodyWeightSevenDayTrend(
  measurements: readonly BodyMeasurement[],
  anchorMs?: number,
): BodyWeightSevenDayTrend {
  const valid = measurements
    .filter(
      (item) =>
        Number.isFinite(item.recordedAtMs) &&
        Number.isFinite(item.weightKg) &&
        item.weightKg > 0,
    )
    .sort((a, b) => {
      if (b.recordedAtMs !== a.recordedAtMs) {
        return b.recordedAtMs - a.recordedAtMs;
      }
      return b.createdAtMs - a.createdAtMs;
    });

  if (valid.length === 0) {
    return EMPTY_BODY_WEIGHT_TREND;
  }

  const latest = valid[0];
  const effectiveAnchorMs =
    anchorMs !== undefined && Number.isFinite(anchorMs)
      ? anchorMs
      : latest.recordedAtMs;

  const currentStartExclusive = effectiveAnchorMs - SEVEN_DAYS_MS;
  const previousStartExclusive = effectiveAnchorMs - 2 * SEVEN_DAYS_MS;

  let currentSum = 0;
  let currentCount = 0;
  let previousSum = 0;
  let previousCount = 0;

  let latestWaistCm: number | null = null;
  let latestChestCm: number | null = null;
  let latestArmCm: number | null = null;
  let latestThighCm: number | null = null;

  for (const entry of valid) {
    if (
      entry.recordedAtMs > currentStartExclusive &&
      entry.recordedAtMs <= effectiveAnchorMs
    ) {
      currentSum += entry.weightKg;
      currentCount += 1;
    } else if (
      entry.recordedAtMs > previousStartExclusive &&
      entry.recordedAtMs <= currentStartExclusive
    ) {
      previousSum += entry.weightKg;
      previousCount += 1;
    }

    if (
      latestWaistCm === null &&
      entry.waistCm !== null &&
      Number.isFinite(entry.waistCm)
    ) {
      latestWaistCm = roundClean(entry.waistCm, 1);
    }
    if (
      latestChestCm === null &&
      entry.chestCm !== null &&
      Number.isFinite(entry.chestCm)
    ) {
      latestChestCm = roundClean(entry.chestCm, 1);
    }
    if (
      latestArmCm === null &&
      entry.armCm !== null &&
      Number.isFinite(entry.armCm)
    ) {
      latestArmCm = roundClean(entry.armCm, 1);
    }
    if (
      latestThighCm === null &&
      entry.thighCm !== null &&
      Number.isFinite(entry.thighCm)
    ) {
      latestThighCm = roundClean(entry.thighCm, 1);
    }
  }

  const rolling7dAvgKg =
    currentCount > 0 ? roundClean(currentSum / currentCount, 2) : null;
  const previous7dAvgKg =
    previousCount > 0 ? roundClean(previousSum / previousCount, 2) : null;
  const deltaKg =
    rolling7dAvgKg !== null && previous7dAvgKg !== null
      ? roundClean(rolling7dAvgKg - previous7dAvgKg, 2)
      : null;

  return {
    latestWeightKg: roundClean(latest.weightKg, 2),
    latestRecordedAtMs: latest.recordedAtMs,
    rolling7dAvgKg,
    currentWindowCount: currentCount,
    previous7dAvgKg,
    previousWindowCount: previousCount,
    deltaKg,
    latestCircumferences: {
      waistCm: latestWaistCm,
      chestCm: latestChestCm,
      armCm: latestArmCm,
      thighCm: latestThighCm,
    },
  };
}
