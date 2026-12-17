import { describe, expect, it } from 'vitest';

import { calculateWeeklyStreak } from '../profileStats';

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
});
