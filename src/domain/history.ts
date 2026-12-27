import { normalizeMuscleKey } from '@/types/domain';

import { estimateE1RM } from './prs';
import { roundClean, type WeightUnit } from './units';
import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type DomainSetSide,
  type DomainSetType,
  type ExerciseWithSetsInput,
  type VolumeExerciseInput,
} from './volume';

export interface LocalDateRange {
  readonly startMs: number;
  readonly endExclusiveMs: number;
}

export interface CalendarDayCell {
  readonly dateKey: string;
  readonly dayOfMonth: number;
  readonly inCurrentMonth: boolean;
  readonly isToday: boolean;
}

export interface CalendarWeekDayCell {
  readonly dateKey: string;
  readonly dayOfMonth: number;
  readonly weekdayShort: string;
  readonly isToday: boolean;
}

const ITALIAN_MONTHS_SHORT_LOWER = [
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

const ITALIAN_WEEKDAYS_MON_FIRST = [
  'Lun',
  'Mar',
  'Mer',
  'Gio',
  'Ven',
  'Sab',
  'Dom',
] as const;

export interface WeeklyMuscleVolumeItem {
  readonly muscleKey: string;
  readonly label: string;
  readonly workingSets: number;
}

export interface ExercisePersonalRecords {
  readonly hasHistory: boolean;
  readonly maxEffectiveLoadKg: number | null;
  readonly maxE1rmKg: number | null;
  readonly maxSetVolumeKg: number | null;
  readonly maxDurationSec: number | null;
  readonly maxDistanceM: number | null;
}

export interface ExerciseTrendPoint {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly dateMs: number;
  readonly bestEffectiveLoadKg: number | null;
  readonly bestE1rmKg: number | null;
  readonly totalVolumeKg: number;
  readonly maxDurationSec: number | null;
  readonly totalDurationSec: number;
  readonly maxDistanceM: number | null;
  readonly totalDistanceM: number;
  readonly workingSetsCount: number;
}

export interface ExerciseProgressSetInput {
  readonly id: string;
  readonly setOrder: number;
  readonly setType: DomainSetType;
  readonly side: DomainSetSide;
  readonly parentSetId: string | null;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly intensityValue: number | null;
  readonly isCompleted: boolean;
  readonly completedAtMs: number | null;
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
}

export interface ExerciseProgressSessionInput {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly notes: string | null;
  readonly weightUnitOverride: WeightUnit | null;
  readonly sets: readonly ExerciseProgressSetInput[];
}

export interface ExerciseHistorySessionEntry {
  readonly sessionId: string;
  readonly sessionTitle: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly notes: string | null;
  readonly weightUnitOverride: WeightUnit | null;
  readonly sets: readonly ExerciseProgressSetInput[];
}

export interface ComputedExerciseProgress {
  readonly personalRecords: ExercisePersonalRecords;
  readonly trendPoints: readonly ExerciseTrendPoint[];
  readonly history: readonly ExerciseHistorySessionEntry[];
  readonly totalSessionsCount: number;
}

/**
 * Formats a timestamp into a local calendar key 'YYYY-MM-DD'.
 */
export function toLocalDateKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats year and 1-based month (1..12) into 'YYYY-MM'.
 */
export function formatYearMonth(year: number, month: number): string {
  const safeYear = Math.trunc(year);
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month)));
  return `${String(safeYear).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}`;
}

/**
 * Parses 'YYYY-MM' into { year, month (1..12) }, or null if invalid.
 */
export function parseYearMonth(
  yearMonth: string,
): { readonly year: number; readonly month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  return { year, month };
}

/**
 * Shifts (year, month 1..12) by deltaMonths cleanly across year boundaries.
 */
export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { readonly year: number; readonly month: number } {
  const date = new Date(year, month - 1 + deltaMonths, 1, 0, 0, 0, 0);
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
  };
}

/**
 * Returns local timezone Monday 00:00:00.000 .. next Monday 00:00:00.000 bounds
 * for the week containing referenceDateMs (Monday–Sunday week).
 */
export function getLocalWeekBounds(
  referenceDateMs = Date.now(),
): LocalDateRange {
  const ref = new Date(referenceDateMs);
  const dayOfWeek = ref.getDay(); // 0 = Sunday, 1 = Monday, ...
  const daysSinceMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

  const start = new Date(
    ref.getFullYear(),
    ref.getMonth(),
    ref.getDate() - daysSinceMonday,
    0,
    0,
    0,
    0,
  );
  const endExclusive = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 7,
    0,
    0,
    0,
    0,
  );

  return {
    startMs: start.getTime(),
    endExclusiveMs: endExclusive.getTime(),
  };
}

/**
 * Shifts a local week start timestamp by `deltaWeeks` whole weeks using local
 * calendar arithmetic (DST-safe), always normalizing to Monday 00:00:00.000.
 */
export function shiftLocalWeekStart(
  weekStartMs: number,
  deltaWeeks: number,
): number {
  const safeStartMs = Number.isFinite(weekStartMs) ? weekStartMs : Date.now();
  const normalizedMondayMs = getLocalWeekBounds(safeStartMs).startMs;
  const safeDelta = Number.isFinite(deltaWeeks) ? Math.trunc(deltaWeeks) : 0;
  const base = new Date(normalizedMondayMs);
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + safeDelta * 7,
    0,
    0,
    0,
    0,
  ).getTime();
}

/**
 * Formats a Monday–Sunday local week range `[weekStartMs, endExclusiveMs)` in compact Italian:
 * - Same month & year: `22 – 28 dic 2026`
 * - Across months or years: `29 dic – 4 gen 2027`
 */
export function formatItalianWeekRange(
  weekStartMs: number,
  endExclusiveMs: number,
): string {
  if (!Number.isFinite(weekStartMs) || !Number.isFinite(endExclusiveMs)) {
    return '';
  }
  const start = new Date(weekStartMs);
  const endInclusive = new Date(Math.max(weekStartMs, endExclusiveMs - 1));

  const startDay = start.getDate();
  const startMonth = start.getMonth();
  const startYear = start.getFullYear();

  const endDay = endInclusive.getDate();
  const endMonth = endInclusive.getMonth();
  const endYear = endInclusive.getFullYear();

  const startMonthLabel = ITALIAN_MONTHS_SHORT_LOWER[startMonth] ?? '';
  const endMonthLabel = ITALIAN_MONTHS_SHORT_LOWER[endMonth] ?? '';

  if (startYear === endYear && startMonth === endMonth) {
    return `${startDay} – ${endDay} ${endMonthLabel} ${endYear}`;
  }
  return `${startDay} ${startMonthLabel} – ${endDay} ${endMonthLabel} ${endYear}`;
}

/**
 * Builds the 7 Monday-first day cells (`Lun`..`Dom`) for the week containing `weekStartMs`.
 */
export function buildCalendarWeekStrip(
  weekStartMs: number,
  todayMs = Date.now(),
): CalendarWeekDayCell[] {
  const mondayMs = getLocalWeekBounds(weekStartMs).startMs;
  const monday = new Date(mondayMs);
  const todayKey = toLocalDateKey(todayMs);
  const cells: CalendarWeekDayCell[] = [];

  for (let i = 0; i < 7; i += 1) {
    const dayDate = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + i,
      0,
      0,
      0,
      0,
    );
    const dateKey = toLocalDateKey(dayDate.getTime());
    cells.push({
      dateKey,
      dayOfMonth: dayDate.getDate(),
      weekdayShort: ITALIAN_WEEKDAYS_MON_FIRST[i] ?? '',
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

/**
 * Returns local timezone [startMs, endExclusiveMs) for the given year and 1-based month (1..12).
 */
export function getLocalMonthBounds(
  year: number,
  month: number,
): LocalDateRange {
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const endExclusive = new Date(year, month, 1, 0, 0, 0, 0);
  return {
    startMs: start.getTime(),
    endExclusiveMs: endExclusive.getTime(),
  };
}

/**
 * Builds a Monday-first calendar grid (multiple of 7 cells) for the given year and 1-based month.
 */
export function buildCalendarMonthGrid(
  year: number,
  month: number,
  todayMs = Date.now(),
): CalendarDayCell[] {
  const todayKey = toLocalDateKey(todayMs);
  const firstOfMonth = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const firstWeekday = firstOfMonth.getDay(); // 0 = Sun, 1 = Mon ...
  const leadingEmptyDays = firstWeekday === 0 ? 6 : firstWeekday - 1;
  const daysInMonth = new Date(year, month, 0, 0, 0, 0, 0).getDate();

  const totalCells = Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7;
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - leadingEmptyDays;
    const cellDate = new Date(year, month - 1, 1 + dayOffset, 0, 0, 0, 0);
    const dateKey = toLocalDateKey(cellDate.getTime());
    const inCurrentMonth =
      cellDate.getFullYear() === year && cellDate.getMonth() === month - 1;

    cells.push({
      dateKey,
      dayOfMonth: cellDate.getDate(),
      inCurrentMonth,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

/**
 * Aggregates working sets per primary muscle exclusively via calculateSessionMetrics (src/domain/volume.ts),
 * ensuring 'W', 'D', drop-children, 'timed', 'cardio', reps <= 0 are excluded and unilateral sides count as 0.5.
 * Normalizes any legacy muscle slugs (e.g. shoulders_front/side/rear -> shoulders, obliques -> abs)
 * so all 17 canonical muscle groups aggregate cleanly without raw slugs or undefined keys.
 */
export function aggregateWeeklyMuscleVolume(
  exercisesWithSets: readonly ExerciseWithSetsInput[],
  resolveMuscleLabel: (muscleKey: string) => string,
  userBodyWeightKg?: number | null,
): WeeklyMuscleVolumeItem[] {
  const normalizedInputs: ExerciseWithSetsInput[] = exercisesWithSets.map(
    (entry) => ({
      ...entry,
      exercise: {
        ...entry.exercise,
        primaryMuscle: entry.exercise.primaryMuscle
          ? normalizeMuscleKey(entry.exercise.primaryMuscle)
          : undefined,
      },
    }),
  );

  const metrics = calculateSessionMetrics(normalizedInputs, userBodyWeightKg);

  return Object.entries(metrics.weeklySetsByMuscle)
    .filter(([, count]) => Number.isFinite(count) && count > 0)
    .map(([muscleKey, workingSets]) => ({
      muscleKey,
      label: resolveMuscleLabel(muscleKey),
      workingSets: roundClean(workingSets, 1),
    }))
    .sort((a, b) => {
      if (b.workingSets !== a.workingSets) {
        return b.workingSets - a.workingSets;
      }
      return a.label.localeCompare(b.label, 'it');
    });
}

/**
 * Computes all-time Personal Records, chronological trend points, and session history
 * for a single exercise in 100% alignment with src/domain/prs.ts and src/domain/volume.ts.
 */
export function computeExerciseProgress(params: {
  readonly exercise: VolumeExerciseInput;
  readonly sessions: readonly ExerciseProgressSessionInput[];
  readonly userBodyWeightKg?: number | null;
  readonly limit?: number;
}): ComputedExerciseProgress {
  const { exercise, sessions, userBodyWeightKg, limit } = params;
  const isTimedOrCardio =
    exercise.trackingMode === 'timed' || exercise.trackingMode === 'cardio';

  // Sort chronologically (oldest -> newest) for trend computation
  const chronological = [...sessions]
    .map((session) => ({
      ...session,
      sets: session.sets
        .filter((s) => s.isCompleted)
        .sort((a, b) => a.setOrder - b.setOrder),
    }))
    .filter((session) => session.sets.length > 0)
    .sort((a, b) => {
      if (a.startedAtMs !== b.startedAtMs) {
        return a.startedAtMs - b.startedAtMs;
      }
      return a.endedAtMs - b.endedAtMs;
    });

  let maxEffectiveLoadKg: number | null = null;
  let maxE1rmKg: number | null = null;
  let maxSetVolumeKg: number | null = null;
  let maxDurationSec: number | null = null;
  let maxDistanceM: number | null = null;
  let hasHistory = false;

  const allTrendPoints: ExerciseTrendPoint[] = [];

  for (const session of chronological) {
    let sessionBestLoadKg: number | null = null;
    let sessionBestE1rmKg: number | null = null;
    let sessionTotalVolumeKg = 0;
    let sessionMaxDurationSec: number | null = null;
    let sessionTotalDurationSec = 0;
    let sessionMaxDistanceM: number | null = null;
    let sessionTotalDistanceM = 0;

    const sessionMetrics = calculateSessionMetrics(
      [
        {
          exercise,
          sets: session.sets.map((s) => ({
            setType: s.setType,
            weightKg: s.weightKg,
            reps: s.reps,
            isCompleted: true,
            parentSetId: s.parentSetId,
            side: s.side,
          })),
        },
      ],
      userBodyWeightKg,
    );

    sessionTotalVolumeKg = sessionMetrics.totalVolumeKg;

    for (const s of session.sets) {
      if (s.setType === 'W') {
        continue;
      }

      if (isTimedOrCardio) {
        const dur =
          s.durationSec !== null &&
          Number.isFinite(s.durationSec) &&
          s.durationSec > 0
            ? Math.round(s.durationSec)
            : null;
        const dist =
          s.distanceM !== null &&
          Number.isFinite(s.distanceM) &&
          s.distanceM > 0
            ? roundClean(s.distanceM, 2)
            : null;

        if (dur !== null) {
          hasHistory = true;
          sessionTotalDurationSec += dur;
          if (sessionMaxDurationSec === null || dur > sessionMaxDurationSec) {
            sessionMaxDurationSec = dur;
          }
          if (maxDurationSec === null || dur > maxDurationSec) {
            maxDurationSec = dur;
          }
        }

        if (dist !== null) {
          hasHistory = true;
          sessionTotalDistanceM = roundClean(sessionTotalDistanceM + dist, 2);
          if (sessionMaxDistanceM === null || dist > sessionMaxDistanceM) {
            sessionMaxDistanceM = dist;
          }
          if (maxDistanceM === null || dist > maxDistanceM) {
            maxDistanceM = dist;
          }
        }

        // Timed exercises may optionally track added load (e.g. weighted plank, farmer's walk)
        if (
          exercise.trackingMode === 'timed' &&
          s.weightKg !== null &&
          Number.isFinite(s.weightKg) &&
          s.weightKg > 0
        ) {
          const load = roundClean(s.weightKg, 2);
          if (sessionBestLoadKg === null || load > sessionBestLoadKg) {
            sessionBestLoadKg = load;
          }
          if (maxEffectiveLoadKg === null || load > maxEffectiveLoadKg) {
            maxEffectiveLoadKg = load;
          }
        }
      } else {
        const reps =
          s.reps !== null && Number.isFinite(s.reps) ? s.reps : 0;
        if (reps <= 0) {
          continue;
        }

        const effectiveLoadKg = roundClean(
          getEffectiveLoadKg(
            { weightKg: s.weightKg, side: s.side },
            exercise,
            userBodyWeightKg,
          ),
          2,
        );
        const e1rmKg = estimateE1RM(effectiveLoadKg, reps);
        const setVolumeKg = roundClean(
          calculateSetVolumeKg(
            {
              setType: s.setType,
              weightKg: s.weightKg,
              reps: s.reps,
              isCompleted: true,
              parentSetId: s.parentSetId,
              side: s.side,
            },
            exercise,
            userBodyWeightKg,
          ),
          2,
        );

        if (effectiveLoadKg > 0 || setVolumeKg > 0) {
          hasHistory = true;
        }

        if (effectiveLoadKg > 0) {
          if (
            sessionBestLoadKg === null ||
            effectiveLoadKg > sessionBestLoadKg
          ) {
            sessionBestLoadKg = effectiveLoadKg;
          }
          if (
            maxEffectiveLoadKg === null ||
            effectiveLoadKg > maxEffectiveLoadKg
          ) {
            maxEffectiveLoadKg = effectiveLoadKg;
          }
        }

        if (e1rmKg !== null) {
          if (sessionBestE1rmKg === null || e1rmKg > sessionBestE1rmKg) {
            sessionBestE1rmKg = e1rmKg;
          }
          if (maxE1rmKg === null || e1rmKg > maxE1rmKg) {
            maxE1rmKg = e1rmKg;
          }
        }

        if (setVolumeKg > 0) {
          if (maxSetVolumeKg === null || setVolumeKg > maxSetVolumeKg) {
            maxSetVolumeKg = setVolumeKg;
          }
        }
      }
    }

    const hasMeaningfulMetric = isTimedOrCardio
      ? sessionTotalDurationSec > 0 || sessionTotalDistanceM > 0
      : sessionBestLoadKg !== null ||
        sessionBestE1rmKg !== null ||
        sessionTotalVolumeKg > 0;

    if (hasMeaningfulMetric) {
      allTrendPoints.push({
        sessionId: session.sessionId,
        sessionTitle: session.sessionTitle,
        dateMs: session.startedAtMs,
        bestEffectiveLoadKg: sessionBestLoadKg,
        bestE1rmKg: sessionBestE1rmKg,
        totalVolumeKg: sessionTotalVolumeKg,
        maxDurationSec: sessionMaxDurationSec,
        totalDurationSec: sessionTotalDurationSec,
        maxDistanceM: sessionMaxDistanceM,
        totalDistanceM: sessionTotalDistanceM,
        workingSetsCount: sessionMetrics.workingSetsCount,
      });
    }
  }

  const safeLimit =
    limit !== undefined && Number.isFinite(limit) && limit > 0
      ? Math.floor(limit)
      : undefined;

  const trendPoints =
    safeLimit !== undefined && allTrendPoints.length > safeLimit
      ? allTrendPoints.slice(-safeLimit)
      : allTrendPoints;

  const newestFirst: ExerciseHistorySessionEntry[] = [...chronological]
    .reverse()
    .map((s) => ({
      sessionId: s.sessionId,
      sessionTitle: s.sessionTitle,
      startedAtMs: s.startedAtMs,
      endedAtMs: s.endedAtMs,
      notes: s.notes,
      weightUnitOverride: s.weightUnitOverride,
      sets: s.sets,
    }));

  const history =
    safeLimit !== undefined ? newestFirst.slice(0, safeLimit) : newestFirst;

  return {
    personalRecords: {
      hasHistory,
      maxEffectiveLoadKg,
      maxE1rmKg,
      maxSetVolumeKg,
      maxDurationSec,
      maxDistanceM,
    },
    trendPoints,
    history,
    totalSessionsCount: chronological.length,
  };
}

export const ANOMALOUS_SESSION_DURATION_SEC = 14_400; // 4 hours
export const MIN_EDITABLE_SESSION_DURATION_MIN = 1;
export const MAX_EDITABLE_SESSION_DURATION_MIN = 300;

export interface MonthlyHistorySummary {
  readonly sessionsCount: number;
  readonly totalVolumeKg: number;
  readonly totalPrCount: number;
  readonly averageDurationSec: number | null;
}

export interface SearchableHistorySession {
  readonly title: string;
  readonly routineName?: string | null;
  readonly exercisePreviewNames: readonly string[];
  readonly exerciseNames?: readonly string[];
  readonly localDateKey?: string | null;
}

export interface FilterHistorySessionsParams<
  T extends SearchableHistorySession,
> {
  readonly sessions: readonly T[];
  readonly selectedDates?: readonly string[] | ReadonlySet<string> | null;
  readonly query?: string | null;
}

export type SessionDurationValidationResult =
  | {
      readonly ok: true;
      readonly minutes: number;
      readonly durationSec: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

/**
 * Flags completed sessions with duration strictly greater than 4 hours (14.400 s),
 * typically caused by a timer left open.
 */
export function isAnomalousSessionDuration(durationSec: number): boolean {
  return Number.isFinite(durationSec) && durationSec > ANOMALOUS_SESSION_DURATION_SEC;
}

/**
 * Validates user-edited session duration in whole minutes (`1..300`).
 */
export function validateManualDurationMinutes(
  raw: string | number,
): SessionDurationValidationResult {
  const numeric =
    typeof raw === 'number'
      ? raw
      : (() => {
          const trimmed = raw.trim();
          if (!/^\d+$/.test(trimmed)) {
            return Number.NaN;
          }
          return Number.parseInt(trimmed, 10);
        })();

  if (
    !Number.isFinite(numeric) ||
    !Number.isInteger(numeric) ||
    numeric < MIN_EDITABLE_SESSION_DURATION_MIN ||
    numeric > MAX_EDITABLE_SESSION_DURATION_MIN
  ) {
    return {
      ok: false,
      error: `Inserisci una durata tra ${MIN_EDITABLE_SESSION_DURATION_MIN} e ${MAX_EDITABLE_SESSION_DURATION_MIN} minuti.`,
    };
  }

  return {
    ok: true,
    minutes: numeric,
    durationSec: numeric * 60,
  };
}

export const validateEditableSessionDurationMinutes =
  validateManualDurationMinutes;

/**
 * Aggregates KPI metrics for the sessions of the currently viewed calendar month.
 */
export function computeMonthlyHistorySummary(
  sessions: readonly {
    readonly totalVolumeKg: number;
    readonly prCount: number;
    readonly durationSec: number;
  }[],
): MonthlyHistorySummary {
  let sessionsCount = 0;
  let totalVolumeKg = 0;
  let totalPrCount = 0;
  let totalDurationSec = 0;

  for (const session of sessions) {
    sessionsCount += 1;
    totalVolumeKg += Number.isFinite(session.totalVolumeKg)
      ? Math.max(0, session.totalVolumeKg)
      : 0;
    totalPrCount += Number.isFinite(session.prCount)
      ? Math.max(0, Math.round(session.prCount))
      : 0;
    totalDurationSec += Number.isFinite(session.durationSec)
      ? Math.max(0, session.durationSec)
      : 0;
  }

  return {
    sessionsCount,
    totalVolumeKg: roundClean(totalVolumeKg, 2),
    totalPrCount,
    averageDurationSec:
      sessionsCount > 0 ? Math.round(totalDurationSec / sessionsCount) : null,
  };
}

function normalizeSearchToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Builds an ordered list of local 'YYYY-MM-DD' date keys covering [startMs, endExclusiveMs).
 */
export function buildLocalDateKeysInRange(
  startMs: number,
  endExclusiveMs: number,
): string[] {
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endExclusiveMs) ||
    endExclusiveMs <= startMs
  ) {
    return [];
  }
  const keys: string[] = [];
  const start = new Date(startMs);
  let cursor = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
    0,
    0,
    0,
    0,
  );
  let guard = 0;
  while (cursor.getTime() < endExclusiveMs && guard < 400) {
    keys.push(toLocalDateKey(cursor.getTime()));
    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() + 1,
      0,
      0,
      0,
      0,
    );
    guard += 1;
  }
  return keys;
}

function normalizeSelectedDates(
  selectedDates: readonly string[] | ReadonlySet<string> | null | undefined,
): Set<string> | null {
  if (!selectedDates) {
    return null;
  }
  const normalized = new Set<string>();
  for (const rawKey of selectedDates) {
    if (typeof rawKey !== 'string') {
      continue;
    }
    const trimmed = rawKey.trim();
    if (trimmed.length > 0) {
      normalized.add(trimmed);
    }
  }
  return normalized.size > 0 ? normalized : null;
}

/**
 * Filters history sessions by optional selected calendar dates (`YYYY-MM-DD`) and
 * optional text query (title, routine name, or performed exercise name, case- and
 * accent-insensitive).
 *
 * When one or more `selectedDates` are provided, the text query is evaluated strictly
 * within the sessions belonging to those selected dates.
 */
export function filterHistorySessions<T extends SearchableHistorySession>(
  params: FilterHistorySessionsParams<T>,
): T[];
export function filterHistorySessions<T extends SearchableHistorySession>(
  sessions: readonly T[],
  query: string,
): T[];
export function filterHistorySessions<T extends SearchableHistorySession>(
  sessionsOrParams: readonly T[] | FilterHistorySessionsParams<T>,
  queryArg?: string,
): T[] {
  const sessions: readonly T[] = Array.isArray(sessionsOrParams)
    ? sessionsOrParams
    : (sessionsOrParams as FilterHistorySessionsParams<T>).sessions;
  const selectedDates = Array.isArray(sessionsOrParams)
    ? null
    : normalizeSelectedDates(
        (sessionsOrParams as FilterHistorySessionsParams<T>).selectedDates,
      );
  const rawQuery = Array.isArray(sessionsOrParams)
    ? (queryArg ?? '')
    : ((sessionsOrParams as FilterHistorySessionsParams<T>).query ?? '');

  const dateScopedSessions =
    selectedDates === null
      ? sessions
      : sessions.filter(
          (session) =>
            typeof session.localDateKey === 'string' &&
            selectedDates.has(session.localDateKey.trim()),
        );

  const normalizedQuery = normalizeSearchToken(rawQuery);
  if (normalizedQuery.length === 0) {
    return [...dateScopedSessions];
  }

  return dateScopedSessions.filter((session) => {
    if (normalizeSearchToken(session.title).includes(normalizedQuery)) {
      return true;
    }
    if (
      session.routineName &&
      normalizeSearchToken(session.routineName).includes(normalizedQuery)
    ) {
      return true;
    }
    const exercisePool =
      session.exerciseNames && session.exerciseNames.length > 0
        ? session.exerciseNames
        : session.exercisePreviewNames;
    return exercisePool.some((name) =>
      normalizeSearchToken(name).includes(normalizedQuery),
    );
  });
}
