import {
  kgToLb,
  lbToKg,
  roundClean,
  type WeightUnit,
} from './units';
import type { DomainSetType } from './volume';

export interface ParsedNumericInput {
  readonly valid: boolean;
  readonly value: number | null;
}

export interface DropClusterSetLike {
  readonly id: string;
  readonly setType: DomainSetType;
  readonly parentSetId: string | null;
  readonly isCompleted: boolean;
}

export interface SupersetExerciseLike {
  readonly id: string;
  readonly supersetGroupId: string | null;
}

export interface SupersetBadgeInfo {
  readonly groupId: string;
  readonly groupIndex: number;
  readonly memberIndex: number;
  readonly label: string;
  readonly isFirstInGroup: boolean;
  readonly isLastInGroup: boolean;
}

export interface SupersetVisualGroup<T extends SupersetExerciseLike> {
  readonly supersetGroupId: string | null;
  readonly items: readonly T[];
}

export const RIR_QUICK_OPTIONS: readonly {
  readonly value: number | null;
  readonly label: string;
}[] = [
  { value: null, label: '—' },
  { value: 0, label: '0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4+' },
];

export function formatRirBadgeLabel(rir: number | null): string {
  if (rir === null || !Number.isFinite(rir)) {
    return 'RIR';
  }
  if (rir >= 4) {
    return 'RIR 4+';
  }
  return `RIR ${roundClean(rir, 1)}`;
}

export function formatWeightInputDisplay(
  weightKg: number | null,
  unit: WeightUnit,
  signed = false,
): string {
  if (weightKg === null || !Number.isFinite(weightKg)) {
    return '';
  }
  const value =
    unit === 'lb' ? kgToLb(weightKg, 1) : roundClean(weightKg, 2);
  if (signed && value > 0) {
    return `+${String(value)}`;
  }
  return String(value);
}

export function parseWeightInputToKg(
  raw: string,
  unit: WeightUnit,
  allowNegative: boolean,
): ParsedNumericInput {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (
    trimmed === '-' ||
    trimmed === '+' ||
    trimmed === '.' ||
    trimmed === '-.' ||
    trimmed === '+.'
  ) {
    return { valid: false, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { valid: false, value: null };
  }
  if (!allowNegative && parsed < 0) {
    return { valid: false, value: null };
  }
  const inKg =
    unit === 'lb'
      ? parsed < 0
        ? -lbToKg(Math.abs(parsed), 2)
        : lbToKg(parsed, 2)
      : roundClean(parsed, 2);
  return { valid: true, value: inKg };
}

export function getQuickWeightStep(unit: WeightUnit): number {
  return unit === 'lb' ? 5 : 2.5;
}

/**
 * Steps a weight value in the active display unit and converts back to kg
 * using the exact same rounding path as `parseWeightInputToKg`.
 */
export function stepWeightValue(params: {
  currentWeightKg: number | null;
  deltaDisplay: number;
  unit: WeightUnit;
  allowNegative: boolean;
}): { readonly weightKg: number | null; readonly displayText: string } {
  const { currentWeightKg, deltaDisplay, unit, allowNegative } = params;
  const currentDisplay =
    currentWeightKg !== null && Number.isFinite(currentWeightKg)
      ? unit === 'lb'
        ? kgToLb(currentWeightKg, 1)
        : roundClean(currentWeightKg, 2)
      : 0;

  let nextDisplay = roundClean(currentDisplay + deltaDisplay, 2);
  if (!allowNegative && nextDisplay < 0) {
    nextDisplay = 0;
  }

  const rawText =
    allowNegative && nextDisplay > 0
      ? `+${String(nextDisplay)}`
      : String(nextDisplay);
  const parsed = parseWeightInputToKg(rawText, unit, allowNegative);
  const nextKg = parsed.valid ? parsed.value : currentWeightKg;
  const formatted = formatWeightInputDisplay(nextKg, unit, allowNegative);

  return {
    weightKg: nextKg,
    displayText: formatted,
  };
}

/**
 * Toggles the sign of a bodyweight load (e.g. -20 <-> +20).
 * If current weight is null/0, toggles the draft sign prefix '-' <-> ''.
 */
export function toggleBodyweightSign(params: {
  currentWeightKg: number | null;
  currentDraft: string;
  unit: WeightUnit;
}): {
  readonly weightKg: number | null;
  readonly displayText: string;
  readonly shouldPersist: boolean;
} {
  const { currentWeightKg, currentDraft, unit } = params;
  const trimmed = currentDraft.trim();

  if (
    currentWeightKg !== null &&
    Number.isFinite(currentWeightKg) &&
    currentWeightKg !== 0
  ) {
    const currentDisplay =
      unit === 'lb'
        ? kgToLb(currentWeightKg, 1)
        : roundClean(currentWeightKg, 2);
    const invertedDisplay = roundClean(-currentDisplay, 2);
    const rawText =
      invertedDisplay > 0
        ? `+${String(invertedDisplay)}`
        : String(invertedDisplay);
    const parsed = parseWeightInputToKg(rawText, unit, true);
    const nextKg = parsed.valid ? parsed.value : -currentWeightKg;
    return {
      weightKg: nextKg,
      displayText: formatWeightInputDisplay(nextKg, unit, true),
      shouldPersist: true,
    };
  }

  if (trimmed === '-') {
    return { weightKg: null, displayText: '', shouldPersist: false };
  }
  return { weightKg: null, displayText: '-', shouldPersist: false };
}

/**
 * Steps reps by delta (+1 / -1), clamped at >= 1 when the set is already completed
 * (to prevent silently uncompleting a set on an accidental tap) and >= 0 otherwise.
 */
export function stepRepsValue(
  currentReps: number | null,
  delta: number,
  options?: { readonly isCompleted?: boolean },
): { readonly reps: number; readonly displayText: string } {
  const minReps = options?.isCompleted ? 1 : 0;
  const base =
    currentReps !== null && Number.isFinite(currentReps) && currentReps > 0
      ? Math.round(currentReps)
      : 0;
  const next = Math.max(minReps, base + Math.round(delta));
  return {
    reps: next,
    displayText: String(next),
  };
}

/**
 * Computes a clean suggested weight (~20% drop) for a newly added Drop-set ('D').
 */
export function calculateDropSetWeightKg(
  sourceWeightKg: number | null,
  unit: WeightUnit = 'kg',
): number | null {
  if (
    sourceWeightKg === null ||
    !Number.isFinite(sourceWeightKg) ||
    sourceWeightKg <= 0
  ) {
    return null;
  }

  if (unit === 'lb') {
    const sourceLb = kgToLb(sourceWeightKg, 1);
    const rawDropLb = sourceLb * 0.8;
    const stepLb = sourceLb < 40 ? 2.5 : 5;
    let snappedLb = roundClean(Math.round(rawDropLb / stepLb) * stepLb, 1);
    if (snappedLb >= sourceLb && sourceLb > stepLb) {
      snappedLb = roundClean(sourceLb - stepLb, 1);
    }
    snappedLb = Math.max(0, snappedLb);
    return snappedLb > 0 ? lbToKg(snappedLb, 2) : null;
  }

  const rawDropKg = sourceWeightKg * 0.8;
  const stepKg = sourceWeightKg < 20 ? 1.25 : 2.5;
  let snappedKg = roundClean(Math.round(rawDropKg / stepKg) * stepKg, 2);
  if (snappedKg >= sourceWeightKg && sourceWeightKg > stepKg) {
    snappedKg = roundClean(sourceWeightKg - stepKg, 2);
  }
  snappedKg = Math.max(0, snappedKg);
  return snappedKg > 0 ? snappedKg : null;
}

/**
 * Determines `hasPendingDropChildren` for `resolveAutoStartRest`:
 * - Returns `true` if a mother set or intermediate drop-set still has at least one
 *   uncompleted linked drop-set ('D') in the same `parentSetId` cluster (or an immediate
 *   uncompleted standalone 'D' following it).
 * - Returns `false` when the last remaining drop-set ('D') in the cluster is completed.
 * - Returns `undefined` for normal non-drop sets without pending drops.
 */
export function resolveDropClusterPendingState(
  sets: readonly DropClusterSetLike[],
  completedSetId: string,
): boolean | undefined {
  const index = sets.findIndex((s) => s.id === completedSetId);
  if (index < 0) {
    return undefined;
  }

  const target = sets[index];
  const nextSet = sets[index + 1];

  if (target.setType === 'D') {
    if (target.parentSetId !== null) {
      const hasOtherPendingInCluster = sets.some(
        (s) =>
          s.id !== target.id &&
          !s.isCompleted &&
          s.setType === 'D' &&
          (s.parentSetId === target.parentSetId || s.parentSetId === target.id),
      );
      return hasOtherPendingInCluster;
    }

    const hasFollowingPendingDrop =
      nextSet !== undefined && nextSet.setType === 'D' && !nextSet.isCompleted;
    return hasFollowingPendingDrop;
  }

  const hasLinkedPendingDrop = sets.some(
    (s) =>
      s.id !== target.id &&
      s.parentSetId === target.id &&
      s.setType === 'D' &&
      !s.isCompleted,
  );
  if (hasLinkedPendingDrop) {
    return true;
  }

  const hasStandaloneFollowingPendingDrop =
    nextSet !== undefined &&
    nextSet.setType === 'D' &&
    nextSet.parentSetId === null &&
    !nextSet.isCompleted;
  if (hasStandaloneFollowingPendingDrop) {
    return true;
  }

  return undefined;
}

/**
 * Builds superset badge metadata ('SS A' / 'SS B' ...) for all exercises in a session.
 */
export function computeSupersetBadgeMap(
  exercises: readonly SupersetExerciseLike[],
): Record<string, SupersetBadgeInfo> {
  const groupOrder: string[] = [];
  const membersByGroup = new Map<string, string[]>();

  for (const ex of exercises) {
    if (!ex.supersetGroupId) {
      continue;
    }
    if (!membersByGroup.has(ex.supersetGroupId)) {
      groupOrder.push(ex.supersetGroupId);
      membersByGroup.set(ex.supersetGroupId, []);
    }
    membersByGroup.get(ex.supersetGroupId)!.push(ex.id);
  }

  const validGroups = groupOrder.filter(
    (gid) => (membersByGroup.get(gid)?.length ?? 0) >= 2,
  );
  const hasMultipleGroups = validGroups.length > 1;
  const result: Record<string, SupersetBadgeInfo> = {};

  validGroups.forEach((groupId, groupIndex) => {
    const memberIds = membersByGroup.get(groupId) ?? [];
    memberIds.forEach((exerciseId, memberIndex) => {
      const letter = String.fromCharCode(65 + (memberIndex % 26));
      const label = hasMultipleGroups
        ? `SS${groupIndex + 1} ${letter}`
        : `SS ${letter}`;
      result[exerciseId] = {
        groupId,
        groupIndex,
        memberIndex,
        label,
        isFirstInGroup: memberIndex === 0,
        isLastInGroup: memberIndex === memberIds.length - 1,
      };
    });
  });

  return result;
}

/**
 * Groups consecutive exercises sharing the same valid `supersetGroupId`
 * so the UI can render a continuous left accent rail across the pair/group.
 */
export function groupAdjacentSupersetExercises<T extends SupersetExerciseLike>(
  exercises: readonly T[],
): SupersetVisualGroup<T>[] {
  const groups: SupersetVisualGroup<T>[] = [];

  for (const item of exercises) {
    const prev = groups[groups.length - 1];
    if (
      item.supersetGroupId !== null &&
      prev &&
      prev.supersetGroupId === item.supersetGroupId
    ) {
      groups[groups.length - 1] = {
        supersetGroupId: prev.supersetGroupId,
        items: [...prev.items, item],
      };
    } else {
      groups.push({
        supersetGroupId: item.supersetGroupId,
        items: [item],
      });
    }
  }

  return groups;
}

export function formatRestDurationCompact(restSec: number): string {
  const safe = Math.max(0, Math.round(restSec));
  if (safe === 0) {
    return 'Off';
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export interface InitialSessionSetPrefillInput {
  readonly trackingMode:
    | 'strength'
    | 'dumbbell'
    | 'bodyweight'
    | 'timed'
    | 'cardio';
  readonly previousWeightKg?: number | null;
  readonly plannedWeightKg?: number | null;
  /** Previous or planned reps are intentionally never prefilled as confirmed values. */
  readonly previousReps?: number | null;
  readonly plannedReps?: number | null;
}

export interface InitialSessionSetPrefillResult {
  readonly weightKg: number | null;
  readonly reps: null;
  readonly repsDraftText: '';
}

/**
 * Resolves initial prefilled values for a newly created session set:
 * - Previous kg (or planned template kg fallback when no history exists) IS prefilled
 *   so the user has the last load ready and editable.
 * - Previous/planned reps are NEVER prefilled (`reps: null`, `repsDraftText: ''`):
 *   the previous reps remain a grey placeholder only, ensuring the user always enters
 *   the actual reps performed and preventing accidental completion/volume calculation.
 */
export function resolveInitialSessionSetPrefill(
  params: InitialSessionSetPrefillInput,
): InitialSessionSetPrefillResult {
  const { trackingMode, previousWeightKg, plannedWeightKg } = params;

  if (trackingMode === 'cardio') {
    return { weightKg: null, reps: null, repsDraftText: '' };
  }

  const allowNegative =
    trackingMode === 'bodyweight' || trackingMode === 'timed';

  const pickValidWeight = (raw: number | null | undefined): number | null => {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return null;
    }
    if (!allowNegative && raw < 0) {
      return null;
    }
    return roundClean(raw, 2);
  };

  const resolvedWeight =
    pickValidWeight(previousWeightKg) ?? pickValidWeight(plannedWeightKg);

  return {
    weightKg: resolvedWeight,
    reps: null,
    repsDraftText: '',
  };
}

export interface PreviousSetMatchCandidate {
  readonly setType: DomainSetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
}

/**
 * Matches planned/current sets against previous performance sets by bucket
 * (`W` matched with `W`, working sets matched with working sets, child drop-sets skipped).
 */
export function matchPreviousSetsForPrefill<
  TSet extends {
    readonly setType: DomainSetType;
    readonly parentSetId?: string | null;
  },
  TPrev extends PreviousSetMatchCandidate,
>(
  sets: readonly TSet[],
  previousSets: readonly TPrev[],
): (TPrev | undefined)[] {
  const prevWarmups = previousSets.filter((p) => p.setType === 'W');
  const prevWorking = previousSets.filter((p) => p.setType !== 'W');
  let warmupIdx = 0;
  let workingIdx = 0;

  return sets.map((s) => {
    if (s.parentSetId !== undefined && s.parentSetId !== null) {
      return undefined;
    }
    if (s.setType === 'W') {
      const match = prevWarmups[warmupIdx];
      warmupIdx += 1;
      return match;
    }
    const match = prevWorking[workingIdx];
    workingIdx += 1;
    return match;
  });
}
