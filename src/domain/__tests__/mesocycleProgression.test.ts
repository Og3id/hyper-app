import { describe, expect, it } from 'vitest';

import type { Mesocycle } from '../mesocycle';
import {
  buildMesocycleReport,
  computeExerciseProgressionHint,
  planSessionDeloadAdjustments,
  type MesocycleReportPrEvent,
  type MesocycleReportSessionInput,
  type ProgressionPreviousSet,
} from '../mesocycleProgression';

function makeSet(
  overrides: Partial<ProgressionPreviousSet> = {},
): ProgressionPreviousSet {
  return {
    setType: 'N',
    weightKg: 80,
    reps: 10,
    rir: 2,
    ...overrides,
  };
}

describe('computeExerciseProgressionHint', () => {
  it('computes deload load rounded to 2.5 kg step with warning tone', () => {
    const hint = computeExerciseProgressionHint({
      weekState: {
        isDeloadWeek: true,
        targetRir: null,
        loadModifier: 0.85,
        setDelta: -1,
      },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ setType: 'W', weightKg: 40, reps: 10 }),
        makeSet({ weightKg: 80, reps: 10, rir: 2 }),
        makeSet({ weightKg: 80, reps: 9, rir: 1 }),
      ],
    });

    // 80 * 0.85 = 68 -> rounded to nearest 2.5 kg = 67.5 kg
    expect(hint.action).toBe('deload');
    expect(hint.tone).toBe('warning');
    expect(hint.suggestedWeightKg).toBe(67.5);
    expect(hint.label).toBe('Deload · ~67,5 kg · -1 serie');
    expect(hint.shortLabel).toBe('Deload: ~67,5 kg · -1 serie');
  });

  it('computes deload load rounded to 5 lb step in imperial units', () => {
    const hint = computeExerciseProgressionHint({
      weekState: {
        isDeloadWeek: true,
        targetRir: null,
        loadModifier: 0.85,
        setDelta: -1,
      },
      unit: 'lb',
      previousSets: [makeSet({ weightKg: 100, reps: 8, rir: 1 })],
    });

    // 100 kg = 220.46 lb -> * 0.85 = 187.39 lb -> rounded to nearest 5 lb = 185 lb
    expect(hint.action).toBe('deload');
    expect(hint.tone).toBe('warning');
    expect(hint.label).toBe('Deload · ~185 lb · -1 serie');
    expect(hint.suggestedWeightKg).not.toBeNull();
    expect(Number.isNaN(hint.suggestedWeightKg)).toBe(false);
  });

  it('suggests +2,5 kg (kg) and +5 lb (lb) with positive tone when all working sets reach rep ceiling at >= target RIR', () => {
    const hintKg = computeExerciseProgressionHint({
      weekState: {
        isDeloadWeek: false,
        targetRir: 2,
        loadModifier: 1,
      },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ setType: 'W', weightKg: 40, reps: 6, rir: null }),
        makeSet({ weightKg: 80, reps: 12, rir: 2 }),
        makeSet({ weightKg: 80, reps: 12, rir: 2 }),
        makeSet({ weightKg: 80, reps: 13, rir: 3 }),
      ],
    });

    expect(hintKg.action).toBe('increase_load');
    expect(hintKg.tone).toBe('positive');
    expect(hintKg.label).toBe('Aumenta +2,5 kg · Target RIR 2');
    expect(hintKg.shortLabel).toBe('Obiettivo: +2,5 kg · RIR 2');
    expect(hintKg.suggestedWeightKg).toBe(82.5);

    const hintLb = computeExerciseProgressionHint({
      weekState: {
        isDeloadWeek: false,
        targetRir: 1,
        loadModifier: 1,
      },
      unit: 'lb',
      targetRepRange: { min: 6, max: 10 },
      previousSets: [
        makeSet({ weightKg: 60, reps: 10, rir: 1 }),
        makeSet({ weightKg: 60, reps: 10, rir: 2 }),
      ],
    });

    expect(hintLb.action).toBe('increase_load');
    expect(hintLb.tone).toBe('positive');
    expect(hintLb.label).toBe('Aumenta +5 lb · Target RIR 1');
    expect(hintLb.shortLabel).toBe('Obiettivo: +5 lb · RIR 1');
  });

  it('suggests +1 rip with brand tone when inside rep range but below ceiling', () => {
    const hint = computeExerciseProgressionHint({
      weekState: {
        isDeloadWeek: false,
        targetRir: 2,
        loadModifier: 1,
      },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ weightKg: 80, reps: 10, rir: 2 }),
        makeSet({ weightKg: 80, reps: 9, rir: 2 }),
      ],
    });

    expect(hint.action).toBe('increase_reps');
    expect(hint.tone).toBe('brand');
    expect(hint.label).toBe('Punta a +1 rip · Target RIR 2');
    expect(hint.shortLabel).toBe('Obiettivo: +1 rip · RIR 2');
  });

  it('suggests consolidating load with neutral tone when below rep range, below target RIR, or premature failure', () => {
    const belowRange = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: false, targetRir: 2, loadModifier: 1 },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ weightKg: 80, reps: 8, rir: 2 }),
        makeSet({ weightKg: 80, reps: 6, rir: 2 }),
      ],
    });
    expect(belowRange.action).toBe('consolidate');
    expect(belowRange.tone).toBe('neutral');
    expect(belowRange.label).toBe('Consolida carico · Target RIR 2');

    const belowTargetRir = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: false, targetRir: 2, loadModifier: 1 },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ weightKg: 80, reps: 12, rir: 0 }),
        makeSet({ weightKg: 80, reps: 12, rir: 2 }),
      ],
    });
    expect(belowTargetRir.action).toBe('consolidate');
    expect(belowTargetRir.tone).toBe('neutral');

    const prematureFailure = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: false, targetRir: 2, loadModifier: 1 },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [
        makeSet({ setType: 'F', weightKg: 80, reps: 12, rir: null }),
      ],
    });
    expect(prematureFailure.action).toBe('consolidate');
    expect(prematureFailure.tone).toBe('neutral');
  });

  it('returns week target cleanly without NaN when no historical working sets exist', () => {
    const emptyHistory = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: false, targetRir: 3, loadModifier: 1 },
      unit: 'kg',
      targetRepRange: { min: 8, max: 12 },
      previousSets: [],
    });

    expect(emptyHistory.action).toBe('target_only');
    expect(emptyHistory.tone).toBe('neutral');
    expect(emptyHistory.label).toBe('Target RIR 3');
    expect(emptyHistory.shortLabel).toBe('Obiettivo: RIR 3');
    expect(emptyHistory.suggestedWeightKg).toBeNull();

    const warmupOnly = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: false, targetRir: 2, loadModifier: 1 },
      unit: 'kg',
      previousSets: [makeSet({ setType: 'W', weightKg: 50, reps: 10 })],
    });
    expect(warmupOnly.action).toBe('target_only');
    expect(warmupOnly.label).toBe('Target RIR 2');

    const deloadNoHistory = computeExerciseProgressionHint({
      weekState: { isDeloadWeek: true, targetRir: null, loadModifier: 0.85 },
      unit: 'kg',
      previousSets: [],
    });
    expect(deloadNoHistory.action).toBe('deload');
    expect(deloadNoHistory.tone).toBe('warning');
    expect(deloadNoHistory.label).toBe('Deload · -15% · -1 serie');
    expect(deloadNoHistory.suggestedWeightKg).toBeNull();
  });
});

describe('planSessionDeloadAdjustments', () => {
  it('scales uncompleted working sets by -15% rounded to step and removes 1 uncompleted working set when >= 2 sets exist', () => {
    const plan = planSessionDeloadAdjustments({
      globalWeightUnit: 'kg',
      exercises: [
        {
          id: 'ex-1',
          isSkipped: false,
          weightUnitOverride: null,
          trackingMode: 'strength',
          sets: [
            { id: 'w1', setType: 'W', parentSetId: null, weightKg: 40, isCompleted: true },
            { id: 's1', setType: 'N', parentSetId: null, weightKg: 80, isCompleted: true },
            { id: 's2', setType: 'N', parentSetId: null, weightKg: 80, isCompleted: false },
            { id: 's3', setType: 'N', parentSetId: null, weightKg: 80, isCompleted: false },
          ],
          previousSets: [],
        },
        {
          id: 'ex-single',
          isSkipped: false,
          weightUnitOverride: null,
          trackingMode: 'strength',
          sets: [
            { id: 'only1', setType: 'N', parentSetId: null, weightKg: null, isCompleted: false },
          ],
          previousSets: [makeSet({ weightKg: 100, reps: 8 })],
        },
        {
          id: 'ex-cardio',
          isSkipped: false,
          weightUnitOverride: null,
          trackingMode: 'cardio',
          sets: [
            { id: 'c1', setType: 'N', parentSetId: null, weightKg: null, isCompleted: false },
            { id: 'c2', setType: 'N', parentSetId: null, weightKg: null, isCompleted: false },
          ],
          previousSets: [],
        },
      ],
    });

    // ex-1: removes s3 (last uncompleted working set), scales s2 (80*0.85=68 -> 67.5), skips completed s1 & warmup w1
    expect(plan.removeSetIds).toEqual([
      { sessionExerciseId: 'ex-1', setId: 's3' },
    ]);
    // ex-single: keeps the only set and scales fallback previous 100 kg -> 85 kg
    expect(plan.weightUpdates).toEqual([
      { sessionExerciseId: 'ex-1', setId: 's2', weightKg: 67.5 },
      { sessionExerciseId: 'ex-single', setId: 'only1', weightKg: 85 },
    ]);
  });
});

describe('buildMesocycleReport', () => {
  const mesocycle: Mesocycle = {
    id: 'meso-1',
    name: 'Ipertrofia — Blocco 1',
    start_date: '2026-11-02',
    planned_weeks: 4,
    include_deload: true,
    starting_rir: 3,
    ending_rir: 0,
    status: 'completed',
    notes: null,
    created_at: new Date(2026, 10, 2, 8, 0, 0).getTime(),
    completed_at: new Date(2026, 10, 29, 20, 0, 0).getTime(), // 4 full weeks (28 days)
  };

  it('returns zeroed KPIs and empty progressions when there are 0 sessions', () => {
    const report = buildMesocycleReport(mesocycle, [], [], 'kg', {
      weeklyWorkoutGoal: 4,
    });

    expect(report.sessionsCompleted).toBe(0);
    expect(report.expectedSessions).toBe(16); // 4 weeks * 4/week
    expect(report.adherencePct).toBe(0);
    expect(report.workingSetsTotal).toBe(0);
    expect(report.totalVolumeKg).toBe(0);
    expect(report.prCount).toBe(0);
    expect(report.avgDurationMin).toBe(0);
    expect(report.topProgressions).toEqual([]);
    expect(report.dateRangeLabel).toBe('02/11 → 29/11');
  });

  it('filters strictly within the mesocycle date window, computes adherence, and ranks topProgressions excluding single-appearance exercises', () => {
    const beforeWindowMs = new Date(2026, 10, 1, 18, 0, 0).getTime();
    const week1Ms = new Date(2026, 10, 3, 18, 0, 0).getTime();
    const week2Ms = new Date(2026, 10, 10, 18, 0, 0).getTime();
    const week3Ms = new Date(2026, 10, 17, 18, 0, 0).getTime();
    const afterWindowMs = new Date(2026, 11, 2, 18, 0, 0).getTime();

    const sessions: MesocycleReportSessionInput[] = [
      // Outside before
      {
        id: 's-before',
        status: 'completed',
        startedAtMs: beforeWindowMs,
        durationSec: 3600,
        totalVolumeKg: 9999,
        workingSetsCount: 20,
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Panca Piana',
            trackingMode: 'strength',
            sets: [{ setType: 'N', weightKg: 50, reps: 10, isCompleted: true }],
          },
        ],
      },
      // In window #1
      {
        id: 's-1',
        status: 'completed',
        startedAtMs: week1Ms,
        durationSec: 3000, // 50 min
        totalVolumeKg: 4000,
        workingSetsCount: 12,
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Panca Piana',
            trackingMode: 'strength',
            sets: [
              // Warmup must be ignored
              { setType: 'W', weightKg: 120, reps: 5, isCompleted: true },
              // 80 * (1 + 10/30) = 106.67 e1RM
              { setType: 'N', weightKg: 80, reps: 10, isCompleted: true },
            ],
          },
          {
            exerciseId: 'squat',
            exerciseName: 'Squat Bilanciere',
            trackingMode: 'strength',
            sets: [
              // 100 * (1 + 6/30) = 120 e1RM
              { setType: 'N', weightKg: 100, reps: 6, isCompleted: true },
            ],
          },
          {
            exerciseId: 'calves',
            exerciseName: 'Calf Raise',
            trackingMode: 'strength',
            sets: [
              // > 15 reps -> falls back to max_load (40 kg)
              { setType: 'N', weightKg: 40, reps: 20, isCompleted: true },
            ],
          },
          {
            exerciseId: 'single-only',
            exerciseName: 'Bicipiti Singoli',
            trackingMode: 'strength',
            sets: [{ setType: 'N', weightKg: 30, reps: 10, isCompleted: true }],
          },
        ],
      },
      // In window #2 (discarded -> must be excluded)
      {
        id: 's-discarded',
        status: 'discarded',
        startedAtMs: week2Ms,
        durationSec: 600,
        totalVolumeKg: 5000,
        workingSetsCount: 10,
      },
      // In window #3
      {
        id: 's-3',
        status: 'completed',
        startedAtMs: week3Ms,
        durationSec: 4200, // 70 min -> avg with 50 min = 60 min
        totalVolumeKg: 5200,
        workingSetsCount: 15,
        exercises: [
          {
            exerciseId: 'bench',
            exerciseName: 'Panca Piana',
            trackingMode: 'strength',
            sets: [
              // 90 * (1 + 10/30) = 120 e1RM (+13.3 kg, +12.5%)
              { setType: 'N', weightKg: 90, reps: 10, isCompleted: true },
            ],
          },
          {
            exerciseId: 'squat',
            exerciseName: 'Squat Bilanciere',
            trackingMode: 'strength',
            sets: [
              // 120 * (1 + 6/30) = 144 e1RM (+24 kg, +20%)
              { setType: 'N', weightKg: 120, reps: 6, isCompleted: true },
            ],
          },
          {
            exerciseId: 'calves',
            exerciseName: 'Calf Raise',
            trackingMode: 'strength',
            sets: [
              // > 15 reps -> max_load 44 kg (+4 kg, +10%)
              { setType: 'N', weightKg: 44, reps: 20, isCompleted: true },
            ],
          },
        ],
      },
      // Outside after
      {
        id: 's-after',
        status: 'completed',
        startedAtMs: afterWindowMs,
        durationSec: 3600,
        totalVolumeKg: 8888,
        workingSetsCount: 18,
      },
    ];

    const prEvents: MesocycleReportPrEvent[] = [
      { id: 'pr-before', sessionId: 's-before', achievedAtMs: beforeWindowMs },
      { id: 'pr-1', sessionId: 's-1', achievedAtMs: week1Ms },
      { id: 'pr-2', sessionId: 's-3', achievedAtMs: week3Ms },
      { id: 'pr-after', sessionId: 's-after', achievedAtMs: afterWindowMs },
    ];

    const report = buildMesocycleReport(mesocycle, sessions, prEvents, 'kg', {
      weeklyWorkoutGoal: 2, // 4 weeks * 2 = 8 expected -> 2/8 = 25%
    });

    expect(report.sessionsCompleted).toBe(2);
    expect(report.expectedSessions).toBe(8);
    expect(report.adherencePct).toBe(25);
    expect(report.workingSetsTotal).toBe(27);
    expect(report.totalVolumeKg).toBe(9200);
    expect(report.prCount).toBe(2);
    expect(report.avgDurationMin).toBe(60);

    // Excludes single-only; ranks squat (+20%) > bench (+12.5%) > calves (+10%)
    expect(report.topProgressions).toHaveLength(3);
    expect(report.topProgressions.map((p) => p.exerciseId)).toEqual([
      'squat',
      'bench',
      'calves',
    ]);

    expect(report.topProgressions[0]).toMatchObject({
      exerciseId: 'squat',
      metric: 'e1rm',
      startValue: 120,
      endValue: 144,
      deltaValue: 24,
      deltaPct: 20,
    });

    expect(report.topProgressions[1]).toMatchObject({
      exerciseId: 'bench',
      metric: 'e1rm',
      startValue: 106.7,
      endValue: 120,
      deltaValue: 13.3,
      deltaPct: 12.5,
    });

    expect(report.topProgressions[2]).toMatchObject({
      exerciseId: 'calves',
      metric: 'max_load',
      startValue: 40,
      endValue: 44,
      deltaValue: 4,
      deltaPct: 10,
    });
  });

  it('caps topProgressions at 5 entries and excludes exercises with zero or negative delta', () => {
    const t1 = new Date(2026, 10, 3, 10, 0, 0).getTime();
    const t2 = new Date(2026, 10, 20, 10, 0, 0).getTime();

    const makeEx = (id: string, w: number) => ({
      exerciseId: id,
      exerciseName: `Exercise ${id}`,
      trackingMode: 'strength' as const,
      sets: [{ setType: 'N' as const, weightKg: w, reps: 10, isCompleted: true }],
    });

    const sessions: MesocycleReportSessionInput[] = [
      {
        id: 's1',
        startedAtMs: t1,
        durationSec: 3600,
        totalVolumeKg: 5000,
        workingSetsCount: 14,
        exercises: [
          makeEx('ex1', 50),
          makeEx('ex2', 50),
          makeEx('ex3', 50),
          makeEx('ex4', 50),
          makeEx('ex5', 50),
          makeEx('ex6', 50),
          makeEx('ex-regressed', 60),
        ],
      },
      {
        id: 's2',
        startedAtMs: t2,
        durationSec: 3600,
        totalVolumeKg: 5500,
        workingSetsCount: 14,
        exercises: [
          makeEx('ex1', 52),
          makeEx('ex2', 54),
          makeEx('ex3', 56),
          makeEx('ex4', 58),
          makeEx('ex5', 60),
          makeEx('ex6', 65),
          makeEx('ex-regressed', 55),
        ],
      },
    ];

    const report = buildMesocycleReport(mesocycle, sessions, [], 'kg');
    expect(report.topProgressions).toHaveLength(5);
    expect(report.topProgressions.map((p) => p.exerciseId)).toEqual([
      'ex6',
      'ex5',
      'ex4',
      'ex3',
      'ex2',
    ]);
  });
});
