import { describe, expect, it } from 'vitest';

import {
  computeRoutineDiff,
  resolveDefaultRoutineUpdateMode,
  type RoutineDiffSessionInput,
  type RoutineDiffTemplateInput,
} from '../routineDiff';

function makeBaseRoutine(): RoutineDiffTemplateInput {
  return {
    id: 'routine-upper-a',
    exercises: [
      {
        exerciseId: 'ex-bench',
        sortOrder: 0,
        targetSets: [
          {
            setType: 'W',
            weightKg: 40,
            reps: 10,
            durationSec: null,
            distanceM: null,
          },
          {
            setType: 'N',
            weightKg: 80,
            reps: 8,
            durationSec: null,
            distanceM: null,
          },
          {
            setType: 'N',
            weightKg: 80,
            reps: 8,
            durationSec: null,
            distanceM: null,
          },
        ],
      },
      {
        exerciseId: 'ex-row',
        sortOrder: 1,
        targetSets: [
          {
            setType: 'N',
            weightKg: 70,
            reps: 10,
            durationSec: null,
            distanceM: null,
          },
          {
            setType: 'N',
            weightKg: 70,
            reps: 10,
            durationSec: null,
            distanceM: null,
          },
        ],
      },
    ],
  };
}

function makeMatchingSession(): RoutineDiffSessionInput {
  return {
    templateDayId: 'routine-upper-a',
    exercises: [
      {
        exerciseId: 'ex-bench',
        sortOrder: 0,
        isSkipped: false,
        sets: [
          {
            setType: 'W',
            weightKg: 40,
            reps: 10,
            durationSec: null,
            distanceM: null,
            isCompleted: true,
          },
          {
            setType: 'N',
            weightKg: 80,
            reps: 8,
            durationSec: null,
            distanceM: null,
            isCompleted: true,
          },
          {
            setType: 'N',
            weightKg: 80,
            reps: 8,
            durationSec: null,
            distanceM: null,
            isCompleted: true,
          },
        ],
      },
      {
        exerciseId: 'ex-row',
        sortOrder: 1,
        isSkipped: false,
        sets: [
          {
            setType: 'N',
            weightKg: 70,
            reps: 10,
            durationSec: null,
            distanceM: null,
            isCompleted: true,
          },
          {
            setType: 'N',
            weightKg: 70,
            reps: 10,
            durationSec: null,
            distanceM: null,
            isCompleted: true,
          },
        ],
      },
    ],
  };
}

describe('computeRoutineDiff', () => {
  it('returns no changes when session matches routine exercises, order, and working targets', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();

    const diff = computeRoutineDiff(routine, session);

    expect(diff).toEqual({
      hasRoutine: true,
      routineId: 'routine-upper-a',
      hasTargetChanges: false,
      hasStructureChanges: false,
      hasAnyChanges: false,
      addedCount: 0,
      removedCount: 0,
      reordered: false,
      targetChangedExerciseCount: 0,
    });
  });

  it('ignores warmup set differences and tiny floating-point conversion drift', () => {
    const routine: RoutineDiffTemplateInput = {
      id: 'routine-mixed',
      exercises: [
        {
          exerciseId: 'ex-bench',
          sortOrder: 0,
          targetSets: [
            {
              setType: 'W',
              weightKg: 40,
              reps: 10,
              durationSec: null,
              distanceM: null,
            },
            {
              setType: 'N',
              weightKg: 80,
              reps: 8,
              durationSec: null,
              distanceM: null,
            },
          ],
        },
        {
          exerciseId: 'ex-run',
          sortOrder: 1,
          targetSets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 1200,
              distanceM: 5000,
            },
          ],
        },
      ],
    };

    const session: RoutineDiffSessionInput = {
      templateDayId: 'routine-mixed',
      exercises: [
        {
          exerciseId: 'ex-bench',
          sortOrder: 0,
          sets: [
            {
              setType: 'W',
              weightKg: 50,
              reps: 6,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
            {
              setType: 'N',
              weightKg: 80.005,
              reps: 8,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
        {
          exerciseId: 'ex-run',
          sortOrder: 1,
          sets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 1200,
              distanceM: 5000.2,
              isCompleted: true,
            },
          ],
        },
      ],
    };

    const diff = computeRoutineDiff(routine, session);
    expect(diff.hasAnyChanges).toBe(false);
    expect(diff.hasTargetChanges).toBe(false);
    expect(diff.hasStructureChanges).toBe(false);
  });

  it('detects target-only changes on weight, reps, or working set count', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const updatedSession: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          sets: [
            session.exercises[0].sets[0],
            { ...session.exercises[0].sets[1], weightKg: 82.5 },
            { ...session.exercises[0].sets[2], weightKg: 82.5, reps: 9 },
          ],
        },
        session.exercises[1],
      ],
    };

    const diff = computeRoutineDiff(routine, updatedSession);
    expect(diff.hasTargetChanges).toBe(true);
    expect(diff.hasStructureChanges).toBe(false);
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.targetChangedExerciseCount).toBe(1);

    const extraSetSession: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        session.exercises[0],
        {
          ...session.exercises[1],
          sets: [
            ...session.exercises[1].sets,
            {
              setType: 'N',
              weightKg: 70,
              reps: 10,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
      ],
    };

    const extraSetDiff = computeRoutineDiff(routine, extraSetSession);
    expect(extraSetDiff.hasTargetChanges).toBe(true);
    expect(extraSetDiff.hasStructureChanges).toBe(false);
    expect(extraSetDiff.targetChangedExerciseCount).toBe(1);
  });

  it('detects target-only changes on duration and cardio distance', () => {
    const routine: RoutineDiffTemplateInput = {
      id: 'routine-cardio',
      exercises: [
        {
          exerciseId: 'ex-plank',
          sortOrder: 0,
          targetSets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 60,
              distanceM: null,
            },
          ],
        },
        {
          exerciseId: 'ex-treadmill',
          sortOrder: 1,
          targetSets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 1500,
              distanceM: 5000,
            },
          ],
        },
      ],
    };

    const session: RoutineDiffSessionInput = {
      templateDayId: 'routine-cardio',
      exercises: [
        {
          exerciseId: 'ex-plank',
          sortOrder: 0,
          sets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 75,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
        {
          exerciseId: 'ex-treadmill',
          sortOrder: 1,
          sets: [
            {
              setType: 'N',
              weightKg: null,
              reps: null,
              durationSec: 1500,
              distanceM: 5500,
              isCompleted: true,
            },
          ],
        },
      ],
    };

    const diff = computeRoutineDiff(routine, session);
    expect(diff.hasTargetChanges).toBe(true);
    expect(diff.hasStructureChanges).toBe(false);
    expect(diff.targetChangedExerciseCount).toBe(2);
  });

  it('detects added exercises as structure changes', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const withAdded: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        ...session.exercises,
        {
          exerciseId: 'ex-lateral-raise',
          sortOrder: 2,
          sets: [
            {
              setType: 'N',
              weightKg: 12,
              reps: 15,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
      ],
    };

    const diff = computeRoutineDiff(routine, withAdded);
    expect(diff.hasStructureChanges).toBe(true);
    expect(diff.hasTargetChanges).toBe(false);
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(0);
    expect(diff.reordered).toBe(false);
  });

  it('detects removed or skipped exercises as structure changes', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const withSkipped: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        session.exercises[0],
        { ...session.exercises[1], isSkipped: true },
      ],
    };

    const diff = computeRoutineDiff(routine, withSkipped);
    expect(diff.hasStructureChanges).toBe(true);
    expect(diff.hasTargetChanges).toBe(false);
    expect(diff.addedCount).toBe(0);
    expect(diff.removedCount).toBe(1);
  });

  it('detects replaced exercises as structure changes', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const replaced: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        session.exercises[0],
        {
          ...session.exercises[1],
          exerciseId: 'ex-pulldown',
        },
      ],
    };

    const diff = computeRoutineDiff(routine, replaced);
    expect(diff.hasStructureChanges).toBe(true);
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(1);
    expect(diff.reordered).toBe(false);
  });

  it('detects reordered exercises as structure changes even when targets are identical', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const reorderedSession: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        { ...session.exercises[1], sortOrder: 0 },
        { ...session.exercises[0], sortOrder: 1 },
      ],
    };

    const diff = computeRoutineDiff(routine, reorderedSession);
    expect(diff.hasStructureChanges).toBe(true);
    expect(diff.hasTargetChanges).toBe(false);
    expect(diff.addedCount).toBe(0);
    expect(diff.removedCount).toBe(0);
    expect(diff.reordered).toBe(true);
  });

  it('detects both target and structure changes simultaneously', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const combined: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          sets: [
            session.exercises[0].sets[0],
            { ...session.exercises[0].sets[1], weightKg: 85 },
            { ...session.exercises[0].sets[2], weightKg: 85 },
          ],
        },
        session.exercises[1],
        {
          exerciseId: 'ex-curl',
          sortOrder: 2,
          sets: [
            {
              setType: 'N',
              weightKg: 14,
              reps: 12,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
      ],
    };

    const diff = computeRoutineDiff(routine, combined);
    expect(diff.hasTargetChanges).toBe(true);
    expect(diff.hasStructureChanges).toBe(true);
    expect(diff.hasAnyChanges).toBe(true);
    expect(diff.addedCount).toBe(1);
    expect(diff.targetChangedExerciseCount).toBe(1);
  });

  it('returns empty diff for free sessions without routine template', () => {
    const freeSession: RoutineDiffSessionInput = {
      templateDayId: null,
      exercises: makeMatchingSession().exercises,
    };

    const diffWithoutId = computeRoutineDiff(makeBaseRoutine(), freeSession);
    expect(diffWithoutId.hasRoutine).toBe(false);
    expect(diffWithoutId.hasAnyChanges).toBe(false);
    expect(diffWithoutId.hasTargetChanges).toBe(false);
    expect(diffWithoutId.hasStructureChanges).toBe(false);

    const diffWithoutRoutine = computeRoutineDiff(null, makeMatchingSession());
    expect(diffWithoutRoutine.hasRoutine).toBe(false);
    expect(diffWithoutRoutine.hasAnyChanges).toBe(false);
  });
});

describe('resolveDefaultRoutineUpdateMode', () => {
  it('defaults to targets_only (Aggiorna carichi e ripetizioni) when target changes exist', () => {
    const routine = makeBaseRoutine();
    const session = makeMatchingSession();
    const updatedSession: RoutineDiffSessionInput = {
      ...session,
      exercises: [
        {
          ...session.exercises[0],
          sets: [
            session.exercises[0].sets[0],
            { ...session.exercises[0].sets[1], weightKg: 82.5 },
            session.exercises[0].sets[2],
          ],
        },
        session.exercises[1],
      ],
    };

    const targetOnlyDiff = computeRoutineDiff(routine, updatedSession);
    expect(resolveDefaultRoutineUpdateMode(targetOnlyDiff)).toBe(
      'targets_only',
    );

    // Combined target + structure changes also defaults to targets_only
    const combinedDiff = computeRoutineDiff(routine, {
      ...updatedSession,
      exercises: [
        ...updatedSession.exercises,
        {
          exerciseId: 'ex-curl',
          sortOrder: 2,
          sets: [
            {
              setType: 'N',
              weightKg: 14,
              reps: 12,
              durationSec: null,
              distanceM: null,
              isCompleted: true,
            },
          ],
        },
      ],
    });
    expect(resolveDefaultRoutineUpdateMode(combinedDiff)).toBe('targets_only');
  });

  it('defaults to keep when there is no routine, no changes, or structure-only changes', () => {
    expect(resolveDefaultRoutineUpdateMode(null)).toBe('keep');
    expect(resolveDefaultRoutineUpdateMode(undefined)).toBe('keep');

    const routine = makeBaseRoutine();
    const matchingDiff = computeRoutineDiff(routine, makeMatchingSession());
    expect(resolveDefaultRoutineUpdateMode(matchingDiff)).toBe('keep');

    const structureOnlyDiff = computeRoutineDiff(routine, {
      ...makeMatchingSession(),
      exercises: [
        { ...makeMatchingSession().exercises[1], sortOrder: 0 },
        { ...makeMatchingSession().exercises[0], sortOrder: 1 },
      ],
    });
    expect(structureOnlyDiff.hasStructureChanges).toBe(true);
    expect(structureOnlyDiff.hasTargetChanges).toBe(false);
    expect(resolveDefaultRoutineUpdateMode(structureOnlyDiff)).toBe('keep');
  });
});
