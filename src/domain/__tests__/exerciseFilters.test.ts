import { describe, expect, it } from 'vitest';

import exercisesSeedRaw from '@/data/exercises.seed.json';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  validateBackupPayload,
} from '@/domain/backup';
import {
  EMPTY_LOCAL_EXERCISE_FILTERS,
  applyCategoryDraftToFilters,
  countMatchingExercisesWithCategoryDraft,
  filterExercises,
  getActiveFilterCounts,
  hasAnyCategoryFilter,
  hasAnyExerciseFilter,
  hasAnyShortcutFilter,
  normalizeSearchText,
  toggleFilterValue,
  type ExerciseFilterState,
} from '@/domain/exerciseFilters';
import { aggregateWeeklyMuscleVolume } from '@/domain/history';
import {
  CANONICAL_EQUIPMENT_KEYS,
  CANONICAL_MUSCLE_KEYS,
  CANONICAL_TRAINING_TYPE_KEYS,
  TAXONOMY,
  extractSubMusclesFromLegacy,
  getMuscleLabel,
  normalizeEquipmentKey,
  normalizeMuscleKey,
  normalizeSecondaryMuscles,
  normalizeTrainingTypeKey,
  type Exercise,
} from '@/types/domain';

interface SeedExerciseCheckRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly discipline: string;
  readonly training_type: string;
  readonly tracking_mode: string;
  readonly primary_muscle: string;
  readonly secondary_muscles: readonly string[];
  readonly sub_muscles?: readonly string[];
  readonly equipment: string;
}

const SEED_EXERCISES = exercisesSeedRaw as readonly SeedExerciseCheckRecord[];

function makeExercise(
  overrides: Partial<Exercise> & { id: string; name: string },
): Exercise {
  return {
    discipline: 'free_weights',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    dumbbellWeightMode: null,
    isUnilateral: false,
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    subMuscles: [],
    equipment: 'barbell',
    instructions: [],
    tips: [],
    defaultRestSec: 120,
    defaultWarmupRestSec: 60,
    mediaPosterKey: null,
    mediaVideoUrl: null,
    isCustom: false,
    isFavorite: false,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

const FIXTURE_EXERCISES: readonly Exercise[] = [
  makeExercise({
    id: 'ex-bench',
    name: 'Panca Piana Bilanciere',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders'],
    subMuscles: ['deltoide_anteriore'],
    equipment: 'barbell',
  }),
  makeExercise({
    id: 'ex-db-incline',
    name: 'Spinte Manubri Panca Inclinata',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'dumbbell',
    dumbbellWeightMode: 'per_hand',
    primaryMuscle: 'chest',
    secondaryMuscles: ['shoulders', 'triceps'],
    subMuscles: ['petto_alto', 'deltoide_anteriore'],
    equipment: 'dumbbell',
    isFavorite: true,
  }),
  makeExercise({
    id: 'ex-tricep-pushdown',
    name: 'Pushdown Tricipiti al Cavo',
    discipline: 'machines_cables',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    equipment: 'cable',
  }),
  makeExercise({
    id: 'ex-ohp',
    name: 'Military Press Bilanciere',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    primaryMuscle: 'shoulders',
    secondaryMuscles: ['triceps', 'chest'],
    subMuscles: ['deltoide_anteriore', 'deltoide_laterale'],
    equipment: 'barbell',
  }),
  makeExercise({
    id: 'ex-pulley',
    name: 'Pulley Basso',
    discipline: 'machines_cables',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    primaryMuscle: 'back_lats',
    secondaryMuscles: ['back_upper', 'biceps'],
    equipment: 'cable',
  }),
  makeExercise({
    id: 'ex-plank',
    name: 'Plank Isometrico Core',
    discipline: 'core_mobility',
    trainingType: 'isometric',
    trackingMode: 'timed',
    primaryMuscle: 'abs',
    secondaryMuscles: ['glutes', 'shoulders'],
    subMuscles: ['obliqui'],
    equipment: 'bodyweight',
  }),
  makeExercise({
    id: 'ex-mobility',
    name: 'Mobilità Toracica Open Book',
    discipline: 'core_mobility',
    trainingType: 'mobility_stretching',
    trackingMode: 'bodyweight',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['chest'],
    equipment: 'bodyweight',
  }),
  makeExercise({
    id: 'ex-treadmill',
    name: 'Corsa Tapis Roulant',
    discipline: 'cardio',
    trainingType: 'cardio',
    trackingMode: 'cardio',
    primaryMuscle: 'full_body',
    secondaryMuscles: ['quads', 'hamstrings', 'calves'],
    equipment: 'cardio_machine',
  }),
  makeExercise({
    id: 'ex-custom-db-triceps',
    name: 'French Press Manubri Custom',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'dumbbell',
    dumbbellWeightMode: 'per_hand',
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    equipment: 'dumbbell',
    isCustom: true,
  }),
  makeExercise({
    id: 'ex-custom-band-facepull',
    name: 'Face Pull Elastico Custom',
    trainingType: 'strength_hypertrophy',
    trackingMode: 'strength',
    primaryMuscle: 'back_upper',
    secondaryMuscles: ['shoulders'],
    subMuscles: ['deltoide_posteriore'],
    equipment: 'resistance_band',
    isCustom: true,
    isFavorite: true,
  }),
];

describe('canonical taxonomy and exercises.seed.json integrity', () => {
  it('defines exactly 17 muscles (no Cardio), 12 equipment items, and 6 training types (no Corpo libero)', () => {
    expect(TAXONOMY.muscles).toHaveLength(17);
    expect(TAXONOMY.muscles.map((m) => m.key)).toEqual(CANONICAL_MUSCLE_KEYS);
    expect(
      TAXONOMY.muscles.some(
        (m) =>
          m.key.toLowerCase().includes('cardio') ||
          m.label.toLowerCase().includes('cardio'),
      ),
    ).toBe(false);

    expect(TAXONOMY.equipment).toHaveLength(12);
    expect(TAXONOMY.equipment.map((e) => e.key)).toEqual(
      CANONICAL_EQUIPMENT_KEYS,
    );
    expect(
      TAXONOMY.equipment.some((e) => e.label.toLowerCase() === 'panca'),
    ).toBe(false);

    expect(TAXONOMY.trainingTypes).toHaveLength(6);
    expect(TAXONOMY.trainingTypes.map((t) => t.key)).toEqual(
      CANONICAL_TRAINING_TYPE_KEYS,
    );
    expect(
      TAXONOMY.trainingTypes.some(
        (t) =>
          t.key === ('bodyweight' as string) ||
          t.label.toLowerCase().includes('corpo libero'),
      ),
    ).toBe(false);
  });

  it('validates 100% of exercises.seed.json against canonical muscle, equipment, and training_type IDs', () => {
    const validMuscles = new Set<string>(CANONICAL_MUSCLE_KEYS);
    const validEquipment = new Set<string>(CANONICAL_EQUIPMENT_KEYS);
    const validTrainingTypes = new Set<string>(CANONICAL_TRAINING_TYPE_KEYS);
    const validTrackingModes = new Set([
      'strength',
      'dumbbell',
      'bodyweight',
      'timed',
      'cardio',
    ]);

    expect(SEED_EXERCISES.length).toBeGreaterThanOrEqual(160);

    for (const ex of SEED_EXERCISES) {
      expect(validMuscles.has(ex.primary_muscle), `${ex.slug} primary_muscle`).toBe(
        true,
      );
      expect(ex.primary_muscle).not.toBe('cardio_full');

      const seenSecondary = new Set<string>();
      for (const sm of ex.secondary_muscles) {
        expect(validMuscles.has(sm), `${ex.slug} secondary ${sm}`).toBe(true);
        expect(sm, `${ex.slug} secondary != primary`).not.toBe(ex.primary_muscle);
        expect(seenSecondary.has(sm), `${ex.slug} duplicate secondary ${sm}`).toBe(
          false,
        );
        seenSecondary.add(sm);
      }

      expect(validEquipment.has(ex.equipment), `${ex.slug} equipment`).toBe(true);
      expect(
        validTrainingTypes.has(ex.training_type),
        `${ex.slug} training_type`,
      ).toBe(true);
      expect(
        validTrackingModes.has(ex.tracking_mode),
        `${ex.slug} tracking_mode`,
      ).toBe(true);
    }

    // Spot-check key remappings required by R8A
    const bySlug = new Map(SEED_EXERCISES.map((ex) => [ex.slug, ex]));
    expect(bySlug.get('ez_bar_curl')?.equipment).toBe('ez_special_bar');
    expect(bySlug.get('trap_bar_deadlift')?.equipment).toBe('ez_special_bar');
    expect(bySlug.get('smith_machine_squat')?.equipment).toBe('smith_machine');
    expect(bySlug.get('smith_incline_bench_press')?.equipment).toBe(
      'smith_machine',
    );
    expect(bySlug.get('cable_face_pull')?.primary_muscle).toBe('back_upper');
    expect(bySlug.get('cable_face_pull')?.sub_muscles).toContain(
      'deltoide_posteriore',
    );
    expect(bySlug.get('hip_adduction_machine')?.primary_muscle).toBe('adductors');
    expect(bySlug.get('hip_abduction_machine')?.primary_muscle).toBe('abductors');
    expect(bySlug.get('treadmill_run')?.training_type).toBe('cardio');
    expect(bySlug.get('treadmill_run')?.primary_muscle).toBe('full_body');
    expect(bySlug.get('treadmill_run')?.equipment).toBe('cardio_machine');
    expect(bySlug.get('plank')?.training_type).toBe('isometric');
    expect(bySlug.get('thoracic_mobility_open_book')?.training_type).toBe(
      'mobility_stretching',
    );
    expect(bySlug.get('box_jumps')?.training_type).toBe('plyometrics_power');
  });
});

describe('exerciseFilters', () => {
  it('returns all exercises when filters are empty', () => {
    const result = filterExercises(
      FIXTURE_EXERCISES,
      EMPTY_LOCAL_EXERCISE_FILTERS,
    );
    expect(result.map((e) => e.id)).toEqual(FIXTURE_EXERCISES.map((e) => e.id));
    expect(hasAnyCategoryFilter(EMPTY_LOCAL_EXERCISE_FILTERS)).toBe(false);
    expect(hasAnyShortcutFilter(EMPTY_LOCAL_EXERCISE_FILTERS)).toBe(false);
    expect(hasAnyExerciseFilter(EMPTY_LOCAL_EXERCISE_FILTERS)).toBe(false);
  });

  it('applies OR logic within selectedTypes (decoupled from trackingMode)', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedTypes: ['isometric', 'cardio'],
    });
    expect(result.map((e) => e.id)).toEqual(['ex-plank', 'ex-treadmill']);
  });

  it('applies OR logic within selectedEquipment', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedEquipment: ['cable', 'cardio_machine'],
    });
    expect(result.map((e) => e.id)).toEqual([
      'ex-tricep-pushdown',
      'ex-pulley',
      'ex-treadmill',
    ]);
  });

  it('matches ONLY primaryMuscle by default (includeSecondaryMuscles: false)', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedMuscles: ['triceps'],
    });
    // Excludes bench press, incline db press, and military press where triceps is only secondary
    expect(result.map((e) => e.id)).toEqual([
      'ex-tricep-pushdown',
      'ex-custom-db-triceps',
    ]);
  });

  it('includes secondaryMuscles when includeSecondaryMuscles is true, always sorting primary matches first', () => {
    const result = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedMuscles: ['triceps'],
      includeSecondaryMuscles: true,
    });
    const ids = result.map((e) => e.id);
    // Primary matches first (alphabetical): French Press, Pushdown
    expect(ids.slice(0, 2)).toEqual([
      'ex-custom-db-triceps',
      'ex-tricep-pushdown',
    ]);
    // Secondary-only matches strictly after (alphabetical): Military Press, Panca Piana, Spinte Manubri
    expect(ids.slice(2)).toEqual(['ex-ohp', 'ex-bench', 'ex-db-incline']);
  });

  it('applies OR within muscles and AND across (Petto OR Tricipiti) AND Manubri AND Forza / Ipertrofia', () => {
    const filters: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      selectedMuscles: ['chest', 'triceps'],
      selectedEquipment: ['dumbbell'],
      selectedTypes: ['strength_hypertrophy'],
    };

    const result = filterExercises(FIXTURE_EXERCISES, filters);
    expect(result.map((e) => e.id)).toEqual([
      'ex-db-incline',
      'ex-custom-db-triceps',
    ]);
  });

  it('applies onlyCustom shortcut alone and in AND with category filters and search', () => {
    const customOnly = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      onlyCustom: true,
    });
    expect(customOnly.map((e) => e.id)).toEqual([
      'ex-custom-db-triceps',
      'ex-custom-band-facepull',
    ]);

    const customCombined = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      onlyCustom: true,
      selectedEquipment: ['resistance_band'],
      searchQuery: 'face pull',
    });
    expect(customCombined.map((e) => e.id)).toEqual(['ex-custom-band-facepull']);
  });

  it('applies onlyRecentOrFavorite shortcut, prioritizes favorites and recents in recency order, and combines in AND', () => {
    const recentOrder = ['ex-pulley', 'ex-bench', 'ex-custom-band-facepull'];

    const result = filterExercises(
      FIXTURE_EXERCISES,
      {
        ...EMPTY_LOCAL_EXERCISE_FILTERS,
        onlyRecentOrFavorite: true,
      },
      { recentExerciseIds: recentOrder },
    );

    // Favorites first (recent favorite before non-recent favorite), then recents by recency rank
    expect(result.map((e) => e.id)).toEqual([
      'ex-custom-band-facepull', // favorite + recent
      'ex-db-incline', // favorite
      'ex-pulley', // recent #0
      'ex-bench', // recent #1
    ]);

    // Combined with onlyCustom AND muscle filter
    const combined = filterExercises(
      FIXTURE_EXERCISES,
      {
        ...EMPTY_LOCAL_EXERCISE_FILTERS,
        onlyCustom: true,
        onlyRecentOrFavorite: true,
        selectedMuscles: ['back_upper'],
      },
      { recentExerciseIds: recentOrder },
    );
    expect(combined.map((e) => e.id)).toEqual(['ex-custom-band-facepull']);

    // Combined with includeSecondaryMuscles: true still keeps primary muscle matches before secondary-only matches
    const muscleWithRecents = filterExercises(
      FIXTURE_EXERCISES,
      {
        ...EMPTY_LOCAL_EXERCISE_FILTERS,
        onlyRecentOrFavorite: true,
        selectedMuscles: ['back_upper'],
        includeSecondaryMuscles: true,
      },
      { recentExerciseIds: ['ex-pulley'] },
    );
    expect(muscleWithRecents.map((e) => e.id)).toEqual([
      'ex-custom-band-facepull', // primary back_upper
      'ex-pulley', // secondary back_upper (recent)
    ]);
  });

  it('handles case-insensitive and accent-insensitive text search across name, muscles, subMuscles, equipment and type', () => {
    expect(normalizeSearchText('  Mobilità   Più  ')).toBe('mobilita piu');

    const accentMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'MOBILITA',
    });
    expect(accentMatch.map((e) => e.id)).toEqual(['ex-mobility']);

    const subMuscleMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'deltoide posteriore',
    });
    expect(subMuscleMatch.map((e) => e.id)).toEqual(['ex-custom-band-facepull']);

    const trainingTypeMatch = filterExercises(FIXTURE_EXERCISES, {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'isometrico',
    });
    expect(trainingTypeMatch.map((e) => e.id)).toEqual(['ex-plank']);
  });

  it('toggles filter values immutably and computes active counts & filter flags cleanly', () => {
    const original = ['chest'] as const;
    const added = toggleFilterValue(original, 'back_lats');
    expect(added).toEqual(['chest', 'back_lats']);
    expect(original).toEqual(['chest']);

    const removed = toggleFilterValue(added, 'chest');
    expect(removed).toEqual(['back_lats']);

    const activeState: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'pulley',
      selectedTypes: ['strength_hypertrophy'],
      selectedMuscles: ['back_lats', 'biceps'],
      selectedEquipment: ['cable'],
      onlyCustom: true,
    };

    expect(getActiveFilterCounts(activeState)).toEqual({
      type: 1,
      muscle: 2,
      equipment: 1,
      totalSelected: 4,
    });
    expect(hasAnyCategoryFilter(activeState)).toBe(true);
    expect(hasAnyShortcutFilter(activeState)).toBe(true);
    expect(hasAnyExerciseFilter(activeState)).toBe(true);

    const shortcutOnlyState: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      onlyRecentOrFavorite: true,
    };
    expect(hasAnyCategoryFilter(shortcutOnlyState)).toBe(false);
    expect(hasAnyShortcutFilter(shortcutOnlyState)).toBe(true);
    expect(hasAnyExerciseFilter(shortcutOnlyState)).toBe(true);
  });

  it('computes live preview result count for a category draft combined with all other active filters', () => {
    const activeBase: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: '',
      selectedTypes: ['strength_hypertrophy'],
      selectedMuscles: ['chest'],
      selectedEquipment: ['barbell'],
      includeSecondaryMuscles: false,
      onlyCustom: false,
      onlyRecentOrFavorite: false,
    };

    // Muscle draft overrides only muscle + includeSecondaryMuscles while keeping barbell + strength_hypertrophy
    const musclePreviewState = applyCategoryDraftToFilters(activeBase, {
      category: 'muscle',
      values: ['triceps'],
      includeSecondaryMuscles: true,
    });
    expect(musclePreviewState.selectedEquipment).toEqual(['barbell']);
    expect(musclePreviewState.selectedTypes).toEqual(['strength_hypertrophy']);
    expect(musclePreviewState.selectedMuscles).toEqual(['triceps']);
    expect(musclePreviewState.includeSecondaryMuscles).toBe(true);

    // Triceps primary-only with barbell -> 0 matches
    expect(
      countMatchingExercisesWithCategoryDraft(FIXTURE_EXERCISES, activeBase, {
        category: 'muscle',
        values: ['triceps'],
        includeSecondaryMuscles: false,
      }),
    ).toBe(0);

    // Triceps including secondary muscles with barbell -> Panca Piana + Military Press = 2
    expect(
      countMatchingExercisesWithCategoryDraft(FIXTURE_EXERCISES, activeBase, {
        category: 'muscle',
        values: ['triceps'],
        includeSecondaryMuscles: true,
      }),
    ).toBe(2);

    // Equipment draft with active search query + shortcuts (onlyCustom + onlyRecentOrFavorite)
    const shortcutBase: ExerciseFilterState = {
      ...EMPTY_LOCAL_EXERCISE_FILTERS,
      searchQuery: 'custom',
      onlyCustom: true,
      onlyRecentOrFavorite: true,
    };
    expect(
      countMatchingExercisesWithCategoryDraft(
        FIXTURE_EXERCISES,
        shortcutBase,
        {
          category: 'equipment',
          values: ['resistance_band'],
        },
        { recentExerciseIds: ['ex-custom-db-triceps'] },
      ),
    ).toBe(1);

    // Clearing equipment draft in sheet reveals both matching custom recent/favorite exercises
    expect(
      countMatchingExercisesWithCategoryDraft(
        FIXTURE_EXERCISES,
        shortcutBase,
        {
          category: 'equipment',
          values: [],
        },
        { recentExerciseIds: ['ex-custom-db-triceps'] },
      ),
    ).toBe(2);

    // Type draft with non-matching selection returns 0
    expect(
      countMatchingExercisesWithCategoryDraft(
        FIXTURE_EXERCISES,
        shortcutBase,
        {
          category: 'type',
          values: ['cardio'],
        },
        { recentExerciseIds: ['ex-custom-db-triceps'] },
      ),
    ).toBe(0);
  });
});

describe('legacy slug normalization, backup compatibility, and weekly muscle stats', () => {
  it('normalizes legacy muscle, equipment, and trainingType slugs idempotently', () => {
    expect(normalizeMuscleKey('shoulders_front')).toBe('shoulders');
    expect(normalizeMuscleKey('shoulders_side')).toBe('shoulders');
    expect(normalizeMuscleKey('shoulders_rear')).toBe('shoulders');
    expect(normalizeMuscleKey('obliques')).toBe('abs');
    expect(normalizeMuscleKey('cardio_full')).toBe('full_body');

    expect(
      normalizeSecondaryMuscles(
        ['shoulders_front', 'shoulders_rear', 'cardio_full', 'obliques', 'chest'],
        'chest',
      ),
    ).toEqual(['shoulders', 'abs']);

    expect(
      extractSubMusclesFromLegacy('shoulders_front', ['obliques', 'shoulders_side']),
    ).toEqual(['deltoide_anteriore', 'obliqui', 'deltoide_laterale']);

    expect(
      normalizeEquipmentKey('barbell', { name: 'Curl Bilanciere EZ' }),
    ).toBe('ez_special_bar');
    expect(
      normalizeEquipmentKey('machine', { name: 'Squat al Multipower' }),
    ).toBe('smith_machine');
    expect(
      normalizeEquipmentKey('other', { name: 'Rematore al TRX' }),
    ).toBe('suspension');

    expect(
      normalizeTrainingTypeKey(undefined, {
        discipline: 'cardio',
        trackingMode: 'cardio',
        name: 'Corsa',
      }),
    ).toBe('cardio');
    expect(
      normalizeTrainingTypeKey(undefined, {
        discipline: 'core_mobility',
        trackingMode: 'timed',
        name: 'Plank',
      }),
    ).toBe('isometric');
    expect(
      normalizeTrainingTypeKey('bodyweight', {
        discipline: 'bodyweight',
        trackingMode: 'bodyweight',
        name: 'Trazioni',
      }),
    ).toBe('strength_hypertrophy');

    // Idempotency check across all canonical keys
    for (const m of CANONICAL_MUSCLE_KEYS) {
      expect(normalizeMuscleKey(normalizeMuscleKey(m))).toBe(m);
    }
    for (const eq of CANONICAL_EQUIPMENT_KEYS) {
      expect(normalizeEquipmentKey(normalizeEquipmentKey(eq))).toBe(eq);
    }
    for (const tt of CANONICAL_TRAINING_TYPE_KEYS) {
      expect(normalizeTrainingTypeKey(normalizeTrainingTypeKey(tt))).toBe(tt);
    }
  });

  it('normalizes legacy custom_exercises slugs on backup JSON validation/restore', () => {
    const legacyBackup = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-19T10:00:00.000Z',
      appVersion: '1.0.0',
      data: {
        app_settings: [],
        custom_exercises: [
          {
            id: 'custom-legacy-1',
            name: 'Curl EZ Spalle Legacy',
            discipline: 'free_weights',
            tracking_mode: 'strength',
            dumbbell_weight_mode: null,
            is_unilateral: 0,
            primary_muscle: 'shoulders_front',
            secondary_muscles_json: JSON.stringify([
              'shoulders_side',
              'obliques',
              'cardio_full',
              'triceps',
            ]),
            equipment: 'barbell',
            instructions_json: '[]',
            tips_json: '[]',
            default_rest_sec: 90,
            default_warmup_rest_sec: 60,
            media_poster_key: null,
            media_video_url: null,
            is_custom: 1,
            created_at_ms: 1_700_000_000_000,
            updated_at_ms: 1_700_000_000_000,
          },
        ],
        workout_templates: [],
        template_days: [],
        template_exercises: [],
        workout_sessions: [],
        session_exercises: [],
        session_sets: [],
        body_measurements: [],
      },
    };

    const result = validateBackupPayload(legacyBackup);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const normalized = result.payload.data.custom_exercises[0];
      expect(normalized.primary_muscle).toBe('shoulders');
      expect(JSON.parse(normalized.secondary_muscles_json)).toEqual([
        'abs',
        'triceps',
      ]);
      expect(JSON.parse(normalized.sub_muscles_json ?? '[]')).toEqual([
        'deltoide_anteriore',
        'deltoide_laterale',
        'obliqui',
      ]);
      expect(normalized.equipment).toBe('ez_special_bar');
      expect(normalized.training_type).toBe('strength_hypertrophy');
      expect(normalized.is_favorite).toBe(0);
    }
  });

  it('resolves clean Italian labels for all 17 muscles and aggregates legacy muscle slugs in WeeklyMuscleVolume', () => {
    for (const key of CANONICAL_MUSCLE_KEYS) {
      const label = getMuscleLabel(key);
      expect(label).toBeTruthy();
      expect(label).not.toBe(key);
      expect(label).not.toContain('_');
    }

    const weeklyVolume = aggregateWeeklyMuscleVolume(
      [
        {
          exercise: { trackingMode: 'strength', primaryMuscle: 'shoulders_front' },
          sets: [
            { setType: 'N', weightKg: 50, reps: 8, isCompleted: true },
            { setType: 'N', weightKg: 50, reps: 8, isCompleted: true },
          ],
        },
        {
          exercise: { trackingMode: 'dumbbell', primaryMuscle: 'shoulders_side' },
          sets: [{ setType: 'N', weightKg: 12, reps: 12, isCompleted: true }],
        },
        {
          exercise: { trackingMode: 'bodyweight', primaryMuscle: 'obliques' },
          sets: [{ setType: 'N', weightKg: 0, reps: 15, isCompleted: true }],
        },
        {
          exercise: { trackingMode: 'strength', primaryMuscle: 'neck' },
          sets: [{ setType: 'N', weightKg: 10, reps: 15, isCompleted: true }],
        },
      ],
      getMuscleLabel,
      80,
    );

    expect(weeklyVolume).toEqual([
      { muscleKey: 'shoulders', label: 'Spalle', workingSets: 3 },
      { muscleKey: 'abs', label: 'Addominali', workingSets: 1 },
      { muscleKey: 'neck', label: 'Collo', workingSets: 1 },
    ]);
  });
});
