import { create } from 'zustand';

import { getExerciseById } from '@/db/repositories/exerciseRepository';
import {
  createFolder as createFolderDb,
  createRoutineFromSession as createRoutineFromSessionDb,
  deleteFolder as deleteFolderDb,
  deleteRoutine as deleteRoutineDb,
  duplicateRoutine as duplicateRoutineDb,
  getAllFolders,
  getAllRoutinesWithSummary,
  getRoutineById,
  moveFolderOrder as moveFolderOrderDb,
  moveRoutineToFolder as moveRoutineToFolderDb,
  renameFolder as renameFolderDb,
  reorderFolders as reorderFoldersDb,
  saveRoutine as saveRoutineDb,
  updateRoutineFromSession as updateRoutineFromSessionDb,
} from '@/db/repositories/routineRepository';
import { createDefaultTargetSets } from '@/domain/routines';
import type { WeightUnit } from '@/domain/units';
import type {
  Exercise,
  RoutineDetail,
  RoutineFolder,
  RoutineSummary,
  RoutineTargetSet,
  SaveRoutineInput,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

export interface RoutineEditorExerciseDraft {
  readonly id: string;
  readonly exerciseId: string;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: WeightUnit | null;
  readonly recurringNotes: string | null;
  readonly pinnedNotes?: string | null;
  readonly targetSets: readonly RoutineTargetSet[];
  readonly exercise: Exercise;
}

export interface RoutineEditorDraft {
  readonly editingId?: string;
  readonly name: string;
  readonly notes: string;
  readonly folderId: string | null;
  readonly exercises: readonly RoutineEditorExerciseDraft[];
  readonly isDirty: boolean;
  readonly notFound: boolean;
}

interface RoutineStoreState {
  folders: RoutineFolder[];
  routines: RoutineSummary[];
  isHydrated: boolean;

  // Editor draft & isolated bridge for exercise-picker-modal
  editorDraft: RoutineEditorDraft | null;
  editorExistingExerciseIds: string[];

  hydrateRoutines: () => void;
  reloadRoutines: () => void;
  loadRoutineDetail: (routineId: string) => RoutineDetail | null;

  createFolder: (name: string, description?: string | null) => RoutineFolder;
  renameFolder: (
    folderId: string,
    name: string,
    description?: string | null,
  ) => RoutineFolder;
  moveFolder: (folderId: string, direction: 'up' | 'down') => void;
  reorderFolders: (orderedFolderIds: readonly string[]) => void;
  deleteFolder: (folderId: string) => void;

  saveRoutine: (payload: SaveRoutineInput) => RoutineDetail;
  moveRoutineToFolder: (
    routineId: string,
    targetFolderId: string | null,
  ) => RoutineDetail;
  duplicateRoutine: (routineId: string) => RoutineDetail;
  deleteRoutine: (routineId: string) => void;
  createRoutineFromSession: (
    sessionId: string,
    name: string,
    folderId?: string | null,
  ) => RoutineDetail;
  updateRoutineFromSession: (
    routineId: string,
    sessionId: string,
    mode: 'targets_only' | 'full',
  ) => RoutineDetail;

  initEditorDraft: (editingId?: string, defaultFolderId?: string | null) => void;
  clearEditorDraft: () => void;
  updateEditorDraft: (
    updater: (draft: RoutineEditorDraft) => RoutineEditorDraft,
  ) => void;
  setEditorExistingExerciseIds: (ids: readonly string[]) => void;
  submitPickedExercisesForEditor: (ids: readonly string[]) => void;
}

function fetchSnapshot(): {
  folders: RoutineFolder[];
  routines: RoutineSummary[];
} {
  return {
    folders: getAllFolders(),
    routines: getAllRoutinesWithSummary(),
  };
}

export const useRoutineStore = create<RoutineStoreState>((set, get) => ({
  folders: [],
  routines: [],
  isHydrated: false,

  editorDraft: null,
  editorExistingExerciseIds: [],

  hydrateRoutines: () => {
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  reloadRoutines: () => {
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  loadRoutineDetail: (routineId) => {
    return getRoutineById(routineId);
  },

  createFolder: (name, description) => {
    const created = createFolderDb(name, description);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return created;
  },

  renameFolder: (folderId, name, description) => {
    const updated = renameFolderDb(folderId, name, description);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return updated;
  },

  moveFolder: (folderId, direction) => {
    moveFolderOrderDb(folderId, direction);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  reorderFolders: (orderedFolderIds) => {
    reorderFoldersDb(orderedFolderIds);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  deleteFolder: (folderId) => {
    deleteFolderDb(folderId);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  saveRoutine: (payload) => {
    const saved = saveRoutineDb(payload);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return saved;
  },

  moveRoutineToFolder: (routineId, targetFolderId) => {
    const moved = moveRoutineToFolderDb(routineId, targetFolderId);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return moved;
  },

  duplicateRoutine: (routineId) => {
    const cloned = duplicateRoutineDb(routineId);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return cloned;
  },

  deleteRoutine: (routineId) => {
    deleteRoutineDb(routineId);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
  },

  createRoutineFromSession: (sessionId, name, folderId) => {
    const created = createRoutineFromSessionDb(sessionId, name, folderId);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return created;
  },

  updateRoutineFromSession: (routineId, sessionId, mode) => {
    const updated = updateRoutineFromSessionDb(routineId, sessionId, mode);
    const snapshot = fetchSnapshot();
    set({
      folders: snapshot.folders,
      routines: snapshot.routines,
      isHydrated: true,
    });
    return updated;
  },

  initEditorDraft: (editingId, defaultFolderId = null) => {
    if (!editingId) {
      set({
        editorDraft: {
          editingId: undefined,
          name: '',
          notes: '',
          folderId: defaultFolderId,
          exercises: [],
          isDirty: false,
          notFound: false,
        },
        editorExistingExerciseIds: [],
      });
      return;
    }

    const detail = getRoutineById(editingId);
    if (!detail) {
      set({
        editorDraft: {
          editingId,
          name: '',
          notes: '',
          folderId: null,
          exercises: [],
          isDirty: false,
          notFound: true,
        },
        editorExistingExerciseIds: [],
      });
      return;
    }

    const draftExercises: RoutineEditorExerciseDraft[] = detail.exercises.map(
      (ex) => ({
        id: ex.id,
        exerciseId: ex.exerciseId,
        supersetGroupId: ex.supersetGroupId,
        restSec: ex.restSec,
        warmupRestSec: ex.warmupRestSec,
        myoRestSec: ex.myoRestSec,
        weightUnitOverride: ex.weightUnitOverride,
        recurringNotes: ex.recurringNotes,
        pinnedNotes: ex.exercise.pinnedNotes ?? null,
        targetSets: ex.targetSets,
        exercise: ex.exercise,
      }),
    );

    set({
      editorDraft: {
        editingId: detail.id,
        name: detail.name,
        notes: detail.notes ?? '',
        folderId: detail.folderId,
        exercises: draftExercises,
        isDirty: false,
        notFound: false,
      },
      editorExistingExerciseIds: draftExercises.map((ex) => ex.exerciseId),
    });
  },

  clearEditorDraft: () => {
    set({
      editorDraft: null,
      editorExistingExerciseIds: [],
    });
  },

  updateEditorDraft: (updater) => {
    const current = get().editorDraft;
    if (!current) {
      return;
    }
    const next = updater(current);
    set({ editorDraft: next });
  },

  setEditorExistingExerciseIds: (ids) => {
    set({ editorExistingExerciseIds: [...ids] });
  },

  submitPickedExercisesForEditor: (ids) => {
    if (ids.length === 0) {
      return;
    }
    const current = get().editorDraft;
    if (!current) {
      return;
    }

    const existingPinnedByExerciseId = new Map<string, string | null>();
    for (const ex of current.exercises) {
      if (ex.pinnedNotes !== undefined) {
        existingPinnedByExerciseId.set(ex.exerciseId, ex.pinnedNotes);
      }
    }

    const added: RoutineEditorExerciseDraft[] = [];
    for (const exerciseId of ids) {
      const meta = getExerciseById(exerciseId);
      if (!meta) {
        continue;
      }
      added.push({
        id: generateUuidV4(),
        exerciseId: meta.id,
        supersetGroupId: null,
        restSec: meta.defaultRestSec,
        warmupRestSec: meta.defaultWarmupRestSec,
        myoRestSec: 15,
        weightUnitOverride: null,
        recurringNotes: null,
        pinnedNotes: existingPinnedByExerciseId.has(meta.id)
          ? (existingPinnedByExerciseId.get(meta.id) ?? null)
          : (meta.pinnedNotes ?? null),
        targetSets: createDefaultTargetSets(
          meta.trackingMode,
          meta.isUnilateral,
          generateUuidV4,
          3,
        ),
        exercise: meta,
      });
    }

    if (added.length === 0) {
      return;
    }

    const nextExercises = [...current.exercises, ...added];
    set({
      editorDraft: {
        ...current,
        exercises: nextExercises,
        isDirty: true,
      },
      editorExistingExerciseIds: nextExercises.map((ex) => ex.exerciseId),
    });
  },
}));
