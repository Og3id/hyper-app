import { getLocalWeekBounds } from './history';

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

/**
 * Formats a local week start timestamp (Monday 00:00:00 local time) into a stable
 * calendar key 'YYYY-MM-DD' independent of DST hour shifts.
 */
function toLocalWeekKey(timestampMs: number): string {
  const { startMs } = getLocalWeekBounds(timestampMs);
  const monday = new Date(startMs);
  const year = monday.getFullYear();
  const month = String(monday.getMonth() + 1).padStart(2, '0');
  const day = String(monday.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

/**
 * Computes consecutive local calendar weeks (Monday–Sunday) with at least one
 * completed workout session.
 *
 * Semantics:
 * - If the current local week has >= 1 completed session, counts backwards from the current week.
 * - If the current local week has 0 sessions so far, preserves an active streak from the previous week
 *   (counts backwards starting from last week).
 * - If neither current week nor previous week has a completed session, returns 0.
 * - Ignores future timestamps (beyond end of current local week) and invalid timestamps.
 */
export function calculateWeeklyStreak(
  completedSessionTimestampsMs: readonly number[],
  nowMs = Date.now(),
): number {
  if (completedSessionTimestampsMs.length === 0 || !Number.isFinite(nowMs)) {
    return 0;
  }

  const currentWeekBounds = getLocalWeekBounds(nowMs);
  const activeWeekKeys = new Set<string>();

  for (const ts of completedSessionTimestampsMs) {
    if (!Number.isFinite(ts) || ts >= currentWeekBounds.endExclusiveMs) {
      continue;
    }
    activeWeekKeys.add(toLocalWeekKey(ts));
  }

  if (activeWeekKeys.size === 0) {
    return 0;
  }

  let cursorWeekStartMs = currentWeekBounds.startMs;
  let cursorKey = toLocalWeekKey(cursorWeekStartMs);

  if (!activeWeekKeys.has(cursorKey)) {
    cursorWeekStartMs = getLocalWeekBounds(
      getPreviousWeekTimestampMs(cursorWeekStartMs),
    ).startMs;
    cursorKey = toLocalWeekKey(cursorWeekStartMs);
    if (!activeWeekKeys.has(cursorKey)) {
      return 0;
    }
  }

  let streak = 0;
  while (activeWeekKeys.has(cursorKey)) {
    streak += 1;
    cursorWeekStartMs = getLocalWeekBounds(
      getPreviousWeekTimestampMs(cursorWeekStartMs),
    ).startMs;
    cursorKey = toLocalWeekKey(cursorWeekStartMs);
  }

  return streak;
}
