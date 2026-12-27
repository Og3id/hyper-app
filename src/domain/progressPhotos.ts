import type { BodyMeasurement } from '@/domain/bodyMeasurements';
import { toLocalCalendarDayNumber } from '@/domain/bodyMetrics';
import { kgToLb, roundClean, type WeightUnit } from '@/domain/units';

export type ProgressPhotoPose = 'front' | 'side' | 'back';

export type ProgressPhotoPoseFilter = 'all' | ProgressPhotoPose;

export const PROGRESS_PHOTO_POSES: readonly ProgressPhotoPose[] = [
  'front',
  'side',
  'back',
] as const;

export const PROGRESS_PHOTO_POSE_LABELS: Readonly<
  Record<ProgressPhotoPose, string>
> = {
  front: 'Fronte',
  side: 'Lato',
  back: 'Schiena',
};

export const PROGRESS_PHOTO_POSE_OPTIONS: readonly {
  readonly key: ProgressPhotoPose;
  readonly label: string;
}[] = [
  { key: 'front', label: 'Fronte' },
  { key: 'side', label: 'Lato' },
  { key: 'back', label: 'Schiena' },
] as const;

export const PROGRESS_PHOTO_FILTER_OPTIONS: readonly {
  readonly key: ProgressPhotoPoseFilter;
  readonly label: string;
}[] = [
  { key: 'all', label: 'Tutte' },
  { key: 'front', label: 'Fronte' },
  { key: 'side', label: 'Lato' },
  { key: 'back', label: 'Schiena' },
] as const;

export const MAX_PROGRESS_PHOTO_NOTE_LENGTH = 160;

export interface ProgressPhoto {
  readonly id: string;
  readonly taken_date: string; // 'YYYY-MM-DD'
  readonly pose: ProgressPhotoPose;
  readonly file_uri: string;
  readonly weight_kg: number | null;
  readonly notes: string | null;
  readonly created_at: number;
}

export interface ProgressPhotoInput {
  readonly taken_date: string;
  readonly pose: string;
  readonly file_uri: string;
  readonly weight_kg?: number | null;
  readonly notes?: string | null;
}

export interface ValidatedProgressPhotoInput {
  readonly taken_date: string;
  readonly pose: ProgressPhotoPose;
  readonly file_uri: string;
  readonly weight_kg: number | null;
  readonly notes: string | null;
}

export type ProgressPhotoValidationField =
  | 'file_uri'
  | 'pose'
  | 'taken_date'
  | 'weight_kg'
  | 'notes';

export type ProgressPhotoValidationResult =
  | { readonly ok: true; readonly value: ValidatedProgressPhotoInput }
  | {
      readonly ok: false;
      readonly error: string;
      readonly field: ProgressPhotoValidationField;
    };

export interface ProgressPhotoComparisonPair {
  readonly pose: ProgressPhotoPose;
  readonly left: ProgressPhoto;
  readonly right: ProgressPhoto;
  readonly daysElapsed: number;
  readonly elapsedLabel: string;
  readonly weightDeltaKg: number | null;
  readonly weightDelta: string | null;
  readonly summaryLabel: string;
  readonly availableCount: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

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

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidProgressPhotoPose(
  value: unknown,
): value is ProgressPhotoPose {
  return value === 'front' || value === 'side' || value === 'back';
}

export function getProgressPhotoPoseLabel(pose: ProgressPhotoPose): string {
  return PROGRESS_PHOTO_POSE_LABELS[pose];
}

/**
 * Parses a strict `YYYY-MM-DD` calendar date into a DST-safe integer day number.
 * Returns `null` for malformed strings or impossible calendar dates (e.g. `2026-02-31`).
 */
export function parseIsoDateToDayNumber(isoDate: string): number | null {
  if (typeof isoDate !== 'string') {
    return null;
  }
  const match = ISO_DATE_PATTERN.exec(isoDate.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(utcDate.getTime() / DAY_MS);
}

/**
 * Formats an integer calendar day number back to `YYYY-MM-DD`.
 */
export function dayNumberToIsoDate(dayNumber: number): string {
  const utcDate = new Date(Math.trunc(dayNumber) * DAY_MS);
  const year = utcDate.getUTCFullYear();
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns local `YYYY-MM-DD` for the supplied timestamp (defaults to now).
 */
export function getLocalIsoDate(nowMs: number = Date.now()): string {
  const date = new Date(nowMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a `YYYY-MM-DD` date by `deltaDays` calendar days (DST-safe),
 * clamping to `maxIsoDate` so future dates cannot be picked.
 */
export function shiftIsoDateByDays(
  isoDate: string,
  deltaDays: number,
  maxIsoDate: string,
): string {
  const currentDay = parseIsoDateToDayNumber(isoDate);
  const maxDay = parseIsoDateToDayNumber(maxIsoDate);
  if (currentDay === null || maxDay === null) {
    return maxIsoDate;
  }
  const nextDay = Math.min(maxDay, currentDay + Math.trunc(deltaDays));
  return dayNumberToIsoDate(nextDay);
}

/**
 * Formats `YYYY-MM-DD` as compact `gg/mm/aa` for grid tiles and comparison slots.
 */
export function formatTakenDateShort(takenDate: string): string {
  const match = ISO_DATE_PATTERN.exec(takenDate.trim());
  if (!match) {
    return takenDate;
  }
  const yearShort = match[1].slice(-2);
  const month = match[2];
  const day = match[3];
  return `${day}/${month}/${yearShort}`;
}

/**
 * Formats `YYYY-MM-DD` for Italian date selectors/detail sheets (e.g. `Oggi · 24 dic`).
 */
export function formatTakenDateDisplay(
  takenDate: string,
  todayIso: string,
): string {
  const match = ISO_DATE_PATTERN.exec(takenDate.trim());
  if (!match) {
    return takenDate;
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = ITALIAN_MONTHS_SHORT[monthIdx] ?? match[2];

  const targetDay = parseIsoDateToDayNumber(takenDate);
  const todayDay = parseIsoDateToDayNumber(todayIso);
  if (targetDay !== null && todayDay !== null) {
    if (targetDay === todayDay) {
      return `Oggi · ${day} ${monthLabel}`;
    }
    if (targetDay === todayDay - 1) {
      return `Ieri · ${day} ${monthLabel}`;
    }
  }
  return `${day} ${monthLabel} ${year}`;
}

/**
 * Formats a weight value in kilograms for Italian display in the active unit (`kg` or `lb`).
 */
export function formatProgressPhotoWeight(
  weightKg: number,
  unit: WeightUnit,
): string {
  const converted =
    unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 1);
  return `${String(converted).replace('.', ',')} ${unit}`;
}

function formatSignedWeightDelta(
  deltaKg: number,
  unit: WeightUnit,
): string | null {
  if (!Number.isFinite(deltaKg)) {
    return null;
  }
  const converted =
    unit === 'lb' ? kgToLb(deltaKg, 1) : roundClean(deltaKg, 1);
  if (!Number.isFinite(converted)) {
    return null;
  }
  if (converted === 0) {
    return `0 ${unit}`;
  }
  const sign = converted > 0 ? '+' : '';
  return `${sign}${String(converted).replace('.', ',')} ${unit}`;
}

function formatElapsedDurationLabel(daysElapsed: number): string {
  const safeDays = Math.max(0, Math.round(daysElapsed));
  if (safeDays === 0) {
    return 'Stesso giorno';
  }
  if (safeDays === 1) {
    return '1 giorno';
  }
  if (safeDays < 14) {
    return `${safeDays} giorni`;
  }
  const weeks = Math.round(safeDays / 7);
  return `${weeks} ${weeks === 1 ? 'settimana' : 'settimane'}`;
}

/**
 * Filters progress photos by pose (`'all' | 'front' | 'side' | 'back'`)
 * and sorts them by `taken_date` descending (tie-breaking by `created_at` descending).
 */
export function filterAndSortProgressPhotos(
  photos: readonly ProgressPhoto[],
  poseFilter: ProgressPhotoPoseFilter = 'all',
): ProgressPhoto[] {
  const filtered =
    poseFilter === 'all'
      ? [...photos]
      : photos.filter((photo) => photo.pose === poseFilter);

  return filtered.sort((a, b) => {
    const dateCmp = b.taken_date.localeCompare(a.taken_date);
    if (dateCmp !== 0) {
      return dateCmp;
    }
    if (b.created_at !== a.created_at) {
      return b.created_at - a.created_at;
    }
    return b.id.localeCompare(a.id);
  });
}

/**
 * Given a local calendar date (`YYYY-MM-DD`) and body measurements history,
 * finds the weight logged on the same local calendar day or, if absent,
 * the closest weight within `±maxDayDelta` local calendar days (DST-safe).
 * Returns `null` when no valid weight exists within the window.
 */
export function matchClosestWeightForDate(
  takenDate: string,
  measurements: readonly BodyMeasurement[],
  maxDayDelta = 3,
): number | null {
  const targetDay = parseIsoDateToDayNumber(takenDate);
  if (targetDay === null || measurements.length === 0) {
    return null;
  }
  if (!Number.isFinite(maxDayDelta) || maxDayDelta < 0) {
    return null;
  }
  const maxAllowedDelta = Math.floor(maxDayDelta);

  let bestWeightKg: number | null = null;
  let bestAbsDelta = Number.POSITIVE_INFINITY;
  let bestRecordedAtMs = Number.NEGATIVE_INFINITY;
  let bestCreatedAtMs = Number.NEGATIVE_INFINITY;

  for (const item of measurements) {
    if (
      item.weightKg === null ||
      !Number.isFinite(item.weightKg) ||
      item.weightKg <= 0 ||
      !Number.isFinite(item.recordedAtMs)
    ) {
      continue;
    }

    const measurementDay = toLocalCalendarDayNumber(item.recordedAtMs);
    const absDelta = Math.abs(measurementDay - targetDay);
    if (absDelta > maxAllowedDelta) {
      continue;
    }

    const isCloser = absDelta < bestAbsDelta;
    const isSameDistanceNewer =
      absDelta === bestAbsDelta &&
      (item.recordedAtMs > bestRecordedAtMs ||
        (item.recordedAtMs === bestRecordedAtMs &&
          item.createdAtMs > bestCreatedAtMs));

    if (isCloser || isSameDistanceNewer) {
      bestWeightKg = roundClean(item.weightKg, 2);
      bestAbsDelta = absDelta;
      bestRecordedAtMs = item.recordedAtMs;
      bestCreatedAtMs = item.createdAtMs;
    }
  }

  return bestWeightKg;
}

export interface InitialComparisonIds {
  readonly leftId: string | null;
  readonly rightId: string | null;
}

/**
 * Resolves initial Prima (`leftId`) and Dopo (`rightId`) photo IDs when opening
 * the comparison sheet from a specific photo:
 * - Sorts photos of `pose` chronologically (`oldest -> newest`).
 * - If `focusPhotoId` is absent or not found in `pose` (or `< 2` photos exist),
 *   returns `{ leftId: null, rightId: null }` (default oldest vs newest).
 * - If `focusPhotoId` is the oldest photo of `pose`, places it in `Prima`
 *   compared against the newest (`{ leftId: focusPhotoId, rightId: newest.id }`).
 * - Otherwise (newest or any intermediate photo), places it in `Dopo`
 *   compared against the oldest (`{ leftId: oldest.id, rightId: focusPhotoId }`).
 */
export function resolveInitialComparisonIds(
  photos: readonly ProgressPhoto[],
  pose: ProgressPhotoPose,
  focusPhotoId?: string | null,
): InitialComparisonIds {
  if (!focusPhotoId) {
    return { leftId: null, rightId: null };
  }

  const posePhotosChronological = photos
    .filter((photo) => photo.pose === pose)
    .sort((a, b) => {
      const dateCmp = a.taken_date.localeCompare(b.taken_date);
      if (dateCmp !== 0) {
        return dateCmp;
      }
      if (a.created_at !== b.created_at) {
        return a.created_at - b.created_at;
      }
      return a.id.localeCompare(b.id);
    });

  if (posePhotosChronological.length < 2) {
    return { leftId: null, rightId: null };
  }

  const found = posePhotosChronological.find(
    (photo) => photo.id === focusPhotoId,
  );
  if (!found) {
    return { leftId: null, rightId: null };
  }

  const oldest = posePhotosChronological[0];
  const newest = posePhotosChronological[posePhotosChronological.length - 1];

  if (focusPhotoId === oldest.id) {
    return { leftId: focusPhotoId, rightId: newest.id };
  }

  return { leftId: oldest.id, rightId: focusPhotoId };
}

/**
 * Builds a Prima / Dopo comparison pair for a given pose:
 * - Defaults to the oldest (`Prima`) and most recent (`Dopo`) photo of the selected pose.
 * - Respects explicit `leftId` and/or `rightId` overrides when valid for that pose.
 * - Computes `daysElapsed` (DST-safe), compact Italian duration label, and signed
 *   `weightDelta` in the active unit (`kg`/`lb`) when both photos have valid weights.
 * - Returns `null` if fewer than 2 photos exist for the selected pose.
 */
export function buildComparisonPair(
  photos: readonly ProgressPhoto[],
  pose: ProgressPhotoPose,
  leftId?: string | null,
  rightId?: string | null,
  unit: WeightUnit = 'kg',
): ProgressPhotoComparisonPair | null {
  const posePhotosChronological = photos
    .filter((photo) => photo.pose === pose)
    .sort((a, b) => {
      const dateCmp = a.taken_date.localeCompare(b.taken_date);
      if (dateCmp !== 0) {
        return dateCmp;
      }
      if (a.created_at !== b.created_at) {
        return a.created_at - b.created_at;
      }
      return a.id.localeCompare(b.id);
    });

  if (posePhotosChronological.length < 2) {
    return null;
  }

  const defaultLeft = posePhotosChronological[0];
  const defaultRight =
    posePhotosChronological[posePhotosChronological.length - 1];

  const matchedLeft = leftId
    ? posePhotosChronological.find((photo) => photo.id === leftId)
    : undefined;
  const matchedRight = rightId
    ? posePhotosChronological.find((photo) => photo.id === rightId)
    : undefined;

  const left = matchedLeft ?? defaultLeft;
  let right = matchedRight ?? defaultRight;

  if (!matchedRight && right.id === left.id) {
    const distinctFallback = [...posePhotosChronological]
      .reverse()
      .find((photo) => photo.id !== left.id);
    if (distinctFallback) {
      right = distinctFallback;
    }
  }

  const leftDay = parseIsoDateToDayNumber(left.taken_date);
  const rightDay = parseIsoDateToDayNumber(right.taken_date);
  const daysElapsed =
    leftDay !== null && rightDay !== null ? Math.abs(rightDay - leftDay) : 0;
  const elapsedLabel = formatElapsedDurationLabel(daysElapsed);

  const hasBothWeights =
    left.weight_kg !== null &&
    right.weight_kg !== null &&
    Number.isFinite(left.weight_kg) &&
    Number.isFinite(right.weight_kg) &&
    left.weight_kg > 0 &&
    right.weight_kg > 0;

  const weightDeltaKg = hasBothWeights
    ? roundClean((right.weight_kg as number) - (left.weight_kg as number), 2)
    : null;
  const weightDelta =
    weightDeltaKg !== null
      ? formatSignedWeightDelta(weightDeltaKg, unit)
      : null;

  const summaryLabel =
    weightDelta !== null ? `${elapsedLabel} · ${weightDelta}` : elapsedLabel;

  return {
    pose,
    left,
    right,
    daysElapsed,
    elapsedLabel,
    weightDeltaKg,
    weightDelta,
    summaryLabel,
    availableCount: posePhotosChronological.length,
  };
}

function sanitizeOptionalNotes(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Validates input before saving a progress photo:
 * - `file_uri` non-empty
 * - `pose` valid (`'front' | 'side' | 'back'`)
 * - `taken_date` strict calendar `YYYY-MM-DD`
 * - optional `weight_kg` finite positive number (or `null`)
 * - optional `notes` trimmed, max 160 chars
 */
export function validateProgressPhotoInput(
  input: ProgressPhotoInput,
): ProgressPhotoValidationResult {
  const fileUri =
    typeof input.file_uri === 'string' ? input.file_uri.trim() : '';
  if (fileUri.length === 0) {
    return {
      ok: false,
      error: 'Seleziona o scatta una foto prima di salvare.',
      field: 'file_uri',
    };
  }

  if (!isValidProgressPhotoPose(input.pose)) {
    return {
      ok: false,
      error: 'Seleziona una posa valida (Fronte, Lato o Schiena).',
      field: 'pose',
    };
  }

  const takenDate =
    typeof input.taken_date === 'string' ? input.taken_date.trim() : '';
  if (parseIsoDateToDayNumber(takenDate) === null) {
    return {
      ok: false,
      error: 'Inserisci una data valida in formato YYYY-MM-DD.',
      field: 'taken_date',
    };
  }

  let weightKg: number | null = null;
  if (input.weight_kg !== null && input.weight_kg !== undefined) {
    if (!Number.isFinite(input.weight_kg) || input.weight_kg <= 0) {
      return {
        ok: false,
        error: 'Il peso associato non è valido.',
        field: 'weight_kg',
      };
    }
    weightKg = roundClean(input.weight_kg, 2);
  }

  const notes = sanitizeOptionalNotes(input.notes);
  if (notes !== null && notes.length > MAX_PROGRESS_PHOTO_NOTE_LENGTH) {
    return {
      ok: false,
      error: `Nota: massimo ${MAX_PROGRESS_PHOTO_NOTE_LENGTH} caratteri.`,
      field: 'notes',
    };
  }

  return {
    ok: true,
    value: {
      taken_date: takenDate,
      pose: input.pose,
      file_uri: fileUri,
      weight_kg: weightKg,
      notes,
    },
  };
}
