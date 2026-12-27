import {
  validateBodyMeasurementInput,
  type BodyMeasurement,
  type BodyMeasurementDraftInput,
} from '@/domain/bodyMeasurements';
import { toLocalDateKey } from '@/domain/history';
import {
  getLocalIsoDate,
  parseIsoDateToDayNumber,
} from '@/domain/progressPhotos';
import {
  kgToLb,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';

export const CM_PER_INCH = 2.54;
export type LengthUnit = 'cm' | 'in';

/**
 * Maps the app's distance unit (`km | mi`) to the corresponding body circumference unit (`cm | in`).
 */
export function resolveLengthUnit(distanceUnit: DistanceUnit): LengthUnit {
  return distanceUnit === 'mi' ? 'in' : 'cm';
}

/**
 * Converts centimeters to inches with clean rounding (default 1 decimal place).
 */
export function cmToInches(cm: number, decimals = 1): number {
  if (!Number.isFinite(cm)) {
    return 0;
  }
  return roundClean(cm / CM_PER_INCH, decimals);
}

/**
 * Converts inches to canonical centimeters with clean rounding (default 1 decimal place).
 */
export function inchesToCm(inches: number, decimals = 1): number {
  if (!Number.isFinite(inches)) {
    return 0;
  }
  return roundClean(inches * CM_PER_INCH, decimals);
}

/**
 * Converts a canonical centimeter value into the target display unit (`cm` or `in`).
 */
export function convertCircumferenceFromCm(
  cm: number,
  unit: LengthUnit,
  decimals = 1,
): number {
  if (!Number.isFinite(cm)) {
    return 0;
  }
  return unit === 'in' ? cmToInches(cm, decimals) : roundClean(cm, decimals);
}

/**
 * Converts an input circumference in `unit` (`cm` or `in`) into canonical centimeters.
 */
export function convertCircumferenceToCm(
  value: number,
  unit: LengthUnit,
  decimals = 1,
): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return unit === 'in'
    ? inchesToCm(value, decimals)
    : roundClean(value, decimals);
}

/**
 * Formats a canonical centimeter measurement into Italian locale (`cm` or `in`, e.g. `34,2 in`).
 */
export function formatCircumference(
  cm: number | null | undefined,
  unit: LengthUnit,
  decimals = 1,
): string {
  if (cm === null || cm === undefined || !Number.isFinite(cm)) {
    return '—';
  }
  const converted = convertCircumferenceFromCm(cm, unit, decimals);
  return `${String(converted).replace('.', ',')} ${unit}`;
}

/**
 * Formats a signed circumference delta (in canonical cm) into Italian locale (`+0,5 in`, `-1,2 cm`, `0 in`).
 */
export function formatSignedCircumferenceDelta(
  deltaCm: number | null | undefined,
  unit: LengthUnit,
  decimals = 1,
): string {
  if (deltaCm === null || deltaCm === undefined || !Number.isFinite(deltaCm)) {
    return '—';
  }
  const converted = convertCircumferenceFromCm(deltaCm, unit, decimals);
  if (converted === 0) {
    return `0 ${unit}`;
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted).replace('.', ',')} ${unit}`;
}

export type BodyWeightPeriod = '1m' | '3m' | '6m' | '1y' | 'all';

export const BODY_WEIGHT_PERIOD_OPTIONS: readonly {
  readonly value: BodyWeightPeriod;
  readonly label: string;
}[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1A' },
  { value: 'all', label: 'Tutto' },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

const PERIOD_WINDOW_DAYS: Readonly<
  Record<Exclude<BodyWeightPeriod, 'all'>, number>
> = {
  '1m': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
};

export interface BodyWeightChartPoint {
  readonly id: string;
  readonly dateKey: string;
  readonly dayNumber: number;
  readonly recordedAtMs: number;
  readonly sampleCount: number;
  readonly windowDayCount: number;
  readonly rawWeightKg: number;
  readonly rolling7dKg: number;
  readonly rawDisplay: number;
  readonly rolling7dDisplay: number;
}

export interface BodyWeightChartSeries {
  readonly period: BodyWeightPeriod;
  readonly weightUnit: WeightUnit;
  readonly points: readonly BodyWeightChartPoint[];
  readonly totalWeightDaysCount: number;
  readonly latestWeightKg: number | null;
  readonly latestWeightDisplay: number | null;
  readonly latestRecordedAtMs: number | null;
  readonly currentRolling7dKg: number | null;
  readonly currentRolling7dDisplay: number | null;
  readonly periodDeltaKg: number | null;
  readonly periodDeltaDisplay: number | null;
  readonly periodRollingDeltaKg: number | null;
  readonly periodRollingDeltaDisplay: number | null;
}

export type AdaptiveBodyMetricKey =
  | 'bodyFatPct'
  | 'leanMassKg'
  | 'neckCm'
  | 'shouldersCm'
  | 'chestCm'
  | 'armCm'
  | 'forearmCm'
  | 'waistCm'
  | 'hipsCm'
  | 'glutesCm'
  | 'thighCm'
  | 'calfCm';

export interface AdaptiveBodyMetricSummary {
  readonly key: AdaptiveBodyMetricKey;
  readonly label: string;
  readonly unit: LengthUnit | WeightUnit | '%';
  readonly latestValue: number;
  readonly latestRecordedAtMs: number;
  readonly previousValue: number | null;
  readonly previousRecordedAtMs: number | null;
  readonly delta: number | null;
}

interface AdaptiveMetricSpec {
  readonly key: AdaptiveBodyMetricKey;
  readonly label: string;
  readonly unit: 'cm' | 'kg' | '%';
  readonly extract: (item: BodyMeasurement) => number | null | undefined;
}

export const ADAPTIVE_BODY_METRIC_SPECS: readonly AdaptiveMetricSpec[] = [
  {
    key: 'bodyFatPct',
    label: 'Massa Grassa',
    unit: '%',
    extract: (item) => item.bodyFatPct,
  },
  {
    key: 'leanMassKg',
    label: 'Massa Magra',
    unit: 'kg',
    extract: (item) => item.leanMassKg,
  },
  {
    key: 'neckCm',
    label: 'Collo',
    unit: 'cm',
    extract: (item) => item.neckCm,
  },
  {
    key: 'shouldersCm',
    label: 'Spalle',
    unit: 'cm',
    extract: (item) => item.shouldersCm,
  },
  {
    key: 'chestCm',
    label: 'Petto',
    unit: 'cm',
    extract: (item) => item.chestCm,
  },
  {
    key: 'armCm',
    label: 'Braccio',
    unit: 'cm',
    extract: (item) => item.armCm,
  },
  {
    key: 'forearmCm',
    label: 'Avambraccio',
    unit: 'cm',
    extract: (item) => item.forearmCm,
  },
  {
    key: 'waistCm',
    label: 'Vita',
    unit: 'cm',
    extract: (item) => item.waistCm,
  },
  {
    key: 'hipsCm',
    label: 'Fianchi',
    unit: 'cm',
    extract: (item) => item.hipsCm,
  },
  {
    key: 'glutesCm',
    label: 'Glutei',
    unit: 'cm',
    extract: (item) => item.glutesCm,
  },
  {
    key: 'thighCm',
    label: 'Coscia',
    unit: 'cm',
    extract: (item) => item.thighCm,
  },
  {
    key: 'calfCm',
    label: 'Polpaccio',
    unit: 'cm',
    extract: (item) => item.calfCm,
  },
] as const;

/**
 * Converts a timestamp into a DST-safe integer local calendar day number.
 * Two dates 6 calendar days apart always differ by exactly 6.
 */
export function toLocalCalendarDayNumber(timestampMs: number): number {
  const date = new Date(timestampMs);
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS,
  );
}

/**
 * Checks whether two timestamps fall on the same local calendar day.
 */
export function isSameLocalCalendarDay(aMs: number, bMs: number): boolean {
  return toLocalCalendarDayNumber(aMs) === toLocalCalendarDayNumber(bMs);
}

/**
 * Shifts a measurement timestamp by `deltaDays` local calendar days,
 * clamping to `maxNowMs` so future dates cannot be selected.
 */
export function shiftMeasurementDateByDays(
  currentMs: number,
  deltaDays: number,
  maxNowMs: number,
): number {
  const cur = new Date(currentMs);
  const shifted = new Date(
    cur.getFullYear(),
    cur.getMonth(),
    cur.getDate() + Math.trunc(deltaDays),
    cur.getHours(),
    cur.getMinutes(),
    cur.getSeconds(),
    0,
  ).getTime();

  return clampMeasurementDateToToday(shifted, maxNowMs);
}

/**
 * Ensures a selected measurement timestamp never falls on a future local day
 * beyond `maxNowMs`.
 */
export function clampMeasurementDateToToday(
  candidateMs: number,
  maxNowMs: number,
): number {
  if (!Number.isFinite(candidateMs) || candidateMs <= 0) {
    return maxNowMs;
  }
  const candidateDay = toLocalCalendarDayNumber(candidateMs);
  const maxDay = toLocalCalendarDayNumber(maxNowMs);
  if (candidateDay > maxDay) {
    return maxNowMs;
  }
  if (candidateDay === maxDay && candidateMs > maxNowMs) {
    return maxNowMs;
  }
  return candidateMs;
}

function convertWeightDisplay(weightKg: number, unit: WeightUnit): number {
  return unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 1);
}

interface DailyWeightAggregate {
  readonly id: string;
  readonly dateKey: string;
  readonly dayNumber: number;
  readonly recordedAtMs: number;
  readonly sampleCount: number;
  readonly avgWeightKg: number;
}

/**
 * Builds the chronological daily body weight series with true 7-calendar-day
 * rolling averages, period filtering (`1m | 3m | 6m | 1y | all`), and KPIs:
 *
 * - Multiple weigh-ins on the same local calendar day are deterministically
 *   averaged into a single daily point so multi-weigh days do not skew the 7d mean.
 * - For each daily point at calendar day `D`, the 7-day rolling average averages
 *   every daily weigh-in falling inside the 7-calendar-day window `[D - 6, D]`,
 *   naturally handling skipped days (e.g., 3–4 weigh-ins per week).
 * - The 7-day moving average is computed on the full history BEFORE slicing to
 *   the requested period so boundary points retain accurate trailing averages.
 */
export function computeBodyWeightChartSeries(params: {
  readonly measurements: readonly BodyMeasurement[];
  readonly period: BodyWeightPeriod;
  readonly weightUnit: WeightUnit;
  readonly nowMs?: number;
}): BodyWeightChartSeries {
  const { measurements, period, weightUnit } = params;
  const nowMs =
    params.nowMs !== undefined && Number.isFinite(params.nowMs)
      ? params.nowMs
      : Date.now();

  const validWithWeight = measurements
    .filter(
      (item): item is BodyMeasurement & { readonly weightKg: number } =>
        Number.isFinite(item.recordedAtMs) &&
        item.weightKg !== null &&
        Number.isFinite(item.weightKg) &&
        item.weightKg > 0,
    )
    .sort((a, b) => {
      if (a.recordedAtMs !== b.recordedAtMs) {
        return a.recordedAtMs - b.recordedAtMs;
      }
      return a.createdAtMs - b.createdAtMs;
    });

  if (validWithWeight.length === 0) {
    return {
      period,
      weightUnit,
      points: [],
      totalWeightDaysCount: 0,
      latestWeightKg: null,
      latestWeightDisplay: null,
      latestRecordedAtMs: null,
      currentRolling7dKg: null,
      currentRolling7dDisplay: null,
      periodDeltaKg: null,
      periodDeltaDisplay: null,
      periodRollingDeltaKg: null,
      periodRollingDeltaDisplay: null,
    };
  }

  // 1. Aggregate multiple weigh-ins on the same local calendar day deterministically (daily mean)
  const dayBuckets = new Map<
    number,
    {
      id: string;
      dateKey: string;
      dayNumber: number;
      recordedAtMs: number;
      sumKg: number;
      count: number;
    }
  >();

  for (const item of validWithWeight) {
    const dayNumber = toLocalCalendarDayNumber(item.recordedAtMs);
    const existing = dayBuckets.get(dayNumber);
    if (!existing) {
      dayBuckets.set(dayNumber, {
        id: item.id,
        dateKey: toLocalDateKey(item.recordedAtMs),
        dayNumber,
        recordedAtMs: item.recordedAtMs,
        sumKg: item.weightKg,
        count: 1,
      });
    } else {
      existing.sumKg += item.weightKg;
      existing.count += 1;
      // Keep latest id/timestamp of that day as representative
      if (item.recordedAtMs >= existing.recordedAtMs) {
        existing.id = item.id;
        existing.recordedAtMs = item.recordedAtMs;
      }
    }
  }

  const dailySeries: DailyWeightAggregate[] = Array.from(dayBuckets.values())
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((bucket) => ({
      id: bucket.id,
      dateKey: bucket.dateKey,
      dayNumber: bucket.dayNumber,
      recordedAtMs: bucket.recordedAtMs,
      sampleCount: bucket.count,
      avgWeightKg: roundClean(bucket.sumKg / bucket.count, 2),
    }));

  // 2. Compute true 7-calendar-day rolling average [D - 6, D] on full history
  const enrichedAll: BodyWeightChartPoint[] = [];
  let windowStartIdx = 0;
  let windowSumKg = 0;

  for (let i = 0; i < dailySeries.length; i += 1) {
    const current = dailySeries[i];
    windowSumKg += current.avgWeightKg;

    const minDayInclusive = current.dayNumber - 6;
    while (
      windowStartIdx < i &&
      dailySeries[windowStartIdx].dayNumber < minDayInclusive
    ) {
      windowSumKg -= dailySeries[windowStartIdx].avgWeightKg;
      windowStartIdx += 1;
    }

    const windowDayCount = i - windowStartIdx + 1;
    const rolling7dKg = roundClean(windowSumKg / windowDayCount, 2);

    enrichedAll.push({
      id: current.id,
      dateKey: current.dateKey,
      dayNumber: current.dayNumber,
      recordedAtMs: current.recordedAtMs,
      sampleCount: current.sampleCount,
      windowDayCount,
      rawWeightKg: current.avgWeightKg,
      rolling7dKg,
      rawDisplay: convertWeightDisplay(current.avgWeightKg, weightUnit),
      rolling7dDisplay: convertWeightDisplay(rolling7dKg, weightUnit),
    });
  }

  // 3. Slice to requested period relative to anchor day (nowMs)
  const anchorDayNumber = toLocalCalendarDayNumber(nowMs);
  const filteredPoints =
    period === 'all'
      ? enrichedAll
      : enrichedAll.filter(
          (pt) => pt.dayNumber >= anchorDayNumber - PERIOD_WINDOW_DAYS[period],
        );

  if (filteredPoints.length === 0) {
    return {
      period,
      weightUnit,
      points: [],
      totalWeightDaysCount: enrichedAll.length,
      latestWeightKg: null,
      latestWeightDisplay: null,
      latestRecordedAtMs: null,
      currentRolling7dKg: null,
      currentRolling7dDisplay: null,
      periodDeltaKg: null,
      periodDeltaDisplay: null,
      periodRollingDeltaKg: null,
      periodRollingDeltaDisplay: null,
    };
  }

  const firstPoint = filteredPoints[0];
  const lastPoint = filteredPoints[filteredPoints.length - 1];

  const periodDeltaKg =
    filteredPoints.length >= 2
      ? roundClean(lastPoint.rawWeightKg - firstPoint.rawWeightKg, 2)
      : null;
  const periodDeltaDisplay =
    periodDeltaKg !== null
      ? convertWeightDisplay(periodDeltaKg, weightUnit)
      : null;

  const periodRollingDeltaKg =
    filteredPoints.length >= 2
      ? roundClean(lastPoint.rolling7dKg - firstPoint.rolling7dKg, 2)
      : null;
  const periodRollingDeltaDisplay =
    periodRollingDeltaKg !== null
      ? convertWeightDisplay(periodRollingDeltaKg, weightUnit)
      : null;

  return {
    period,
    weightUnit,
    points: filteredPoints,
    totalWeightDaysCount: enrichedAll.length,
    latestWeightKg: lastPoint.rawWeightKg,
    latestWeightDisplay: lastPoint.rawDisplay,
    latestRecordedAtMs: lastPoint.recordedAtMs,
    currentRolling7dKg: lastPoint.rolling7dKg,
    currentRolling7dDisplay: lastPoint.rolling7dDisplay,
    periodDeltaKg,
    periodDeltaDisplay,
    periodRollingDeltaKg,
    periodRollingDeltaDisplay,
  };
}

/**
 * Returns ONLY body circumferences and body-fat % that have been actually
 * recorded by the user, along with each metric's latest value and signed delta
 * against the previous reading of that same district.
 */
export function computeAdaptiveBodyMetrics(
  measurements: readonly BodyMeasurement[],
  lengthUnit: LengthUnit = 'cm',
  weightUnit: WeightUnit = 'kg',
): AdaptiveBodyMetricSummary[] {
  const newestFirst = [...measurements]
    .filter((item) => Number.isFinite(item.recordedAtMs))
    .sort((a, b) => {
      if (b.recordedAtMs !== a.recordedAtMs) {
        return b.recordedAtMs - a.recordedAtMs;
      }
      return b.createdAtMs - a.createdAtMs;
    });

  if (newestFirst.length === 0) {
    return [];
  }

  const summaries: AdaptiveBodyMetricSummary[] = [];

  for (const spec of ADAPTIVE_BODY_METRIC_SPECS) {
    let latestValue: number | null = null;
    let latestRecordedAtMs: number | null = null;
    let previousValue: number | null = null;
    let previousRecordedAtMs: number | null = null;

    for (const entry of newestFirst) {
      const raw = spec.extract(entry);
      if (raw === null || raw === undefined || !Number.isFinite(raw) || raw <= 0) {
        continue;
      }
      const displayVal =
        spec.unit === 'cm'
          ? convertCircumferenceFromCm(raw, lengthUnit, 1)
          : spec.unit === 'kg'
            ? convertWeightDisplay(raw, weightUnit)
            : roundClean(raw, 1);
      if (latestValue === null) {
        latestValue = displayVal;
        latestRecordedAtMs = entry.recordedAtMs;
      } else {
        previousValue = displayVal;
        previousRecordedAtMs = entry.recordedAtMs;
        break;
      }
    }

    if (latestValue !== null && latestRecordedAtMs !== null) {
      summaries.push({
        key: spec.key,
        label: spec.label,
        unit:
          spec.unit === 'cm'
            ? lengthUnit
            : spec.unit === 'kg'
              ? weightUnit
              : '%',
        latestValue,
        latestRecordedAtMs,
        previousValue,
        previousRecordedAtMs,
        delta:
          previousValue !== null
            ? roundClean(latestValue - previousValue, 1)
            : null,
      });
    }
  }

  return summaries;
}

/**
 * Returns true if the draft measurement form currently contains at least one
 * valid numeric metric (weight, body fat %, or any circumference) and no
 * invalid populated fields.
 */
export function hasValidBodyMeasurementDraft(
  draft: BodyMeasurementDraftInput,
): boolean {
  return validateBodyMeasurementInput(draft).ok;
}

export interface BodyweightSyncMeasurementLike {
  readonly id?: string;
  readonly recordedAtMs?: number;
  readonly createdAtMs?: number;
  readonly date?: string;
  readonly weightKg?: number | null;
  readonly weight_kg?: number | null;
}

export interface ShouldSyncBodyweightParams {
  readonly entryDate: string; // 'YYYY-MM-DD'
  readonly entryWeightKg: number | null | undefined;
  readonly existingMeasurements: readonly BodyweightSyncMeasurementLike[];
  readonly excludeMeasurementId?: string;
}

function extractValidWeightKg(
  item: BodyweightSyncMeasurementLike,
): number | null {
  const raw =
    item.weightKg !== undefined ? item.weightKg : (item.weight_kg ?? null);
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return raw;
}

function extractMeasurementDayNumber(
  item: BodyweightSyncMeasurementLike,
): number | null {
  if (typeof item.date === 'string' && item.date.trim().length > 0) {
    return parseIsoDateToDayNumber(item.date.trim());
  }
  if (
    typeof item.recordedAtMs === 'number' &&
    Number.isFinite(item.recordedAtMs)
  ) {
    return parseIsoDateToDayNumber(getLocalIsoDate(item.recordedAtMs));
  }
  return null;
}

/**
 * Resolves the canonical bodyweight (kg) of the most recent measurement
 * containing a valid positive weight, or `null` if none exists.
 */
export function resolveLatestBodyweightKg(
  measurements: readonly BodyweightSyncMeasurementLike[],
): number | null {
  let bestDay = Number.NEGATIVE_INFINITY;
  let bestRecordedMs = Number.NEGATIVE_INFINITY;
  let bestCreatedMs = Number.NEGATIVE_INFINITY;
  let bestWeightKg: number | null = null;

  for (const item of measurements) {
    const weightKg = extractValidWeightKg(item);
    if (weightKg === null) {
      continue;
    }
    const dayNumber = extractMeasurementDayNumber(item);
    if (dayNumber === null) {
      continue;
    }
    const recordedMs =
      typeof item.recordedAtMs === 'number' && Number.isFinite(item.recordedAtMs)
        ? item.recordedAtMs
        : dayNumber * DAY_MS;
    const createdMs =
      typeof item.createdAtMs === 'number' && Number.isFinite(item.createdAtMs)
        ? item.createdAtMs
        : recordedMs;

    if (
      dayNumber > bestDay ||
      (dayNumber === bestDay && recordedMs > bestRecordedMs) ||
      (dayNumber === bestDay &&
        recordedMs === bestRecordedMs &&
        createdMs >= bestCreatedMs)
    ) {
      bestDay = dayNumber;
      bestRecordedMs = recordedMs;
      bestCreatedMs = createdMs;
      bestWeightKg = roundClean(weightKg, 2);
    }
  }

  return bestWeightKg;
}

/**
 * Determines whether saving a body check-in should synchronize its weight
 * into the global Settings bodyweight (`user_bodyweight_kg`):
 * - Returns `true` iff `entryWeightKg` is a valid positive weight AND
 *   `entryDate` (`YYYY-MM-DD`) is `>=` the most recent calendar date among
 *   existing measurements that actually contain a valid weight (or when no
 *   weighted measurement exists yet).
 * - Retroactive entries strictly earlier than the latest weighted check-in
 *   return `false` so historical backfills never overwrite current Settings.
 */
export function shouldSyncBodyweightToSettings(
  params: ShouldSyncBodyweightParams,
): boolean {
  const { entryDate, entryWeightKg, existingMeasurements, excludeMeasurementId } =
    params;

  if (
    typeof entryWeightKg !== 'number' ||
    !Number.isFinite(entryWeightKg) ||
    entryWeightKg <= 0
  ) {
    return false;
  }

  const entryDayNumber = parseIsoDateToDayNumber(
    typeof entryDate === 'string' ? entryDate.trim() : '',
  );
  if (entryDayNumber === null) {
    return false;
  }

  let latestExistingWeightDay: number | null = null;

  for (const item of existingMeasurements) {
    if (excludeMeasurementId && item.id === excludeMeasurementId) {
      continue;
    }
    const weightKg = extractValidWeightKg(item);
    if (weightKg === null) {
      continue;
    }
    const dayNumber = extractMeasurementDayNumber(item);
    if (dayNumber === null) {
      continue;
    }
    if (
      latestExistingWeightDay === null ||
      dayNumber > latestExistingWeightDay
    ) {
      latestExistingWeightDay = dayNumber;
    }
  }

  if (latestExistingWeightDay === null) {
    return true;
  }

  return entryDayNumber >= latestExistingWeightDay;
}
