import { create } from 'zustand';

import {
  createCustomExercise as createCustomExerciseDb,
  deleteCustomExercise as deleteCustomExerciseDb,
  getExerciseById,
  getExerciseCounts,
  listExercises,
  updateCustomExercise as updateCustomExerciseDb,
} from '@/db/repositories/exerciseRepository';
import {
  EMPTY_EXERCISE_FILTERS,
  type CustomExerciseInput,
  type DisciplineKey,
  type EquipmentKey,
  type Exercise,
  type ExerciseFilterParams,
  type MuscleKey,
} from '@/types/domain';

interface ExerciseStoreState {
  exercises: Exercise[];
  totalCount: number;
  customCount: number;
  filters: ExerciseFilterParams;
  isLoaded: boolean;
  refreshExercises: () => void;
  setQuery: (query: string) => void;
  setDiscipline: (discipline: DisciplineKey | null) => void;
  setPrimaryMuscle: (primaryMuscle: MuscleKey | null) => void;
  setEquipment: (equipment: EquipmentKey | null) => void;
  toggleOnlyCustom: () => void;
  resetFilters: () => void;
  getById: (id: string) => Exercise | null;
  createCustom: (input: CustomExerciseInput) => Exercise;
  updateCustom: (id: string, input: CustomExerciseInput) => Exercise;
  deleteCustom: (id: string) => boolean;
}

export const useExerciseStore = create<ExerciseStoreState>((set, get) => {
  const syncFromDb = (nextFilters: ExerciseFilterParams) => {
    const exercises = listExercises(nextFilters);
    const counts = getExerciseCounts();
    set({
      filters: nextFilters,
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
    filters: EMPTY_EXERCISE_FILTERS,
    isLoaded: false,

    refreshExercises: () => {
      syncFromDb(get().filters);
    },

    setQuery: (query) => {
      syncFromDb({ ...get().filters, query });
    },

    setDiscipline: (discipline) => {
      const current = get().filters;
      const nextDiscipline =
        current.discipline === discipline ? null : discipline;
      syncFromDb({ ...current, discipline: nextDiscipline });
    },

    setPrimaryMuscle: (primaryMuscle) => {
      const current = get().filters;
      const nextMuscle =
        current.primaryMuscle === primaryMuscle ? null : primaryMuscle;
      syncFromDb({ ...current, primaryMuscle: nextMuscle });
    },

    setEquipment: (equipment) => {
      const current = get().filters;
      const nextEquipment = current.equipment === equipment ? null : equipment;
      syncFromDb({ ...current, equipment: nextEquipment });
    },

    toggleOnlyCustom: () => {
      const current = get().filters;
      syncFromDb({ ...current, onlyCustom: !current.onlyCustom });
    },

    resetFilters: () => {
      syncFromDb(EMPTY_EXERCISE_FILTERS);
    },

    getById: (id) => {
      return getExerciseById(id);
    },

    createCustom: (input) => {
      const created = createCustomExerciseDb(input);
      syncFromDb(get().filters);
      return created;
    },

    updateCustom: (id, input) => {
      const updated = updateCustomExerciseDb(id, input);
      syncFromDb(get().filters);
      return updated;
    },

    deleteCustom: (id) => {
      const deleted = deleteCustomExerciseDb(id);
      if (deleted) {
        syncFromDb(get().filters);
      }
      return deleted;
    },
  };
});

export function hasActiveExerciseFilters(
  filters: ExerciseFilterParams,
): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.discipline !== null ||
    filters.primaryMuscle !== null ||
    filters.equipment !== null ||
    filters.onlyCustom
  );
}
