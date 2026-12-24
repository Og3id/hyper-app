import { describe, expect, it } from 'vitest';

import {
  buildMesocycleSchedule,
  computeEarlyDeloadUpdate,
  MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
  MESOCYCLE_ACCUMULATION_SET_DELTA,
  MESOCYCLE_DELOAD_LOAD_MODIFIER,
  MESOCYCLE_DELOAD_SET_DELTA,
  resolveMesocycleWeekState,
  validateMesocycleInput,
} from '../mesocycle';

describe('buildMesocycleSchedule', () => {
  it('generates the standard 5-week schedule with deload and RIR 3 -> 0', () => {
    const schedule = buildMesocycleSchedule({
      planned_weeks: 5,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
    });

    expect(schedule).toEqual([
      {
        weekNumber: 1,
        isDeload: false,
        targetRir: 3,
        loadModifier: MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
        setDelta: MESOCYCLE_ACCUMULATION_SET_DELTA,
      },
      {
        weekNumber: 2,
        isDeload: false,
        targetRir: 2,
        loadModifier: MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
        setDelta: MESOCYCLE_ACCUMULATION_SET_DELTA,
      },
      {
        weekNumber: 3,
        isDeload: false,
        targetRir: 1,
        loadModifier: MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
        setDelta: MESOCYCLE_ACCUMULATION_SET_DELTA,
      },
      {
        weekNumber: 4,
        isDeload: false,
        targetRir: 0,
        loadModifier: MESOCYCLE_ACCUMULATION_LOAD_MODIFIER,
        setDelta: MESOCYCLE_ACCUMULATION_SET_DELTA,
      },
      {
        weekNumber: 5,
        isDeload: true,
        targetRir: null,
        loadModifier: MESOCYCLE_DELOAD_LOAD_MODIFIER,
        setDelta: MESOCYCLE_DELOAD_SET_DELTA,
      },
    ]);
  });

  it('handles 4, 6, and 8 weeks with deload across different RIR curves', () => {
    const w4Deload3to1 = buildMesocycleSchedule({
      planned_weeks: 4,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 1,
    });
    expect(w4Deload3to1.map((w) => (w.isDeload ? 'D' : w.targetRir))).toEqual([
      3,
      2,
      1,
      'D',
    ]);

    const w6Deload2to0 = buildMesocycleSchedule({
      planned_weeks: 6,
      include_deload: true,
      starting_rir: 2,
      ending_rir: 0,
    });
    expect(w6Deload2to0).toHaveLength(6);
    expect(w6Deload2to0.map((w) => (w.isDeload ? 'D' : w.targetRir))).toEqual([
      2,
      2,
      1,
      1,
      0,
      'D',
    ]);
    expect(w6Deload2to0[5].loadModifier).toBe(0.85);
    expect(w6Deload2to0[5].setDelta).toBe(-1);

    const w8Deload3to0 = buildMesocycleSchedule({
      planned_weeks: 8,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
    });
    expect(w8Deload3to0).toHaveLength(8);
    expect(w8Deload3to0[0].targetRir).toBe(3);
    expect(w8Deload3to0[6].targetRir).toBe(0);
    expect(w8Deload3to0[7].isDeload).toBe(true);
    expect(w8Deload3to0[7].targetRir).toBeNull();
  });

  it('generates full accumulation schedules without deload for 4, 5, 6, and 8 weeks', () => {
    const w4NoDeload = buildMesocycleSchedule({
      planned_weeks: 4,
      include_deload: false,
      starting_rir: 3,
      ending_rir: 0,
    });
    expect(w4NoDeload.every((w) => !w.isDeload)).toBe(true);
    expect(w4NoDeload.map((w) => w.targetRir)).toEqual([3, 2, 1, 0]);

    const w5NoDeload = buildMesocycleSchedule({
      planned_weeks: 5,
      include_deload: false,
      starting_rir: 2,
      ending_rir: 0,
    });
    expect(w5NoDeload.every((w) => !w.isDeload)).toBe(true);
    expect(w5NoDeload.map((w) => w.targetRir)).toEqual([2, 2, 1, 1, 0]);

    const w6NoDeload = buildMesocycleSchedule({
      planned_weeks: 6,
      include_deload: false,
      starting_rir: 3,
      ending_rir: 1,
    });
    expect(w6NoDeload).toHaveLength(6);
    expect(w6NoDeload.every((w) => !w.isDeload && w.loadModifier === 1)).toBe(
      true,
    );
    expect(w6NoDeload[0].targetRir).toBe(3);
    expect(w6NoDeload[5].targetRir).toBe(1);

    const w8NoDeload = buildMesocycleSchedule({
      planned_weeks: 8,
      include_deload: false,
      starting_rir: 3,
      ending_rir: 0,
    });
    expect(w8NoDeload).toHaveLength(8);
    expect(w8NoDeload.every((w) => !w.isDeload)).toBe(true);
    expect(w8NoDeload[0].targetRir).toBe(3);
    expect(w8NoDeload[7].targetRir).toBe(0);
  });
});

describe('resolveMesocycleWeekState', () => {
  const baseMeso = {
    start_date: '2026-11-02',
    planned_weeks: 5,
    include_deload: true,
    starting_rir: 3,
    ending_rir: 0,
  };

  it('resolves Day 0 as Week 1 with initial RIR and full remaining days', () => {
    const state = resolveMesocycleWeekState(baseMeso, new Date(2026, 10, 2, 18, 0));
    expect(state.currentWeek).toBe(1);
    expect(state.isOverdue).toBe(false);
    expect(state.isDeloadWeek).toBe(false);
    expect(state.targetRir).toBe(3);
    expect(state.loadModifier).toBe(1);
    expect(state.setDelta).toBe(0);
    expect(state.progressRatio).toBe(0);
    expect(state.daysRemainingInWeek).toBe(7);
    expect(state.daysRemainingTotal).toBe(35);
  });

  it('resolves Day 7 as Week 2 with RIR 2', () => {
    const state = resolveMesocycleWeekState(baseMeso, new Date(2026, 10, 9, 9, 30));
    expect(state.currentWeek).toBe(2);
    expect(state.isOverdue).toBe(false);
    expect(state.isDeloadWeek).toBe(false);
    expect(state.targetRir).toBe(2);
    expect(state.progressRatio).toBeCloseTo(7 / 35, 6);
    expect(state.daysRemainingInWeek).toBe(7);
    expect(state.daysRemainingTotal).toBe(28);
  });

  it('resolves final deload week (Day 28..34) with null RIR and deload modifiers', () => {
    const firstDeloadDay = resolveMesocycleWeekState(baseMeso, '2026-11-30');
    expect(firstDeloadDay.currentWeek).toBe(5);
    expect(firstDeloadDay.isOverdue).toBe(false);
    expect(firstDeloadDay.isDeloadWeek).toBe(true);
    expect(firstDeloadDay.targetRir).toBeNull();
    expect(firstDeloadDay.loadModifier).toBe(0.85);
    expect(firstDeloadDay.setDelta).toBe(-1);
    expect(firstDeloadDay.daysRemainingInWeek).toBe(7);
    expect(firstDeloadDay.daysRemainingTotal).toBe(7);
    expect(firstDeloadDay.progressRatio).toBeCloseTo(28 / 35, 6);

    const lastDeloadDay = resolveMesocycleWeekState(baseMeso, '2026-12-06');
    expect(lastDeloadDay.currentWeek).toBe(5);
    expect(lastDeloadDay.isOverdue).toBe(false);
    expect(lastDeloadDay.daysRemainingInWeek).toBe(1);
    expect(lastDeloadDay.daysRemainingTotal).toBe(1);
  });

  it('clamps currentWeek and sets isOverdue=true after planned_weeks elapse', () => {
    const overdue = resolveMesocycleWeekState(baseMeso, '2026-12-07'); // Day 35
    expect(overdue.currentWeek).toBe(5);
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.isDeloadWeek).toBe(true);
    expect(overdue.targetRir).toBeNull();
    expect(overdue.progressRatio).toBe(1);
    expect(overdue.daysRemainingInWeek).toBe(0);
    expect(overdue.daysRemainingTotal).toBe(0);

    const farOverdue = resolveMesocycleWeekState(baseMeso, '2026-12-25');
    expect(farOverdue.currentWeek).toBe(5);
    expect(farOverdue.isOverdue).toBe(true);
    expect(farOverdue.progressRatio).toBe(1);
  });
});

describe('validateMesocycleInput', () => {
  it('accepts valid input and trims name/notes with defaults', () => {
    const res = validateMesocycleInput({
      name: '  Ipertrofia — Blocco 1  ',
      start_date: '2026-12-24',
      planned_weeks: 6,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
      notes: '  Focus dorso e spalle  ',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) {
      return;
    }
    expect(res.value).toEqual({
      name: 'Ipertrofia — Blocco 1',
      start_date: '2026-12-24',
      planned_weeks: 6,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
      notes: 'Focus dorso e spalle',
    });
  });

  it('rejects empty name', () => {
    const res = validateMesocycleInput({
      name: '   ',
      start_date: '2026-12-24',
      planned_weeks: 5,
      starting_rir: 3,
      ending_rir: 0,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.field).toBe('name');
    }
  });

  it('rejects planned_weeks outside 4..8 or non-integer', () => {
    for (const invalidWeeks of [0, 3, 9, 5.5, Number.NaN]) {
      const res = validateMesocycleInput({
        name: 'Blocco',
        start_date: '2026-12-24',
        planned_weeks: invalidWeeks,
        starting_rir: 3,
        ending_rir: 0,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.field).toBe('planned_weeks');
      }
    }
  });

  it('rejects starting_rir < ending_rir or out-of-range RIR values', () => {
    const inverted = validateMesocycleInput({
      name: 'Blocco',
      start_date: '2026-12-24',
      planned_weeks: 5,
      starting_rir: 1,
      ending_rir: 2,
    });
    expect(inverted.ok).toBe(false);
    if (!inverted.ok) {
      expect(inverted.field).toBe('rir');
    }

    const startTooHigh = validateMesocycleInput({
      name: 'Blocco',
      start_date: '2026-12-24',
      planned_weeks: 5,
      starting_rir: 5,
      ending_rir: 0,
    });
    expect(startTooHigh.ok).toBe(false);

    const endNegative = validateMesocycleInput({
      name: 'Blocco',
      start_date: '2026-12-24',
      planned_weeks: 5,
      starting_rir: 2,
      ending_rir: -1,
    });
    expect(endNegative.ok).toBe(false);
  });

  it('rejects invalid YYYY-MM-DD formats and non-existent calendar dates', () => {
    for (const badDate of ['24-12-2026', '2026/12/24', '2026-02-30', '2026-13-01', '']) {
      const res = validateMesocycleInput({
        name: 'Blocco',
        start_date: badDate,
        planned_weeks: 5,
        starting_rir: 3,
        ending_rir: 0,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.field).toBe('start_date');
      }
    }
  });
});

describe('computeEarlyDeloadUpdate', () => {
  it('puts a week-4 accumulation block directly into deload without shifting start_date', () => {
    const meso = {
      start_date: '2026-11-02',
      planned_weeks: 6,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
    };
    const patch = computeEarlyDeloadUpdate(meso, '2026-11-24'); // Week 4
    expect(patch).toEqual({
      start_date: '2026-11-02',
      planned_weeks: 4,
      include_deload: true,
    });
    const nextState = resolveMesocycleWeekState(
      { ...meso, ...patch },
      '2026-11-24',
    );
    expect(nextState.isDeloadWeek).toBe(true);
    expect(nextState.isOverdue).toBe(false);
  });

  it('puts a week-2 block into deload while keeping planned_weeks within 4..8', () => {
    const meso = {
      start_date: '2026-12-01',
      planned_weeks: 5,
      include_deload: true,
      starting_rir: 3,
      ending_rir: 0,
    };
    const patch = computeEarlyDeloadUpdate(meso, '2026-12-10'); // Day 9 -> Week 2
    expect(patch.planned_weeks).toBe(4);
    expect(patch.include_deload).toBe(true);
    const nextState = resolveMesocycleWeekState(
      { ...meso, ...patch },
      '2026-12-10',
    );
    expect(nextState.isDeloadWeek).toBe(true);
    expect(nextState.isOverdue).toBe(false);
    expect(nextState.daysRemainingInWeek).toBe(5);
  });

  it('extends an overdue non-deload block with a final deload week when under 8 weeks', () => {
    const meso = {
      start_date: '2026-11-02',
      planned_weeks: 5,
      include_deload: false,
      starting_rir: 3,
      ending_rir: 0,
    };
    const patch = computeEarlyDeloadUpdate(meso, '2026-12-08'); // Day 36 (Week 6)
    expect(patch).toEqual({
      start_date: '2026-11-02',
      planned_weeks: 6,
      include_deload: true,
    });
    const nextState = resolveMesocycleWeekState(
      { ...meso, ...patch },
      '2026-12-08',
    );
    expect(nextState.currentWeek).toBe(6);
    expect(nextState.isDeloadWeek).toBe(true);
    expect(nextState.isOverdue).toBe(false);
  });
});
