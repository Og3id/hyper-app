import { roundClean, type WeightUnit } from '@/domain/units';
import {
  validateBodyWeightKg,
  validateOptionalBodyFatPct,
  validateOptionalCircumferenceCm,
  validateOptionalLeanMassKg,
  type NumericInput,
} from '@/domain/validation';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_MEASUREMENT_NOTE_LENGTH = 160;

/**
 * Estimates canonical lean body mass in kg from body weight (kg) and body fat (%):
 * `roundClean(weightKg * (1 - bodyFatPct / 100), 1)`.
 * Returns `null` when either input is missing, non-finite, or outside `(0, 100)` for body fat %.
 */
export function estimateLeanMassKg(
  weightKg: number | null | undefined,
  bodyFatPct: number | null | undefined,
): number | null {
  if (
    weightKg === null ||
    weightKg === undefined ||
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    bodyFatPct === null ||
    bodyFatPct === undefined ||
    !Number.isFinite(bodyFatPct) ||
    bodyFatPct <= 0 ||
    bodyFatPct >= 100
  ) {
    return null;
  }
  return roundClean(weightKg * (1 - bodyFatPct / 100), 1);
}

export interface BodyMeasurement {
  readonly id: string;
  readonly recordedAtMs: number;
  readonly weightKg: number | null;
  readonly bodyFatPct?: number | null;
  readonly leanMassKg?: number | null;
  readonly neckCm?: number | null;
  readonly shouldersCm?: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly forearmCm?: number | null;
  readonly waistCm: number | null;
  readonly hipsCm?: number | null;
  readonly glutesCm?: number | null;
  readonly thighCm: number | null;
  readonly calfCm?: number | null;
  readonly note: string | null;
  readonly createdAtMs: number;
}

export interface BodyMeasurementDraftInput {
  readonly weightInput?: NumericInput;
  readonly weightUnit: WeightUnit;
  readonly lengthUnit?: 'cm' | 'in';
  readonly bodyFatPctInput?: NumericInput;
  readonly leanMassInput?: NumericInput;
  readonly neckCmInput?: NumericInput;
  readonly shouldersCmInput?: NumericInput;
  readonly chestCmInput?: NumericInput;
  readonly armCmInput?: NumericInput;
  readonly forearmCmInput?: NumericInput;
  readonly waistCmInput?: NumericInput;
  readonly hipsCmInput?: NumericInput;
  readonly glutesCmInput?: NumericInput;
  readonly thighCmInput?: NumericInput;
  readonly calfCmInput?: NumericInput;
  readonly note?: string | null;
  readonly recordedAtMs?: number;
}

export interface ValidatedBodyMeasurementInput {
  readonly recordedAtMs: number;
  readonly weightKg: number | null;
  readonly bodyFatPct: number | null;
  readonly leanMassKg: number | null;
  readonly neckCm: number | null;
  readonly shouldersCm: number | null;
  readonly chestCm: number | null;
  readonly armCm: number | null;
  readonly forearmCm: number | null;
  readonly waistCm: number | null;
  readonly hipsCm: number | null;
  readonly glutesCm: number | null;
  readonly thighCm: number | null;
  readonly calfCm: number | null;
  readonly note: string | null;
}

export type BodyMeasurementField =
  | 'weight'
  | 'bodyFatPct'
  | 'leanMass'
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'arm'
  | 'forearm'
  | 'waist'
  | 'hips'
  | 'glutes'
  | 'thigh'
  | 'calf'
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

  const leanMassResult = validateOptionalLeanMassKg(
    input.leanMassInput,
    input.weightUnit,
    weightKg,
  );
  if (!leanMassResult.ok) {
    return { ok: false, error: leanMassResult.error, field: 'leanMass' };
  }

  const lengthUnit = input.lengthUnit ?? 'cm';

  const neckResult = validateOptionalCircumferenceCm(
    input.neckCmInput,
    'Collo',
    lengthUnit,
  );
  if (!neckResult.ok) {
    return { ok: false, error: neckResult.error, field: 'neck' };
  }

  const shouldersResult = validateOptionalCircumferenceCm(
    input.shouldersCmInput,
    'Spalle',
    lengthUnit,
  );
  if (!shouldersResult.ok) {
    return { ok: false, error: shouldersResult.error, field: 'shoulders' };
  }

  const chestResult = validateOptionalCircumferenceCm(
    input.chestCmInput,
    'Petto',
    lengthUnit,
  );
  if (!chestResult.ok) {
    return { ok: false, error: chestResult.error, field: 'chest' };
  }

  const armResult = validateOptionalCircumferenceCm(
    input.armCmInput,
    'Braccio',
    lengthUnit,
  );
  if (!armResult.ok) {
    return { ok: false, error: armResult.error, field: 'arm' };
  }

  const forearmResult = validateOptionalCircumferenceCm(
    input.forearmCmInput,
    'Avambraccio',
    lengthUnit,
  );
  if (!forearmResult.ok) {
    return { ok: false, error: forearmResult.error, field: 'forearm' };
  }

  const waistResult = validateOptionalCircumferenceCm(
    input.waistCmInput,
    'Vita',
    lengthUnit,
  );
  if (!waistResult.ok) {
    return { ok: false, error: waistResult.error, field: 'waist' };
  }

  const hipsResult = validateOptionalCircumferenceCm(
    input.hipsCmInput,
    'Fianchi',
    lengthUnit,
  );
  if (!hipsResult.ok) {
    return { ok: false, error: hipsResult.error, field: 'hips' };
  }

  const glutesResult = validateOptionalCircumferenceCm(
    input.glutesCmInput,
    'Glutei',
    lengthUnit,
  );
  if (!glutesResult.ok) {
    return { ok: false, error: glutesResult.error, field: 'glutes' };
  }

  const thighResult = validateOptionalCircumferenceCm(
    input.thighCmInput,
    'Coscia',
    lengthUnit,
  );
  if (!thighResult.ok) {
    return { ok: false, error: thighResult.error, field: 'thigh' };
  }

  const calfResult = validateOptionalCircumferenceCm(
    input.calfCmInput,
    'Polpaccio',
    lengthUnit,
  );
  if (!calfResult.ok) {
    return { ok: false, error: calfResult.error, field: 'calf' };
  }

  const hasAnyMetric =
    weightKg !== null ||
    bodyFatResult.value !== null ||
    leanMassResult.value !== null ||
    neckResult.value !== null ||
    shouldersResult.value !== null ||
    chestResult.value !== null ||
    armResult.value !== null ||
    forearmResult.value !== null ||
    waistResult.value !== null ||
    hipsResult.value !== null ||
    glutesResult.value !== null ||
    thighResult.value !== null ||
    calfResult.value !== null;

  if (!hasAnyMetric) {
    return {
      ok: false,
      error:
        'Inserisci almeno un valore (peso, massa grassa, massa magra o una circonferenza).',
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
      leanMassKg: leanMassResult.value,
      neckCm: neckResult.value,
      shouldersCm: shouldersResult.value,
      chestCm: chestResult.value,
      armCm: armResult.value,
      forearmCm: forearmResult.value,
      waistCm: waistResult.value,
      hipsCm: hipsResult.value,
      glutesCm: glutesResult.value,
      thighCm: thighResult.value,
      calfCm: calfResult.value,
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
