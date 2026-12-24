import { describe, expect, it } from 'vitest';

import {
  calculateWeeklyStreak,
  computeCurrentWeekOverview,
  computeProfilePeriodStats,
  formatPrValueLabel,
  formatVolumeCompact,
  selectRecentPersonalRecordsPreview,
  type ProfileSessionSnapshot,
  type RecentPrItem,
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
