import {
  validateDistanceM,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
  validateRir,
} from '@/domain/validation';
import type { SessionSet, SetType, Side, TrackingMode } from '@/types/domain';

export interface ReorderableSessionExercise {
  readonly id: string;
  readonly supersetGroupId: string | null;
}

export interface NormalizedExerciseOrderEntry {
  readonly id: string;
  readonly sortOrder: number;
  readonly supersetGroupId: string | null;
}

export interface NormalizeReorderedExercisesResult {
  readonly entries: readonly NormalizedExerciseOrderEntry[];
  readonly detachedSupersetGroupIds: readonly string[];
}

/**
 * Pure immutable array item move helper.
 */
export function moveArrayItem<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    items.length <= 1 ||
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Pure immutable exercise list reorder helper (`reorderExercises(list, fromIndex, toIndex)`).
 * Safely handles edge cases (empty list, single item, out-of-bounds, non-integer, or identical indices)
 * without ever mutating the input array.
 */
export function reorderExercises<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  return moveArrayItem(list, fromIndex, toIndex);
}

export interface ResolveDragTargetIndexParams {
  /** Starting slot index of the dragged item (0..itemCount - 1) */
  readonly fromIndex: number;
  /** Vertical finger translation in points since drag started */
  readonly translationY: number;
  /** Total number of items in the list */
  readonly itemCount: number;
  /** Uniform slot pitch (rowHeight + rowGap) in points */
  readonly slotHeight: number;
}

/**
 * Pure target-slot calculation for uniform-height vertical drag & drop.
 * Triggers a swap as soon as the dragged row crosses half of an adjacent slot
 * and strictly clamps within `[0, itemCount - 1]`.
 * Marked as a Reanimated worklet so the UI thread runs the exact same tested logic.
 */
export function resolveDragTargetIndex(
  params: ResolveDragTargetIndexParams,
): number {
  'worklet';
  const { fromIndex, translationY, itemCount, slotHeight } = params;
  if (!Number.isFinite(itemCount) || itemCount <= 1) {
    return 0;
  }
  const safeCount = Math.floor(itemCount);
  const clampedFrom = Number.isFinite(fromIndex)
    ? Math.max(0, Math.min(safeCount - 1, Math.round(fromIndex)))
    : 0;
  if (
    !Number.isFinite(slotHeight) ||
    slotHeight <= 0 ||
    !Number.isFinite(translationY)
  ) {
    return clampedFrom;
  }
  const startTop = clampedFrom * slotHeight;
  const maxTop = (safeCount - 1) * slotHeight;
  const clampedTop = Math.max(0, Math.min(maxTop, startTop + translationY));
  return Math.max(
    0,
    Math.min(safeCount - 1, Math.round(clampedTop / slotHeight)),
  );
}

/**
 * Clamps a vertical scroll offset safely inside the scrollable range
 * `[0, max(0, contentHeight - viewportHeight)]` when a list shrinks or resizes.
 */
export function clampScrollOffsetForViewport(
  currentOffsetY: number,
  contentHeight: number,
  viewportHeight: number,
): number {
  if (!Number.isFinite(currentOffsetY) || currentOffsetY <= 0) {
    return 0;
  }
  const safeContent = Number.isFinite(contentHeight)
    ? Math.max(0, contentHeight)
    : 0;
  const safeViewport = Number.isFinite(viewportHeight)
    ? Math.max(0, viewportHeight)
    : 0;
  const maxOffset = Math.max(0, safeContent - safeViewport);
  return Math.min(currentOffsetY, maxOffset);
}

/**
 * Validates and normalizes a new exercise ordering in a session:
 * - Produces clean sequential sortOrder (0..N-1) while ignoring duplicates/unknown IDs
 *   and preserving any omitted existing exercises at the end.
 * - Guarantees superset adjacency integrity: if exercises sharing a `supersetGroupId`
 *   are no longer contiguous after reordering, or if a group has fewer than 2 members,
 *   the affected `supersetGroupId` is cleanly detached (set to null) so broken supersets
 *   never exist.
 */
export function normalizeReorderedExercises(
  existingExercises: readonly ReorderableSessionExercise[],
  orderedIds: readonly string[],
): NormalizeReorderedExercisesResult {
  if (existingExercises.length === 0) {
    return { entries: [], detachedSupersetGroupIds: [] };
  }

  const byId = new Map<string, ReorderableSessionExercise>();
  for (const item of existingExercises) {
    byId.set(item.id, item);
  }

  const orderedItems: ReorderableSessionExercise[] = [];
  const seen = new Set<string>();

  for (const id of orderedIds) {
    if (seen.has(id)) {
      continue;
    }
    const found = byId.get(id);
    if (found) {
      seen.add(id);
      orderedItems.push(found);
    }
  }

  // Defensive: append any existing item not listed in orderedIds in its original order
  for (const item of existingExercises) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      orderedItems.push(item);
    }
  }

  const indicesByGroup = new Map<string, number[]>();
  for (let i = 0; i < orderedItems.length; i += 1) {
    const groupId = orderedItems[i].supersetGroupId;
    if (!groupId) {
      continue;
    }
    const list = indicesByGroup.get(groupId);
    if (list) {
      list.push(i);
    } else {
      indicesByGroup.set(groupId, [i]);
    }
  }

  const detachedSet = new Set<string>();
  const detachedSupersetGroupIds: string[] = [];

  for (const [groupId, indices] of indicesByGroup.entries()) {
    const isOrphan = indices.length < 2;
    let isContiguous = true;
    for (let k = 1; k < indices.length; k += 1) {
      if (indices[k] !== indices[k - 1] + 1) {
        isContiguous = false;
        break;
      }
    }

    if (isOrphan || !isContiguous) {
      detachedSet.add(groupId);
      detachedSupersetGroupIds.push(groupId);
    }
  }

  const entries: NormalizedExerciseOrderEntry[] = orderedItems.map(
    (item, idx) => ({
      id: item.id,
      sortOrder: idx,
      supersetGroupId:
        item.supersetGroupId && !detachedSet.has(item.supersetGroupId)
          ? item.supersetGroupId
          : null,
    }),
  );

  return {
    entries,
    detachedSupersetGroupIds,
  };
}

/**
 * Returns true if switching between two tracking modes preserves the same set schema
 * without incompatible loss of meaning (`strength` <-> `dumbbell`, or identical mode).
 */
export function areTrackingModesCompatible(
  fromMode: TrackingMode,
  toMode: TrackingMode,
): boolean {
  if (fromMode === toMode) {
    return true;
  }
  return (
    (fromMode === 'strength' && toMode === 'dumbbell') ||
    (fromMode === 'dumbbell' && toMode === 'strength')
  );
}

export interface SanitizedReplacedSetFields {
  readonly id: string;
  readonly parentSetId: string | null;
  readonly setType: SetType;
  readonly side: Side;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly intensityValue: number | null;
  readonly isCompleted: boolean;
  readonly completedAtMs: number | null;
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
}

export interface SanitizeSetsForReplacementParams {
  readonly sets: readonly SessionSet[];
  readonly fromMode: TrackingMode;
  readonly toMode: TrackingMode;
  readonly toIsUnilateral: boolean;
  readonly userBodyWeightKg: number | null;
}

function isResistanceMode(mode: TrackingMode): boolean {
  return mode === 'strength' || mode === 'dumbbell' || mode === 'bodyweight';
}

/**
 * Sanitizes existing session sets when an exercise is replaced with another exercise.
 * Uses centralized validation rules so no incompatible fields, negative non-BW loads,
 * invalid unilateral sides, or NaN values are ever persisted.
 */
export function sanitizeSetsForExerciseReplacement(
  params: SanitizeSetsForReplacementParams,
): SanitizedReplacedSetFields[] {
  const { sets, fromMode, toMode, toIsUnilateral, userBodyWeightKg } = params;
  const compatible = areTrackingModesCompatible(fromMode, toMode);
  const toResistance = isResistanceMode(toMode);

  const validSetIds = new Set(sets.map((s) => s.id));

  return sets.map((s, idx) => {
    const nextSide: Side = toIsUnilateral
      ? s.side === 'left' || s.side === 'right'
        ? s.side
        : idx % 2 === 0
          ? 'left'
          : 'right'
      : 'both';

    let nextSetType: SetType = s.setType;
    let nextParentSetId: string | null =
      s.parentSetId && validSetIds.has(s.parentSetId) ? s.parentSetId : null;

    if (!toResistance) {
      if (nextSetType === 'D' || nextSetType === 'M' || nextSetType === 'F') {
        nextSetType = 'N';
      }
      nextParentSetId = null;
    } else if (!compatible) {
      if (nextSetType === 'D' || nextSetType === 'M') {
        nextSetType = 'N';
      }
      nextParentSetId = null;
    }

    let nextWeightKg: number | null = null;
    let nextReps: number | null = null;
    let nextRir: number | null = null;
    let nextDurationSec: number | null = null;
    let nextDistanceM: number | null = null;
    let nextIntensityValue: number | null = null;

    if (toMode === 'strength' || toMode === 'dumbbell') {
      if (s.weightKg !== null && s.weightKg >= 0) {
        const res = validateLoadKg(s.weightKg, {
          trackingMode: toMode,
          userBodyWeightKg,
        });
        nextWeightKg = res.ok ? res.value : null;
      }
      if (s.reps !== null) {
        const res = validateReps(s.reps);
        nextReps = res.ok ? res.value : null;
      }
      if (s.rir !== null) {
        const res = validateRir(s.rir);
        nextRir = res.ok ? res.value : null;
      }
    } else if (toMode === 'bodyweight') {
      if (compatible && s.weightKg !== null) {
        const res = validateLoadKg(s.weightKg, {
          trackingMode: 'bodyweight',
          userBodyWeightKg,
        });
        nextWeightKg = res.ok ? res.value : null;
      }
      if (s.reps !== null) {
        const res = validateReps(s.reps);
        nextReps = res.ok ? res.value : null;
      }
      if (compatible && s.rir !== null) {
        const res = validateRir(s.rir);
        nextRir = res.ok ? res.value : null;
      }
    } else if (toMode === 'timed') {
      if (compatible && s.weightKg !== null) {
        const res = validateLoadKg(s.weightKg, {
          trackingMode: 'timed',
          userBodyWeightKg,
        });
        nextWeightKg = res.ok ? res.value : null;
      }
      if (s.durationSec !== null) {
        const res = validateDurationSec(s.durationSec);
        nextDurationSec = res.ok ? res.value : null;
      }
      if (compatible && s.rir !== null) {
        const res = validateRir(s.rir);
        nextRir = res.ok ? res.value : null;
      }
    } else if (toMode === 'cardio') {
      if (s.durationSec !== null) {
        const res = validateDurationSec(s.durationSec);
        nextDurationSec = res.ok ? res.value : null;
      }
      if (compatible && s.distanceM !== null) {
        const res = validateDistanceM(s.distanceM);
        nextDistanceM = res.ok ? res.value : null;
      }
      if (compatible && s.intensityValue !== null) {
        const res = validateIntensity(s.intensityValue);
        nextIntensityValue = res.ok ? res.value : null;
      }
    }

    let canRemainCompleted = compatible && s.isCompleted;
    if (canRemainCompleted) {
      if (toMode === 'strength' || toMode === 'dumbbell') {
        canRemainCompleted = nextWeightKg !== null && nextReps !== null;
      } else if (toMode === 'bodyweight') {
        canRemainCompleted = nextReps !== null;
      } else if (toMode === 'timed') {
        canRemainCompleted = nextDurationSec !== null;
      } else if (toMode === 'cardio') {
        canRemainCompleted =
          nextDurationSec !== null || nextDistanceM !== null;
      }
    }

    return {
      id: s.id,
      parentSetId: nextParentSetId,
      setType: nextSetType,
      side: nextSide,
      weightKg: nextWeightKg,
      reps: nextReps,
      rir: nextRir,
      durationSec: nextDurationSec,
      distanceM: nextDistanceM,
      intensityValue: nextIntensityValue,
      isCompleted: canRemainCompleted,
      completedAtMs: canRemainCompleted ? s.completedAtMs : null,
      isPrWeight: false,
      isPrE1rm: false,
      isPrSetVolume: false,
    };
  });
}
