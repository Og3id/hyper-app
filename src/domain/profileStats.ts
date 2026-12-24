import {
  CANONICAL_MUSCLE_KEYS,
  normalizeMuscleKey,
  type MuscleKey,
} from '@/types/domain';

import { getLocalWeekBounds, toLocalDateKey } from './history';
import type { ExercisePrTrendPoint, ExercisePrTrendSeries } from './prTrends';
import { kgToLb, roundClean, type WeightUnit } from './units';
import {
  calculateSessionMetrics,
  type DomainDumbbellWeightMode,
  type DomainTrackingMode,
  type VolumeSetInput,
} from './volume';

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

// ---------------------------------------------------------------------------
// R14B — Analisi Profilo: Volume per Muscolo (Periodo + MEV/MAV + Drill-down),
// Trend PR (Range Temporali + Ricerca Esercizi) & Bacheca PR
// ---------------------------------------------------------------------------

export type MuscleVolumePeriod = 'week' | '7d' | '30d';

export type MuscleVolumeZone =
  | 'zero'
  | 'below_mev'
  | 'productive'
  | 'above_mav';

export interface MuscleVolumeTarget {
  readonly mev: number;
  readonly mav: number;
}

export const DEFAULT_MUSCLE_VOLUME_TARGET: MuscleVolumeTarget = {
  mev: 6,
  mav: 16,
};

/**
 * Evidence-based weekly hypertrophy working-set ranges (MEV–MAV) per canonical muscle group.
 */
export const MUSCLE_VOLUME_TARGETS: Readonly<
  Record<MuscleKey, MuscleVolumeTarget>
> = {
  chest: { mev: 8, mav: 18 },
  shoulders: { mev: 8, mav: 18 },
  triceps: { mev: 6, mav: 16 },
  back_lats: { mev: 8, mav: 18 },
  back_upper: { mev: 8, mav: 18 },
  lower_back: { mev: 4, mav: 12 },
  biceps: { mev: 6, mav: 16 },
  forearms: { mev: 4, mav: 12 },
  quads: { mev: 8, mav: 18 },
  hamstrings: { mev: 6, mav: 16 },
  glutes: { mev: 6, mav: 16 },
  calves: { mev: 6, mav: 16 },
  adductors: { mev: 4, mav: 12 },
  abductors: { mev: 4, mav: 12 },
  abs: { mev: 6, mav: 16 },
  neck: { mev: 4, mav: 10 },
  full_body: { mev: 6, mav: 16 },
};

/**
 * Anatomical muscle groups tracked for zero-set visibility in the Volume per Muscle card
 * (excludes `full_body`, which is still rendered when it has active working sets).
 */
export const TRACKED_VOLUME_MUSCLE_KEYS: readonly MuscleKey[] =
  CANONICAL_MUSCLE_KEYS.filter((key) => key !== 'full_body');

export interface MuscleVolumeSessionExerciseInput {
  readonly sessionId: string;
  readonly startedAtMs: number;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly trackingMode: DomainTrackingMode;
  readonly dumbbellWeightMode?: DomainDumbbellWeightMode;
  readonly sets: readonly VolumeSetInput[];
}

export interface MuscleVolumeExerciseBreakdown {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly workingSets: number;
  readonly weeklyAverageSets: number;
  readonly totalVolumeKg: number;
  readonly sessionsCount: number;
}

export interface MuscleVolumeAnalysisItem {
  readonly muscleKey: string;
  readonly label: string;
  readonly workingSets: number;
  readonly weeklyEquivalentSets: number;
  readonly totalVolumeKg: number;
  readonly target: MuscleVolumeTarget;
  readonly zone: MuscleVolumeZone;
  readonly exercises: readonly MuscleVolumeExerciseBreakdown[];
}

export interface ZeroVolumeMuscleItem {
  readonly muscleKey: string;
  readonly label: string;
  readonly target: MuscleVolumeTarget;
}

export interface MuscleVolumeAnalysisResult {
  readonly period: MuscleVolumePeriod;
  readonly isWeeklyAverage: boolean;
  readonly totalWorkingSets: number;
  readonly weeklyAverageTotalSets: number;
  readonly activeMuscles: readonly MuscleVolumeAnalysisItem[];
  readonly zeroMuscles: readonly ZeroVolumeMuscleItem[];
}

export function getMuscleVolumeTarget(muscleKey: string): MuscleVolumeTarget {
  const normalized = normalizeMuscleKey(muscleKey);
  return MUSCLE_VOLUME_TARGETS[normalized] ?? DEFAULT_MUSCLE_VOLUME_TARGET;
}

export function classifyMuscleVolumeZone(
  weeklyEquivalentSets: number,
  target: MuscleVolumeTarget,
): MuscleVolumeZone {
  if (!Number.isFinite(weeklyEquivalentSets) || weeklyEquivalentSets <= 0) {
    return 'zero';
  }
  if (weeklyEquivalentSets < target.mev) {
    return 'below_mev';
  }
  if (weeklyEquivalentSets <= target.mav) {
    return 'productive';
  }
  return 'above_mav';
}

export function getMuscleVolumePeriodBounds(
  period: MuscleVolumePeriod,
  nowMs = Date.now(),
): {
  readonly startMs: number;
  readonly endExclusiveMs: number | null;
  readonly weeksDivisor: number;
} {
  if (period === 'week') {
    const { startMs, endExclusiveMs } = getLocalWeekBounds(nowMs);
    return { startMs, endExclusiveMs, weeksDivisor: 1 };
  }
  if (period === '7d') {
    return {
      startMs: nowMs - 7 * MS_PER_DAY,
      endExclusiveMs: null,
      weeksDivisor: 1,
    };
  }
  return {
    startMs: nowMs - 30 * MS_PER_DAY,
    endExclusiveMs: null,
    weeksDivisor: 30 / 7,
  };
}

/**
 * Pure aggregation for the enhanced `Volume per Muscolo` card:
 * - Supports `week` (Mon–Sun), `7d` (rolling 7 days), and `30d` (rolling 30 days normalized to `media/sett.`).
 * - Delegates all working-set & volume rules exclusively to `calculateSessionMetrics`.
 * - Classifies each muscle against MEV/MAV targets, builds per-muscle exercise drill-down,
 *   and lists tracked muscles with `0` sets in the selected period.
 */
export function computeMuscleVolumeAnalysis(params: {
  readonly entries: readonly MuscleVolumeSessionExerciseInput[];
  readonly period: MuscleVolumePeriod;
  readonly resolveMuscleLabel: (muscleKey: string) => string;
  readonly nowMs?: number;
  readonly userBodyWeightKg?: number | null;
  readonly trackedMuscleKeys?: readonly string[];
}): MuscleVolumeAnalysisResult {
  const {
    entries,
    period,
    resolveMuscleLabel,
    nowMs = Date.now(),
    userBodyWeightKg,
    trackedMuscleKeys = TRACKED_VOLUME_MUSCLE_KEYS,
  } = params;

  const { startMs, endExclusiveMs, weeksDivisor } = getMuscleVolumePeriodBounds(
    period,
    nowMs,
  );
  const isWeeklyAverage = period === '30d';

  const muscleMap = new Map<
    string,
    {
      workingSets: number;
      totalVolumeKg: number;
      exercises: Map<
        string,
        {
          exerciseId: string;
          exerciseName: string;
          workingSets: number;
          totalVolumeKg: number;
          sessionIds: Set<string>;
        }
      >;
    }
  >();

  let totalWorkingSetsRaw = 0;

  for (const entry of entries) {
    if (!Number.isFinite(entry.startedAtMs)) {
      continue;
    }
    if (entry.startedAtMs < startMs) {
      continue;
    }
    if (endExclusiveMs !== null && entry.startedAtMs >= endExclusiveMs) {
      continue;
    }

    const muscleKey = normalizeMuscleKey(entry.primaryMuscle);
    const metrics = calculateSessionMetrics(
      [
        {
          exercise: {
            trackingMode: entry.trackingMode,
            dumbbellWeightMode: entry.dumbbellWeightMode,
            primaryMuscle: muscleKey,
          },
          sets: entry.sets,
        },
      ],
      userBodyWeightKg,
    );

    const entryWorkingSets = metrics.weeklySetsByMuscle[muscleKey] ?? 0;
    if (!Number.isFinite(entryWorkingSets) || entryWorkingSets <= 0) {
      continue;
    }

    totalWorkingSetsRaw += entryWorkingSets;

    let muscleBucket = muscleMap.get(muscleKey);
    if (!muscleBucket) {
      muscleBucket = {
        workingSets: 0,
        totalVolumeKg: 0,
        exercises: new Map(),
      };
      muscleMap.set(muscleKey, muscleBucket);
    }

    muscleBucket.workingSets += entryWorkingSets;
    muscleBucket.totalVolumeKg += metrics.totalVolumeKg;

    let exBucket = muscleBucket.exercises.get(entry.exerciseId);
    if (!exBucket) {
      exBucket = {
        exerciseId: entry.exerciseId,
        exerciseName: entry.exerciseName,
        workingSets: 0,
        totalVolumeKg: 0,
        sessionIds: new Set<string>(),
      };
      muscleBucket.exercises.set(entry.exerciseId, exBucket);
    }

    exBucket.workingSets += entryWorkingSets;
    exBucket.totalVolumeKg += metrics.totalVolumeKg;
    exBucket.sessionIds.add(entry.sessionId);
  }

  const activeMuscles: MuscleVolumeAnalysisItem[] = Array.from(
    muscleMap.entries(),
  )
    .map(([muscleKey, bucket]) => {
      const workingSets = roundClean(bucket.workingSets, 1);
      const weeklyEquivalentSets = isWeeklyAverage
        ? roundClean(bucket.workingSets / weeksDivisor, 1)
        : workingSets;
      const target = getMuscleVolumeTarget(muscleKey);
      const zone = classifyMuscleVolumeZone(weeklyEquivalentSets, target);

      const exercises: MuscleVolumeExerciseBreakdown[] = Array.from(
        bucket.exercises.values(),
      )
        .map((ex) => ({
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          workingSets: roundClean(ex.workingSets, 1),
          weeklyAverageSets: isWeeklyAverage
            ? roundClean(ex.workingSets / weeksDivisor, 1)
            : roundClean(ex.workingSets, 1),
          totalVolumeKg: roundClean(ex.totalVolumeKg, 2),
          sessionsCount: ex.sessionIds.size,
        }))
        .sort((a, b) => {
          if (b.workingSets !== a.workingSets) {
            return b.workingSets - a.workingSets;
          }
          if (b.totalVolumeKg !== a.totalVolumeKg) {
            return b.totalVolumeKg - a.totalVolumeKg;
          }
          return a.exerciseName.localeCompare(b.exerciseName, 'it');
        });

      return {
        muscleKey,
        label: resolveMuscleLabel(muscleKey),
        workingSets,
        weeklyEquivalentSets,
        totalVolumeKg: roundClean(bucket.totalVolumeKg, 2),
        target,
        zone,
        exercises,
      };
    })
    .sort((a, b) => {
      if (b.workingSets !== a.workingSets) {
        return b.workingSets - a.workingSets;
      }
      return a.label.localeCompare(b.label, 'it');
    });

  const activeKeySet = new Set(activeMuscles.map((item) => item.muscleKey));
  const seenZeroKeys = new Set<string>();
  const zeroMuscles: ZeroVolumeMuscleItem[] = [];

  for (const rawKey of trackedMuscleKeys) {
    const muscleKey = normalizeMuscleKey(rawKey);
    if (activeKeySet.has(muscleKey) || seenZeroKeys.has(muscleKey)) {
      continue;
    }
    seenZeroKeys.add(muscleKey);
    zeroMuscles.push({
      muscleKey,
      label: resolveMuscleLabel(muscleKey),
      target: getMuscleVolumeTarget(muscleKey),
    });
  }

  zeroMuscles.sort((a, b) => a.label.localeCompare(b.label, 'it'));

  const totalWorkingSets = roundClean(totalWorkingSetsRaw, 1);
  const weeklyAverageTotalSets = isWeeklyAverage
    ? roundClean(totalWorkingSetsRaw / weeksDivisor, 1)
    : totalWorkingSets;

  return {
    period,
    isWeeklyAverage,
    totalWorkingSets,
    weeklyAverageTotalSets,
    activeMuscles,
    zeroMuscles,
  };
}

/**
 * Extracts the sorted drill-down exercise breakdown for a given muscle group
 * from a computed `MuscleVolumeAnalysisResult`.
 */
export function getMuscleExerciseBreakdown(
  analysis: MuscleVolumeAnalysisResult,
  muscleKey: string,
): readonly MuscleVolumeExerciseBreakdown[] {
  const normalized = normalizeMuscleKey(muscleKey);
  const found = analysis.activeMuscles.find(
    (item) => item.muscleKey === normalized,
  );
  return found ? found.exercises : [];
}

// ---------------------------------------------------------------------------
// PR Trend Range Filtering & Searchable Exercise Picker
// ---------------------------------------------------------------------------

export type PrTrendRange = '1m' | '3m' | '6m' | '1y' | 'all';

export interface FilteredPrTrendSeries extends ExercisePrTrendSeries {
  readonly range: PrTrendRange;
  readonly totalAvailablePoints: number;
}

const PR_TREND_RANGE_DAYS: Readonly<Record<Exclude<PrTrendRange, 'all'>, number>> = {
  '1m': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
};

/**
 * Filters an exercise PR trend series by time window (`1m` | `3m` | `6m` | `1y` | `all`)
 * and recomputes KPI summaries (latest, best, delta) strictly over the filtered window.
 */
export function filterPrTrendSeriesByRange(
  series: ExercisePrTrendSeries,
  range: PrTrendRange,
  nowMs = Date.now(),
): FilteredPrTrendSeries {
  const cutoffMs =
    range === 'all'
      ? Number.NEGATIVE_INFINITY
      : nowMs - PR_TREND_RANGE_DAYS[range] * MS_PER_DAY;

  const filteredPoints: ExercisePrTrendPoint[] = series.points.filter(
    (pt) => Number.isFinite(pt.dateMs) && pt.dateMs >= cutoffMs,
  );

  let firstMaxWeight: number | null = null;
  let latestMaxWeight: number | null = null;
  let bestMaxWeight: number | null = null;
  let maxWeightCount = 0;

  let firstE1rm: number | null = null;
  let latestE1rm: number | null = null;
  let bestE1rm: number | null = null;
  let e1rmCount = 0;

  for (const point of filteredPoints) {
    if (
      point.maxWeightKg !== null &&
      Number.isFinite(point.maxWeightKg) &&
      point.maxWeightKg > 0
    ) {
      if (firstMaxWeight === null) {
        firstMaxWeight = point.maxWeightKg;
      }
      latestMaxWeight = point.maxWeightKg;
      if (bestMaxWeight === null || point.maxWeightKg > bestMaxWeight) {
        bestMaxWeight = point.maxWeightKg;
      }
      maxWeightCount += 1;
    }

    if (
      point.estimated1rmKg !== null &&
      Number.isFinite(point.estimated1rmKg) &&
      point.estimated1rmKg > 0
    ) {
      if (firstE1rm === null) {
        firstE1rm = point.estimated1rmKg;
      }
      latestE1rm = point.estimated1rmKg;
      if (bestE1rm === null || point.estimated1rmKg > bestE1rm) {
        bestE1rm = point.estimated1rmKg;
      }
      e1rmCount += 1;
    }
  }

  return {
    range,
    totalAvailablePoints: series.points.length,
    points: filteredPoints,
    latestMaxWeightKg: latestMaxWeight,
    maxWeightDeltaKg:
      maxWeightCount >= 2 &&
      firstMaxWeight !== null &&
      latestMaxWeight !== null
        ? roundClean(latestMaxWeight - firstMaxWeight, 2)
        : null,
    bestMaxWeightKg: bestMaxWeight,
    latestEstimated1rmKg: latestE1rm,
    estimated1rmDeltaKg:
      e1rmCount >= 2 && firstE1rm !== null && latestE1rm !== null
        ? roundClean(latestE1rm - firstE1rm, 2)
        : null,
    bestEstimated1rmKg: bestE1rm,
  };
}

/**
 * Picks `'6m'` as the default PR trend window when at least 2 data points exist in the last 6 months,
 * falling back to `'all'` when the exercise has sparse history.
 */
export function resolveDefaultPrTrendRange(
  series: ExercisePrTrendSeries,
  nowMs = Date.now(),
): PrTrendRange {
  const sixMonthSeries = filterPrTrendSeriesByRange(series, '6m', nowMs);
  return sixMonthSeries.points.length >= 2 ? '6m' : 'all';
}

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export interface SearchablePrExerciseItem {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly sessionsCount: number;
  readonly lastPerformedAtMs: number;
  readonly isFavorite?: boolean;
  readonly prCount?: number;
}

/**
 * Filters performed exercises by live search query (exercise name or localized muscle label,
 * case- and accent-insensitive) and sorts favorites first, then most trained, then most recent.
 */
export function searchAndSortPrExercises<T extends SearchablePrExerciseItem>(
  exercises: readonly T[],
  query: string,
  resolveMuscleLabel: (muscleKey: string) => string,
): T[] {
  const normalizedQuery = normalizeSearchText(query);

  const filtered =
    normalizedQuery.length === 0
      ? [...exercises]
      : exercises.filter((item) => {
          if (normalizeSearchText(item.exerciseName).includes(normalizedQuery)) {
            return true;
          }
          const muscleLabel = resolveMuscleLabel(item.primaryMuscle);
          return normalizeSearchText(muscleLabel).includes(normalizedQuery);
        });

  return filtered.sort((a, b) => {
    const aFav = a.isFavorite ? 1 : 0;
    const bFav = b.isFavorite ? 1 : 0;
    if (bFav !== aFav) {
      return bFav - aFav;
    }
    if (b.sessionsCount !== a.sessionsCount) {
      return b.sessionsCount - a.sessionsCount;
    }
    if (b.lastPerformedAtMs !== a.lastPerformedAtMs) {
      return b.lastPerformedAtMs - a.lastPerformedAtMs;
    }
    return a.exerciseName.localeCompare(b.exerciseName, 'it');
  });
}

// ---------------------------------------------------------------------------
// Bacheca PR (Preferiti prioritari + Fallback Top Esercizi)
// ---------------------------------------------------------------------------

export interface PrBoardCandidate {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly isFavorite: boolean;
  readonly sessionsCount: number;
  readonly prCount: number;
  readonly bestEstimated1rmKg: number | null;
  readonly bestWeightKg: number | null;
  readonly achievedAtMs: number;
  readonly weightUnitOverride: WeightUnit | null;
}

export interface PrBoardEntry {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly primaryMuscle: string;
  readonly isFavorite: boolean;
  readonly sessionsCount: number;
  readonly prCount: number;
  readonly primaryKind: 'e1rm' | 'weight';
  readonly primaryValueKg: number;
  readonly secondaryWeightKg: number | null;
  readonly achievedAtMs: number;
  readonly weightUnitOverride: WeightUnit | null;
}

export type PrBoardMode = 'favorites' | 'mixed' | 'fallback';

export interface PrBoardSelection {
  readonly mode: PrBoardMode;
  readonly entries: readonly PrBoardEntry[];
}

function comparePrBoardEntries(a: PrBoardEntry, b: PrBoardEntry): number {
  if (b.prCount !== a.prCount) {
    return b.prCount - a.prCount;
  }
  if (b.sessionsCount !== a.sessionsCount) {
    return b.sessionsCount - a.sessionsCount;
  }
  if (b.achievedAtMs !== a.achievedAtMs) {
    return b.achievedAtMs - a.achievedAtMs;
  }
  return a.exerciseName.localeCompare(b.exerciseName, 'it');
}

/**
 * Selects the compact PR Board list:
 * - Pins favorite exercises with PRs at the top (sorted by PR count / frequency / latest PR).
 * - Fills any remaining slots up to `limit` with the other top exercises with PRs, without duplicates.
 * - Reports `mode` across the 3 states:
 *   - `'favorites'`: only favorite exercises are shown (all shown rows are favorites).
 *   - `'mixed'`: favorites are pinned at the top and remaining slots are filled with other top PRs.
 *   - `'fallback'`: no favorite exercises with PRs exist, showing top PR exercises by frequency / latest PR.
 */
export function selectPrBoardEntries(
  candidates: readonly PrBoardCandidate[],
  limit = 6,
): PrBoardSelection {
  const safeLimit =
    Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;

  if (safeLimit === 0 || candidates.length === 0) {
    return { mode: 'fallback', entries: [] };
  }

  const validEntries: PrBoardEntry[] = [];
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.achievedAtMs)) {
      continue;
    }

    const validE1rm =
      candidate.bestEstimated1rmKg !== null &&
      Number.isFinite(candidate.bestEstimated1rmKg) &&
      candidate.bestEstimated1rmKg > 0
        ? roundClean(candidate.bestEstimated1rmKg, 2)
        : null;
    const validWeight =
      candidate.bestWeightKg !== null &&
      Number.isFinite(candidate.bestWeightKg) &&
      candidate.bestWeightKg > 0
        ? roundClean(candidate.bestWeightKg, 2)
        : null;

    if (validE1rm === null && validWeight === null) {
      continue;
    }

    const primaryKind: 'e1rm' | 'weight' =
      validE1rm !== null ? 'e1rm' : 'weight';
    const primaryValueKg = validE1rm ?? (validWeight as number);

    validEntries.push({
      exerciseId: candidate.exerciseId,
      exerciseName: candidate.exerciseName,
      primaryMuscle: candidate.primaryMuscle,
      isFavorite: candidate.isFavorite,
      sessionsCount: Math.max(0, Math.round(candidate.sessionsCount)),
      prCount: Math.max(0, Math.round(candidate.prCount)),
      primaryKind,
      primaryValueKg,
      secondaryWeightKg: primaryKind === 'e1rm' ? validWeight : null,
      achievedAtMs: candidate.achievedAtMs,
      weightUnitOverride: candidate.weightUnitOverride,
    });
  }

  if (validEntries.length === 0) {
    return { mode: 'fallback', entries: [] };
  }

  const sortedFavorites = validEntries
    .filter((entry) => entry.isFavorite)
    .sort(comparePrBoardEntries);
  const sortedOthers = validEntries
    .filter((entry) => !entry.isFavorite)
    .sort(comparePrBoardEntries);

  const seenExerciseIds = new Set<string>();
  const selectedEntries: PrBoardEntry[] = [];
  let favoritesCount = 0;
  let othersCount = 0;

  for (const entry of sortedFavorites) {
    if (selectedEntries.length >= safeLimit) {
      break;
    }
    if (seenExerciseIds.has(entry.exerciseId)) {
      continue;
    }
    seenExerciseIds.add(entry.exerciseId);
    selectedEntries.push(entry);
    favoritesCount += 1;
  }

  for (const entry of sortedOthers) {
    if (selectedEntries.length >= safeLimit) {
      break;
    }
    if (seenExerciseIds.has(entry.exerciseId)) {
      continue;
    }
    seenExerciseIds.add(entry.exerciseId);
    selectedEntries.push(entry);
    othersCount += 1;
  }

  const mode: PrBoardMode =
    favoritesCount === 0
      ? 'fallback'
      : othersCount > 0
        ? 'mixed'
        : 'favorites';

  return {
    mode,
    entries: selectedEntries,
  };
}
