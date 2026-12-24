import { getLocalWeekBounds, toLocalDateKey } from './history';
import { kgToLb, roundClean, type WeightUnit } from './units';

export interface LifetimeProfileStats {
  readonly completedSessionsCount: number;
  readonly totalVolumeKg: number;
  readonly totalPrCount: number;
  readonly weeklyStreakWeeks: number;
}

export const EMPTY_LIFETIME_PROFILE_STATS: LifetimeProfileStats = {
  completedSessionsCount: 0,
  totalVolumeKg: 0,
  totalPrCount: 0,
  weeklyStreakWeeks: 0,
};

export type ProfileSummaryPeriod = '30d' | '1y' | 'all';

export type RecentPrKind = 'e1rm' | 'weight' | 'set_volume';

export interface ProfileSessionSnapshot {
  readonly id: string;
  readonly startedAtMs: number;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly prCount: number;
}

export interface RecentPrItem {
  readonly setId: string;
  readonly sessionId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly achievedAtMs: number;
  readonly prKind: RecentPrKind;
  readonly valueKg: number;
  readonly weightUnitOverride: WeightUnit | null;
}

export interface WeekDayStatus {
  readonly dateKey: string;
  readonly label: 'L' | 'M' | 'G' | 'V' | 'S' | 'D';
  readonly dayIndex: number;
  readonly sessionsCount: number;
  readonly hasWorkout: boolean;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export interface CurrentWeekOverview {
  readonly completedSessionsCount: number;
  readonly weeklyGoal: number;
  readonly goalReached: boolean;
  readonly streakWeeks: number;
  readonly workingSetsCount: number;
  readonly totalVolumeKg: number;
  readonly days: readonly WeekDayStatus[];
  readonly weekStartDateKey: string;
  readonly weekEndDateKey: string;
}

export interface ProfilePeriodStats {
  readonly period: ProfileSummaryPeriod;
  readonly completedSessionsCount: number;
  readonly totalVolumeKg: number;
  readonly totalPrCount: number;
  readonly averageDurationSec: number | null;
}

const WEEKDAY_LABELS_MON_SUN: readonly ('L' | 'M' | 'G' | 'V' | 'S' | 'D')[] = [
  'L',
  'M',
  'M',
  'G',
  'V',
  'S',
  'D',
] as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function formatItalianInteger(value: number): string {
  const safe = Math.max(0, Math.round(value));
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function formatItalianDecimal(value: number, maxDecimals: number, fixedDecimals = false): string {
  const rounded = roundClean(Math.max(0, value), maxDecimals);
  const raw = fixedDecimals ? rounded.toFixed(maxDecimals) : String(rounded);
  const [intPart, decPart] = raw.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (decPart !== undefined) {
    return `${formattedInt},${decPart}`;
  }
  return formattedInt;
}

/**
 * Formats lifted volume compactly with Italian thousands separator (`.`) and decimal comma (`,`),
 * automatically converting values >= 10.000 kg to tonnes (`t`) and >= 10.000 lb to `k lb`
 * so KPI values never overflow 2x2 cards.
 */
export function formatVolumeCompact(
  volumeKg: number,
  unit: WeightUnit = 'kg',
): string {
  const safeKg = Number.isFinite(volumeKg) && volumeKg > 0 ? volumeKg : 0;

  if (unit === 'lb') {
    const exactLb = kgToLb(safeKg, 2);
    const roundedLb = Math.round(exactLb);
    if (roundedLb >= 10_000) {
      const kLb = roundClean(exactLb / 1000, 1);
      return `${formatItalianDecimal(kLb, 1, true)} k lb`;
    }
    return `${formatItalianInteger(roundedLb)} lb`;
  }

  const roundedKg = Math.round(safeKg);
  if (roundedKg >= 10_000) {
    const tonnes = roundClean(safeKg / 1000, 1);
    return `${formatItalianDecimal(tonnes, 1, true)} t`;
  }
  return `${formatItalianInteger(roundedKg)} kg`;
}

/**
 * Formats a recent PR value compactly (e.g. `102,5 kg · 1RM` or `90 kg · Carico Max`).
 */
export function formatPrValueLabel(
  valueKg: number,
  prKind: RecentPrKind,
  unit: WeightUnit = 'kg',
): string {
  const safeKg = Number.isFinite(valueKg) && valueKg > 0 ? valueKg : 0;
  const converted = unit === 'lb' ? kgToLb(safeKg, 1) : roundClean(safeKg, 1);
  const weightStr = `${formatItalianDecimal(converted, 1, false)} ${unit}`;
  const kindLabel =
    prKind === 'e1rm'
      ? '1RM'
      : prKind === 'weight'
        ? 'Carico Max'
        : 'Volume';
  return `${weightStr} · ${kindLabel}`;
}

/**
 * Formats a local week start timestamp (Monday 00:00:00 local time) into a stable
 * calendar key 'YYYY-MM-DD' independent of DST hour shifts.
 */
function toLocalWeekKey(timestampMs: number): string {
  const { startMs } = getLocalWeekBounds(timestampMs);
  return toLocalDateKey(startMs);
}

function getPreviousWeekTimestampMs(weekStartMs: number): number {
  const monday = new Date(weekStartMs);
  const prevMonday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() - 7,
    12,
    0,
    0,
    0,
  );
  return prevMonday.getTime();
}

function normalizeWeeklyGoal(goal: number): number {
  if (!Number.isFinite(goal)) {
    return 1;
  }
  return Math.max(1, Math.min(7, Math.round(goal)));
}

/**
 * Computes consecutive local calendar weeks (Monday–Sunday) meeting the target
 * `weeklyGoal` (default `1` completed session per week for backward compatibility).
 *
 * Semantics:
 * - If the current local week has >= `weeklyGoal` completed sessions, counts backwards from the current week.
 * - If the current local week has not reached `weeklyGoal` yet, preserves an active streak from
 *   the previous week (counts backwards starting from last week).
 * - If neither current week nor previous week meets `weeklyGoal`, returns 0.
 * - Ignores future timestamps (beyond end of current local week) and invalid timestamps.
 */
export function calculateWeeklyStreak(
  completedSessionTimestampsMs: readonly number[],
  nowMs = Date.now(),
  weeklyGoal = 1,
): number {
  if (completedSessionTimestampsMs.length === 0 || !Number.isFinite(nowMs)) {
    return 0;
  }

  const targetGoal = normalizeWeeklyGoal(weeklyGoal);
  const currentWeekBounds = getLocalWeekBounds(nowMs);
  const countsByWeekKey = new Map<string, number>();

  for (const ts of completedSessionTimestampsMs) {
    if (!Number.isFinite(ts) || ts >= currentWeekBounds.endExclusiveMs) {
      continue;
    }
    const key = toLocalWeekKey(ts);
    countsByWeekKey.set(key, (countsByWeekKey.get(key) ?? 0) + 1);
  }

  if (countsByWeekKey.size === 0) {
    return 0;
  }

  const meetsGoal = (weekKey: string): boolean =>
    (countsByWeekKey.get(weekKey) ?? 0) >= targetGoal;

  let cursorWeekStartMs = currentWeekBounds.startMs;
  let cursorKey = toLocalWeekKey(cursorWeekStartMs);

  if (!meetsGoal(cursorKey)) {
    cursorWeekStartMs = getLocalWeekBounds(
      getPreviousWeekTimestampMs(cursorWeekStartMs),
    ).startMs;
    cursorKey = toLocalWeekKey(cursorWeekStartMs);
    if (!meetsGoal(cursorKey)) {
      return 0;
    }
  }

  let streak = 0;
  while (meetsGoal(cursorKey)) {
    streak += 1;
    cursorWeekStartMs = getLocalWeekBounds(
      getPreviousWeekTimestampMs(cursorWeekStartMs),
    ).startMs;
    cursorKey = toLocalWeekKey(cursorWeekStartMs);
  }

  return streak;
}

/**
 * Computes the current local week (Monday–Sunday) progress card model:
 * session count vs weekly goal, 7 day statuses (L..D), weekly working sets & volume,
 * and streak calculated against `weeklyGoal`.
 */
export function computeCurrentWeekOverview(
  sessions: readonly ProfileSessionSnapshot[],
  weeklyGoal: number,
  nowMs = Date.now(),
): CurrentWeekOverview {
  const safeGoal = normalizeWeeklyGoal(weeklyGoal);
  const { startMs, endExclusiveMs } = getLocalWeekBounds(nowMs);
  const todayKey = toLocalDateKey(nowMs);

  const sessionsByDayKey = new Map<string, number>();
  let completedSessionsCount = 0;
  let workingSetsCount = 0;
  let totalVolumeKg = 0;

  for (const session of sessions) {
    if (!Number.isFinite(session.startedAtMs)) {
      continue;
    }
    if (
      session.startedAtMs >= startMs &&
      session.startedAtMs < endExclusiveMs
    ) {
      completedSessionsCount += 1;
      workingSetsCount += Number.isFinite(session.workingSetsCount)
        ? Math.max(0, session.workingSetsCount)
        : 0;
      totalVolumeKg += Number.isFinite(session.totalVolumeKg)
        ? Math.max(0, session.totalVolumeKg)
        : 0;
      const dayKey = toLocalDateKey(session.startedAtMs);
      sessionsByDayKey.set(dayKey, (sessionsByDayKey.get(dayKey) ?? 0) + 1);
    }
  }

  const monday = new Date(startMs);
  const days: WeekDayStatus[] = WEEKDAY_LABELS_MON_SUN.map((label, dayIndex) => {
    const dayDate = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + dayIndex,
      0,
      0,
      0,
      0,
    );
    const dateKey = toLocalDateKey(dayDate.getTime());
    const count = sessionsByDayKey.get(dateKey) ?? 0;
    return {
      dateKey,
      label,
      dayIndex,
      sessionsCount: count,
      hasWorkout: count > 0,
      isToday: dateKey === todayKey,
      isFuture: dateKey > todayKey,
    };
  });

  const streakWeeks = calculateWeeklyStreak(
    sessions.map((s) => s.startedAtMs),
    nowMs,
    safeGoal,
  );

  return {
    completedSessionsCount,
    weeklyGoal: safeGoal,
    goalReached: completedSessionsCount >= safeGoal,
    streakWeeks,
    workingSetsCount: roundClean(workingSetsCount, 1),
    totalVolumeKg: roundClean(totalVolumeKg, 2),
    days,
    weekStartDateKey: days[0].dateKey,
    weekEndDateKey: days[6].dateKey,
  };
}

/**
 * Computes profile summary KPIs for the selected period (`30d` | `1y` | `all`).
 */
export function computeProfilePeriodStats(
  sessions: readonly ProfileSessionSnapshot[],
  period: ProfileSummaryPeriod,
  nowMs = Date.now(),
): ProfilePeriodStats {
  const cutoffMs =
    period === '30d'
      ? nowMs - 30 * MS_PER_DAY
      : period === '1y'
        ? nowMs - 365 * MS_PER_DAY
        : Number.NEGATIVE_INFINITY;

  let completedSessionsCount = 0;
  let totalVolumeKg = 0;
  let totalPrCount = 0;
  let totalDurationSec = 0;

  for (const session of sessions) {
    if (!Number.isFinite(session.startedAtMs)) {
      continue;
    }
    if (session.startedAtMs < cutoffMs) {
      continue;
    }
    completedSessionsCount += 1;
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
    period,
    completedSessionsCount,
    totalVolumeKg: roundClean(totalVolumeKg, 2),
    totalPrCount,
    averageDurationSec:
      completedSessionsCount > 0
        ? Math.round(totalDurationSec / completedSessionsCount)
        : null,
  };
}

/**
 * Selects the most recent Personal Records for the compact Profile Overview preview
 * (default max 3 rows, sorted newest-first by `achievedAtMs`).
 */
export function selectRecentPersonalRecordsPreview(
  records: readonly RecentPrItem[],
  limit = 3,
): RecentPrItem[] {
  const safeLimit =
    Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  if (safeLimit === 0 || records.length === 0) {
    return [];
  }
  return [...records]
    .filter((item) => Number.isFinite(item.achievedAtMs))
    .sort((a, b) => b.achievedAtMs - a.achievedAtMs)
    .slice(0, safeLimit);
}
