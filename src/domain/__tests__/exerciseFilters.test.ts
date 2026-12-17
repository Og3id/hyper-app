import { describe, expect, it } from 'vitest';

import {
  EMPTY_LOCAL_EXERCISE_FILTERS,
  filterExercises,
  getActiveFilterCounts,
  hasAnyCategoryFilter,
  hasAnyExerciseFilter,
  normalizeSearchText,
  toggleFilterValue,
  type ExerciseFilterState,
} from '@/domain/exerciseFilters';
import type { Exercise } from '@/types/domain';

function makeExercise(overrides: Partial<Exercise> & { id: string; name: string }): Exercise {
  return {
    discipline: 'free_weights',
    trackingMode: 'strength',
    dumbbellWeightMode: null,
    isUnilateral: false,
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    equipment: 'barbell',
    instructions: [],
    tips: [],
    defaultRestSec: 120,
    defaultWarmupRestSec: 60,
    mediaPosterKey: null,
    mediaVideoUrl: null,
    isCustom: false,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

const FIXTURE_EXERCISES: readonly Exercise[] = [
  makeExercise({
    id: 'ex-bench',
    name: 'Panca Piana Bilanciere',
    trackingMode: 'strength',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders_front'],
    equipment: 'barbell',
  }),
  makeExercise({
    id: 'ex-db-incline',
    name: 'Spinte Manubri Panca Inclinata',
    trackingMode: 'dumbbell',
    dumbbellWeightMode: 'per_hand',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders_front', 'triceps'],
    equipment: 'dumbbell',
  }),
  makeExercise({
    id: 'ex-ohp',
    name: 'Military Press Bilanciere',
    trackingMode: 'strength',
    primaryMuscle: 'shoulders_front',
    secondaryMuscles: ['triceps', 'chest'],
    equipment: 'barbell',
  }),
  makeExercise({
    id: 'ex-pulley',
    name: 'Pulley Basso',
    discipline: 'machines_cables',
    trackingMode: 'strength',
    primaryMuscle: 'back_lats',
    secondaryMuscles: ['back_upper', 'biceps'],
    equipment: 'cable',
  }),
  makeExercise({
    id: 'ex-pullup',
    name: 'Trazioni alla Sbarra',
    discipline: 'bodyweight',
    trackingMode: 'bodyweight',
    primaryMuscle: 'back_lats',
    secondaryMuscles: ['biceps', 'forearms'],
    equipment: 'bodyweight',
  }),
  makeExercise({
    id: 'ex-plank',
    name: 'Plank Mobilità Core',
    discipline: 'core_mobility',
    trackingMode: 'timed',
    primaryMuscle: 'abs',
    secondaryMuscles: ['obliques'],
    equipment: 'bodyweight',
  }),
  makeExercise({
    id: 'ex-treadmill',
    name: 'Corsa Tapis Roulant',
    discipline: 'cardio',
    trackingMode: 'cardio',
    primaryMuscle: 'cardio_full',
    secondaryMuscles: ['quads', 'calves'],
    equipment: 'cardio_machine',
  }),
];

describe('exerciseFilters', () => {
  it('returns all exercises when filters are empty', () => {
    const result = filterExercises(FIXTURE_EXERCISES, EMPTY_LOCAL_EXERCISE_FILTERS);
    expect(result.map((e) => e.id)).toEqual(FIXTURE_EXERCISES.map((e) => e.id));
    expect(hasAnyCategoryFilter(EMPTY_LOCAL_EXERCISE_FILTERS)).toBe(false);
    expect(hasAnyExerciseFilter(EMPTY_LOCAL_EXERCISE_FILTERS)).toBe(false);
  });

  it('applies OR logic within selectedTypes', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedTypes: ['dumbbell', 'timed'],
    });
    expect(result.map((e) => e.id)).toEqual(['ex-db-incline', 'ex-plank']);
  });

  it('applies OR logic within selectedEquipment', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedEquipment: ['cable', 'cardio_machine'],
    });
    expect(result.map((e) => e.id)).toEqual(['ex-pulley', 'ex-treadmill']);
  });

  it('applies OR logic within selectedMuscles and prioritizes primary matches over secondary-only matches', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedMuscles: ['chest'],
    });
    // ex-bench & ex-db-incline have chest as primary; ex-ohp has chest as secondary
    expect(result.map((e) => e.id)).toEqual([
      'ex-bench',
      'ex-db-incline',
      'ex-ohp',
    ]);

    const multiMuscle = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedMuscles: ['chest', 'back_lats'],
    });
    const ids = multiMuscle.map((e) => e.id);
    // Primary matches first (alphabetically): Panca, Pulley, Spinte, Trazioni; then secondary-only: Military Press
    expect(ids.slice(0, 4)).toEqual([
      'ex-bench',
      'ex-pulley',
      'ex-db-incline',
      'ex-pullup',
    ]);
    expect(ids[4]).toBe('ex-ohp');
  });

  it('applies AND logic across Tipo, Muscolo, Attrezzatura and searchQuery', () => {
    const filters: ExerciseFilterState = {
      searchQuery: 'panca',
      selectedTypes: ['strength', 'dumbbell'],
      selectedMuscles: ['chest'],
      selectedEquipment: ['dumbbell'],
    };

    const result = filterExercises(FIXTURE_EXERCISES, filters);
    expect(result.map((e) => e.id)).toEqual(['ex-db-incline']);
  });

  it('handles case-insensitive and accent-insensitive text search across name, muscle and equipment', () => {
    expect(normalizeSearchText('  Mobilità   Più  ')).toBe('mobilita piu');

    const accentMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'MOBILITA',
    });
    expect(accentMatch.map((e) => e.id)).toEqual(['ex-plank']);

    const muscleLabelMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'dorsali',
    });
    expect(muscleLabelMatch.map((e) => e.id)).toEqual(['ex-pulley', 'ex-pullup']);

    const multiTokenMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'panca bilanciere',
    });
    expect(multiTokenMatch.map((e) => e.id)).toEqual(['ex-bench']);

    const pulleyMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: '  PuLlEy  ',
    });
    expect(pulleyMatch.map((e) => e.id)).toEqual(['ex-pulley']);
  });

  it('toggles filter values immutably and computes active counts & reset cleanly', () => {
    const original = ['chest'] as const;
    const added = toggleFilterValue(original, 'back_lats');
    expect(added).toEqual(['chest', 'back_lats']);
    expect(original).toEqual(['chest']);

    const removed = toggleFilterValue(added, 'chest');
    expect(removed).toEqual(['back_lats']);

    const activeState: ExerciseFilterState = {
      searchQuery: 'pulley',
      selectedTypes: ['strength'],
      selectedMuscles: ['back_lats', 'biceps'],
      selectedEquipment: ['cable'],
    };

    expect(getActiveFilterCounts(activeState)).toEqual({
      type: 1,
      muscle: 2,
      equipment: 1,
      totalSelected: 4,
    });
    expect(hasAnyCategoryFilter(activeState)).toBe(true);
    expect(hasAnyExerciseFilter(activeState)).toBe(true);

    const queryOnlyState: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'panca',
    };
    expect(hasAnyCategoryFilter(queryOnlyState)).toBe(false);
    expect(hasAnyExerciseFilter(queryOnlyState)).toBe(true);

    const resetResult = filterExercises(
      FIXTURE_EXERCISES,
      EMPTY_LOCAL_EXERCISE_FILTERS,
    );
    expect(resetResult).toHaveLength(FIXTURE_EXERCISES.length);
  });
});
