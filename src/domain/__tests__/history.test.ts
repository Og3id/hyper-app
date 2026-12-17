import { describe, expect, it } from 'vitest';

import {
  aggregateWeeklyMuscleVolume,
  buildCalendarMonthGrid,
  computeExerciseProgress,
  formatYearMonth,
  getLocalMonthBounds,
  getLocalWeekBounds,
  parseYearMonth,
  shiftYearMonth,
  toLocalDateKey,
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
});
