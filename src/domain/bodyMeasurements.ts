import { roundClean, type WeightUnit } from '@/domain/units';
import {
  validateBodyWeightKg,
  validateOptionalBodyFatPct,
  validateOptionalCircumferenceCm,
  type NumericInput,
} from '@/domain/validation';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_MEASUREMENT_NOTE_LENGTH = 160;

export interface BodyMeasurement {
  readonly id: string;
  readonly recordedAtMs: number;
  readonly weightKg: number | null;
  readonly bodyFatPct?: number | null;
  readonly waistCm: number | null;
  readonly chestCm: number | null;
  readonly shouldersCm?: number | null;
  readonly hipsCm?: number | null;
  readonly armCm: number | null;
  readonly thighCm: number | null;
  readonly note: string | null;
  readonly createdAtMs: number;
}

export interface BodyMeasurementDraftInput {
  readonly weightInput?: NumericInput;
  readonly weightUnit: WeightUnit;
  readonly lengthUnit?: 'cm' | 'in';
  readonly bodyFatPctInput?: NumericInput;
  readonly waistCmInput?: NumericInput;
  readonly chestCmInput?: NumericInput;
  readonly shouldersCmInput?: NumericInput;
  readonly hipsCmInput?: NumericInput;
  readonly armCmInput?: NumericInput;
  readonly thighCmInput?: NumericInput;
  readonly note?: string | null;
  readonly recordedAtMs?: number;
}

export interface ValidatedBodyMeasurementInput {
  readonly recordedAtMs: number;
  readonly weightKg: number | null;
  readonly bodyFatPct: number | null;
  readonly waistCm: number | null;
  readonly chestCm: number | null;
  readonly shouldersCm: number | null;
  readonly hipsCm: number | null;
  readonly armCm: number | null;
  readonly thighCm: number | null;
  readonly note: string | null;
}

export type BodyMeasurementField =
  | 'weight'
  | 'bodyFatPct'
  | 'waist'
  | 'chest'
  | 'shoulders'
  | 'hips'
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

function isEmptyDraftField(raw: NumericInput): boolean {
  return (
    raw === null ||
    raw === undefined ||
    (typeof raw === 'string' && raw.trim() === '')
  );
}

/**
 * Validates all fields of a body measurement entry using centralized domain rules:
 * - body weight: optional, 25–300 kg (or equivalent lb), normalized to kg
 * - body fat %: optional, 3–60 %
 * - optional circumferences (waist, chest, shoulders, hips, arm, thigh): 15–200 cm
 * - at least one numeric metric (weight, body fat %, or circumference) must be provided
 * - optional note: max 160 chars
 */
export function validateBodyMeasurementInput(
  input: BodyMeasurementDraftInput,
): BodyMeasurementValidationResult {
  let weightKg: number | null = null;
  if (!isEmptyDraftField(input.weightInput)) {
    const weightResult = validateBodyWeightKg(
      input.weightInput,
      input.weightUnit,
    );
    if (!weightResult.ok) {
      return { ok: false, error: weightResult.error, field: 'weight' };
    }
    weightKg = weightResult.value;
  }

  const bodyFatResult = validateOptionalBodyFatPct(
    input.bodyFatPctInput,
    'Massa grassa',
  );
  if (!bodyFatResult.ok) {
    return { ok: false, error: bodyFatResult.error, field: 'bodyFatPct' };
  }

  const lengthUnit = input.lengthUnit ?? 'cm';

  const waistResult = validateOptionalCircumferenceCm(
    input.waistCmInput,
    'Vita',
    lengthUnit,
  );
  if (!waistResult.ok) {
    return { ok: false, error: waistResult.error, field: 'waist' };
  }

  const chestResult = validateOptionalCircumferenceCm(
    input.chestCmInput,
    'Petto',
    lengthUnit,
  );
  if (!chestResult.ok) {
    return { ok: false, error: chestResult.error, field: 'chest' };
  }

  const shouldersResult = validateOptionalCircumferenceCm(
    input.shouldersCmInput,
    'Spalle',
    lengthUnit,
  );
  if (!shouldersResult.ok) {
    return { ok: false, error: shouldersResult.error, field: 'shoulders' };
  }

  const hipsResult = validateOptionalCircumferenceCm(
    input.hipsCmInput,
    'Fianchi',
    lengthUnit,
  );
  if (!hipsResult.ok) {
    return { ok: false, error: hipsResult.error, field: 'hips' };
  }

  const armResult = validateOptionalCircumferenceCm(
    input.armCmInput,
    'Braccio',
    lengthUnit,
  );
  if (!armResult.ok) {
    return { ok: false, error: armResult.error, field: 'arm' };
  }

  const thighResult = validateOptionalCircumferenceCm(
    input.thighCmInput,
    'Coscia',
    lengthUnit,
  );
  if (!thighResult.ok) {
    return { ok: false, error: thighResult.error, field: 'thigh' };
  }

  const hasAnyMetric =
    weightKg !== null ||
    bodyFatResult.value !== null ||
    waistResult.value !== null ||
    chestResult.value !== null ||
    shouldersResult.value !== null ||
    hipsResult.value !== null ||
    armResult.value !== null ||
    thighResult.value !== null;

  if (!hasAnyMetric) {
    return {
      ok: false,
      error:
        'Inserisci almeno un valore (peso, massa grassa o una circonferenza).',
      field: 'weight',
    };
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
      weightKg,
      bodyFatPct: bodyFatResult.value,
      waistCm: waistResult.value,
      chestCm: chestResult.value,
      shouldersCm: shouldersResult.value,
      hipsCm: hipsResult.value,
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
 * When `anchorMs` is omitted, anchors to the most recent recorded weigh-in so
 * historical weigh-ins still produce a meaningful 7-day trend.
 * Safely handles 0, 1, or multiple measurements (including circumference-only rows).
 */
export function computeBodyWeightSevenDayTrend(
  measurements: readonly BodyMeasurement[],
  anchorMs?: number,
): BodyWeightSevenDayTrend {
  const sortedAll = [...measurements]
    .filter((item) => Number.isFinite(item.recordedAtMs))
    .sort((a, b) => {
      if (b.recordedAtMs !== a.recordedAtMs) {
        return b.recordedAtMs - a.recordedAtMs;
      }
      return b.createdAtMs - a.createdAtMs;
    });

  if (sortedAll.length === 0) {
    return EMPTY_BODY_WEIGHT_TREND;
  }

  let latestWaistCm: number | null = null;
  let latestChestCm: number | null = null;
  let latestArmCm: number | null = null;
  let latestThighCm: number | null = null;

  for (const entry of sortedAll) {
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

  const withWeight = sortedAll.filter(
    (item): item is BodyMeasurement & { readonly weightKg: number } =>
      item.weightKg !== null &&
      Number.isFinite(item.weightKg) &&
      item.weightKg > 0,
  );

  if (withWeight.length === 0) {
    return {
      ...EMPTY_BODY_WEIGHT_TREND,
      latestCircumferences: {
        waistCm: latestWaistCm,
        chestCm: latestChestCm,
        armCm: latestArmCm,
        thighCm: latestThighCm,
      },
    };
  }

  const latest = withWeight[0];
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

  for (const entry of withWeight) {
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
