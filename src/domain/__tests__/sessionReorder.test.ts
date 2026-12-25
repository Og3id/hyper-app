import { describe, expect, it } from 'vitest';

import type { SessionSet } from '@/types/domain';
import {
  areTrackingModesCompatible,
  clampScrollOffsetForViewport,
  moveArrayItem,
  normalizeReorderedExercises,
  reorderExercises,
  resolveDragTargetIndex,
  sanitizeSetsForExerciseReplacement,
} from '../sessionReorder';

function makeSet(overrides: Partial<SessionSet> = {}): SessionSet {
  return {
    id: 'set-1',
    sessionExerciseId: 'se-1',
    parentSetId: null,
    setOrder: 0,
    setType: 'N',
    side: 'both',
    weightKg: 80,
    reps: 8,
    rir: 2,
    durationSec: null,
    distanceM: null,
    intensityValue: null,
    isCompleted: true,
    completedAtMs: 1_700_000_000_000,
    isPrWeight: true,
    isPrE1rm: true,
    isPrSetVolume: false,
    ...overrides,
  };
}

describe('sessionReorder domain logic', () => {
  it('reorders normal exercises and assigns contiguous sortOrder 0..N-1', () => {
    const existing = [
      { id: 'a', supersetGroupId: null },
      { id: 'b', supersetGroupId: null },
      { id: 'c', supersetGroupId: null },
    ];

    const result = normalizeReorderedExercises(existing, ['c', 'a', 'b']);

    expect(result.detachedSupersetGroupIds).toEqual([]);
    expect(result.entries).toEqual([
      { id: 'c', sortOrder: 0, supersetGroupId: null },
      { id: 'a', sortOrder: 1, supersetGroupId: null },
      { id: 'b', sortOrder: 2, supersetGroupId: null },
    ]);
  });

  it('preserves superset groups when members remain adjacent after moving or swapping internally', () => {
    const existing = [
      { id: 'a', supersetGroupId: 'ss-1' },
      { id: 'b', supersetGroupId: 'ss-1' },
      { id: 'c', supersetGroupId: null },
    ];

    const movedTogether = normalizeReorderedExercises(existing, [
      'c',
      'b',
      'a',
    ]);

    expect(movedTogether.detachedSupersetGroupIds).toEqual([]);
    expect(movedTogether.entries).toEqual([
      { id: 'c', sortOrder: 0, supersetGroupId: null },
      { id: 'b', sortOrder: 1, supersetGroupId: 'ss-1' },
      { id: 'a', sortOrder: 2, supersetGroupId: 'ss-1' },
    ]);
  });

  it('cleanly detaches a superset group when its exercises are no longer adjacent', () => {
    const existing = [
      { id: 'a', supersetGroupId: 'ss-1' },
      { id: 'b', supersetGroupId: 'ss-1' },
      { id: 'c', supersetGroupId: null },
      { id: 'd', supersetGroupId: 'ss-2' },
      { id: 'e', supersetGroupId: 'ss-2' },
    ];

    // Insert 'c' between 'a' and 'b', while keeping 'ss-2' intact
    const result = normalizeReorderedExercises(existing, [
      'a',
      'c',
      'b',
      'd',
      'e',
    ]);

    expect(result.detachedSupersetGroupIds).toEqual(['ss-1']);
    expect(result.entries).toEqual([
      { id: 'a', sortOrder: 0, supersetGroupId: null },
      { id: 'c', sortOrder: 1, supersetGroupId: null },
      { id: 'b', sortOrder: 2, supersetGroupId: null },
      { id: 'd', sortOrder: 3, supersetGroupId: 'ss-2' },
      { id: 'e', sortOrder: 4, supersetGroupId: 'ss-2' },
    ]);
  });

  it('cleanly detaches orphan superset groups with only 1 member', () => {
    const existing = [
      { id: 'a', supersetGroupId: 'ss-orphan' },
      { id: 'b', supersetGroupId: null },
    ];

    const result = normalizeReorderedExercises(existing, ['b', 'a']);

    expect(result.detachedSupersetGroupIds).toEqual(['ss-orphan']);
    expect(result.entries).toEqual([
      { id: 'b', sortOrder: 0, supersetGroupId: null },
      { id: 'a', sortOrder: 1, supersetGroupId: null },
    ]);
  });

  it('defensively ignores unknown or duplicate IDs and preserves omitted exercises', () => {
    const existing = [
      { id: 'a', supersetGroupId: null },
      { id: 'b', supersetGroupId: null },
      { id: 'c', supersetGroupId: null },
    ];

    const result = normalizeReorderedExercises(existing, [
      'unknown',
      'b',
      'b',
    ]);

    expect(result.entries.map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(result.entries.map((e) => e.sortOrder)).toEqual([0, 1, 2]);
  });

  it('moves array items immutably via moveArrayItem', () => {
    expect(moveArrayItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveArrayItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveArrayItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });

  it('reorders exercises immutably via reorderExercises and handles all index edge cases', () => {
    const original = ['ex-1', 'ex-2', 'ex-3', 'ex-4'];

    // Forward & backward moves
    expect(reorderExercises(original, 0, 3)).toEqual(['ex-2', 'ex-3', 'ex-4', 'ex-1']);
    expect(reorderExercises(original, 3, 1)).toEqual(['ex-1', 'ex-4', 'ex-2', 'ex-3']);
    expect(reorderExercises(original, 1, 2)).toEqual(['ex-1', 'ex-3', 'ex-2', 'ex-4']);
    // Immutability check
    expect(original).toEqual(['ex-1', 'ex-2', 'ex-3', 'ex-4']);

    // Edge cases: same index, empty, single element, negative, out-of-bounds, NaN, floats
    expect(reorderExercises(original, 2, 2)).toEqual(original);
    expect(reorderExercises([], 0, 1)).toEqual([]);
    expect(reorderExercises(['only'], 0, 0)).toEqual(['only']);
    expect(reorderExercises(original, -1, 2)).toEqual(original);
    expect(reorderExercises(original, 1, -2)).toEqual(original);
    expect(reorderExercises(original, 0, 4)).toEqual(original);
    expect(reorderExercises(original, 99, 0)).toEqual(original);
    expect(reorderExercises(original, Number.NaN, 1)).toEqual(original);
    expect(reorderExercises(original, 0, Number.POSITIVE_INFINITY)).toEqual(original);
    expect(reorderExercises(original, 0.5, 2)).toEqual(original);
  });

  it('resolves uniform-row drag target index with half-slot swap threshold and boundary clamping', () => {
    const slotHeight = 64; // 56px row + 8px gap

    // Stay in place while below half-slot threshold
    expect(
      resolveDragTargetIndex({
        fromIndex: 1,
        translationY: 31,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(1);
    expect(
      resolveDragTargetIndex({
        fromIndex: 1,
        translationY: -31,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(1);

    // Swap down once passing half of next slot
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: 32,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(1);
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: 130,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(2);

    // Swap up once passing half of previous slot
    expect(
      resolveDragTargetIndex({
        fromIndex: 3,
        translationY: -33,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(2);
    expect(
      resolveDragTargetIndex({
        fromIndex: 3,
        translationY: -128,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(1);

    // Top & bottom clamping
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: -300,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(0);
    expect(
      resolveDragTargetIndex({
        fromIndex: 2,
        translationY: -999,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(0);
    expect(
      resolveDragTargetIndex({
        fromIndex: 3,
        translationY: 300,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(3);
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: 999,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(3);

    // Single-element and empty list edge cases
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: 120,
        itemCount: 1,
        slotHeight,
      }),
    ).toBe(0);
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: -120,
        itemCount: 1,
        slotHeight,
      }),
    ).toBe(0);
    expect(
      resolveDragTargetIndex({
        fromIndex: 0,
        translationY: 50,
        itemCount: 0,
        slotHeight,
      }),
    ).toBe(0);

    // Defensive non-finite / invalid slotHeight
    expect(
      resolveDragTargetIndex({
        fromIndex: 2,
        translationY: Number.NaN,
        itemCount: 4,
        slotHeight,
      }),
    ).toBe(2);
    expect(
      resolveDragTargetIndex({
        fromIndex: 2,
        translationY: 80,
        itemCount: 4,
        slotHeight: 0,
      }),
    ).toBe(2);
  });

  it('clamps scroll offset cleanly into visible viewport bounds when list shrinks', () => {
    expect(clampScrollOffsetForViewport(1200, 300, 600)).toBe(0);
    expect(clampScrollOffsetForViewport(1200, 750, 600)).toBe(150);
    expect(clampScrollOffsetForViewport(120, 750, 600)).toBe(120);
    expect(clampScrollOffsetForViewport(-40, 750, 600)).toBe(0);
    expect(clampScrollOffsetForViewport(Number.NaN, 750, 600)).toBe(0);
  });
});

describe('exercise replacement compatibility and set sanitization', () => {
  it('treats strength <-> dumbbell and identical modes as compatible', () => {
    expect(areTrackingModesCompatible('strength', 'dumbbell')).toBe(true);
    expect(areTrackingModesCompatible('dumbbell', 'strength')).toBe(true);
    expect(areTrackingModesCompatible('bodyweight', 'bodyweight')).toBe(true);
    expect(areTrackingModesCompatible('strength', 'timed')).toBe(false);
    expect(areTrackingModesCompatible('strength', 'cardio')).toBe(false);
    expect(areTrackingModesCompatible('bodyweight', 'strength')).toBe(false);
  });

  it('preserves sets between compatible modes while resetting side if non-unilateral and clearing PR flags', () => {
    const sets = [makeSet({ side: 'left', weightKg: 40, reps: 10 })];
    const sanitized = sanitizeSetsForExerciseReplacement({
      sets,
      fromMode: 'dumbbell',
      toMode: 'strength',
      toIsUnilateral: false,
      userBodyWeightKg: 80,
    });

    expect(sanitized[0]).toMatchObject({
      side: 'both',
      weightKg: 40,
      reps: 10,
      isCompleted: true,
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
    });
  });

  it('strips negative assisted loads when transitioning out of bodyweight to strength', () => {
    const sets = [makeSet({ weightKg: -20, reps: 10, isCompleted: true })];
    const sanitized = sanitizeSetsForExerciseReplacement({
      sets,
      fromMode: 'bodyweight',
      toMode: 'strength',
      toIsUnilateral: false,
      userBodyWeightKg: 80,
    });

    expect(sanitized[0].weightKg).toBeNull();
    expect(sanitized[0].reps).toBe(10);
    expect(sanitized[0].isCompleted).toBe(false);
  });

  it('cleanly adapts strength sets to timed/cardio without incoherent fields or NaN', () => {
    const sets = [
      makeSet({ setType: 'D', parentSetId: 'root', weightKg: 100, reps: 8 }),
    ];

    const toTimed = sanitizeSetsForExerciseReplacement({
      sets,
      fromMode: 'strength',
      toMode: 'timed',
      toIsUnilateral: false,
      userBodyWeightKg: 80,
    });
    expect(toTimed[0]).toMatchObject({
      setType: 'N',
      parentSetId: null,
      weightKg: null,
      reps: null,
      durationSec: null,
      isCompleted: false,
      completedAtMs: null,
    });

    const toCardio = sanitizeSetsForExerciseReplacement({
      sets,
      fromMode: 'strength',
      toMode: 'cardio',
      toIsUnilateral: false,
      userBodyWeightKg: 80,
    });
    expect(toCardio[0]).toMatchObject({
      setType: 'N',
      parentSetId: null,
      weightKg: null,
      reps: null,
      rir: null,
      durationSec: null,
      distanceM: null,
      intensityValue: null,
      isCompleted: false,
      completedAtMs: null,
    });
  });
});
