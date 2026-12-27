import { describe, expect, it } from 'vitest';

import {
  ANOMALOUS_SESSION_DURATION_SEC,
  aggregateWeeklyMuscleVolume,
  buildCalendarMonthGrid,
  buildCalendarWeekStrip,
  buildLocalDateKeysInRange,
  computeExerciseProgress,
  computeMonthlyHistorySummary,
  filterHistorySessions,
  formatItalianWeekRange,
  formatYearMonth,
  getLocalMonthBounds,
  getLocalWeekBounds,
  isAnomalousSessionDuration,
  parseYearMonth,
  shiftLocalWeekStart,
  shiftYearMonth,
  toLocalDateKey,
  validateManualDurationMinutes,
  type ExerciseProgressSessionInput,
} from '../history';

describe('history domain helpers', () => {
  describe('week and month local boundaries', () => {
    it('computes Monday 00:00 to next Monday 00:00 bounds for mid-week, Monday, and Sunday dates', () => {
      // Wednesday 2026-12-16 14:30 local
      const wednesday = new Date(2026, 11, 16, 14, 30, 0, 0).getTime();
      const wedBounds = getLocalWeekBounds(wednesday);
      expect(toLocalDateKey(wedBounds.startMs)).toBe('2026-12-14'); // Monday
      expect(toLocalDateKey(wedBounds.endExclusiveMs)).toBe('2026-12-21'); // Next Monday
      expect(new Date(wedBounds.startMs).getDay()).toBe(1);
      expect(new Date(wedBounds.startMs).getHours()).toBe(0);
      expect(new Date(wedBounds.endExclusiveMs - 1).getDay()).toBe(0); // Sunday 23:59:59.999

      // Sunday 2026-12-20 23:55 local -> still same week starting Mon 2026-12-14
      const sunday = new Date(2026, 11, 20, 23, 55, 0, 0).getTime();
      const sunBounds = getLocalWeekBounds(sunday);
      expect(toLocalDateKey(sunBounds.startMs)).toBe('2026-12-14');
      expect(toLocalDateKey(sunBounds.endExclusiveMs)).toBe('2026-12-21');

      // Monday 2026-12-21 00:00 local -> starts new week
      const nextMonday = new Date(2026, 11, 21, 0, 0, 0, 0).getTime();
      const monBounds = getLocalWeekBounds(nextMonday);
      expect(toLocalDateKey(monBounds.startMs)).toBe('2026-12-21');
      expect(toLocalDateKey(monBounds.endExclusiveMs)).toBe('2026-12-28');
    });

    it('computes local month bounds and year-month parsing/shifting across year boundaries', () => {
      const decBounds = getLocalMonthBounds(2026, 12);
      expect(toLocalDateKey(decBounds.startMs)).toBe('2026-12-01');
      expect(toLocalDateKey(decBounds.endExclusiveMs)).toBe('2027-01-01');

      expect(formatYearMonth(2026, 5)).toBe('2026-05');
      expect(parseYearMonth('2026-12')).toEqual({ year: 2026, month: 12 });
      expect(parseYearMonth('2026-13')).toBeNull();
      expect(parseYearMonth('invalid')).toBeNull();

      expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
      expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    });

    it('builds a Monday-first calendar grid containing all days of the month', () => {
      const todayMs = new Date(2026, 11, 17, 12, 0, 0, 0).getTime();
      const cells = buildCalendarMonthGrid(2026, 12, todayMs);

      expect(cells.length % 7).toBe(0);
      // 2026-12-01 is Tuesday -> index 0 is Monday 2026-11-30
      expect(cells[0].dateKey).toBe('2026-11-30');
      expect(cells[0].inCurrentMonth).toBe(false);
      expect(cells[1].dateKey).toBe('2026-12-01');
      expect(cells[1].inCurrentMonth).toBe(true);

      const inMonthDays = cells.filter((c) => c.inCurrentMonth);
      expect(inMonthDays).toHaveLength(31);

      const todayCell = cells.find((c) => c.isToday);
      expect(todayCell?.dateKey).toBe('2026-12-17');
    });

    it('shifts local week starts cleanly across month, year, and DST boundaries and formats Italian week ranges', () => {
      // Monday 2026-12-21 .. Sunday 2026-12-27 (same month)
      const dec21 = new Date(2026, 11, 21, 0, 0, 0, 0).getTime();
      const dec21Bounds = getLocalWeekBounds(dec21);
      expect(
        formatItalianWeekRange(dec21Bounds.startMs, dec21Bounds.endExclusiveMs),
      ).toBe('21 – 27 dic 2026');

      // Shift +1 week -> Monday 2026-12-28 .. Sunday 2027-01-03 (cross-year)
      const dec28Start = shiftLocalWeekStart(dec21, 1);
      expect(toLocalDateKey(dec28Start)).toBe('2026-12-28');
      const dec28Bounds = getLocalWeekBounds(dec28Start);
      expect(
        formatItalianWeekRange(dec28Bounds.startMs, dec28Bounds.endExclusiveMs),
      ).toBe('28 dic – 3 gen 2027');

      // Cross-year example 2025/2026: Monday 2025-12-29 .. Sunday 2026-01-04
      const dec29_2025 = new Date(2025, 11, 29, 0, 0, 0, 0).getTime();
      const dec29Bounds = getLocalWeekBounds(dec29_2025);
      expect(
        formatItalianWeekRange(dec29Bounds.startMs, dec29Bounds.endExclusiveMs),
      ).toBe('29 dic – 4 gen 2026');

      // Cross-month same year: Monday 2026-11-30 .. Sunday 2026-12-06
      const nov30 = shiftLocalWeekStart(dec21, -3);
      expect(toLocalDateKey(nov30)).toBe('2026-11-30');
      const nov30Bounds = getLocalWeekBounds(nov30);
      expect(
        formatItalianWeekRange(nov30Bounds.startMs, nov30Bounds.endExclusiveMs),
      ).toBe('30 nov – 6 dic 2026');

      // Normalizes mid-week input (Wednesday) to Monday before shifting
      const wedDec23 = new Date(2026, 11, 23, 15, 45, 0, 0).getTime();
      expect(toLocalDateKey(shiftLocalWeekStart(wedDec23, -1))).toBe(
        '2026-12-14',
      );

      // Spring-forward & fall-back DST week transitions stay at local Monday 00:00
      const springBeforeDst = new Date(2026, 2, 23, 0, 0, 0, 0).getTime(); // Mon 2026-03-23
      const springAfterDst = shiftLocalWeekStart(springBeforeDst, 1);
      expect(toLocalDateKey(springAfterDst)).toBe('2026-03-30');
      expect(new Date(springAfterDst).getDay()).toBe(1);
      expect(new Date(springAfterDst).getHours()).toBe(0);
      const springBounds = getLocalWeekBounds(springBeforeDst);
      expect(
        formatItalianWeekRange(springBounds.startMs, springBounds.endExclusiveMs),
      ).toBe('23 – 29 mar 2026');

      const fallBeforeDst = new Date(2026, 9, 19, 0, 0, 0, 0).getTime(); // Mon 2026-10-19
      const fallAfterDst = shiftLocalWeekStart(fallBeforeDst, 1);
      expect(toLocalDateKey(fallAfterDst)).toBe('2026-10-26');
      expect(new Date(fallAfterDst).getDay()).toBe(1);
      expect(new Date(fallAfterDst).getHours()).toBe(0);
      expect(toLocalDateKey(shiftLocalWeekStart(fallAfterDst, -1))).toBe(
        '2026-10-19',
      );

      // Builds 7-day Monday-first strip
      const strip = buildCalendarWeekStrip(
        dec21,
        new Date(2026, 11, 24, 12, 0, 0, 0).getTime(),
      );
      expect(strip).toHaveLength(7);
      expect(strip.map((c) => c.weekdayShort)).toEqual([
        'Lun',
        'Mar',
        'Mer',
        'Gio',
        'Ven',
        'Sab',
        'Dom',
      ]);
      expect(strip.map((c) => c.dayOfMonth)).toEqual([
        21, 22, 23, 24, 25, 26, 27,
      ]);
      expect(strip.find((c) => c.isToday)?.dateKey).toBe('2026-12-24');
    });
  });

  describe('aggregateWeeklyMuscleVolume', () => {
    it('delegates to volume.ts rules: excludes W, D, drop children, timed, cardio, reps <= 0, and counts unilateral as 0.5', () => {
      const labels: Record<string, string> = {
        chest: 'Petto',
        quads: 'Quadricipiti',
        abs: 'Addome',
        cardio_full: 'Cardio',
      };

      const result = aggregateWeeklyMuscleVolume(
        [
          {
            exercise: {
              trackingMode: 'strength',
              primaryMuscle: 'chest',
            },
            sets: [
              // Warmup -> excluded
              { setType: 'W', weightKg: 40, reps: 10, isCompleted: true },
              // Working -> +1
              { setType: 'N', weightKg: 80, reps: 8, isCompleted: true },
              // Failure working -> +1
              { setType: 'F', weightKg: 80, reps: 7, isCompleted: true },
              // Drop set -> excluded
              {
                setType: 'D',
                weightKg: 60,
                reps: 8,
                isCompleted: true,
                parentSetId: 'parent-1',
              },
              // Zero reps -> excluded
              { setType: 'N', weightKg: 80, reps: 0, isCompleted: true },
              // Incomplete -> excluded
              { setType: 'N', weightKg: 80, reps: 8, isCompleted: false },
            ],
          },
          {
            exercise: {
              trackingMode: 'dumbbell',
              dumbbellWeightMode: 'per_hand',
              primaryMuscle: 'quads',
            },
            sets: [
              // Unilateral left + right + left = 1.5
              { setType: 'N', side: 'left', weightKg: 20, reps: 10, isCompleted: true },
              { setType: 'N', side: 'right', weightKg: 20, reps: 10, isCompleted: true },
              { setType: 'N', side: 'left', weightKg: 20, reps: 10, isCompleted: true },
            ],
          },
          {
            exercise: {
              trackingMode: 'timed',
              primaryMuscle: 'abs',
            },
            sets: [{ setType: 'N', weightKg: null, reps: null, isCompleted: true }],
          },
          {
            exercise: {
              trackingMode: 'cardio',
              primaryMuscle: 'cardio_full',
            },
            sets: [{ setType: 'N', weightKg: null, reps: null, isCompleted: true }],
          },
        ],
        (key) => labels[key] ?? key,
      );

      expect(result).toEqual([
        { muscleKey: 'chest', label: 'Petto', workingSets: 2 },
        { muscleKey: 'quads', label: 'Quadricipiti', workingSets: 1.5 },
      ]);
    });
  });

  describe('computeExerciseProgress', () => {
    it('computes resistance PRs and chronological trend excluding warmups and E1RM above 15 reps', () => {
      const sessions: ExerciseProgressSessionInput[] = [
        {
          sessionId: 's2',
          sessionTitle: 'Push B',
          startedAtMs: new Date(2026, 11, 10, 18, 0).getTime(),
          endedAtMs: new Date(2026, 11, 10, 19, 0).getTime(),
          notes: null,
          weightUnitOverride: null,
          sets: [
            // Warmup must be excluded from PRs and volume
            {
              id: 's2-w',
              setOrder: 0,
              setType: 'W',
              side: 'both',
              parentSetId: null,
              weightKg: 120,
              reps: 5,
              rir: null,
              durationSec: null,
              distanceM: null,
              intensityValue: null,
              isCompleted: true,
              completedAtMs: null,
              isPrWeight: false,
              isPrE1rm: false,
              isPrSetVolume: false,
            },
            // > 15 reps: counts for load and volume, NOT for E1RM
            {
              id: 's2-highrep',
              setOrder: 1,
              setType: 'N',
              side: 'both',
              parentSetId: null,
              weightKg: 60,
              reps: 20,
              rir: 2,
              durationSec: null,
              distanceM: null,
              intensityValue: null,
              isCompleted: true,
              completedAtMs: null,
              isPrWeight: false,
              isPrE1rm: false,
              isPrSetVolume: false,
            },
            // Valid resistance working set: 90 x 5 -> e1RM = 90 * (1 + 5/30) = 105
            {
              id: 's2-top',
              setOrder: 2,
              setType: 'N',
              side: 'both',
              parentSetId: null,
              weightKg: 90,
              reps: 5,
              rir: 1,
              durationSec: null,
              distanceM: null,
              intensityValue: null,
              isCompleted: true,
              completedAtMs: null,
              isPrWeight: true,
              isPrE1rm: true,
              isPrSetVolume: false,
            },
          ],
        },
        {
          sessionId: 's1',
          sessionTitle: 'Push A',
          startedAtMs: new Date(2026, 11, 3, 18, 0).getTime(),
          endedAtMs: new Date(2026, 11, 3, 19, 0).getTime(),
          notes: null,
          weightUnitOverride: null,
          sets: [
            {
              id: 's1-1',
              setOrder: 0,
              setType: 'N',
              side: 'both',
              parentSetId: null,
              weightKg: 80,
              reps: 10,
              rir: 2,
              durationSec: null,
              distanceM: null,
              intensityValue: null,
              isCompleted: true,
              completedAtMs: null,
              isPrWeight: false,
              isPrE1rm: false,
              isPrSetVolume: false,
            },
          ],
        },
      ];

      const progress = computeExerciseProgress({
        exercise: { trackingMode: 'strength', primaryMuscle: 'chest' },
        sessions,
      });

      expect(progress.totalSessionsCount).toBe(2);
      // Warmup 120 kg excluded; max load is 90 kg
      expect(progress.personalRecords.maxEffectiveLoadKg).toBe(90);
      // s1: 80*(1+10/30)=106.67 > s2: 90*(1+5/30)=105; high-rep 60x20 ignored for 1RM
      expect(progress.personalRecords.maxE1rmKg).toBe(106.67);
      // 60 x 20 = 1200 kg single-set volume PR
      expect(progress.personalRecords.maxSetVolumeKg).toBe(1200);
      expect(progress.personalRecords.hasHistory).toBe(true);

      // Trend points ordered chronologically (s1 then s2)
      expect(progress.trendPoints.map((p) => p.sessionId)).toEqual(['s1', 's2']);
      expect(progress.trendPoints[0].totalVolumeKg).toBe(800);
      expect(progress.trendPoints[1].totalVolumeKg).toBe(1650); // 60*20 + 90*5

      // History ordered newest-first (s2 then s1)
      expect(progress.history.map((h) => h.sessionId)).toEqual(['s2', 's1']);
    });

    it('computes dumbbell per_hand x2 effective load and timed/cardio PRs accurately', () => {
      const dbProgress = computeExerciseProgress({
        exercise: {
          trackingMode: 'dumbbell',
          dumbbellWeightMode: 'per_hand',
          primaryMuscle: 'chest',
        },
        sessions: [
          {
            sessionId: 'db1',
            sessionTitle: 'Upper',
            startedAtMs: new Date(2026, 11, 5, 10, 0).getTime(),
            endedAtMs: new Date(2026, 11, 5, 11, 0).getTime(),
            notes: null,
            weightUnitOverride: null,
            sets: [
              {
                id: 'db1-1',
                setOrder: 0,
                setType: 'N',
                side: 'both',
                parentSetId: null,
                weightKg: 26,
                reps: 10,
                rir: 1,
                durationSec: null,
                distanceM: null,
                intensityValue: null,
                isCompleted: true,
                completedAtMs: null,
                isPrWeight: false,
                isPrE1rm: false,
                isPrSetVolume: false,
              },
            ],
          },
        ],
      });

      expect(dbProgress.personalRecords.maxEffectiveLoadKg).toBe(52);
      expect(dbProgress.personalRecords.maxSetVolumeKg).toBe(520);

      const cardioProgress = computeExerciseProgress({
        exercise: { trackingMode: 'cardio', primaryMuscle: 'cardio_full' },
        sessions: [
          {
            sessionId: 'c1',
            sessionTitle: 'Run',
            startedAtMs: new Date(2026, 11, 6, 9, 0).getTime(),
            endedAtMs: new Date(2026, 11, 6, 9, 30).getTime(),
            notes: null,
            weightUnitOverride: null,
            sets: [
              {
                id: 'c1-1',
                setOrder: 0,
                setType: 'N',
                side: 'both',
                parentSetId: null,
                weightKg: null,
                reps: null,
                rir: null,
                durationSec: 1800,
                distanceM: 5200,
                intensityValue: null,
                isCompleted: true,
                completedAtMs: null,
                isPrWeight: false,
                isPrE1rm: false,
                isPrSetVolume: false,
              },
            ],
          },
        ],
      });

      expect(cardioProgress.personalRecords.maxDurationSec).toBe(1800);
      expect(cardioProgress.personalRecords.maxDistanceM).toBe(5200);
      expect(cardioProgress.personalRecords.maxE1rmKg).toBeNull();
      expect(cardioProgress.trendPoints[0].totalDistanceM).toBe(5200);
    });
  });

  describe('computeMonthlyHistorySummary', () => {
    it('returns zeroed metrics and null average duration for an empty month', () => {
      expect(computeMonthlyHistorySummary([])).toEqual({
        sessionsCount: 0,
        totalVolumeKg: 0,
        totalPrCount: 0,
        averageDurationSec: null,
      });
    });

    it('aggregates sessions count, total volume, PR count, and rounded average duration', () => {
      const summary = computeMonthlyHistorySummary([
        { totalVolumeKg: 10500.5, prCount: 2, durationSec: 3000 },
        { totalVolumeKg: 12400.25, prCount: 1, durationSec: 3600 },
        { totalVolumeKg: 10000, prCount: 1, durationSec: 3120 },
      ]);

      expect(summary).toEqual({
        sessionsCount: 3,
        totalVolumeKg: 32900.75,
        totalPrCount: 4,
        averageDurationSec: 3240, // 54 min
      });
    });
  });

  describe('filterHistorySessions', () => {
    const sampleSessions = [
      {
        id: 'h1',
        title: 'Push A',
        routineName: 'PPL Forza',
        exercisePreviewNames: [
          'Panca Piana Bilanciere',
          'Spinte Manubri',
          'Alzate Laterali',
          'Pushdown Cavo',
        ],
        exerciseNames: [
          'Panca Piana Bilanciere',
          'Spinte Manubri',
          'Alzate Laterali',
          'Pushdown Cavo',
          'French Press Manubri',
        ],
      },
      {
        id: 'h2',
        title: 'Gambe & Mobilità',
        routineName: 'Lower B',
        exercisePreviewNames: ['Squat Bilanciere', 'Leg Curl Sdraiato'],
      },
    ];

    it('returns all sessions when query is empty or whitespace', () => {
      expect(filterHistorySessions(sampleSessions, '')).toHaveLength(2);
      expect(filterHistorySessions(sampleSessions, '   ')).toHaveLength(2);
    });

    it('matches by session title, routine name, and performed exercise name (case- and accent-insensitive)', () => {
      expect(
        filterHistorySessions(sampleSessions, 'push').map((s) => s.id),
      ).toEqual(['h1']);
      expect(
        filterHistorySessions(sampleSessions, 'lower b').map((s) => s.id),
      ).toEqual(['h2']);
      expect(
        filterHistorySessions(sampleSessions, 'mobilita').map((s) => s.id),
      ).toEqual(['h2']);
      // Matches 5th exercise not present in 4-item preview via exerciseNames
      expect(
        filterHistorySessions(sampleSessions, 'french press').map((s) => s.id),
      ).toEqual(['h1']);
      // Falls back to exercisePreviewNames when exerciseNames is omitted
      expect(
        filterHistorySessions(sampleSessions, 'leg curl').map((s) => s.id),
      ).toEqual(['h2']);
      expect(filterHistorySessions(sampleSessions, 'stacco')).toEqual([]);
    });

    it('restricts text search strictly to selectedDates when one or more dates are active', () => {
      const datedSessions = [
        {
          id: 'd1-push',
          localDateKey: '2026-12-14',
          title: 'Push A',
          routineName: 'PPL Forza',
          exercisePreviewNames: ['Panca Piana Bilanciere', 'Alzate Laterali'],
        },
        {
          id: 'd1-cardio',
          localDateKey: '2026-12-14',
          title: 'Cardio Zona 2',
          routineName: null,
          exercisePreviewNames: ['Corsa Tapis Roulant'],
        },
        {
          id: 'd2-push',
          localDateKey: '2026-12-16',
          title: 'Push B',
          routineName: 'PPL Ipertrofia',
          exercisePreviewNames: ['Panca Inclinata Manubri', 'Dip Parallele'],
        },
        {
          id: 'd3-legs',
          localDateKey: '2026-12-19',
          title: 'Gambe',
          routineName: 'Lower A',
          exercisePreviewNames: ['Squat Bilanciere'],
        },
      ];

      // Single selected day + matching query: returns ONLY the match on that day
      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: ['2026-12-14'],
          query: 'panca',
        }).map((s) => s.id),
      ).toEqual(['d1-push']);

      // Selected day + query that matches another day only -> empty result
      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: ['2026-12-14'],
          query: 'squat',
        }),
      ).toEqual([]);

      // Multiple selected dates (Set) + query -> matches only within those dates
      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: new Set(['2026-12-14', '2026-12-16']),
          query: 'push',
        }).map((s) => s.id),
      ).toEqual(['d1-push', 'd2-push']);

      // Selected day + empty query -> returns all sessions on that day
      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: ['2026-12-14'],
          query: '   ',
        }).map((s) => s.id),
      ).toEqual(['d1-push', 'd1-cardio']);

      // No selected dates + query -> searches across all sessions normally
      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: [],
          query: 'panca',
        }).map((s) => s.id),
      ).toEqual(['d1-push', 'd2-push']);

      expect(
        filterHistorySessions({
          sessions: datedSessions,
          selectedDates: null,
          query: 'squat',
        }).map((s) => s.id),
      ).toEqual(['d3-legs']);
    });

    it('builds exact local date keys for a week range', () => {
      const wed = new Date(2026, 11, 16, 14, 0, 0, 0).getTime();
      const bounds = getLocalWeekBounds(wed);
      expect(
        buildLocalDateKeysInRange(bounds.startMs, bounds.endExclusiveMs),
      ).toEqual([
        '2026-12-14',
        '2026-12-15',
        '2026-12-16',
        '2026-12-17',
        '2026-12-18',
        '2026-12-19',
        '2026-12-20',
      ]);
    });
  });

  describe('anomalous duration detection & manual duration validation', () => {
    it('flags durations strictly above 4 hours (14400 s)', () => {
      expect(ANOMALOUS_SESSION_DURATION_SEC).toBe(14400);
      expect(isAnomalousSessionDuration(3600)).toBe(false);
      expect(isAnomalousSessionDuration(14400)).toBe(false);
      expect(isAnomalousSessionDuration(14401)).toBe(true);
      expect(isAnomalousSessionDuration(Number.NaN)).toBe(false);
    });

    it('validates whole minutes in [1..300] and rejects invalid values', () => {
      expect(validateManualDurationMinutes('1')).toEqual({
        ok: true,
        minutes: 1,
        durationSec: 60,
      });
      expect(validateManualDurationMinutes('60')).toEqual({
        ok: true,
        minutes: 60,
        durationSec: 3600,
      });
      expect(validateManualDurationMinutes(300)).toEqual({
        ok: true,
        minutes: 300,
        durationSec: 18000,
      });

      expect(validateManualDurationMinutes('0').ok).toBe(false);
      expect(validateManualDurationMinutes(0).ok).toBe(false);
      expect(validateManualDurationMinutes('301').ok).toBe(false);
      expect(validateManualDurationMinutes(301).ok).toBe(false);
      expect(validateManualDurationMinutes('-15').ok).toBe(false);
      expect(validateManualDurationMinutes('45.5').ok).toBe(false);
      expect(validateManualDurationMinutes(45.5).ok).toBe(false);
      expect(validateManualDurationMinutes('').ok).toBe(false);
      expect(validateManualDurationMinutes('abc').ok).toBe(false);
      expect(validateManualDurationMinutes(Number.NaN).ok).toBe(false);
    });
  });
});
