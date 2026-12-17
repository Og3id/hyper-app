import {
  kmToMeters,
  metersToKm,
  metersToMi,
  miToMeters,
  roundClean,
  type DistanceUnit,
} from '@/domain/units';
import type {
  MuscleKey,
  RoutineTargetSet,
  SetType,
  Side,
  TrackingMode,
} from '@/types/domain';

const VALID_SET_TYPES: ReadonlySet<string> = new Set<SetType>([
  'N',
  'W',
  'D',
  'F',
  'M',
]);

const VALID_SIDES: ReadonlySet<string> = new Set<Side>([
  'both',
  'left',
  'right',
]);

export interface ParsedRepsTarget {
  readonly valid: boolean;
  readonly reps: number | null;
  readonly repsMax: number | null;
}

export interface ParsedPositiveNumber {
  readonly valid: boolean;
  readonly value: number | null;
}

function toFiniteNumberOrNull(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }
  return raw;
}

function toPositiveIntOrNull(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }
  const rounded = Math.round(raw);
  return rounded > 0 ? rounded : null;
}

function toNonNegativeNumberOrNull(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return null;
  }
  return roundClean(raw, 2);
}

/**
 * Safely parses `template_exercises.target_sets_json` into normalized `RoutineTargetSet[]`.
 * Never throws and strips malformed or NaN values.
 */
export function parseTargetSetsJson(
  rawJson: string | null | undefined,
  fallbackIdPrefix = 'set',
): RoutineTargetSet[] {
  if (!rawJson || rawJson.trim().length === 0) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const normalized: RoutineTargetSet[] = [];
  parsed.forEach((item, index) => {
    if (!item || typeof item !== 'object') {
      return;
    }
    const record = item as Record<string, unknown>;
    const id =
      typeof record.id === 'string' && record.id.trim().length > 0
        ? record.id.trim()
        : `${fallbackIdPrefix}_${index}`;
    const setType: SetType =
      typeof record.setType === 'string' && VALID_SET_TYPES.has(record.setType)
        ? (record.setType as SetType)
        : 'N';
    const side: Side =
      typeof record.side === 'string' && VALID_SIDES.has(record.side)
        ? (record.side as Side)
        : 'both';
    const parentSetId =
      typeof record.parentSetId === 'string' &&
      record.parentSetId.trim().length > 0
        ? record.parentSetId.trim()
        : null;

    const weightRaw = toFiniteNumberOrNull(record.weightKg);
    const weightKg = weightRaw !== null ? roundClean(weightRaw, 2) : null;
    const reps = toPositiveIntOrNull(record.reps);
    const rawRepsMax = toPositiveIntOrNull(record.repsMax);
    const repsMax =
      reps !== null && rawRepsMax !== null && rawRepsMax > reps
        ? rawRepsMax
        : null;
    const rir = toNonNegativeNumberOrNull(record.rir);
    const durationSec = toPositiveIntOrNull(record.durationSec);
    const distanceM = toNonNegativeNumberOrNull(record.distanceM);

    normalized.push({
      id,
      setType,
      side,
      parentSetId,
      weightKg,
      reps,
      repsMax,
      rir,
      durationSec,
      distanceM: distanceM !== null && distanceM > 0 ? distanceM : null,
    });
  });

  return normalized;
}

/**
 * Serializes `RoutineTargetSet[]` to clean JSON for `template_exercises.target_sets_json`.
 */
export function serializeTargetSetsJson(
  sets: readonly RoutineTargetSet[],
): string {
  const clean = sets.map((s) => {
    const reps =
      s.reps !== null && Number.isFinite(s.reps) && s.reps > 0
        ? Math.round(s.reps)
        : null;
    const repsMax =
      reps !== null &&
      s.repsMax !== null &&
      Number.isFinite(s.repsMax) &&
      Math.round(s.repsMax) > reps
        ? Math.round(s.repsMax)
        : null;
    const weightKg =
      s.weightKg !== null && Number.isFinite(s.weightKg)
        ? roundClean(s.weightKg, 2)
        : null;
    const rir =
      s.rir !== null && Number.isFinite(s.rir) && s.rir >= 0
        ? roundClean(s.rir, 1)
        : null;
    const durationSec =
      s.durationSec !== null &&
      Number.isFinite(s.durationSec) &&
      s.durationSec > 0
        ? Math.round(s.durationSec)
        : null;
    const distanceM =
      s.distanceM !== null && Number.isFinite(s.distanceM) && s.distanceM > 0
        ? roundClean(s.distanceM, 2)
        : null;

    return {
      id: s.id,
      setType: VALID_SET_TYPES.has(s.setType) ? s.setType : 'N',
      side: VALID_SIDES.has(s.side) ? s.side : 'both',
      parentSetId: s.parentSetId ?? null,
      weightKg,
      reps,
      repsMax,
      rir,
      durationSec,
      distanceM,
    };
  });

  return JSON.stringify(clean);
}

/**
 * Parses a single reps number (`"10"`) or a reps range (`"8-10"`, `"8–12"`, `"8 - 10"`).
 * Rejects NaN, decimals, negative numbers, zero, or inverted ranges.
 */
export function parseRepsRangeInput(raw: string): ParsedRepsTarget {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, reps: null, repsMax: null };
  }

  const normalized = trimmed.replace(/[–—]/g, '-');
  if (!normalized.includes('-')) {
    if (!/^\d+$/.test(normalized)) {
      return { valid: false, reps: null, repsMax: null };
    }
    const single = Number.parseInt(normalized, 10);
    if (!Number.isFinite(single) || single <= 0) {
      return { valid: false, reps: null, repsMax: null };
    }
    return { valid: true, reps: single, repsMax: null };
  }

  const parts = normalized.split('-').map((part) => part.trim());
  if (parts.length !== 2 || parts[0].length === 0 || parts[1].length === 0) {
    return { valid: false, reps: null, repsMax: null };
  }

  if (!/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) {
    return { valid: false, reps: null, repsMax: null };
  }

  const min = Number.parseInt(parts[0], 10);
  const max = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
    return { valid: false, reps: null, repsMax: null };
  }
  if (max < min) {
    return { valid: false, reps: null, repsMax: null };
  }

  return {
    valid: true,
    reps: min,
    repsMax: max === min ? null : max,
  };
}

export function formatRepsRangeDisplay(
  reps: number | null,
  repsMax: number | null,
): string {
  if (reps === null || !Number.isFinite(reps) || reps <= 0) {
    return '';
  }
  const min = Math.round(reps);
  if (
    repsMax !== null &&
    Number.isFinite(repsMax) &&
    Math.round(repsMax) > min
  ) {
    return `${min}-${Math.round(repsMax)}`;
  }
  return String(min);
}

/**
 * Parses duration seconds for timed exercises (integer seconds) or cardio (`mm:ss` or decimal minutes with `,` or `.`).
 */
export function parseRoutineDurationInput(
  raw: string,
  mode: 'timed' | 'cardio',
): ParsedPositiveNumber {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }

  if (mode === 'timed') {
    if (!/^\d+$/.test(trimmed)) {
      return { valid: false, value: null };
    }
    const sec = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(sec) || sec <= 0) {
      return { valid: false, value: null };
    }
    return { valid: true, value: sec };
  }

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) {
      return { valid: false, value: null };
    }
    const minsRaw = parts[0].trim();
    const secsRaw = parts[1].trim();
    if (secsRaw.length === 0 || !/^\d*$/.test(minsRaw) || !/^\d+$/.test(secsRaw)) {
      return { valid: false, value: null };
    }
    const mins = minsRaw.length === 0 ? 0 : Number.parseInt(minsRaw, 10);
    const secs = Number.parseInt(secsRaw, 10);
    if (
      !Number.isFinite(mins) ||
      !Number.isFinite(secs) ||
      mins < 0 ||
      secs < 0 ||
      secs > 59
    ) {
      return { valid: false, value: null };
    }
    const total = mins * 60 + secs;
    return total > 0
      ? { valid: true, value: total }
      : { valid: false, value: null };
  }

  const normalized = trimmed.replace(',', '.');
  if (normalized === '.') {
    return { valid: false, value: null };
  }
  const minutes = Number(normalized);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Math.round(minutes * 60) };
}

export function formatRoutineDurationDisplay(
  durationSec: number | null,
  mode: 'timed' | 'cardio',
): string {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  const safeSec = Math.round(durationSec);
  if (mode === 'timed') {
    return String(safeSec);
  }
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseRoutineDistanceToMeters(
  raw: string,
  unit: DistanceUnit,
): ParsedPositiveNumber {
  const normalized = raw.trim().replace(',', '.');
  if (normalized.length === 0) {
    return { valid: true, value: null };
  }
  if (normalized === '.') {
    return { valid: false, value: null };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, value: null };
  }
  const meters = unit === 'mi' ? miToMeters(value, 2) : kmToMeters(value, 2);
  return { valid: true, value: meters > 0 ? meters : null };
}

export function formatRoutineDistanceDisplay(
  distanceM: number | null,
  unit: DistanceUnit,
): string {
  if (distanceM === null || !Number.isFinite(distanceM) || distanceM <= 0) {
    return '';
  }
  const converted =
    unit === 'mi' ? metersToMi(distanceM, 2) : metersToKm(distanceM, 2);
  return String(converted);
}

/**
 * Counts working sets in a routine (excluding Warmup 'W' and drop-set children 'D'/parentSetId).
 */
export function countRoutineSetsSummary(
  exercises: readonly {
    readonly trackingMode: TrackingMode;
    readonly targetSets: readonly Pick<
      RoutineTargetSet,
      'setType' | 'side' | 'parentSetId'
    >[];
  }[],
): { readonly totalSetsCount: number; readonly workingSetsCount: number } {
  let totalSetsCount = 0;
  let workingSetsCount = 0;

  for (const ex of exercises) {
    totalSetsCount += ex.targetSets.length;
    if (ex.trackingMode === 'cardio' || ex.trackingMode === 'timed') {
      continue;
    }
    for (const setItem of ex.targetSets) {
      if (
        setItem.setType === 'W' ||
        setItem.setType === 'D' ||
        setItem.parentSetId !== null
      ) {
        continue;
      }
      workingSetsCount +=
        setItem.side === 'left' || setItem.side === 'right' ? 0.5 : 1;
    }
  }

  return {
    totalSetsCount,
    workingSetsCount: roundClean(workingSetsCount, 1),
  };
}

/**
 * Computes top primary muscles ordered by descending frequency (max `limit`).
 */
export function extractTopRoutineMuscles(
  muscles: readonly MuscleKey[],
  limit = 3,
): MuscleKey[] {
  const counts = new Map<MuscleKey, number>();
  const firstOrder: MuscleKey[] = [];

  for (const m of muscles) {
    if (!counts.has(m)) {
      firstOrder.push(m);
      counts.set(m, 1);
    } else {
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
  }

  return [...firstOrder]
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
    .slice(0, Math.max(1, limit));
}

/**
 * Builds default planned sets when adding a new exercise to a routine in the editor.
 */
export function createDefaultTargetSets(
  trackingMode: TrackingMode,
  isUnilateral: boolean,
  idFactory: () => string,
  count = 3,
): RoutineTargetSet[] {
  const side: Side = isUnilateral ? 'left' : 'both';
  const safeCount =
    trackingMode === 'cardio' ? 1 : Math.max(1, Math.min(10, count));

  const sets: RoutineTargetSet[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    sets.push({
      id: idFactory(),
      setType: 'N',
      side,
      parentSetId: null,
      weightKg: null,
      reps:
        trackingMode === 'strength' ||
        trackingMode === 'dumbbell' ||
        trackingMode === 'bodyweight'
          ? 10
          : null,
      repsMax: null,
      rir: null,
      durationSec: trackingMode === 'timed' ? 45 : null,
      distanceM: null,
    });
  }
  return sets;
}
