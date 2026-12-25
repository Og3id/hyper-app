import { describe, expect, it } from 'vitest';

import type { ExercisePrTrendSeries } from '../prTrends';
import {
  calculateWeeklyStreak,
  classifyMuscleVolumeZone,
  computeCurrentWeekOverview,
  computeMuscleVolumeAnalysis,
  computeProfilePeriodStats,
  filterPrTrendSeriesByRange,
  formatPrValueLabel,
  formatVolumeCompact,
  getMuscleExerciseBreakdown,
  getMuscleVolumeTarget,
  resolveDefaultPrTrendRange,
  searchAndSortPrExercises,
  selectPrBoardEntries,
  selectRecentPersonalRecordsPreview,
  type MuscleVolumeSessionExerciseInput,
  type PrBoardCandidate,
  type ProfileSessionSnapshot,
  type RecentPrItem,
  type SearchablePrExerciseItem,
} from '../profileStats';

function localTimestamp(
  year: number,
  month: number,
  day: number,
  hour = 12,
  minute = 0,
): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

describe('calculateWeeklyStreak (local timezone Monday–Sunday)', () => {
  // Reference: Thursday, Dec 17, 2026 (week starts Monday Dec 14, 2026)
  const refThursday = localTimestamp(2026, 12, 17, 15, 0);

  it('returns 0 when there are no completed sessions', () => {
    expect(calculateWeeklyStreak([], refThursday)).toBe(0);
  });

  it('counts multiple sessions in the same week as a 1-week streak', () => {
    const timestamps = [
      localTimestamp(2026, 12, 14, 8, 0), // Monday
      localTimestamp(2026, 12, 16, 19, 30), // Wednesday
      localTimestamp(2026, 12, 17, 11, 0), // Thursday
    ];
    expect(calculateWeeklyStreak(timestamps, refThursday)).toBe(1);
  });

  it('counts consecutive weeks including the current week', () => {
    const timestamps = [
      localTimestamp(2026, 12, 15, 18, 0), // Current week (Dec 14–20)
      localTimestamp(2026, 12, 10, 18, 0), // 1 week ago (Dec 7–13)
      localTimestamp(2026, 12, 1, 18, 0), // 2 weeks ago (Nov 30–Dec 6)
      localTimestamp(2026, 11, 29, 23, 30), // 3 weeks ago (Nov 23–29, Sunday night)
    ];
    expect(calculateWeeklyStreak(timestamps, refThursday)).toBe(4);
  });

  it('preserves an active streak from last week when the current week has no session yet', () => {
    // Reference: Monday morning Dec 14, 2026
    const refMondayMorning = localTimestamp(2026, 12, 14, 7, 30);
    const timestamps = [
      localTimestamp(2026, 12, 13, 22, 0), // Sunday night last week (Dec 7–13)
      localTimestamp(2026, 12, 5, 10, 0), // 2 weeks ago (Nov 30–Dec 6)
    ];
    expect(calculateWeeklyStreak(timestamps, refMondayMorning)).toBe(2);
  });

  it('resets streak to 0 when both current week and previous week have no sessions', () => {
    const timestamps = [
      localTimestamp(2026, 12, 6, 20, 0), // 2 weeks ago (Dec 6 is Sunday of Nov 30–Dec 6)
      localTimestamp(2026, 11, 28, 12, 0), // 3 weeks ago
    ];
    expect(calculateWeeklyStreak(timestamps, refThursday)).toBe(0);
  });

  it('stops counting at the first missing week gap', () => {
    const timestamps = [
      localTimestamp(2026, 12, 16, 18, 0), // Current week
      // Missing Dec 7–13
      localTimestamp(2026, 12, 4, 18, 0), // 2 weeks ago
      localTimestamp(2026, 11, 25, 18, 0), // 3 weeks ago
    ];
    expect(calculateWeeklyStreak(timestamps, refThursday)).toBe(1);
  });

  it('respects exact local Sunday 23:55 vs Monday 00:05 boundaries and year rollover', () => {
    // Reference: Wednesday, Jan 6, 2027 (week Jan 4–10)
    const refJan2027 = localTimestamp(2027, 1, 6, 14, 0);
    const timestamps = [
      localTimestamp(2027, 1, 4, 0, 5), // Monday 00:05 of current week (Jan 4–10)
      localTimestamp(2027, 1, 3, 23, 55), // Sunday 23:55 of previous week (Dec 28–Jan 3)
      localTimestamp(2026, 12, 27, 23, 50), // Sunday 23:50 of week before (Dec 21–27)
    ];
    expect(calculateWeeklyStreak(timestamps, refJan2027)).toBe(3);
  });

  it('ignores non-finite and future timestamps beyond the current local week', () => {
    const timestamps = [
      Number.NaN,
      localTimestamp(2026, 12, 22, 12, 0), // Next week (future)
      localTimestamp(2026, 12, 15, 18, 0), // Current week
    ];
    expect(calculateWeeklyStreak(timestamps, refThursday)).toBe(1);
  });

  it('computes streak against a custom weeklyGoal and preserves previous week streak while current week is in progress', () => {
    const timestamps = [
      // Current week (Dec 14–20): 2 sessions so far (< goal 4)
      localTimestamp(2026, 12, 14, 18, 0),
      localTimestamp(2026, 12, 16, 18, 0),
      // Previous week (Dec 7–13): 4 sessions (>= goal 4)
      localTimestamp(2026, 12, 7, 18, 0),
      localTimestamp(2026, 12, 8, 18, 0),
      localTimestamp(2026, 12, 10, 18, 0),
      localTimestamp(2026, 12, 12, 18, 0),
      // 2 weeks ago (Nov 30–Dec 6): 4 sessions (>= goal 4)
      localTimestamp(2026, 11, 30, 18, 0),
      localTimestamp(2026, 12, 2, 18, 0),
      localTimestamp(2026, 12, 4, 18, 0),
      localTimestamp(2026, 12, 6, 18, 0),
      // 3 weeks ago (Nov 23–29): only 3 sessions (< goal 4) -> breaks streak
      localTimestamp(2026, 11, 23, 18, 0),
      localTimestamp(2026, 11, 25, 18, 0),
      localTimestamp(2026, 11, 27, 18, 0),
    ];

    expect(calculateWeeklyStreak(timestamps, refThursday, 4)).toBe(2);

    // Completing 2 more sessions this week reaches goal 4 -> streak becomes 3
    const withGoalReachedThisWeek = [
      ...timestamps,
      localTimestamp(2026, 12, 17, 10, 0),
      localTimestamp(2026, 12, 17, 14, 0),
    ];
    expect(calculateWeeklyStreak(withGoalReachedThisWeek, refThursday, 4)).toBe(
      3,
    );
  });
});

describe('formatVolumeCompact', () => {
  it('formats kg with Italian thousands separator and switches to tonnes from 10.000 kg', () => {
    expect(formatVolumeCompact(0, 'kg')).toBe('0 kg');
    expect(formatVolumeCompact(-50, 'kg')).toBe('0 kg');
    expect(formatVolumeCompact(Number.NaN, 'kg')).toBe('0 kg');
    expect(formatVolumeCompact(950, 'kg')).toBe('950 kg');
    expect(formatVolumeCompact(9950, 'kg')).toBe('9.950 kg');
    expect(formatVolumeCompact(10000, 'kg')).toBe('10,0 t');
    expect(formatVolumeCompact(32900, 'kg')).toBe('32,9 t');
  });

  it('formats lb with Italian thousands separator and switches to k lb from 10.000 lb', () => {
    expect(formatVolumeCompact(0, 'lb')).toBe('0 lb');
    expect(formatVolumeCompact(1000, 'lb')).toBe('2.205 lb');
    expect(formatVolumeCompact(4536, 'lb')).toBe('10,0 k lb');
    expect(formatVolumeCompact(10000, 'lb')).toBe('22,0 k lb');
  });
});

describe('computeCurrentWeekOverview (Monday–Sunday)', () => {
  // Reference: Thursday Dec 17, 2026 (Mon Dec 14 .. Sun Dec 20)
  const refThursday = localTimestamp(2026, 12, 17, 15, 0);

  it('builds 7 Monday–Sunday day cells, current-week totals, and streak vs weeklyGoal', () => {
    const sessions: ProfileSessionSnapshot[] = [
      // Current week: Monday, Wednesday, Thursday (3 / 4)
      {
        id: 'cur-1',
        startedAtMs: localTimestamp(2026, 12, 14, 18, 0),
        durationSec: 3300,
        totalVolumeKg: 5400,
        workingSetsCount: 16,
        prCount: 1,
      },
      {
        id: 'cur-2',
        startedAtMs: localTimestamp(2026, 12, 16, 18, 0),
        durationSec: 3600,
        totalVolumeKg: 6200,
        workingSetsCount: 18,
        prCount: 2,
      },
      {
        id: 'cur-3',
        startedAtMs: localTimestamp(2026, 12, 17, 9, 30),
        durationSec: 3000,
        totalVolumeKg: 4800,
        workingSetsCount: 14,
        prCount: 0,
      },
      // Previous week: 3 sessions -> meets goal 3, misses goal 4
      {
        id: 'prev-1',
        startedAtMs: localTimestamp(2026, 12, 7, 18, 0),
        durationSec: 3200,
        totalVolumeKg: 5000,
        workingSetsCount: 15,
        prCount: 0,
      },
      {
        id: 'prev-2',
        startedAtMs: localTimestamp(2026, 12, 9, 18, 0),
        durationSec: 3200,
        totalVolumeKg: 5000,
        workingSetsCount: 15,
        prCount: 0,
      },
      {
        id: 'prev-3',
        startedAtMs: localTimestamp(2026, 12, 11, 18, 0),
        durationSec: 3200,
        totalVolumeKg: 5000,
        workingSetsCount: 15,
        prCount: 0,
      },
    ];

    const overviewGoal4 = computeCurrentWeekOverview(sessions, 4, refThursday);
    expect(overviewGoal4.completedSessionsCount).toBe(3);
    expect(overviewGoal4.weeklyGoal).toBe(4);
    expect(overviewGoal4.goalReached).toBe(false);
    expect(overviewGoal4.streakWeeks).toBe(0);
    expect(overviewGoal4.workingSetsCount).toBe(48);
    expect(overviewGoal4.totalVolumeKg).toBe(16400);
    expect(overviewGoal4.weekStartDateKey).toBe('2026-12-14');
    expect(overviewGoal4.weekEndDateKey).toBe('2026-12-20');
    expect(overviewGoal4.days.map((d) => d.label)).toEqual([
      'L',
      'M',
      'M',
      'G',
      'V',
      'S',
      'D',
    ]);
    expect(overviewGoal4.days.map((d) => d.hasWorkout)).toEqual([
      true,
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(overviewGoal4.days.findIndex((d) => d.isToday)).toBe(3); // Thursday
    expect(overviewGoal4.days.slice(4).every((d) => d.isFuture)).toBe(true);

    const overviewGoal3 = computeCurrentWeekOverview(sessions, 3, refThursday);
    expect(overviewGoal3.goalReached).toBe(true);
    expect(overviewGoal3.streakWeeks).toBe(2);
  });
});

describe('computeProfilePeriodStats (30G | 1A | Tutto)', () => {
  const refNow = localTimestamp(2026, 12, 17, 15, 0);
  const sessions: ProfileSessionSnapshot[] = [
    // Within 30d (5 days ago)
    {
      id: 's-recent-1',
      startedAtMs: localTimestamp(2026, 12, 12, 18, 0),
      durationSec: 3000, // 50m
      totalVolumeKg: 8000,
      workingSetsCount: 16,
      prCount: 2,
    },
    // Within 30d (20 days ago)
    {
      id: 's-recent-2',
      startedAtMs: localTimestamp(2026, 11, 27, 18, 0),
      durationSec: 3600, // 60m
      totalVolumeKg: 9500,
      workingSetsCount: 18,
      prCount: 1,
    },
    // Within 1y (120 days ago)
    {
      id: 's-year',
      startedAtMs: localTimestamp(2026, 8, 19, 18, 0),
      durationSec: 4200, // 70m
      totalVolumeKg: 12000,
      workingSetsCount: 20,
      prCount: 3,
    },
    // Older than 1y (400 days ago)
    {
      id: 's-old',
      startedAtMs: localTimestamp(2025, 11, 10, 18, 0),
      durationSec: 2400, // 40m
      totalVolumeKg: 5000,
      workingSetsCount: 12,
      prCount: 1,
    },
  ];

  it('filters sessions cleanly for 30d, 1y, and all', () => {
    const stats30d = computeProfilePeriodStats(sessions, '30d', refNow);
    expect(stats30d).toEqual({
      period: '30d',
      completedSessionsCount: 2,
      totalVolumeKg: 17500,
      totalPrCount: 3,
      averageDurationSec: 3300,
    });

    const stats1y = computeProfilePeriodStats(sessions, '1y', refNow);
    expect(stats1y).toEqual({
      period: '1y',
      completedSessionsCount: 3,
      totalVolumeKg: 29500,
      totalPrCount: 6,
      averageDurationSec: 3600,
    });

    const statsAll = computeProfilePeriodStats(sessions, 'all', refNow);
    expect(statsAll).toEqual({
      period: 'all',
      completedSessionsCount: 4,
      totalVolumeKg: 34500,
      totalPrCount: 7,
      averageDurationSec: 3300,
    });
  });

  it('returns null averageDurationSec when no sessions match the period', () => {
    const emptyStats = computeProfilePeriodStats([], '30d', refNow);
    expect(emptyStats.completedSessionsCount).toBe(0);
    expect(emptyStats.averageDurationSec).toBeNull();
  });
});

describe('selectRecentPersonalRecordsPreview & formatPrValueLabel', () => {
  it('sorts PRs newest-first, caps to 3 items, and handles empty input', () => {
    expect(selectRecentPersonalRecordsPreview([])).toEqual([]);

    const records: RecentPrItem[] = [
      {
        setId: 'p1',
        sessionId: 's1',
        exerciseId: 'e1',
        exerciseName: 'Squat',
        achievedAtMs: localTimestamp(2026, 12, 1),
        prKind: 'e1rm',
        valueKg: 140,
        weightUnitOverride: null,
      },
      {
        setId: 'p4',
        sessionId: 's4',
        exerciseId: 'e4',
        exerciseName: 'Panca Piana',
        achievedAtMs: localTimestamp(2026, 12, 16),
        prKind: 'e1rm',
        valueKg: 102.5,
        weightUnitOverride: null,
      },
      {
        setId: 'p2',
        sessionId: 's2',
        exerciseId: 'e2',
        exerciseName: 'Stacco da Terra',
        achievedAtMs: localTimestamp(2026, 12, 10),
        prKind: 'weight',
        valueKg: 160,
        weightUnitOverride: null,
      },
      {
        setId: 'p3',
        sessionId: 's3',
        exerciseId: 'e3',
        exerciseName: 'Military Press',
        achievedAtMs: localTimestamp(2026, 12, 14),
        prKind: 'weight',
        valueKg: 65,
        weightUnitOverride: null,
      },
    ];

    const preview = selectRecentPersonalRecordsPreview(records, 3);
    expect(preview.map((item) => item.setId)).toEqual(['p4', 'p3', 'p2']);
  });

  it('formats PR labels cleanly in kg and lb', () => {
    expect(formatPrValueLabel(102.5, 'e1rm', 'kg')).toBe('102,5 kg · 1RM');
    expect(formatPrValueLabel(90, 'weight', 'kg')).toBe('90 kg · Carico Max');
    expect(formatPrValueLabel(1200, 'set_volume', 'kg')).toBe(
      '1.200 kg · Volume',
    );
    expect(formatPrValueLabel(100, 'e1rm', 'lb')).toBe('220,5 lb · 1RM');
  });
});

// ---------------------------------------------------------------------------
// R14B — Volume per Muscolo (Periodo + MEV/MAV + 0 Serie + Drill-down)
// ---------------------------------------------------------------------------

describe('classifyMuscleVolumeZone & getMuscleVolumeTarget', () => {
  it('classifies zero, below_mev, productive (inclusive bounds), and above_mav', () => {
    const chestTarget = getMuscleVolumeTarget('chest');
    expect(chestTarget).toEqual({ mev: 8, mav: 18 });
    expect(getMuscleVolumeTarget('petto')).toEqual({ mev: 8, mav: 18 });

    expect(classifyMuscleVolumeZone(0, chestTarget)).toBe('zero');
    expect(classifyMuscleVolumeZone(-2, chestTarget)).toBe('zero');
    expect(classifyMuscleVolumeZone(Number.NaN, chestTarget)).toBe('zero');
    expect(classifyMuscleVolumeZone(7.5, chestTarget)).toBe('below_mev');
    expect(classifyMuscleVolumeZone(8, chestTarget)).toBe('productive');
    expect(classifyMuscleVolumeZone(14, chestTarget)).toBe('productive');
    expect(classifyMuscleVolumeZone(18, chestTarget)).toBe('productive');
    expect(classifyMuscleVolumeZone(18.5, chestTarget)).toBe('above_mav');
  });
});

describe('computeMuscleVolumeAnalysis (week | 30d, MEV/MAV, 0-set, drill-down)', () => {
  // Reference: Thursday Dec 17, 2026 (Mon–Sun current week: Dec 14 .. Dec 20)
  const refThursday = localTimestamp(2026, 12, 17, 15, 0);

  const labelMap: Record<string, string> = {
    chest: 'Petto',
    back_lats: 'Dorsali',
    quads: 'Quadricipiti',
    biceps: 'Bicipiti',
    calves: 'Polpacci',
  };
  const resolveLabel = (key: string) => labelMap[key] ?? key;

  const entries: MuscleVolumeSessionExerciseInput[] = [
    // Current week (Tue Dec 15): Chest - Panca Piana (10 working sets + 1 warmup excluded)
    {
      sessionId: 's-cur-1',
      startedAtMs: localTimestamp(2026, 12, 15, 18, 0),
      exerciseId: 'ex-bench',
      exerciseName: 'Panca Piana',
      primaryMuscle: 'chest',
      trackingMode: 'strength',
      sets: [
        { setType: 'W', weightKg: 40, reps: 10, isCompleted: true },
        ...Array.from({ length: 10 }, () => ({
          setType: 'N' as const,
          weightKg: 80,
          reps: 8,
          isCompleted: true,
        })),
      ],
    },
    // Current week (Wed Dec 16): Biceps unilateral (2 left + 2 right = 2 working sets -> below MEV 6)
    {
      sessionId: 's-cur-2',
      startedAtMs: localTimestamp(2026, 12, 16, 18, 0),
      exerciseId: 'ex-curl',
      exerciseName: 'Curl Manubri',
      primaryMuscle: 'biceps',
      trackingMode: 'dumbbell',
      dumbbellWeightMode: 'per_hand',
      sets: [
        { setType: 'N', weightKg: 14, reps: 10, side: 'left', isCompleted: true },
        { setType: 'N', weightKg: 14, reps: 10, side: 'right', isCompleted: true },
        { setType: 'N', weightKg: 14, reps: 10, side: 'left', isCompleted: true },
        { setType: 'N', weightKg: 14, reps: 10, side: 'right', isCompleted: true },
      ],
    },
    // Previous week Sunday Dec 13 (4 days ago -> OUTSIDE Mon-Sun 'week', INSIDE '30d')
    {
      sessionId: 's-prev-sun',
      startedAtMs: localTimestamp(2026, 12, 13, 18, 0),
      exerciseId: 'ex-incline',
      exerciseName: 'Spinte Manubri Incl.',
      primaryMuscle: 'chest',
      trackingMode: 'dumbbell',
      dumbbellWeightMode: 'per_hand',
      sets: Array.from({ length: 4 }, () => ({
        setType: 'N' as const,
        weightKg: 30, // per_hand -> effective 60 kg * 10 = 600 kg/set -> 2400 kg
        reps: 10,
        isCompleted: true,
      })),
    },
    // 20 days ago (Nov 27 -> ONLY inside '30d'): Chest +29 sets (total 43 in 30d -> 10.0/sett. -> productive)
    {
      sessionId: 's-month-1',
      startedAtMs: localTimestamp(2026, 11, 27, 18, 0),
      exerciseId: 'ex-bench',
      exerciseName: 'Panca Piana',
      primaryMuscle: 'chest',
      trackingMode: 'strength',
      sets: Array.from({ length: 29 }, () => ({
        setType: 'N' as const,
        weightKg: 80,
        reps: 5,
        isCompleted: true,
      })),
    },
    // 15 days ago (Dec 2 -> ONLY inside '30d'): Quads 90 sets (90 * 7 / 30 = 21/sett. -> above MAV 18)
    {
      sessionId: 's-month-2',
      startedAtMs: localTimestamp(2026, 12, 2, 18, 0),
      exerciseId: 'ex-squat',
      exerciseName: 'Squat',
      primaryMuscle: 'quads',
      trackingMode: 'strength',
      sets: Array.from({ length: 90 }, () => ({
        setType: 'N' as const,
        weightKg: 100,
        reps: 5,
        isCompleted: true,
      })),
    },
    // 45 days ago (Nov 2 -> OUTSIDE all periods)
    {
      sessionId: 's-old',
      startedAtMs: localTimestamp(2026, 11, 2, 18, 0),
      exerciseId: 'ex-lat',
      exerciseName: 'Lat Machine',
      primaryMuscle: 'back_lats',
      trackingMode: 'strength',
      sets: [{ setType: 'N', weightKg: 60, reps: 10, isCompleted: true }],
    },
  ];

  const tracked = ['chest', 'back_lats', 'quads', 'biceps', 'calves'] as const;

  it('aggregates current Mon–Sun week, excludes warmups, classifies MEV/MAV, and lists 0-set muscles', () => {
    const res = computeMuscleVolumeAnalysis({
      entries,
      period: 'week',
      resolveMuscleLabel: resolveLabel,
      nowMs: refThursday,
      trackedMuscleKeys: tracked,
    });

    expect(res.isWeeklyAverage).toBe(false);
    expect(res.totalWorkingSets).toBe(12);
    expect(res.activeMuscles.map((m) => m.muscleKey)).toEqual([
      'chest',
      'biceps',
    ]);

    const chest = res.activeMuscles[0];
    expect(chest.workingSets).toBe(10);
    expect(chest.weeklyEquivalentSets).toBe(10);
    expect(chest.zone).toBe('productive'); // 8 <= 10 <= 18
    expect(chest.totalVolumeKg).toBe(6400); // 10 * 80 * 8 (warmup excluded)

    const biceps = res.activeMuscles[1];
    expect(biceps.workingSets).toBe(2); // 4 unilateral sets * 0.5
    expect(biceps.zone).toBe('below_mev'); // 2 < 6
    expect(biceps.totalVolumeKg).toBe(560); // 4 * 14 * 10 (single-side x1)

    expect(res.zeroMuscles.map((m) => m.muscleKey)).toEqual([
      'back_lats', // Dorsali
      'calves', // Polpacci
      'quads', // Quadricipiti
    ]);
  });

  it('builds sorted exercise drill-down and excludes prior-week sessions in week mode', () => {
    const weekRes = computeMuscleVolumeAnalysis({
      entries,
      period: 'week',
      resolveMuscleLabel: resolveLabel,
      nowMs: refThursday,
      trackedMuscleKeys: tracked,
    });

    const weekChestBreakdown = getMuscleExerciseBreakdown(weekRes, 'chest');
    expect(weekChestBreakdown).toEqual([
      {
        exerciseId: 'ex-bench',
        exerciseName: 'Panca Piana',
        workingSets: 10,
        weeklyAverageSets: 10,
        totalVolumeKg: 6400,
        sessionsCount: 1,
      },
    ]);
    expect(getMuscleExerciseBreakdown(weekRes, 'calves')).toEqual([]);
  });

  it('normalizes 30G working sets to weekly average (media/sett.) and builds sorted exercise drill-down', () => {
    const res = computeMuscleVolumeAnalysis({
      entries,
      period: '30d',
      resolveMuscleLabel: resolveLabel,
      nowMs: refThursday,
      trackedMuscleKeys: tracked,
    });

    expect(res.isWeeklyAverage).toBe(true);

    const chest = res.activeMuscles.find((m) => m.muscleKey === 'chest');
    expect(chest?.workingSets).toBe(43); // 10 + 4 + 29
    expect(chest?.weeklyEquivalentSets).toBe(10); // 43 * 7 / 30 = 10.03 -> 10
    expect(chest?.zone).toBe('productive');
    const chestBreakdown = getMuscleExerciseBreakdown(res, 'chest');
    expect(chestBreakdown).toHaveLength(2);
    expect(chestBreakdown[0].exerciseId).toBe('ex-bench');
    expect(chestBreakdown[0].sessionsCount).toBe(2); // ex-bench in s-cur-1 & s-month-1
    expect(chestBreakdown[1]).toEqual({
      exerciseId: 'ex-incline',
      exerciseName: 'Spinte Manubri Incl.',
      workingSets: 4,
      weeklyAverageSets: 0.9, // 4 * 7 / 30 = 0.93 -> 0.9
      totalVolumeKg: 2400, // per_hand x2 => 60 * 10 * 4
      sessionsCount: 1,
    });

    const quads = res.activeMuscles.find((m) => m.muscleKey === 'quads');
    expect(quads?.workingSets).toBe(90);
    expect(quads?.weeklyEquivalentSets).toBe(21); // 90 * 7 / 30 = 21
    expect(quads?.zone).toBe('above_mav'); // 21 > 18

    // back_lats (45d ago) and calves (never) remain at 0 sets
    expect(res.zeroMuscles.map((m) => m.muscleKey)).toEqual([
      'back_lats',
      'calves',
    ]);
  });
});

// ---------------------------------------------------------------------------
// R14B — Trend PR Range Filtering (1M | 3M | 6M | 1A | Tutto) & Searchable Picker
// ---------------------------------------------------------------------------

describe('filterPrTrendSeriesByRange & resolveDefaultPrTrendRange', () => {
  const refNow = localTimestamp(2026, 12, 17, 15, 0);

  const fullSeries: ExercisePrTrendSeries = {
    points: [
      {
        sessionId: 'p-400d',
        sessionTitle: 'Old Push',
        dateMs: localTimestamp(2025, 11, 10, 18, 0), // > 1y ago
        maxWeightKg: 80,
        estimated1rmKg: 96,
      },
      {
        sessionId: 'p-220d',
        sessionTitle: 'Spring Push',
        dateMs: localTimestamp(2026, 5, 11, 18, 0), // within 1y, outside 6m
        maxWeightKg: 85,
        estimated1rmKg: 102,
      },
      {
        sessionId: 'p-120d',
        sessionTitle: 'Summer Push',
        dateMs: localTimestamp(2026, 8, 19, 18, 0), // within 6m
        maxWeightKg: 90,
        estimated1rmKg: 108,
      },
      {
        sessionId: 'p-45d',
        sessionTitle: 'Autumn Push',
        dateMs: localTimestamp(2026, 11, 2, 18, 0), // within 3m
        maxWeightKg: 95,
        estimated1rmKg: 114,
      },
      {
        sessionId: 'p-10d',
        sessionTitle: 'December Push',
        dateMs: localTimestamp(2026, 12, 7, 18, 0), // within 1m (1 point!)
        maxWeightKg: 100,
        estimated1rmKg: 120,
      },
    ],
    latestMaxWeightKg: 100,
    maxWeightDeltaKg: 20,
    bestMaxWeightKg: 100,
    latestEstimated1rmKg: 120,
    estimated1rmDeltaKg: 24,
    bestEstimated1rmKg: 120,
  };

  it('handles 0 points, 1 point (null delta), and N points cleanly across all ranges', () => {
    const emptyRes = filterPrTrendSeriesByRange(
      { ...fullSeries, points: [] },
      '6m',
      refNow,
    );
    expect(emptyRes.points).toHaveLength(0);
    expect(emptyRes.bestEstimated1rmKg).toBeNull();
    expect(emptyRes.estimated1rmDeltaKg).toBeNull();

    // 1M has exactly 1 point -> latest & best present, delta MUST be null
    const res1m = filterPrTrendSeriesByRange(fullSeries, '1m', refNow);
    expect(res1m.points.map((p) => p.sessionId)).toEqual(['p-10d']);
    expect(res1m.bestEstimated1rmKg).toBe(120);
    expect(res1m.latestEstimated1rmKg).toBe(120);
    expect(res1m.estimated1rmDeltaKg).toBeNull();
    expect(res1m.maxWeightDeltaKg).toBeNull();
    expect(res1m.totalAvailablePoints).toBe(5);

    // 3M has 2 points -> delta = +6 kg e1RM, +5 kg maxWeight
    const res3m = filterPrTrendSeriesByRange(fullSeries, '3m', refNow);
    expect(res3m.points.map((p) => p.sessionId)).toEqual(['p-45d', 'p-10d']);
    expect(res3m.estimated1rmDeltaKg).toBe(6);
    expect(res3m.maxWeightDeltaKg).toBe(5);

    // 6M has 3 points
    const res6m = filterPrTrendSeriesByRange(fullSeries, '6m', refNow);
    expect(res6m.points).toHaveLength(3);
    expect(res6m.estimated1rmDeltaKg).toBe(12);

    // 1Y has 4 points
    const res1y = filterPrTrendSeriesByRange(fullSeries, '1y', refNow);
    expect(res1y.points).toHaveLength(4);
    expect(res1y.estimated1rmDeltaKg).toBe(18);

    // All has 5 points
    const resAll = filterPrTrendSeriesByRange(fullSeries, 'all', refNow);
    expect(resAll.points).toHaveLength(5);
    expect(resAll.estimated1rmDeltaKg).toBe(24);
  });

  it('defaults to 6m when >= 2 recent points exist, otherwise falls back to all', () => {
    expect(resolveDefaultPrTrendRange(fullSeries, refNow)).toBe('6m');

    const sparseSeries: ExercisePrTrendSeries = {
      ...fullSeries,
      points: [fullSeries.points[0], fullSeries.points[4]],
    };
    expect(resolveDefaultPrTrendRange(sparseSeries, refNow)).toBe('all');
  });
});

describe('searchAndSortPrExercises', () => {
  const exercises: SearchablePrExerciseItem[] = [
    {
      exerciseId: 'ex-1',
      exerciseName: 'Squat Bilanciere',
      primaryMuscle: 'quads',
      sessionsCount: 14,
      lastPerformedAtMs: 2000,
      isFavorite: false,
    },
    {
      exerciseId: 'ex-2',
      exerciseName: 'Panca Piana',
      primaryMuscle: 'chest',
      sessionsCount: 8,
      lastPerformedAtMs: 1000,
      isFavorite: true,
    },
    {
      exerciseId: 'ex-3',
      exerciseName: 'Trazioni a Corpo Libero',
      primaryMuscle: 'back_lats',
      sessionsCount: 12,
      lastPerformedAtMs: 3000,
      isFavorite: true,
    },
    {
      exerciseId: 'ex-4',
      exerciseName: 'Estensioni Trìcipiti Cavo',
      primaryMuscle: 'triceps',
      sessionsCount: 5,
      lastPerformedAtMs: 4000,
      isFavorite: false,
    },
  ];

  const labels: Record<string, string> = {
    quads: 'Quadricipiti',
    chest: 'Petto',
    back_lats: 'Dorsali',
    triceps: 'Tricipiti',
  };

  it('sorts favorites first, then most trained, and matches name or muscle accent-insensitively', () => {
    const allSorted = searchAndSortPrExercises(
      exercises,
      '',
      (key) => labels[key] ?? key,
    );
    expect(allSorted.map((e) => e.exerciseId)).toEqual([
      'ex-3', // favorite, 12 sessions
      'ex-2', // favorite, 8 sessions
      'ex-1', // non-favorite, 14 sessions
      'ex-4', // non-favorite, 5 sessions
    ]);

    const accentMatch = searchAndSortPrExercises(
      exercises,
      'tricipiti',
      (key) => labels[key] ?? key,
    );
    expect(accentMatch.map((e) => e.exerciseId)).toEqual(['ex-4']);

    const muscleMatch = searchAndSortPrExercises(
      exercises,
      'petto',
      (key) => labels[key] ?? key,
    );
    expect(muscleMatch.map((e) => e.exerciseId)).toEqual(['ex-2']);
  });
});

// ---------------------------------------------------------------------------
// R14B — Bacheca PR (Priorità Preferiti + Fallback Top Esercizi)
// ---------------------------------------------------------------------------

describe('selectPrBoardEntries', () => {
  const baseCandidates: PrBoardCandidate[] = [
    {
      exerciseId: 'ex-squat',
      exerciseName: 'Squat',
      primaryMuscle: 'quads',
      isFavorite: false,
      sessionsCount: 20,
      prCount: 6,
      bestEstimated1rmKg: 155,
      bestWeightKg: 140,
      achievedAtMs: localTimestamp(2026, 12, 10),
      weightUnitOverride: null,
    },
    {
      exerciseId: 'ex-bench',
      exerciseName: 'Panca Piana',
      primaryMuscle: 'chest',
      isFavorite: true,
      sessionsCount: 10,
      prCount: 2,
      bestEstimated1rmKg: 112.5,
      bestWeightKg: 100,
      achievedAtMs: localTimestamp(2026, 12, 15),
      weightUnitOverride: null,
    },
    {
      exerciseId: 'ex-ohp',
      exerciseName: 'Military Press',
      primaryMuscle: 'shoulders',
      isFavorite: true,
      sessionsCount: 15,
      prCount: 4,
      bestEstimated1rmKg: null, // > 15 reps only -> falls back to weight
      bestWeightKg: 60,
      achievedAtMs: localTimestamp(2026, 12, 12),
      weightUnitOverride: 'lb',
    },
    {
      exerciseId: 'ex-invalid',
      exerciseName: 'Empty',
      primaryMuscle: 'abs',
      isFavorite: true,
      sessionsCount: 3,
      prCount: 0,
      bestEstimated1rmKg: null,
      bestWeightKg: null,
      achievedAtMs: localTimestamp(2026, 12, 1),
      weightUnitOverride: null,
    },
  ];

  it('pins favorite exercises first, fills remaining slots with other top PRs, and supports weight fallback', () => {
    const selection = selectPrBoardEntries(baseCandidates, 6);
    expect(selection.mode).toBe('mixed');
    expect(selection.entries.map((e) => e.exerciseId)).toEqual([
      'ex-ohp', // favorite, 4 PRs
      'ex-bench', // favorite, 2 PRs
      'ex-squat', // non-favorite, 6 PRs (fills remaining slot)
    ]);
    expect(selection.entries[0].isFavorite).toBe(true);
    expect(selection.entries[0].primaryKind).toBe('weight');
    expect(selection.entries[0].primaryValueKg).toBe(60);
    expect(selection.entries[1].isFavorite).toBe(true);
    expect(selection.entries[1].primaryKind).toBe('e1rm');
    expect(selection.entries[1].primaryValueKg).toBe(112.5);
    expect(selection.entries[2].isFavorite).toBe(false);
  });

  it('pins 1 single favorite in position 0 and fills the other 5 slots without duplicates', () => {
    const candidatesWithOneFavorite: PrBoardCandidate[] = [
      {
        exerciseId: 'ex-fav-1',
        exerciseName: 'Curl Manubri',
        primaryMuscle: 'biceps',
        isFavorite: true,
        sessionsCount: 3,
        prCount: 1,
        bestEstimated1rmKg: 24,
        bestWeightKg: 18,
        achievedAtMs: localTimestamp(2026, 12, 1),
        weightUnitOverride: null,
      },
      // Duplicate non-favorite entry for the same exerciseId must be ignored
      {
        exerciseId: 'ex-fav-1',
        exerciseName: 'Curl Manubri',
        primaryMuscle: 'biceps',
        isFavorite: false,
        sessionsCount: 3,
        prCount: 1,
        bestEstimated1rmKg: 24,
        bestWeightKg: 18,
        achievedAtMs: localTimestamp(2026, 12, 1),
        weightUnitOverride: null,
      },
      {
        exerciseId: 'ex-squat',
        exerciseName: 'Squat',
        primaryMuscle: 'quads',
        isFavorite: false,
        sessionsCount: 22,
        prCount: 8,
        bestEstimated1rmKg: 165,
        bestWeightKg: 145,
        achievedAtMs: localTimestamp(2026, 12, 16),
        weightUnitOverride: null,
      },
      {
        exerciseId: 'ex-deadlift',
        exerciseName: 'Stacco da Terra',
        primaryMuscle: 'hamstrings',
        isFavorite: false,
        sessionsCount: 18,
        prCount: 6,
        bestEstimated1rmKg: 200,
        bestWeightKg: 180,
        achievedAtMs: localTimestamp(2026, 12, 14),
        weightUnitOverride: null,
      },
      {
        exerciseId: 'ex-bench',
        exerciseName: 'Panca Piana',
        primaryMuscle: 'chest',
        isFavorite: false,
        sessionsCount: 20,
        prCount: 5,
        bestEstimated1rmKg: 115,
        bestWeightKg: 100,
        achievedAtMs: localTimestamp(2026, 12, 15),
        weightUnitOverride: null,
      },
      {
        exerciseId: 'ex-row',
        exerciseName: 'Rematore Bilanciere',
        primaryMuscle: 'back_upper',
        isFavorite: false,
        sessionsCount: 14,
        prCount: 5,
        bestEstimated1rmKg: 95,
        bestWeightKg: 82.5,
        achievedAtMs: localTimestamp(2026, 12, 12),
        weightUnitOverride: null,
      },
      {
        exerciseId: 'ex-ohp',
        exerciseName: 'Military Press',
        primaryMuscle: 'shoulders',
        isFavorite: false,
        sessionsCount: 12,
        prCount: 3,
        bestEstimated1rmKg: 72.5,
        bestWeightKg: 62.5,
        achievedAtMs: localTimestamp(2026, 12, 11),
        weightUnitOverride: null,
      },
    ];

    const selection = selectPrBoardEntries(candidatesWithOneFavorite, 6);
    expect(selection.mode).toBe('mixed');
    expect(selection.entries).toHaveLength(6);
    expect(selection.entries[0].exerciseId).toBe('ex-fav-1');
    expect(selection.entries[0].isFavorite).toBe(true);
    expect(selection.entries.map((e) => e.exerciseId)).toEqual([
      'ex-fav-1', // favorite pinned at index 0 despite lower PR count
      'ex-squat', // 8 PRs
      'ex-deadlift', // 6 PRs
      'ex-bench', // 5 PRs, 20 sessions
      'ex-row', // 5 PRs, 14 sessions
      'ex-ohp', // 3 PRs
    ]);
    expect(selection.entries.slice(1).every((e) => !e.isFavorite)).toBe(true);
    expect(new Set(selection.entries.map((e) => e.exerciseId)).size).toBe(6);
  });

  it('returns favorites mode when all shown entries are favorites (limit filled by favorites)', () => {
    const selection = selectPrBoardEntries(baseCandidates, 2);
    expect(selection.mode).toBe('favorites');
    expect(selection.entries.map((e) => e.exerciseId)).toEqual([
      'ex-ohp',
      'ex-bench',
    ]);
    expect(selection.entries.every((e) => e.isFavorite)).toBe(true);
  });

  it('falls back automatically to top exercises by PR count and frequency when no favorites exist', () => {
    const noFavorites = baseCandidates.map((item) => ({
      ...item,
      isFavorite: false,
    }));
    const selection = selectPrBoardEntries(noFavorites, 2);
    expect(selection.mode).toBe('fallback');
    expect(selection.entries.map((e) => e.exerciseId)).toEqual([
      'ex-squat', // 6 PRs
      'ex-ohp', // 4 PRs
    ]);
  });

  it('returns empty fallback selection when candidates list is empty', () => {
    expect(selectPrBoardEntries([], 6)).toEqual({
      mode: 'fallback',
      entries: [],
    });
  });
});
