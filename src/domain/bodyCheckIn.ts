import type { BodyMeasurement } from '@/domain/bodyMeasurements';
import {
  getLocalIsoDate,
  parseIsoDateToDayNumber,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import { roundClean } from '@/domain/units';

export type BodyCheckInFilter = 'all' | 'with_photos' | 'measurements';

export const BODY_CHECKIN_FILTER_OPTIONS: readonly {
  readonly key: BodyCheckInFilter;
  readonly label: string;
}[] = [
  { key: 'all', label: 'Tutti' },
  { key: 'with_photos', label: 'Con foto' },
  { key: 'measurements', label: 'Misure' },
] as const;

export interface BodyCheckInEntry {
  readonly date: string; // 'YYYY-MM-DD'
  readonly measurement: BodyMeasurement | null;
  readonly measurements: readonly BodyMeasurement[];
  readonly photos: readonly ProgressPhoto[];
  readonly displayWeightKg: number | null;
  readonly circumferencesCount: number;
  readonly hasMeasurement: boolean;
  readonly hasPhotos: boolean;
}

export interface ValidateUnifiedCheckInParams {
  readonly date: string;
  readonly hasValidMeasurementField: boolean;
  readonly pendingPhotosCount: number;
  readonly measurementError?: string | null;
}

export type UnifiedCheckInValidationResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly field: 'date' | 'measurement' | 'content';
      readonly error: string;
    };

const POSE_SORT_ORDER: Readonly<Record<ProgressPhotoPose, number>> = {
  front: 0,
  side: 1,
  back: 2,
};

function isPositiveFinite(value: number | null | undefined): value is number {
  return (
    value !== null &&
    value !== undefined &&
    Number.isFinite(value) &&
    value > 0
  );
}

/**
 * Counts how many body circumference districts (neck, shoulders, chest, arm,
 * forearm, waist, hips, glutes, thigh, calf) are populated on a measurement record.
 */
export function countMeasurementCircumferences(
  measurement: BodyMeasurement | null | undefined,
): number {
  if (!measurement) {
    return 0;
  }
  let count = 0;
  if (isPositiveFinite(measurement.neckCm)) count += 1;
  if (isPositiveFinite(measurement.shouldersCm)) count += 1;
  if (isPositiveFinite(measurement.chestCm)) count += 1;
  if (isPositiveFinite(measurement.armCm)) count += 1;
  if (isPositiveFinite(measurement.forearmCm)) count += 1;
  if (isPositiveFinite(measurement.waistCm)) count += 1;
  if (isPositiveFinite(measurement.hipsCm)) count += 1;
  if (isPositiveFinite(measurement.glutesCm)) count += 1;
  if (isPositiveFinite(measurement.thighCm)) count += 1;
  if (isPositiveFinite(measurement.calfCm)) count += 1;
  return count;
}

function sortDayMeasurementsNewestFirst(
  items: readonly BodyMeasurement[],
): BodyMeasurement[] {
  return [...items].sort((a, b) => {
    if (b.recordedAtMs !== a.recordedAtMs) {
      return b.recordedAtMs - a.recordedAtMs;
    }
    if (b.createdAtMs !== a.createdAtMs) {
      return b.createdAtMs - a.createdAtMs;
    }
    return b.id.localeCompare(a.id);
  });
}

function sortDayPhotosByPoseAndCreatedAt(
  items: readonly ProgressPhoto[],
): ProgressPhoto[] {
  return [...items].sort((a, b) => {
    const poseDiff = POSE_SORT_ORDER[a.pose] - POSE_SORT_ORDER[b.pose];
    if (poseDiff !== 0) {
      return poseDiff;
    }
    if (a.created_at !== b.created_at) {
      return a.created_at - b.created_at;
    }
    return a.id.localeCompare(b.id);
  });
}

function resolveDisplayWeightKg(
  dayMeasurements: readonly BodyMeasurement[],
  dayPhotos: readonly ProgressPhoto[],
): number | null {
  for (const item of dayMeasurements) {
    if (isPositiveFinite(item.weightKg)) {
      return roundClean(item.weightKg, 2);
    }
  }

  let latestPhotoWeightKg: number | null = null;
  let latestPhotoCreatedAt = Number.NEGATIVE_INFINITY;
  for (const photo of dayPhotos) {
    if (
      isPositiveFinite(photo.weight_kg) &&
      photo.created_at >= latestPhotoCreatedAt
    ) {
      latestPhotoWeightKg = roundClean(photo.weight_kg, 2);
      latestPhotoCreatedAt = photo.created_at;
    }
  }
  return latestPhotoWeightKg;
}

/**
 * Unifies `body_measurements` and `progress_photos` into a single daily timeline
 * keyed by local calendar date (`YYYY-MM-DD`):
 * - Multiple measurements on the same day are sorted newest-first; the latest is
 *   exposed as `measurement` and all entries for that day remain accessible in `measurements`.
 * - Photos on the same day are deterministically ordered `front -> side -> back`
 *   and then by `created_at` ascending.
 * - `displayWeightKg` prefers the day's measurement weight, falling back to any
 *   valid `weight_kg` already stored on that day's photos.
 * - Applies the requested filter (`all | with_photos | measurements`) and sorts
 *   in descending chronological order (`date DESC`).
 */
export function buildUnifiedBodyTimeline(
  measurements: readonly BodyMeasurement[],
  photos: readonly ProgressPhoto[],
  filter: BodyCheckInFilter = 'all',
): BodyCheckInEntry[] {
  const measurementsByDate = new Map<string, BodyMeasurement[]>();
  const photosByDate = new Map<string, ProgressPhoto[]>();
  const allDates = new Set<string>();

  for (const item of measurements) {
    if (!Number.isFinite(item.recordedAtMs)) {
      continue;
    }
    const dateKey = getLocalIsoDate(item.recordedAtMs);
    if (parseIsoDateToDayNumber(dateKey) === null) {
      continue;
    }
    allDates.add(dateKey);
    const bucket = measurementsByDate.get(dateKey);
    if (bucket) {
      bucket.push(item);
    } else {
      measurementsByDate.set(dateKey, [item]);
    }
  }

  for (const photo of photos) {
    const dateKey =
      typeof photo.taken_date === 'string' ? photo.taken_date.trim() : '';
    if (parseIsoDateToDayNumber(dateKey) === null) {
      continue;
    }
    allDates.add(dateKey);
    const bucket = photosByDate.get(dateKey);
    if (bucket) {
      bucket.push(photo);
    } else {
      photosByDate.set(dateKey, [photo]);
    }
  }

  const entries: BodyCheckInEntry[] = [];

  for (const date of allDates) {
    const dayMeasurements = sortDayMeasurementsNewestFirst(
      measurementsByDate.get(date) ?? [],
    );
    const dayPhotos = sortDayPhotosByPoseAndCreatedAt(
      photosByDate.get(date) ?? [],
    );

    const primaryMeasurement = dayMeasurements[0] ?? null;
    const hasMeasurement = primaryMeasurement !== null;
    const hasPhotos = dayPhotos.length > 0;

    if (filter === 'with_photos' && !hasPhotos) {
      continue;
    }
    if (filter === 'measurements' && !hasMeasurement) {
      continue;
    }

    entries.push({
      date,
      measurement: primaryMeasurement,
      measurements: dayMeasurements,
      photos: dayPhotos,
      displayWeightKg: resolveDisplayWeightKg(dayMeasurements, dayPhotos),
      circumferencesCount: countMeasurementCircumferences(primaryMeasurement),
      hasMeasurement,
      hasPhotos,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Validates whether the unified Check-in sheet can be submitted:
 * - `date` must be a valid calendar date in `YYYY-MM-DD` format.
 * - If a measurement validation error is present, submission is blocked.
 * - At least one datum must be provided: either a valid measurement field
 *   (weight, body fat %, or circumference) OR at least 1 pending photo.
 */
export function validateUnifiedCheckInInput(
  params: ValidateUnifiedCheckInParams,
): UnifiedCheckInValidationResult {
  const trimmedDate =
    typeof params.date === 'string' ? params.date.trim() : '';
  if (parseIsoDateToDayNumber(trimmedDate) === null) {
    return {
      ok: false,
      field: 'date',
      error: 'Inserisci una data valida in formato YYYY-MM-DD.',
    };
  }

  if (
    typeof params.measurementError === 'string' &&
    params.measurementError.trim().length > 0
  ) {
    return {
      ok: false,
      field: 'measurement',
      error: params.measurementError.trim(),
    };
  }

  const safePhotoCount = Number.isFinite(params.pendingPhotosCount)
    ? Math.max(0, Math.floor(params.pendingPhotosCount))
    : 0;

  if (!params.hasValidMeasurementField && safePhotoCount === 0) {
    return {
      ok: false,
      field: 'content',
      error:
        'Inserisci almeno un dato (peso, massa grassa, una circonferenza o una foto).',
    };
  }

  return { ok: true };
}

/**
 * Converts a local `YYYY-MM-DD` date string into a DST-safe `recordedAtMs`
 * timestamp for saving in `body_measurements`, preserving the original timestamp
 * when editing a measurement whose local calendar day has not changed.
 */
export function resolveMeasurementTimestampForIsoDate(
  isoDate: string,
  existingRecordedAtMs?: number | null,
  nowMs: number = Date.now(),
): number {
  const trimmed = isoDate.trim();
  if (
    existingRecordedAtMs !== null &&
    existingRecordedAtMs !== undefined &&
    Number.isFinite(existingRecordedAtMs) &&
    getLocalIsoDate(existingRecordedAtMs) === trimmed
  ) {
    return Math.round(existingRecordedAtMs);
  }

  if (trimmed === getLocalIsoDate(nowMs)) {
    return Math.round(nowMs);
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return Math.round(nowMs);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day, 12, 0, 0, 0).getTime();
}

export const CHECKIN_CALENDAR_WEEKDAY_LABELS = [
  'L',
  'M',
  'M',
  'G',
  'V',
  'S',
  'D',
] as const;

const ITALIAN_MONTHS_LONG = [
  'Gennaio',
  'Febbraio',
  'Marzo',
  'Aprile',
  'Maggio',
  'Giugno',
  'Luglio',
  'Agosto',
  'Settembre',
  'Ottobre',
  'Novembre',
  'Dicembre',
] as const;

const ITALIAN_MONTHS_SHORT = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
] as const;

export interface CheckInCalendarMonth {
  readonly year: number;
  readonly month: number; // 1..12
}

export interface CheckInCalendarDateParts extends CheckInCalendarMonth {
  readonly day: number; // 1..31
}

export interface CheckInCalendarCell {
  readonly date: string; // 'YYYY-MM-DD'
  readonly dayOfMonth: number;
  readonly inCurrentMonth: boolean;
  readonly isToday: boolean;
  readonly isSelected: boolean;
  readonly isFuture: boolean;
  readonly hasCheckIn: boolean;
}

export interface BuildCheckInCalendarGridParams {
  readonly year: number;
  readonly month: number; // 1..12
  readonly todayIso: string;
  readonly selectedDate?: string | null;
  readonly checkInDates?: ReadonlySet<string>;
}

/**
 * Parses a strict valid calendar `YYYY-MM-DD` string into numeric `{ year, month, day }`,
 * returning `null` for malformed strings or impossible dates (e.g. `2026-02-29`).
 */
export function parseIsoDateParts(
  isoDate: string,
): CheckInCalendarDateParts | null {
  if (typeof isoDate !== 'string') {
    return null;
  }
  const trimmed = isoDate.trim();
  if (parseIsoDateToDayNumber(trimmed) === null) {
    return null;
  }
  const [yStr, mStr, dStr] = trimmed.split('-');
  return {
    year: Number(yStr),
    month: Number(mStr),
    day: Number(dStr),
  };
}

/**
 * DST-immune comparison that checks whether `isoDate` is strictly after `todayIso`.
 */
export function isFutureIsoDate(isoDate: string, todayIso: string): boolean {
  const targetDay = parseIsoDateToDayNumber(isoDate);
  const todayDay = parseIsoDateToDayNumber(todayIso);
  if (targetDay === null || todayDay === null) {
    return false;
  }
  return targetDay > todayDay;
}

/**
 * Returns `true` when stepping forward by one day stays on or before `todayIso`.
 */
export function canNavigateToNextDay(
  isoDate: string,
  todayIso: string,
): boolean {
  const currentDay = parseIsoDateToDayNumber(isoDate);
  const todayDay = parseIsoDateToDayNumber(todayIso);
  if (currentDay === null || todayDay === null) {
    return false;
  }
  return currentDay < todayDay;
}

/**
 * Shifts a local calendar `YYYY-MM-DD` string by `deltaDays` using DST-immune
 * UTC calendar arithmetic, optionally clamping so it never exceeds `maxTodayIso`.
 */
export function shiftDateByDays(
  isoDate: string,
  deltaDays: number,
  maxTodayIso?: string,
): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return isoDate;
  }
  const safeDelta = Number.isFinite(deltaDays) ? Math.trunc(deltaDays) : 0;
  const shiftedUtc = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + safeDelta),
  );
  const nextIso = `${String(shiftedUtc.getUTCFullYear()).padStart(4, '0')}-${String(shiftedUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(shiftedUtc.getUTCDate()).padStart(2, '0')}`;

  if (maxTodayIso) {
    const trimmedMax = maxTodayIso.trim();
    if (
      parseIsoDateToDayNumber(trimmedMax) !== null &&
      isFutureIsoDate(nextIso, trimmedMax)
    ) {
      return trimmedMax;
    }
  }

  return nextIso;
}

/**
 * Returns `true` when navigating forward by one month stays within or before `todayIso`'s month.
 */
export function canNavigateToNextMonth(
  year: number,
  month: number,
  todayIso: string,
): boolean {
  const today = parseIsoDateParts(todayIso);
  if (!today) {
    return false;
  }
  const safeYear = Math.trunc(year);
  const safeMonth = Math.trunc(month);
  return (
    safeYear < today.year ||
    (safeYear === today.year && safeMonth < today.month)
  );
}

/**
 * Shifts a `(year, month 1..12)` pair by `deltaMonths` across year boundaries,
 * optionally clamping so it never navigates past `maxTodayIso`'s month.
 */
export function shiftCheckInCalendarMonth(
  year: number,
  month: number,
  deltaMonths: number,
  maxTodayIso?: string,
): CheckInCalendarMonth {
  const totalMonths =
    Math.trunc(year) * 12 + (Math.trunc(month) - 1) + Math.trunc(deltaMonths);
  let nextYear = Math.floor(totalMonths / 12);
  let nextMonth = (((totalMonths % 12) + 12) % 12) + 1;

  if (maxTodayIso) {
    const maxParts = parseIsoDateParts(maxTodayIso);
    if (
      maxParts &&
      (nextYear > maxParts.year ||
        (nextYear === maxParts.year && nextMonth > maxParts.month))
    ) {
      nextYear = maxParts.year;
      nextMonth = maxParts.month;
    }
  }

  return { year: nextYear, month: nextMonth };
}

/**
 * Formats `YYYY-MM-DD` as compact Italian date (e.g. `24 dic 2026`).
 */
export function formatItalianCheckInDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return isoDate;
  }
  const monthLabel = ITALIAN_MONTHS_SHORT[parts.month - 1] ?? '';
  return `${parts.day} ${monthLabel} ${parts.year}`;
}

/**
 * Formats `(year, month 1..12)` as Italian calendar header (e.g. `Dicembre 2026`).
 */
export function formatItalianMonthYear(year: number, month: number): string {
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month)));
  const monthLabel = ITALIAN_MONTHS_LONG[safeMonth - 1] ?? '';
  return `${monthLabel} ${Math.trunc(year)}`;
}

/**
 * Collects all local `YYYY-MM-DD` dates that already have at least one body
 * measurement or progress photo in memory (zero database reads).
 */
export function collectCheckInDates(
  measurements: readonly BodyMeasurement[],
  photos: readonly ProgressPhoto[],
): Set<string> {
  const dates = new Set<string>();
  for (const item of measurements) {
    if (!Number.isFinite(item.recordedAtMs)) {
      continue;
    }
    const iso = getLocalIsoDate(item.recordedAtMs);
    if (parseIsoDateToDayNumber(iso) !== null) {
      dates.add(iso);
    }
  }
  for (const photo of photos) {
    const iso =
      typeof photo.taken_date === 'string' ? photo.taken_date.trim() : '';
    if (parseIsoDateToDayNumber(iso) !== null) {
      dates.add(iso);
    }
  }
  return dates;
}

/**
 * Builds a DST-immune Monday-first (`L M M G V S D`) monthly calendar grid
 * with exact handling of leading Monday offsets, leap years, and future-date locking.
 */
export function buildCheckInCalendarGrid(
  params: BuildCheckInCalendarGridParams,
): CheckInCalendarCell[] {
  const safeYear = Math.trunc(params.year);
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(params.month)));
  const normalizedToday = params.todayIso.trim();
  const normalizedSelected =
    typeof params.selectedDate === 'string' ? params.selectedDate.trim() : null;

  const firstOfMonthUtc = new Date(Date.UTC(safeYear, safeMonth - 1, 1));
  const firstWeekday = firstOfMonthUtc.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const leadingOffset = firstWeekday === 0 ? 6 : firstWeekday - 1;
  const daysInMonth = new Date(Date.UTC(safeYear, safeMonth, 0)).getUTCDate();

  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;
  const cells: CheckInCalendarCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - leadingOffset;
    const cellUtc = new Date(Date.UTC(safeYear, safeMonth - 1, 1 + dayOffset));
    const cYear = cellUtc.getUTCFullYear();
    const cMonth = cellUtc.getUTCMonth() + 1;
    const cDay = cellUtc.getUTCDate();
    const date = `${String(cYear).padStart(4, '0')}-${String(cMonth).padStart(2, '0')}-${String(cDay).padStart(2, '0')}`;
    const inCurrentMonth = cYear === safeYear && cMonth === safeMonth;

    cells.push({
      date,
      dayOfMonth: cDay,
      inCurrentMonth,
      isToday: date === normalizedToday,
      isSelected: normalizedSelected !== null && date === normalizedSelected,
      isFuture: isFutureIsoDate(date, normalizedToday),
      hasCheckIn: Boolean(params.checkInDates?.has(date)),
    });
  }

  return cells;
}

/**
 * Resolves a calendar day tap: allows today or any valid past date,
 * while ignoring invalid or future dates beyond `todayIso`.
 */
export function selectCheckInCalendarDate(
  candidateDate: string,
  currentDate: string,
  todayIso: string,
): string {
  const trimmed = typeof candidateDate === 'string' ? candidateDate.trim() : '';
  if (parseIsoDateToDayNumber(trimmed) === null) {
    return currentDate;
  }
  if (isFutureIsoDate(trimmed, todayIso)) {
    return currentDate;
  }
  return trimmed;
}

export interface BodyCheckInDraftSnapshot {
  readonly date: string;
  readonly weightText: string;
  readonly bodyFatText: string;
  readonly leanMassText?: string;
  readonly neckText?: string;
  readonly shouldersText: string;
  readonly chestText: string;
  readonly armText: string;
  readonly forearmText?: string;
  readonly waistText: string;
  readonly hipsText: string;
  readonly glutesText?: string;
  readonly thighText: string;
  readonly calfText?: string;
  readonly noteText: string;
}

export interface BodyCheckInDirtyParams {
  readonly initial: BodyCheckInDraftSnapshot;
  readonly current: BodyCheckInDraftSnapshot;
  readonly pendingPhotosCount: number;
  readonly replacingPhotosCount?: number;
  readonly existingSavedPhotosCount?: number;
}

function normDraft(value: string | undefined): string {
  return (value ?? '').trim();
}

/**
 * Pure dirty-check for the `Nuovo / Modifica Check-in` sheet:
 * Returns `true` when the user has entered or modified any check-in datum
 * relative to the initial opening snapshot:
 * - any change on weight, body fat %, lean mass, any circumference, or note
 * - any pending photo added or marked for replacement
 * - date changed while at least one datum (text field or photo) is present
 */
export function hasUnsavedBodyCheckInChanges(
  params: BodyCheckInDirtyParams,
): boolean {
  const { initial, current } = params;

  const textFieldChanged =
    normDraft(initial.weightText) !== normDraft(current.weightText) ||
    normDraft(initial.bodyFatText) !== normDraft(current.bodyFatText) ||
    normDraft(initial.leanMassText) !== normDraft(current.leanMassText) ||
    normDraft(initial.neckText) !== normDraft(current.neckText) ||
    normDraft(initial.shouldersText) !== normDraft(current.shouldersText) ||
    normDraft(initial.chestText) !== normDraft(current.chestText) ||
    normDraft(initial.armText) !== normDraft(current.armText) ||
    normDraft(initial.forearmText) !== normDraft(current.forearmText) ||
    normDraft(initial.waistText) !== normDraft(current.waistText) ||
    normDraft(initial.hipsText) !== normDraft(current.hipsText) ||
    normDraft(initial.glutesText) !== normDraft(current.glutesText) ||
    normDraft(initial.thighText) !== normDraft(current.thighText) ||
    normDraft(initial.calfText) !== normDraft(current.calfText) ||
    normDraft(initial.noteText) !== normDraft(current.noteText);

  if (textFieldChanged) {
    return true;
  }

  const pendingPhotos = Number.isFinite(params.pendingPhotosCount)
    ? Math.max(0, Math.floor(params.pendingPhotosCount))
    : 0;
  const replacingPhotos = Number.isFinite(params.replacingPhotosCount ?? 0)
    ? Math.max(0, Math.floor(params.replacingPhotosCount ?? 0))
    : 0;

  if (pendingPhotos > 0 || replacingPhotos > 0) {
    return true;
  }

  const dateChanged = normDraft(initial.date) !== normDraft(current.date);
  if (!dateChanged) {
    return false;
  }

  const existingSavedPhotos = Number.isFinite(
    params.existingSavedPhotosCount ?? 0,
  )
    ? Math.max(0, Math.floor(params.existingSavedPhotosCount ?? 0))
    : 0;

  const hasAnyDataPresent =
    normDraft(current.weightText).length > 0 ||
    normDraft(current.bodyFatText).length > 0 ||
    normDraft(current.leanMassText).length > 0 ||
    normDraft(current.neckText).length > 0 ||
    normDraft(current.shouldersText).length > 0 ||
    normDraft(current.chestText).length > 0 ||
    normDraft(current.armText).length > 0 ||
    normDraft(current.forearmText).length > 0 ||
    normDraft(current.waistText).length > 0 ||
    normDraft(current.hipsText).length > 0 ||
    normDraft(current.glutesText).length > 0 ||
    normDraft(current.thighText).length > 0 ||
    normDraft(current.calfText).length > 0 ||
    normDraft(current.noteText).length > 0 ||
    existingSavedPhotos > 0;

  return hasAnyDataPresent;
}
