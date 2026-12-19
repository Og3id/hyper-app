import { useState } from 'react';

import {
  filterExercises,
  getActiveFilterCounts,
  hasAnyCategoryFilter,
  hasAnyExerciseFilter,
  hasAnyShortcutFilter,
  toggleFilterValue,
  type ActiveFilterCounts,
  type EquipmentId,
  type ExerciseFilterState,
  type FilterExercisesOptions,
  type MuscleGroupId,
  type TrainingTypeId,
} from '@/domain/exerciseFilters';
import type { Exercise } from '@/types/domain';

export interface ExerciseFiltersController {
  readonly searchQuery: string;
  readonly selectedTypes: readonly TrainingTypeId[];
  readonly selectedMuscles: readonly MuscleGroupId[];
  readonly selectedEquipment: readonly EquipmentId[];
  readonly includeSecondaryMuscles: boolean;
  readonly onlyCustom: boolean;
  readonly onlyRecentOrFavorite: boolean;
  readonly filters: ExerciseFilterState;
  readonly counts: ActiveFilterCounts;
  readonly hasCategoryFilters: boolean;
  readonly hasShortcutFilters: boolean;
  readonly hasActiveFilters: boolean;
  readonly filteredExercises: readonly Exercise[];
  readonly setSearchQuery: (query: string) => void;
  readonly setSelectedTypes: (types: readonly TrainingTypeId[]) => void;
  readonly setSelectedMuscles: (muscles: readonly MuscleGroupId[]) => void;
  readonly setSelectedEquipment: (equipment: readonly EquipmentId[]) => void;
  readonly setIncludeSecondaryMuscles: (include: boolean) => void;
  readonly toggleIncludeSecondaryMuscles: () => void;
  readonly setOnlyCustom: (onlyCustom: boolean) => void;
  readonly toggleOnlyCustom: () => void;
  readonly setOnlyRecentOrFavorite: (onlyRecentOrFavorite: boolean) => void;
  readonly toggleOnlyRecentOrFavorite: () => void;
  readonly toggleType: (type: TrainingTypeId) => void;
  readonly toggleMuscle: (muscle: MuscleGroupId) => void;
  readonly toggleEquipment: (equipment: EquipmentId) => void;
  readonly clearTypes: () => void;
  readonly clearMuscles: () => void;
  readonly clearEquipment: () => void;
  readonly resetCategoryFilters: () => void;
  readonly resetFiltersAndShortcuts: () => void;
  readonly resetAllFilters: () => void;
}

/**
 * Hook locale per stato ricerca e filtri esercizi completamente isolato per singola schermata.
 * Ogni schermo/modale che lo usa parte sempre con ricerca vuota e 0 filtri attivi.
 */
export function useExerciseFilters(
  exercises: readonly Exercise[],
  options?: FilterExercisesOptions,
): ExerciseFiltersController {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypes, setSelectedTypesState] = useState<TrainingTypeId[]>([]);
  const [selectedMuscles, setSelectedMusclesState] = useState<MuscleGroupId[]>(
    [],
  );
  const [selectedEquipment, setSelectedEquipmentState] = useState<
    EquipmentId[]
  >([]);
  const [includeSecondaryMuscles, setIncludeSecondaryMuscles] = useState(false);
  const [onlyCustom, setOnlyCustom] = useState(false);
  const [onlyRecentOrFavorite, setOnlyRecentOrFavorite] = useState(false);

  const filters: ExerciseFilterState = {
    searchQuery,
    selectedTypes,
    selectedMuscles,
    selectedEquipment,
    includeSecondaryMuscles,
    onlyCustom,
    onlyRecentOrFavorite,
  };

  const counts = getActiveFilterCounts(filters);
  const hasCategoryFilters = hasAnyCategoryFilter(filters);
  const hasShortcutFilters = hasAnyShortcutFilter(filters);
  const hasActiveFilters = hasAnyExerciseFilter(filters);
  const filteredExercises = filterExercises(exercises, filters, options);

  const setSelectedTypes = (types: readonly TrainingTypeId[]) => {
    setSelectedTypesState([...types]);
  };

  const setSelectedMuscles = (muscles: readonly MuscleGroupId[]) => {
    setSelectedMusclesState([...muscles]);
  };

  const setSelectedEquipment = (equipment: readonly EquipmentId[]) => {
    setSelectedEquipmentState([...equipment]);
  };

  const toggleIncludeSecondaryMuscles = () => {
    setIncludeSecondaryMuscles((prev) => !prev);
  };

  const toggleOnlyCustom = () => {
    setOnlyCustom((prev) => !prev);
  };

  const toggleOnlyRecentOrFavorite = () => {
    setOnlyRecentOrFavorite((prev) => !prev);
  };

  const toggleType = (type: TrainingTypeId) => {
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

  const resetFiltersAndShortcuts = () => {
    setSelectedTypesState([]);
    setSelectedMusclesState([]);
    setSelectedEquipmentState([]);
    setIncludeSecondaryMuscles(false);
    setOnlyCustom(false);
    setOnlyRecentOrFavorite(false);
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    resetFiltersAndShortcuts();
  };

  return {
    searchQuery,
    selectedTypes,
    selectedMuscles,
    selectedEquipment,
    includeSecondaryMuscles,
    onlyCustom,
    onlyRecentOrFavorite,
    filters,
    counts,
    hasCategoryFilters,
    hasShortcutFilters,
    hasActiveFilters,
    filteredExercises,
    setSearchQuery,
    setSelectedTypes,
    setSelectedMuscles,
    setSelectedEquipment,
    setIncludeSecondaryMuscles,
    toggleIncludeSecondaryMuscles,
    setOnlyCustom,
    toggleOnlyCustom,
    setOnlyRecentOrFavorite,
    toggleOnlyRecentOrFavorite,
    toggleType,
    toggleMuscle,
    toggleEquipment,
    clearTypes,
    clearMuscles,
    clearEquipment,
    resetCategoryFilters,
    resetFiltersAndShortcuts,
    resetAllFilters,
  };
}
