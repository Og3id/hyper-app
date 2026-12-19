import { create } from 'zustand';

import {
  createCustomExercise as createCustomExerciseDb,
  deleteCustomExercise as deleteCustomExerciseDb,
  getExerciseCounts,
  getRecentExerciseIds,
  listExercises,
  toggleExerciseFavorite as toggleExerciseFavoriteDb,
  updateCustomExercise as updateCustomExerciseDb,
} from '@/db/repositories/exerciseRepository';
import {
  EMPTY_EXERCISE_FILTERS,
  type CustomExerciseInput,
  type Exercise,
} from '@/types/domain';

interface ExerciseStoreState {
  exercises: Exercise[];
  recentExerciseIds: string[];
  totalCount: number;
  customCount: number;
  isLoaded: boolean;
  refreshExercises: () => void;
  refreshRecentExercises: () => void;
  getById: (id: string) => Exercise | null;
  toggleFavorite: (id: string) => boolean;
  createCustom: (input: CustomExerciseInput) => Exercise;
  updateCustom: (id: string, input: CustomExerciseInput) => Exercise;
  deleteCustom: (id: string) => boolean;
}

export const useExerciseStore = create<ExerciseStoreState>((set, get) => {
  const syncFromDb = () => {
    const exercises = listExercises(EMPTY_EXERCISE_FILTERS);
    const recentExerciseIds = getRecentExerciseIds();
    const counts = getExerciseCounts();
    set({
      exercises,
      recentExerciseIds,
      totalCount: counts.total,
      customCount: counts.custom,
      isLoaded: true,
    });
  };

  return {
    exercises: [],
    recentExerciseIds: [],
    totalCount: 0,
    customCount: 0,
    isLoaded: false,

    refreshExercises: () => {
      syncFromDb();
    },

    refreshRecentExercises: () => {
      set({ recentExerciseIds: getRecentExerciseIds() });
    },

    getById: (id) => {
      if (!id) {
        return null;
      }
      return get().exercises.find((exercise) => exercise.id === id) ?? null;
    },

    toggleFavorite: (id) => {
      const nextFavorite = toggleExerciseFavoriteDb(id);
      syncFromDb();
      return nextFavorite;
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
