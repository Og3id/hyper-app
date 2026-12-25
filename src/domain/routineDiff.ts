import type { SetType } from '@/types/domain';

export type RoutineUpdateMode = 'keep' | 'targets_only' | 'full';

export interface RoutineDiffSetLike {
  readonly setType: SetType;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
}

export interface RoutineDiffSessionSetLike extends RoutineDiffSetLike {
  readonly isCompleted?: boolean;
}

export interface RoutineDiffTemplateExercise {
  readonly exerciseId: string;
  readonly sortOrder: number;
  readonly targetSets: readonly RoutineDiffSetLike[];
}

export interface RoutineDiffTemplateInput {
  readonly id: string;
  readonly exercises: readonly RoutineDiffTemplateExercise[];
}

export interface RoutineDiffSessionExercise {
  readonly exerciseId: string;
  readonly sortOrder: number;
  readonly isSkipped?: boolean;
  readonly sets: readonly RoutineDiffSessionSetLike[];
}

export interface RoutineDiffSessionInput {
  readonly templateDayId: string | null;
  readonly exercises: readonly RoutineDiffSessionExercise[];
}

export interface RoutineDiffResult {
  readonly hasRoutine: boolean;
  readonly routineId: string | null;
  readonly hasTargetChanges: boolean;
  readonly hasStructureChanges: boolean;
  readonly hasAnyChanges: boolean;
  readonly addedCount: number;
  readonly removedCount: number;
  readonly reordered: boolean;
  readonly targetChangedExerciseCount: number;
}

const WEIGHT_TOLERANCE_KG = 0.01;
const DISTANCE_TOLERANCE_M = 0.5;

const EMPTY_DIFF: RoutineDiffResult = {
  hasRoutine: false,
  routineId: null,
  hasTargetChanges: false,
  hasStructureChanges: false,
  hasAnyChanges: false,
  addedCount: 0,
  removedCount: 0,
  reordered: false,
  targetChangedExerciseCount: 0,
};

function nullableNumbersDiffer(
  a: number | null,
  b: number | null,
  tolerance: number,
): boolean {
  const aValid = a !== null && Number.isFinite(a);
  const bValid = b !== null && Number.isFinite(b);
  if (!aValid && !bValid) {
    return false;
  }
  if (aValid !== bValid) {
    return true;
  }
  return Math.abs((a as number) - (b as number)) > tolerance;
}

function nullableIntegersDiffer(a: number | null, b: number | null): boolean {
  const aValid = a !== null && Number.isFinite(a);
  const bValid = b !== null && Number.isFinite(b);
  if (!aValid && !bValid) {
    return false;
  }
  if (aValid !== bValid) {
    return true;
  }
  return Math.round(a as number) !== Math.round(b as number);
}

function didExerciseTargetsChange(
  routineSets: readonly RoutineDiffSetLike[],
  sessionSets: readonly RoutineDiffSessionSetLike[],
): boolean {
  const routineWorking = routineSets.filter((s) => s.setType !== 'W');
  const sessionWorking = sessionSets.filter(
    (s) => s.isCompleted !== false && s.setType !== 'W',
  );

  if (routineWorking.length !== sessionWorking.length) {
    return true;
  }

  for (let i = 0; i < routineWorking.length; i += 1) {
    const rSet = routineWorking[i];
    const sSet = sessionWorking[i];

    if (
      nullableNumbersDiffer(rSet.weightKg, sSet.weightKg, WEIGHT_TOLERANCE_KG)
    ) {
      return true;
    }
    if (nullableIntegersDiffer(rSet.reps, sSet.reps)) {
      return true;
    }
    if (nullableIntegersDiffer(rSet.durationSec, sSet.durationSec)) {
      return true;
    }
    if (
      nullableNumbersDiffer(
        rSet.distanceM,
        sSet.distanceM,
        DISTANCE_TOLERANCE_M,
      )
    ) {
      return true;
    }
  }

  return false;
}

function countByExerciseId(ids: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Compares a completed session against its originating routine template to detect:
 * - `hasTargetChanges`: weights, reps, duration, distance, or working-set count changed on existing exercises.
 * - `hasStructureChanges`: exercises added, removed, replaced, or reordered.
 */
export function computeRoutineDiff(
  routine: RoutineDiffTemplateInput | null | undefined,
  session: RoutineDiffSessionInput | null | undefined,
): RoutineDiffResult {
  if (!routine || !session || !session.templateDayId) {
    return EMPTY_DIFF;
  }

  const routineExercises = [...routine.exercises].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const sessionExercises = session.exercises
    .filter((ex) => ex.isSkipped !== true)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const routineIds = routineExercises.map((ex) => ex.exerciseId);
  const sessionIds = sessionExercises.map((ex) => ex.exerciseId);

  const routineCounts = countByExerciseId(routineIds);
  const sessionCounts = countByExerciseId(sessionIds);

  let addedCount = 0;
  for (const [id, sCount] of sessionCounts.entries()) {
    const rCount = routineCounts.get(id) ?? 0;
    if (sCount > rCount) {
      addedCount += sCount - rCount;
    }
  }

  let removedCount = 0;
  for (const [id, rCount] of routineCounts.entries()) {
    const sCount = sessionCounts.get(id) ?? 0;
    if (rCount > sCount) {
      removedCount += rCount - sCount;
    }
  }

  const reordered =
    addedCount === 0 &&
    removedCount === 0 &&
    routineIds.some((id, index) => id !== sessionIds[index]);

  const hasStructureChanges = addedCount > 0 || removedCount > 0 || reordered;

  // Pair matching exercises by exerciseId (occurrence order) to detect target changes
  const sessionBuckets = new Map<string, RoutineDiffSessionExercise[]>();
  for (const ex of sessionExercises) {
    const bucket = sessionBuckets.get(ex.exerciseId);
    if (bucket) {
      bucket.push(ex);
    } else {
      sessionBuckets.set(ex.exerciseId, [ex]);
    }
  }

  const consumedIndex = new Map<string, number>();
  let targetChangedExerciseCount = 0;

  for (const routineEx of routineExercises) {
    const bucket = sessionBuckets.get(routineEx.exerciseId);
    const idx = consumedIndex.get(routineEx.exerciseId) ?? 0;
    if (!bucket || idx >= bucket.length) {
      continue;
    }
    consumedIndex.set(routineEx.exerciseId, idx + 1);
    const matchedSessionEx = bucket[idx];

    if (didExerciseTargetsChange(routineEx.targetSets, matchedSessionEx.sets)) {
      targetChangedExerciseCount += 1;
    }
  }

  const hasTargetChanges = targetChangedExerciseCount > 0;
  const hasAnyChanges = hasTargetChanges || hasStructureChanges;

  return {
    hasRoutine: true,
    routineId: routine.id,
    hasTargetChanges,
    hasStructureChanges,
    hasAnyChanges,
    addedCount,
    removedCount,
    reordered,
    targetChangedExerciseCount,
  };
}

/**
 * Resolves the default routine-update option selected when the workout summary
 * sheet opens after finishing a session linked to a routine template:
 * - Defaults to `'targets_only'` ("Aggiorna carichi e ripetizioni") whenever
 *   target changes exist so progressive overload is captured by default.
 * - Defaults to `'keep'` when there is no linked routine, no changes, or only
 *   structural changes (preserving explicit opt-in for structure edits).
 */
export function resolveDefaultRoutineUpdateMode(
  routineDiff: RoutineDiffResult | null | undefined,
): RoutineUpdateMode {
  if (!routineDiff || !routineDiff.hasRoutine || !routineDiff.hasAnyChanges) {
    return 'keep';
  }
  if (routineDiff.hasTargetChanges) {
    return 'targets_only';
  }
  return 'keep';
}
