import { useState } from 'react';

import {
  filterExercises,
  getActiveFilterCounts,
  hasAnyCategoryFilter,
  hasAnyExerciseFilter,
  toggleFilterValue,
  type ActiveFilterCounts,
  type EquipmentId,
  type ExerciseFilterState,
  type MuscleGroupId,
} from '@/domain/exerciseFilters';
import type { Exercise, TrackingMode } from '@/types/domain';

export interface ExerciseFiltersController {
  readonly searchQuery: string;
  readonly selectedTypes: readonly TrackingMode[];
  readonly selectedMuscles: readonly MuscleGroupId[];
  readonly selectedEquipment: readonly EquipmentId[];
  readonly filters: ExerciseFilterState;
  readonly counts: ActiveFilterCounts;
  readonly hasCategoryFilters: boolean;
  readonly hasActiveFilters: boolean;
  readonly filteredExercises: readonly Exercise[];
  readonly setSearchQuery: (query: string) => void;
  readonly setSelectedTypes: (types: readonly TrackingMode[]) => void;
  readonly setSelectedMuscles: (muscles: readonly MuscleGroupId[]) => void;
  readonly setSelectedEquipment: (equipment: readonly EquipmentId[]) => void;
  readonly toggleType: (type: TrackingMode) => void;
  readonly toggleMuscle: (muscle: MuscleGroupId) => void;
  readonly toggleEquipment: (equipment: EquipmentId) => void;
  readonly clearTypes: () => void;
  readonly clearMuscles: () => void;
  readonly clearEquipment: () => void;
  readonly resetCategoryFilters: () => void;
  readonly resetAllFilters: () => void;
}

/**
 * Hook locale per stato ricerca e filtri esercizi completamente isolato per singola schermata.
 * Ogni schermo/modale che lo usa parte sempre con ricerca vuota e 0 filtri attivi.
 */
export function useExerciseFilters(
  exercises: readonly Exercise[],
): ExerciseFiltersController {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypes, setSelectedTypesState] = useState<TrackingMode[]>([]);
  const [selectedMuscles, setSelectedMusclesState] = useState<MuscleGroupId[]>(
    [],
  );
  const [selectedEquipment, setSelectedEquipmentState] = useState<
    EquipmentId[]
  >([]);

  const filters: ExerciseFilterState = {
    searchQuery,
    selectedTypes,
    selectedMuscles,
    selectedEquipment,
  };

  const counts = getActiveFilterCounts(filters);
  const hasCategoryFilters = hasAnyCategoryFilter(filters);
  const hasActiveFilters = hasAnyExerciseFilter(filters);
  const filteredExercises = filterExercises(exercises, filters);

  const setSelectedTypes = (types: readonly TrackingMode[]) => {
    setSelectedTypesState([...types]);
  };

  const setSelectedMuscles = (muscles: readonly MuscleGroupId[]) => {
    setSelectedMusclesState([...muscles]);
  };

  const setSelectedEquipment = (equipment: readonly EquipmentId[]) => {
    setSelectedEquipmentState([...equipment]);
  };

  const toggleType = (type: TrackingMode) => {
    setSelectedTypesState((prev) => toggleFilterValue(prev, type));
  };

  const toggleMuscle = (muscle: MuscleGroupId) => {
    setSelectedMusclesState((prev) => toggleFilterValue(prev, muscle));
  };

  const toggleEquipment = (equipment: EquipmentId) => {
    setSelectedEquipmentState((prev) => toggleFilterValue(prev, equipment));
  };

  const clearTypes = () => {
    setSelectedTypesState([]);
  };

  const clearMuscles = () => {
    setSelectedMusclesState([]);
  };

  const clearEquipment = () => {
    setSelectedEquipmentState([]);
  };

  const resetCategoryFilters = () => {
    setSelectedTypesState([]);
    setSelectedMusclesState([]);
    setSelectedEquipmentState([]);
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedTypesState([]);
    setSelectedMusclesState([]);
    setSelectedEquipmentState([]);
  };

  return {
    searchQuery,
    selectedTypes,
    selectedMuscles,
    selectedEquipment,
    filters,
    counts,
    hasCategoryFilters,
    hasActiveFilters,
    filteredExercises,
    setSearchQuery,
    setSelectedTypes,
    setSelectedMuscles,
    setSelectedEquipment,
    toggleType,
    toggleMuscle,
    toggleEquipment,
    clearTypes,
    clearMuscles,
    clearEquipment,
    resetCategoryFilters,
    resetAllFilters,
  };
}
