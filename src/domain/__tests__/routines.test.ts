import { describe, expect, it } from 'vitest';

import {
  countRoutineSetsSummary,
  createDefaultTargetSets,
  extractTopRoutineMuscles,
  formatRepsRangeDisplay,
  formatRoutineDistanceDisplay,
  formatRoutineDurationDisplay,
  parseRepsRangeInput,
  parseRoutineDistanceToMeters,
  parseRoutineDurationInput,
  parseTargetSetsJson,
  sanitizeRoutineRepsRangeText,
  sanitizeRoutineWeightText,
  serializeTargetSetsJson,
  validateRoutineDistanceDraft,
  validateRoutineDurationDraft,
  validateRoutineExercisesForSave,
  validateRoutineRepsRangeDraft,
  validateRoutineWeightDraft,
} from '@/domain/routines';

describe('domain/routines', () => {
  describe('parseRepsRangeInput & formatRepsRangeDisplay', () => {
    it('parses single positive reps and ranges cleanly', () => {
      expect(parseRepsRangeInput('')).toEqual({
        valid: true,
        reps: null,
        repsMax: null,
      });
      expect(parseRepsRangeInput('10')).toEqual({
        valid: true,
        reps: 10,
        repsMax: null,
      });
      expect(parseRepsRangeInput('8-12')).toEqual({
        valid: true,
        reps: 8,
        repsMax: 12,
      });
      expect(parseRepsRangeInput(' 8 – 10 ')).toEqual({
        valid: true,
        reps: 8,
        repsMax: 10,
      });
      expect(parseRepsRangeInput('10-10')).toEqual({
        valid: true,
        reps: 10,
        repsMax: null,
      });
    });

    it('rejects invalid, negative, zero, decimal, and inverted ranges', () => {
      expect(parseRepsRangeInput('0').valid).toBe(false);
      expect(parseRepsRangeInput('-5').valid).toBe(false);
      expect(parseRepsRangeInput('8-').valid).toBe(false);
      expect(parseRepsRangeInput('12-8').valid).toBe(false);
      expect(parseRepsRangeInput('8,5').valid).toBe(false);
      expect(parseRepsRangeInput('abc').valid).toBe(false);
    });

    it('formats reps and ranges cleanly', () => {
      expect(formatRepsRangeDisplay(null, null)).toBe('');
      expect(formatRepsRangeDisplay(10, null)).toBe('10');
      expect(formatRepsRangeDisplay(8, 12)).toBe('8-12');
      expect(formatRepsRangeDisplay(10, 10)).toBe('10');
    });
  });

  describe('Italian keyboard duration & distance parsers', () => {
    it('parses timed seconds and cardio mm:ss or comma-decimal minutes', () => {
      expect(parseRoutineDurationInput('45', 'timed')).toEqual({
        valid: true,
        value: 45,
      });
      expect(parseRoutineDurationInput('0', 'timed').valid).toBe(false);
      expect(parseRoutineDurationInput('20:30', 'cardio')).toEqual({
        valid: true,
        value: 1230,
      });
      expect(parseRoutineDurationInput('12,5', 'cardio')).toEqual({
        valid: true,
        value: 750,
      });
      expect(parseRoutineDurationInput('10:65', 'cardio').valid).toBe(false);
      expect(formatRoutineDurationDisplay(45, 'timed')).toBe('45');
      expect(formatRoutineDurationDisplay(1230, 'cardio')).toBe('20:30');
    });

    it('parses distance with Italian comma decimal to meters and formats back', () => {
      expect(parseRoutineDistanceToMeters('5,5', 'km')).toEqual({
        valid: true,
        value: 5500,
      });
      expect(parseRoutineDistanceToMeters('0', 'km').valid).toBe(false);
      expect(parseRoutineDistanceToMeters(',', 'km').valid).toBe(false);
      expect(formatRoutineDistanceDisplay(5500, 'km')).toBe('5.5');
    });
  });

  describe('parseTargetSetsJson & serializeTargetSetsJson', () => {
    it('round-trips valid sets and safely drops malformed entries without NaN', () => {
      const json = serializeTargetSetsJson([
        {
          id: 's1',
          setType: 'W',
          side: 'both',
          parentSetId: null,
          weightKg: 40,
          reps: 8,
          repsMax: null,
          rir: null,
          durationSec: null,
          distanceM: null,
        },
        {
          id: 's2',
          setType: 'N',
          side: 'both',
          parentSetId: null,
          weightKg: -20,
          reps: 8,
          repsMax: 10,
          rir: 2,
          durationSec: null,
          distanceM: null,
        },
      ]);

      const parsed = parseTargetSetsJson(json);
      expect(parsed).toHaveLength(2);
      expect(parsed[0].setType).toBe('W');
      expect(parsed[1].weightKg).toBe(-20);
      expect(parsed[1].reps).toBe(8);
      expect(parsed[1].repsMax).toBe(10);

      expect(parseTargetSetsJson('not valid json')).toEqual([]);
      expect(parseTargetSetsJson('{}')).toEqual([]);
    });
  });

  describe('countRoutineSetsSummary & extractTopRoutineMuscles', () => {
    it('excludes Warmup (W) and Drop-set (D) from working sets count while keeping total sets', () => {
      const summary = countRoutineSetsSummary([
        {
          trackingMode: 'strength',
          targetSets: [
            { setType: 'W', side: 'both', parentSetId: null },
            { setType: 'N', side: 'both', parentSetId: null },
            { setType: 'N', side: 'both', parentSetId: null },
            { setType: 'D', side: 'both', parentSetId: 'root' },
          ],
        },
        {
          trackingMode: 'dumbbell',
          targetSets: [
            { setType: 'N', side: 'left', parentSetId: null },
            { setType: 'N', side: 'right', parentSetId: null },
          ],
        },
        {
          trackingMode: 'cardio',
          targetSets: [{ setType: 'N', side: 'both', parentSetId: null }],
        },
      ]);

      expect(summary.totalSetsCount).toBe(7);
      expect(summary.workingSetsCount).toBe(3);
    });

    it('orders top muscles by frequency and caps at limit', () => {
      const top = extractTopRoutineMuscles(
        ['chest', 'triceps', 'chest', 'shoulders_front', 'triceps', 'chest'],
        2,
      );
      expect(top).toEqual(['chest', 'triceps']);
    });
  });

  describe('createDefaultTargetSets', () => {
    it('creates sensible defaults per trackingMode', () => {
      let n = 0;
      const factory = () => `id_${(n += 1)}`;
      const strengthSets = createDefaultTargetSets('strength', false, factory, 3);
      expect(strengthSets).toHaveLength(3);
      expect(strengthSets[0].reps).toBe(10);
      expect(strengthSets[0].side).toBe('both');

      const unilateralSets = createDefaultTargetSets('dumbbell', true, factory, 2);
      expect(unilateralSets[0].side).toBe('left');

      const timedSets = createDefaultTargetSets('timed', false, factory, 2);
      expect(timedSets[0].durationSec).toBe(45);
      expect(timedSets[0].reps).toBeNull();

      const cardioSets = createDefaultTargetSets('cardio', false, factory, 3);
      expect(cardioSets).toHaveLength(1);
    });
  });

  describe('Routine Editor validation helpers (validation.ts integration)', () => {
    it('sanitizes weight and reps range text cleanly', () => {
      expect(sanitizeRoutineWeightText('-25,5kg', false)).toBe('25,5');
      expect(sanitizeRoutineWeightText('-25,5kg', true)).toBe('-25,5');
      expect(sanitizeRoutineWeightText('+15.25', true)).toBe('+15.25');
      expect(sanitizeRoutineRepsRangeText('8–12abc')).toBe('8-12');
      expect(sanitizeRoutineRepsRangeText('-10')).toBe('10');
      expect(sanitizeRoutineRepsRangeText('8-10-12')).toBe('8-1012');
    });

    it('enforces load limits (<= 1000 kg and bodyweight assistance >= -userBodyWeightKg)', () => {
      expect(
        validateRoutineWeightDraft('', {
          trackingMode: 'strength',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }),
      ).toEqual({ ok: true, value: null });

      expect(
        validateRoutineWeightDraft('100,5', {
          trackingMode: 'strength',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }),
      ).toEqual({ ok: true, value: 100.5 });

      expect(
        validateRoutineWeightDraft('1200', {
          trackingMode: 'strength',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }).ok,
      ).toBe(false);

      expect(
        validateRoutineWeightDraft('-10', {
          trackingMode: 'strength',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }).ok,
      ).toBe(false);

      expect(
        validateRoutineWeightDraft('-25', {
          trackingMode: 'bodyweight',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }),
      ).toEqual({ ok: true, value: -25 });

      expect(
        validateRoutineWeightDraft('-85', {
          trackingMode: 'bodyweight',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }).ok,
      ).toBe(false);

      expect(
        validateRoutineWeightDraft('350', {
          trackingMode: 'bodyweight',
          weightUnit: 'kg',
          userBodyWeightKg: 80,
        }).ok,
      ).toBe(false);
    });

    it('validates reps ranges, durations, and distances within realistic bounds', () => {
      expect(validateRoutineRepsRangeDraft('8-12')).toEqual({
        ok: true,
        value: { reps: 8, repsMax: 12 },
      });
      expect(validateRoutineRepsRangeDraft('8-600').ok).toBe(false);
      expect(validateRoutineRepsRangeDraft('12-8').ok).toBe(false);
      expect(validateRoutineRepsRangeDraft('0').ok).toBe(false);

      expect(validateRoutineDurationDraft('45', 'timed')).toEqual({
        ok: true,
        value: 45,
      });
      expect(validateRoutineDurationDraft('100000', 'timed').ok).toBe(false);
      expect(validateRoutineDurationDraft('20:00', 'cardio')).toEqual({
        ok: true,
        value: 1200,
      });

      expect(validateRoutineDistanceDraft('5,0', 'km')).toEqual({
        ok: true,
        value: 5000,
      });
      expect(validateRoutineDistanceDraft('600', 'km').ok).toBe(false);
    });

    it('blocks routine save when any rest or planned set violates validation.ts limits', () => {
      const baseSet = {
        id: 's1',
        setType: 'N' as const,
        side: 'both' as const,
        parentSetId: null,
        weightKg: 100,
        reps: 8,
        repsMax: 10,
        rir: null,
        durationSec: null,
        distanceM: null,
      };

      expect(
        validateRoutineExercisesForSave(
          [
            {
              id: 'ex1',
              exerciseName: 'Panca Piana',
              trackingMode: 'strength',
              restSec: 120,
              warmupRestSec: 60,
              myoRestSec: 15,
              targetSets: [baseSet],
            },
          ],
          75,
        ).ok,
      ).toBe(true);

      // Weight > 1000 kg
      const tooHeavy = validateRoutineExercisesForSave(
        [
          {
            id: 'ex1',
            exerciseName: 'Panca Piana',
            trackingMode: 'strength',
            restSec: 120,
            warmupRestSec: 60,
            myoRestSec: 15,
            targetSets: [{ ...baseSet, weightKg: 1050 }],
          },
        ],
        75,
      );
      expect(tooHeavy.ok).toBe(false);

      // Bodyweight assistance < -userBodyWeightKg
      const overAssisted = validateRoutineExercisesForSave(
        [
          {
            id: 'ex2',
            exerciseName: 'Trazioni',
            trackingMode: 'bodyweight',
            restSec: 120,
            warmupRestSec: 60,
            myoRestSec: 15,
            targetSets: [{ ...baseSet, weightKg: -80 }],
          },
        ],
        75,
      );
      expect(overAssisted.ok).toBe(false);

      // Rest > 1800s
      const excessiveRest = validateRoutineExercisesForSave(
        [
          {
            id: 'ex1',
            exerciseName: 'Panca Piana',
            trackingMode: 'strength',
            restSec: 2400,
            warmupRestSec: 60,
            myoRestSec: 15,
            targetSets: [baseSet],
          },
        ],
        75,
      );
      expect(excessiveRest.ok).toBe(false);
    });
  });
});
