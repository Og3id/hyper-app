import { create } from 'zustand';

import {
  createCustomExercise as createCustomExerciseDb,
  deleteCustomExercise as deleteCustomExerciseDb,
  getExerciseCounts,
  listExercises,
  updateCustomExercise as updateCustomExerciseDb,
} from '@/db/repositories/exerciseRepository';
import {
  EMPTY_EXERCISE_FILTERS,
  type CustomExerciseInput,
  type Exercise,
} from '@/types/domain';

interface ExerciseStoreState {
  exercises: Exercise[];
  totalCount: number;
  customCount: number;
  isLoaded: boolean;
  refreshExercises: () => void;
  getById: (id: string) => Exercise | null;
  createCustom: (input: CustomExerciseInput) => Exercise;
  updateCustom: (id: string, input: CustomExerciseInput) => Exercise;
  deleteCustom: (id: string) => boolean;
}

export const useExerciseStore = create<ExerciseStoreState>((set, get) => {
  const syncFromDb = () => {
    const exercises = listExercises(EMPTY_EXERCISE_FILTERS);
    const counts = getExerciseCounts();
    set({
      exercises,
      totalCount: counts.total,
      customCount: counts.custom,
      isLoaded: true,
    });
  };

  return {
    exercises: [],
    totalCount: 0,
    customCount: 0,
    isLoaded: false,

    refreshExercises: () => {
      syncFromDb();
    },

    getById: (id) => {
      if (!id) {
        return null;
      }
      return get().exercises.find((exercise) => exercise.id === id) ?? null;
    },

    createCustom: (input) => {
      const created = createCustomExerciseDb(input);
      syncFromDb();
      return created;
    },

    updateCustom: (id, input) => {
      const updated = updateCustomExerciseDb(id, input);
      syncFromDb();
      return updated;
    },

    deleteCustom: (id) => {
      const deleted = deleteCustomExerciseDb(id);
      if (deleted) {
        syncFromDb();
      }
      return deleted;
    },
  };
});
