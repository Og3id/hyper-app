import { describe, expect, it } from 'vitest';

import { resolveAutoStartRest } from '../clock';
import {
  calculateDropSetWeightKg,
  computeSupersetBadgeMap,
  formatRestDurationCompact,
  formatRirBadgeLabel,
  groupAdjacentSupersetExercises,
  matchPreviousSetsForPrefill,
  parseWeightInputToKg,
  resolveDropClusterPendingState,
  resolveInitialSessionSetPrefill,
  stepRepsValue,
  stepWeightValue,
  toggleBodyweightSign,
} from '../sessionTools';
import { calculateSetVolumeKg } from '../volume';

describe('sessionTools domain helpers', () => {
  describe('parseWeightInputToKg & stepWeightValue', () => {
    it('parses kg and lb inputs consistently and rejects negative for non-bodyweight', () => {
      expect(parseWeightInputToKg('82,5', 'kg', false)).toEqual({
        valid: true,
        value: 82.5,
      });
      expect(parseWeightInputToKg('-20', 'kg', false)).toEqual({
        valid: false,
        value: null,
      });
      expect(parseWeightInputToKg('-20', 'kg', true)).toEqual({
        valid: true,
        value: -20,
      });
      expect(parseWeightInputToKg('-', 'kg', true)).toEqual({
        valid: false,
        value: null,
      });
      expect(parseWeightInputToKg('100', 'lb', false)).toEqual({
        valid: true,
        value: 45.36,
      });
    });

    it('steps weight cleanly in kg (+2.5/-2.5) and lb (+5/-5)', () => {
      expect(
        stepWeightValue({
          currentWeightKg: 80,
          deltaDisplay: 2.5,
          unit: 'kg',
          allowNegative: false,
        }),
      ).toEqual({ weightKg: 82.5, displayText: '82.5' });

      expect(
        stepWeightValue({
          currentWeightKg: 1,
          deltaDisplay: -2.5,
          unit: 'kg',
          allowNegative: false,
        }),
      ).toEqual({ weightKg: 0, displayText: '0' });

      expect(
        stepWeightValue({
          currentWeightKg: 0,
          deltaDisplay: -2.5,
          unit: 'kg',
          allowNegative: true,
        }),
      ).toEqual({ weightKg: -2.5, displayText: '-2.5' });

      const lbStep = stepWeightValue({
        currentWeightKg: 45.36, // ~100 lb
        deltaDisplay: 5,
        unit: 'lb',
        allowNegative: false,
      });
      expect(lbStep.displayText).toBe('105');
      expect(lbStep.weightKg).toBe(47.63);
    });

    it('toggles bodyweight sign cleanly (-20 <-> +20 and empty <-> -)', () => {
      expect(
        toggleBodyweightSign({
          currentWeightKg: -20,
          currentDraft: '-20',
          unit: 'kg',
        }),
      ).toEqual({ weightKg: 20, displayText: '+20', shouldPersist: true });

      expect(
        toggleBodyweightSign({
          currentWeightKg: 20,
          currentDraft: '+20',
          unit: 'kg',
        }),
      ).toEqual({ weightKg: -20, displayText: '-20', shouldPersist: true });

      expect(
        toggleBodyweightSign({
          currentWeightKg: null,
          currentDraft: '',
          unit: 'kg',
        }),
      ).toEqual({ weightKg: null, displayText: '-', shouldPersist: false });

      expect(
        toggleBodyweightSign({
          currentWeightKg: null,
          currentDraft: '-',
          unit: 'kg',
        }),
      ).toEqual({ weightKg: null, displayText: '', shouldPersist: false });
    });

    it('steps reps, clamping at 0 when uncompleted and at 1 when completed', () => {
      expect(stepRepsValue(8, 1)).toEqual({ reps: 9, displayText: '9' });
      expect(stepRepsValue(0, -1)).toEqual({ reps: 0, displayText: '0' });
      expect(stepRepsValue(1, -1, { isCompleted: false })).toEqual({
        reps: 0,
        displayText: '0',
      });
      expect(stepRepsValue(1, -1, { isCompleted: true })).toEqual({
        reps: 1,
        displayText: '1',
      });
      expect(stepRepsValue(2, -1, { isCompleted: true })).toEqual({
        reps: 1,
        displayText: '1',
      });
      expect(stepRepsValue(null, 1)).toEqual({ reps: 1, displayText: '1' });
    });
  });

  describe('calculateDropSetWeightKg', () => {
    it('reduces load by ~20% with clean rounding in kg and lb', () => {
      expect(calculateDropSetWeightKg(100, 'kg')).toBe(80);
      expect(calculateDropSetWeightKg(75, 'kg')).toBe(60);
      expect(calculateDropSetWeightKg(22.5, 'kg')).toBe(17.5);
      expect(calculateDropSetWeightKg(12.5, 'kg')).toBe(10);
      expect(calculateDropSetWeightKg(null, 'kg')).toBeNull();
      expect(calculateDropSetWeightKg(0, 'kg')).toBeNull();

      // 100 lb (45.36 kg) -> 80 lb (36.29 kg)
      expect(calculateDropSetWeightKg(45.36, 'lb')).toBe(36.29);
    });
  });

  describe('resolveDropClusterPendingState & auto-start rest integration', () => {
    it('tracks mother -> intermediate drop -> final drop accurately', () => {
      const cluster = [
        { id: 'm1', setType: 'N' as const, parentSetId: null, isCompleted: true },
        { id: 'd1', setType: 'D' as const, parentSetId: 'm1', isCompleted: false },
        { id: 'd2', setType: 'D' as const, parentSetId: 'm1', isCompleted: false },
      ];

      // Completing mother while d1 & d2 are pending -> true (no rest yet)
      expect(resolveDropClusterPendingState(cluster, 'm1')).toBe(true);
      expect(
        resolveAutoStartRest({
          autoStartEnabled: true,
          setType: 'N',
          restSec: 90,
          warmupRestSec: 60,
          myoRestSec: 15,
          hasPendingDropChildren: resolveDropClusterPendingState(cluster, 'm1'),
        }),
      ).toEqual({ shouldStart: false, durationSec: 0, reason: 'drop_set' });

      // Completing d1 while d2 is still pending -> true (no rest yet)
      const afterD1 = cluster.map((s) =>
        s.id === 'd1' ? { ...s, isCompleted: true } : s,
      );
      expect(resolveDropClusterPendingState(afterD1, 'd1')).toBe(true);
      expect(
        resolveAutoStartRest({
          autoStartEnabled: true,
          setType: 'D',
          restSec: 90,
          warmupRestSec: 60,
          myoRestSec: 15,
          hasPendingDropChildren: resolveDropClusterPendingState(afterD1, 'd1'),
        }),
      ).toEqual({ shouldStart: false, durationSec: 0, reason: 'drop_set' });

      // Completing final drop d2 -> false (auto-start rest!)
      const afterD2 = afterD1.map((s) =>
        s.id === 'd2' ? { ...s, isCompleted: true } : s,
      );
      expect(resolveDropClusterPendingState(afterD2, 'd2')).toBe(false);
      expect(
        resolveAutoStartRest({
          autoStartEnabled: true,
          setType: 'D',
          restSec: 90,
          warmupRestSec: 60,
          myoRestSec: 15,
          hasPendingDropChildren: resolveDropClusterPendingState(afterD2, 'd2'),
        }),
      ).toEqual({
        shouldStart: true,
        durationSec: 90,
        reason: 'drop_cluster_complete',
      });
    });

    it('returns undefined for normal sets with no drop children', () => {
      const sets = [
        { id: 's1', setType: 'N' as const, parentSetId: null, isCompleted: true },
        { id: 's2', setType: 'N' as const, parentSetId: null, isCompleted: false },
      ];
      expect(resolveDropClusterPendingState(sets, 's1')).toBeUndefined();
    });
  });

  describe('superset badge & visual grouping', () => {
    it('labels a single superset as SS A / SS B and groups adjacent items', () => {
      const exercises = [
        { id: 'e1', supersetGroupId: 'g1' },
        { id: 'e2', supersetGroupId: 'g1' },
        { id: 'e3', supersetGroupId: null },
      ];

      const badges = computeSupersetBadgeMap(exercises);
      expect(badges.e1.label).toBe('SS A');
      expect(badges.e2.label).toBe('SS B');
      expect(badges.e3).toBeUndefined();

      const groups = groupAdjacentSupersetExercises(exercises);
      expect(groups).toHaveLength(2);
      expect(groups[0].supersetGroupId).toBe('g1');
      expect(groups[0].items.map((x) => x.id)).toEqual(['e1', 'e2']);
      expect(groups[1].items.map((x) => x.id)).toEqual(['e3']);
    });

    it('numbers multiple distinct supersets cleanly and ignores single-member orphans', () => {
      const exercises = [
        { id: 'e1', supersetGroupId: 'g1' },
        { id: 'e2', supersetGroupId: 'g1' },
        { id: 'e3', supersetGroupId: 'orphan' },
        { id: 'e4', supersetGroupId: 'g2' },
        { id: 'e5', supersetGroupId: 'g2' },
      ];

      const badges = computeSupersetBadgeMap(exercises);
      expect(badges.e1.label).toBe('SS1 A');
      expect(badges.e2.label).toBe('SS1 B');
      expect(badges.e3).toBeUndefined();
      expect(badges.e4.label).toBe('SS2 A');
      expect(badges.e5.label).toBe('SS2 B');
    });
  });

  describe('formatting helpers', () => {
    it('formats RIR and rest durations cleanly', () => {
      expect(formatRirBadgeLabel(null)).toBe('RIR');
      expect(formatRirBadgeLabel(0)).toBe('RIR 0');
      expect(formatRirBadgeLabel(2)).toBe('RIR 2');
      expect(formatRirBadgeLabel(4)).toBe('RIR 4+');
      expect(formatRirBadgeLabel(5)).toBe('RIR 4+');

      expect(formatRestDurationCompact(0)).toBe('Off');
      expect(formatRestDurationCompact(90)).toBe('1:30');
      expect(formatRestDurationCompact(120)).toBe('2:00');
    });
  });

  describe('resolveInitialSessionSetPrefill & matchPreviousSetsForPrefill (R20B)', () => {
    it('prefills previous kg while leaving reps empty (null / "") so placeholder is never treated as confirmed', () => {
      const prefill = resolveInitialSessionSetPrefill({
        trackingMode: 'strength',
        previousWeightKg: 82.5,
        previousReps: 10,
        plannedWeightKg: 80,
        plannedReps: 8,
      });

      expect(prefill).toEqual({
        weightKg: 82.5,
        reps: null,
        repsDraftText: '',
      });

      // Even if someone attempted volume calculation before entering reps, volume must stay 0
      expect(
        calculateSetVolumeKg(
          {
            setType: 'N',
            weightKg: prefill.weightKg,
            reps: prefill.reps,
            isCompleted: true,
          },
          { trackingMode: 'strength' },
        ),
      ).toBe(0);
    });

    it('falls back to planned template kg when no previous history exists, still keeping reps empty', () => {
      const prefill = resolveInitialSessionSetPrefill({
        trackingMode: 'dumbbell',
        previousWeightKg: null,
        plannedWeightKg: 24,
        plannedReps: 12,
      });

      expect(prefill).toEqual({
        weightKg: 24,
        reps: null,
        repsDraftText: '',
      });
    });

    it('preserves signed bodyweight loads, rejects negative strength loads, and skips kg on cardio', () => {
      expect(
        resolveInitialSessionSetPrefill({
          trackingMode: 'bodyweight',
          previousWeightKg: -15,
          previousReps: 8,
        }),
      ).toEqual({ weightKg: -15, reps: null, repsDraftText: '' });

      expect(
        resolveInitialSessionSetPrefill({
          trackingMode: 'strength',
          previousWeightKg: -15,
          plannedWeightKg: 60,
          previousReps: 8,
        }),
      ).toEqual({ weightKg: 60, reps: null, repsDraftText: '' });

      expect(
        resolveInitialSessionSetPrefill({
          trackingMode: 'cardio',
          previousWeightKg: 50,
          previousReps: 10,
        }),
      ).toEqual({ weightKg: null, reps: null, repsDraftText: '' });
    });

    it('matches warmups to warmups and working sets to working sets while skipping drop children', () => {
      const planned = [
        { setType: 'W' as const, parentSetId: null },
        { setType: 'N' as const, parentSetId: null },
        { setType: 'D' as const, parentSetId: 'parent-1' },
        { setType: 'N' as const, parentSetId: null },
      ];
      const previous = [
        { setType: 'W' as const, weightKg: 40, reps: 12 },
        { setType: 'N' as const, weightKg: 80, reps: 8 },
        { setType: 'N' as const, weightKg: 85, reps: 6 },
      ];

      const matched = matchPreviousSetsForPrefill(planned, previous);
      expect(matched[0]?.weightKg).toBe(40);
      expect(matched[1]?.weightKg).toBe(80);
      expect(matched[2]).toBeUndefined();
      expect(matched[3]?.weightKg).toBe(85);
    });
  });
});
