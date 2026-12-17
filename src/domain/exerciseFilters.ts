import {
  getEquipmentMeta,
  getMuscleLabel,
  getTrackingModeMeta,
  type EquipmentKey,
  type Exercise,
  type MuscleKey,
  type TrackingMode,
} from '@/types/domain';

export type MuscleGroupId = MuscleKey;
export type EquipmentId = EquipmentKey;
export type ExerciseFilterCategory = 'type' | 'muscle' | 'equipment';

export interface ExerciseFilterState {
  readonly searchQuery: string;
  readonly selectedTypes: readonly TrackingMode[];
  readonly selectedMuscles: readonly MuscleGroupId[];
  readonly selectedEquipment: readonly EquipmentId[];
}

export const EMPTY_LOCAL_EXERCISE_FILTERS: ExerciseFilterState = {
  searchQuery: '',
  selectedTypes: [],
  selectedMuscles: [],
  selectedEquipment: [],
};

export interface ActiveFilterCounts {
  readonly type: number;
  readonly muscle: number;
  readonly equipment: number;
  readonly totalSelected: number;
}

/**
 * Normalizza una stringa per la ricerca: lowercase, rimozione diacritici/accenti e spazi superflui.
 */
export function normalizeSearchText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Attiva/disattiva un valore all'interno di un array di selezione multipla senza mutare l'originale.
 */
export function toggleFilterValue<T extends string>(
  current: readonly T[],
  value: T,
): T[] {
  if (current.includes(value)) {
    return current.filter((item) => item !== value);
  }
  return [...current, value];
}

export function getActiveFilterCounts(
  filters: ExerciseFilterState,
): ActiveFilterCounts {
  const type = filters.selectedTypes.length;
  const muscle = filters.selectedMuscles.length;
  const equipment = filters.selectedEquipment.length;
  return {
    type,
    muscle,
    equipment,
    totalSelected: type + muscle + equipment,
  };
}

export function hasAnyCategoryFilter(filters: ExerciseFilterState): boolean {
  return (
    filters.selectedTypes.length > 0 ||
    filters.selectedMuscles.length > 0 ||
    filters.selectedEquipment.length > 0
  );
}

export function hasAnyExerciseFilter(filters: ExerciseFilterState): boolean {
  return (
    normalizeSearchText(filters.searchQuery).length > 0 ||
    hasAnyCategoryFilter(filters)
  );
}

function matchesSearchQuery(exercise: Exercise, queryTokens: readonly string[]): boolean {
  if (queryTokens.length === 0) {
    return true;
  }

  const primaryMuscleLabel = getMuscleLabel(exercise.primaryMuscle);
  const secondaryMuscleLabels = exercise.secondaryMuscles
    .map((key) => getMuscleLabel(key))
    .join(' ');
  const equipmentLabel = getEquipmentMeta(exercise.equipment).label;
  const trackingLabel = getTrackingModeMeta(exercise.trackingMode).label;

  const searchableHaystack = normalizeSearchText(
    `${exercise.name} ${primaryMuscleLabel} ${secondaryMuscleLabels} ${equipmentLabel} ${trackingLabel}`,
  );

  return queryTokens.every((token) => searchableHaystack.includes(token));
}

function compareExercisesAlphabetically(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
}

/**
 * Filtra gli esercizi con logica:
 * - OR all'interno della stessa categoria (Tipo, Muscolo, Attrezzatura)
 * - AND tra categorie diverse e ricerca testuale
 * - Per Muscolo, include match su muscolo primario e secondari dando priorità ai match primari.
 */
export function filterExercises(
  exercises: readonly Exercise[],
  filters: ExerciseFilterState,
): Exercise[] {
  const normalizedQuery = normalizeSearchText(filters.searchQuery);
  const queryTokens =
    normalizedQuery.length > 0 ? normalizedQuery.split(' ') : [];

  const hasTypeFilter = filters.selectedTypes.length > 0;
  const hasMuscleFilter = filters.selectedMuscles.length > 0;
  const hasEquipmentFilter = filters.selectedEquipment.length > 0;

  const primaryMatches: Exercise[] = [];
  const secondaryOnlyMatches: Exercise[] = [];

  for (const exercise of exercises) {
    if (hasTypeFilter && !filters.selectedTypes.includes(exercise.trackingMode)) {
      continue;
    }

    if (
      hasEquipmentFilter &&
      !filters.selectedEquipment.includes(exercise.equipment)
    ) {
      continue;
    }

    let isPrimaryMuscleMatch = true;
    if (hasMuscleFilter) {
      const matchesPrimary = filters.selectedMuscles.includes(
        exercise.primaryMuscle,
      );
      const matchesSecondary = exercise.secondaryMuscles.some((muscle) =>
        filters.selectedMuscles.includes(muscle),
      );
      if (!matchesPrimary && !matchesSecondary) {
        continue;
      }
      isPrimaryMuscleMatch = matchesPrimary;
    }

    if (!matchesSearchQuery(exercise, queryTokens)) {
      continue;
    }

    if (isPrimaryMuscleMatch) {
      primaryMatches.push(exercise);
    } else {
      secondaryOnlyMatches.push(exercise);
    }
  }

  if (hasMuscleFilter && secondaryOnlyMatches.length > 0) {
    primaryMatches.sort(compareExercisesAlphabetically);
    secondaryOnlyMatches.sort(compareExercisesAlphabetically);
    return [...primaryMatches, ...secondaryOnlyMatches];
  }

  return primaryMatches;
}
