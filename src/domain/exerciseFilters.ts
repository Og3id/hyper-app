import {
  getEquipmentMeta,
  getMuscleLabel,
  getTrackingModeMeta,
  getTrainingTypeMeta,
  type EquipmentKey,
  type Exercise,
  type MuscleKey,
  type TrainingTypeKey,
} from '@/types/domain';

export type MuscleGroupId = MuscleKey;
export type EquipmentId = EquipmentKey;
export type TrainingTypeId = TrainingTypeKey;
export type ExerciseFilterCategory = 'type' | 'muscle' | 'equipment';

export interface ExerciseFilterState {
  readonly searchQuery: string;
  readonly selectedTypes: readonly TrainingTypeId[];
  readonly selectedMuscles: readonly MuscleGroupId[];
  readonly selectedEquipment: readonly EquipmentId[];
  readonly includeSecondaryMuscles: boolean;
  readonly onlyCustom: boolean;
  readonly onlyRecentOrFavorite: boolean;
}

export const EMPTY_LOCAL_EXERCISE_FILTERS: ExerciseFilterState = {
  searchQuery: '',
  selectedTypes: [],
  selectedMuscles: [],
  selectedEquipment: [],
  includeSecondaryMuscles: false,
  onlyCustom: false,
  onlyRecentOrFavorite: false,
};

export interface FilterExercisesOptions {
  readonly recentExerciseIds?: readonly string[];
  readonly favoriteExerciseIds?: readonly string[] | ReadonlySet<string>;
}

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

export function hasAnyShortcutFilter(filters: ExerciseFilterState): boolean {
  return filters.onlyCustom || filters.onlyRecentOrFavorite;
}

export function hasAnyExerciseFilter(filters: ExerciseFilterState): boolean {
  return (
    normalizeSearchText(filters.searchQuery).length > 0 ||
    hasAnyCategoryFilter(filters) ||
    hasAnyShortcutFilter(filters)
  );
}

/**
 * Restituisce `true` quando l'esercizio è incluso nei risultati esclusivamente
 * tramite un muscolo secondario (con filtro Muscolo e `includeSecondaryMuscles` attivi).
 */
export function isSecondaryOnlyMuscleMatch(
  exercise: Pick<Exercise, 'primaryMuscle' | 'secondaryMuscles'>,
  selectedMuscles: readonly MuscleGroupId[],
  includeSecondaryMuscles: boolean,
): boolean {
  if (!includeSecondaryMuscles || selectedMuscles.length === 0) {
    return false;
  }
  if (selectedMuscles.includes(exercise.primaryMuscle)) {
    return false;
  }
  return exercise.secondaryMuscles.some((muscle) =>
    selectedMuscles.includes(muscle),
  );
}

function matchesSearchQuery(
  exercise: Exercise,
  queryTokens: readonly string[],
): boolean {
  if (queryTokens.length === 0) {
    return true;
  }

  const primaryMuscleLabel = getMuscleLabel(exercise.primaryMuscle);
  const secondaryMuscleLabels = exercise.secondaryMuscles
    .map((key) => getMuscleLabel(key))
    .join(' ');
  const subMuscleLabels = (exercise.subMuscles ?? [])
    .map((tag) => tag.replace(/_/g, ' '))
    .join(' ');
  const equipmentLabel = getEquipmentMeta(exercise.equipment).label;
  const trainingTypeLabel = getTrainingTypeMeta(exercise.trainingType).label;
  const trackingLabel = getTrackingModeMeta(exercise.trackingMode).label;

  const searchableHaystack = normalizeSearchText(
    `${exercise.name} ${primaryMuscleLabel} ${secondaryMuscleLabels} ${subMuscleLabels} ${equipmentLabel} ${trainingTypeLabel} ${trackingLabel}`,
  );

  return queryTokens.every((token) => searchableHaystack.includes(token));
}

function compareExercisesAlphabetically(a: Exercise, b: Exercise): number {
  return a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
}

function buildFavoriteIdSet(
  favoriteExerciseIds?: readonly string[] | ReadonlySet<string>,
): ReadonlySet<string> | null {
  if (!favoriteExerciseIds) {
    return null;
  }
  return favoriteExerciseIds instanceof Set
    ? favoriteExerciseIds
    : new Set(favoriteExerciseIds);
}

function buildRecentRankMap(
  recentExerciseIds?: readonly string[],
): ReadonlyMap<string, number> {
  const rankMap = new Map<string, number>();
  if (!recentExerciseIds) {
    return rankMap;
  }
  for (let index = 0; index < recentExerciseIds.length; index += 1) {
    const id = recentExerciseIds[index];
    if (!rankMap.has(id)) {
      rankMap.set(id, index);
    }
  }
  return rankMap;
}

/**
 * Filtra gli esercizi con logica rigorosa:
 * - OR tra selezioni all'interno della stessa categoria (Tipo, Muscolo, Attrezzatura).
 * - AND tra categorie diverse, ricerca testuale e scorciatoie (`onlyCustom`, `onlyRecentOrFavorite`).
 * - Muscolo: di default (`includeSecondaryMuscles = false`) matcha ESCLUSIVAMENTE `primaryMuscle`;
 *   quando `includeSecondaryMuscles = true` include anche i match su `secondaryMuscles`,
 *   ordinandoli sempre dopo i match primari.
 * - `onlyRecentOrFavorite`: matcha esercizi preferiti (`isFavorite` o in `favoriteExerciseIds`)
 *   o presenti in `recentExerciseIds`, ordinando preferiti e recenti in cima.
 */
export function filterExercises(
  exercises: readonly Exercise[],
  filters: ExerciseFilterState,
  options?: FilterExercisesOptions,
): Exercise[] {
  const normalizedQuery = normalizeSearchText(filters.searchQuery);
  const queryTokens =
    normalizedQuery.length > 0 ? normalizedQuery.split(' ') : [];

  const hasTypeFilter = filters.selectedTypes.length > 0;
  const hasMuscleFilter = filters.selectedMuscles.length > 0;
  const hasEquipmentFilter = filters.selectedEquipment.length > 0;
  const includeSecondary = filters.includeSecondaryMuscles === true;

  const recentRankMap = buildRecentRankMap(options?.recentExerciseIds);
  const favoriteIdSet = buildFavoriteIdSet(options?.favoriteExerciseIds);

  const isFavorite = (exercise: Exercise): boolean =>
    exercise.isFavorite === true || (favoriteIdSet?.has(exercise.id) ?? false);

  const primaryMatches: Exercise[] = [];
  const secondaryOnlyMatches: Exercise[] = [];

  for (const exercise of exercises) {
    if (filters.onlyCustom && !exercise.isCustom) {
      continue;
    }

    if (filters.onlyRecentOrFavorite) {
      const fav = isFavorite(exercise);
      const rec = recentRankMap.has(exercise.id);
      if (!fav && !rec) {
        continue;
      }
    }

    if (hasTypeFilter && !filters.selectedTypes.includes(exercise.trainingType)) {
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
      const matchesSecondary =
        includeSecondary &&
        exercise.secondaryMuscles.some((muscle) =>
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

  const compareRecentOrFavorite = (a: Exercise, b: Exercise): number => {
    const favA = isFavorite(a);
    const favB = isFavorite(b);
    if (favA !== favB) {
      return favA ? -1 : 1;
    }

    const rankA = recentRankMap.get(a.id);
    const rankB = recentRankMap.get(b.id);
    if (rankA !== undefined && rankB !== undefined && rankA !== rankB) {
      return rankA - rankB;
    }
    if (rankA !== undefined && rankB === undefined) {
      return -1;
    }
    if (rankA === undefined && rankB !== undefined) {
      return 1;
    }

    return compareExercisesAlphabetically(a, b);
  };

  if (filters.onlyRecentOrFavorite) {
    primaryMatches.sort(compareRecentOrFavorite);
    if (secondaryOnlyMatches.length > 0) {
      secondaryOnlyMatches.sort(compareRecentOrFavorite);
      return [...primaryMatches, ...secondaryOnlyMatches];
    }
    return primaryMatches;
  }

  if (hasMuscleFilter && includeSecondary && secondaryOnlyMatches.length > 0) {
    primaryMatches.sort(compareExercisesAlphabetically);
    secondaryOnlyMatches.sort(compareExercisesAlphabetically);
    return [...primaryMatches, ...secondaryOnlyMatches];
  }

  return primaryMatches;
}

export interface FilterCategoryDraftOverride {
  readonly category: ExerciseFilterCategory;
  readonly values: readonly string[];
  readonly includeSecondaryMuscles?: boolean;
}

/**
 * Restituisce una copia di `baseFilters` sostituendo solo la categoria aperta
 * (`type`, `muscle` o `equipment`) con la bozza corrente del foglio filtro,
 * preservando ricerca testuale, altre 2 categorie e scorciatoie rapide.
 */
export function applyCategoryDraftToFilters(
  baseFilters: ExerciseFilterState,
  draft: FilterCategoryDraftOverride,
): ExerciseFilterState {
  switch (draft.category) {
    case 'type':
      return {
        ...baseFilters,
        selectedTypes: draft.values as readonly TrainingTypeId[],
      };
    case 'muscle':
      return {
        ...baseFilters,
        selectedMuscles: draft.values as readonly MuscleGroupId[],
        includeSecondaryMuscles:
          typeof draft.includeSecondaryMuscles === 'boolean'
            ? draft.includeSecondaryMuscles
            : baseFilters.includeSecondaryMuscles,
      };
    case 'equipment':
      return {
        ...baseFilters,
        selectedEquipment: draft.values as readonly EquipmentId[],
      };
  }
}

/**
 * Calcola il numero effettivo di esercizi risultanti combinando la bozza
 * della categoria aperta con tutti gli altri filtri già attivi.
 */
export function countMatchingExercisesWithCategoryDraft(
  exercises: readonly Exercise[],
  baseFilters: ExerciseFilterState,
  draft: FilterCategoryDraftOverride,
  options?: FilterExercisesOptions,
): number {
  const previewFilters = applyCategoryDraftToFilters(baseFilters, draft);
  return filterExercises(exercises, previewFilters, options).length;
}
