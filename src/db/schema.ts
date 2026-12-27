import type { SQLiteDatabase } from 'expo-sqlite';

import exercisesSeedRaw from '@/data/exercises.seed.json';
import {
  migrateLegacyPlateSettings,
} from '@/domain/plates';
import {
  extractSubMusclesFromLegacy,
  normalizeEquipmentKey,
  normalizeMuscleKey,
  normalizeSecondaryMuscles,
  normalizeTrainingTypeKey,
} from '@/types/domain';

export const CURRENT_SCHEMA_VERSION = 12;

const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  discipline TEXT NOT NULL,
  tracking_mode TEXT NOT NULL,
  dumbbell_weight_mode TEXT,
  is_unilateral INTEGER NOT NULL DEFAULT 0,
  primary_muscle TEXT NOT NULL,
  secondary_muscles_json TEXT NOT NULL DEFAULT '[]',
  equipment TEXT NOT NULL,
  instructions_json TEXT NOT NULL DEFAULT '[]',
  tips_json TEXT NOT NULL DEFAULT '[]',
  default_rest_sec INTEGER NOT NULL DEFAULT 120,
  default_warmup_rest_sec INTEGER NOT NULL DEFAULT 60,
  media_poster_key TEXT,
  media_video_url TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_templates (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'strength',
  is_active INTEGER NOT NULL DEFAULT 0,
  is_preset INTEGER NOT NULL DEFAULT 0,
  archived_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS template_days (
  id TEXT PRIMARY KEY NOT NULL,
  template_id TEXT NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  last_completed_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS template_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  template_day_id TEXT NOT NULL REFERENCES template_days(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL,
  superset_group_id TEXT,
  rest_sec INTEGER NOT NULL DEFAULT 120,
  warmup_rest_sec INTEGER NOT NULL DEFAULT 60,
  myo_rest_sec INTEGER NOT NULL DEFAULT 15,
  weight_unit_override TEXT,
  recurring_notes TEXT,
  target_sets_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  template_id TEXT REFERENCES workout_templates(id) ON DELETE SET NULL,
  template_day_id TEXT REFERENCES template_days(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER,
  manual_duration_sec INTEGER,
  total_volume_kg REAL NOT NULL DEFAULT 0,
  working_sets_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE RESTRICT,
  sort_order INTEGER NOT NULL,
  superset_group_id TEXT,
  rest_sec INTEGER NOT NULL DEFAULT 120,
  warmup_rest_sec INTEGER NOT NULL DEFAULT 60,
  myo_rest_sec INTEGER NOT NULL DEFAULT 15,
  weight_unit_override TEXT,
  notes TEXT,
  is_skipped INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS session_sets (
  id TEXT PRIMARY KEY NOT NULL,
  session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
  parent_set_id TEXT REFERENCES session_sets(id) ON DELETE CASCADE,
  set_order INTEGER NOT NULL,
  set_type TEXT NOT NULL DEFAULT 'N',
  side TEXT NOT NULL DEFAULT 'both',
  weight_kg REAL,
  reps INTEGER,
  rir REAL,
  duration_sec INTEGER,
  distance_m REAL,
  intensity_value REAL,
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_at_ms INTEGER,
  is_pr_weight INTEGER NOT NULL DEFAULT 0,
  is_pr_e1rm INTEGER NOT NULL DEFAULT 0,
  is_pr_set_volume INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS active_clock_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  session_id TEXT REFERENCES workout_sessions(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'timer',
  timer_status TEXT NOT NULL DEFAULT 'idle',
  timer_total_sec INTEGER NOT NULL DEFAULT 90,
  timer_target_end_at_ms INTEGER,
  timer_paused_remaining_ms INTEGER,
  stopwatch_status TEXT NOT NULL DEFAULT 'idle',
  stopwatch_started_at_ms INTEGER,
  stopwatch_accumulated_ms INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS body_measurements (
  id TEXT PRIMARY KEY NOT NULL,
  recorded_at_ms INTEGER NOT NULL,
  body_weight_kg REAL,
  chest_cm REAL,
  waist_cm REAL,
  hips_cm REAL,
  arm_left_cm REAL,
  arm_right_cm REAL,
  thigh_left_cm REAL,
  thigh_right_cm REAL,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_status ON workout_sessions(status, started_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_session_exercises_exercise ON session_exercises(exercise_id);
CREATE INDEX IF NOT EXISTS idx_session_sets_exercise ON session_sets(session_exercise_id, set_order);
CREATE INDEX IF NOT EXISTS idx_exercises_filters ON exercises(discipline, primary_muscle, equipment);
`;

interface UserVersionRow {
  user_version: number;
}

interface TableColumnInfoRow {
  name: string;
}

interface LegacyExerciseMigrationRow {
  id: string;
  name: string;
  discipline: string;
  tracking_mode: string;
  primary_muscle: string;
  secondary_muscles_json: string;
  equipment: string;
  is_custom: number;
  training_type: string | null;
  sub_muscles_json: string | null;
}

interface SeedTaxonomyEntry {
  readonly id: string;
  readonly primary_muscle: string;
  readonly secondary_muscles: readonly string[];
  readonly sub_muscles?: readonly string[];
  readonly equipment: string;
  readonly training_type: string;
}

const SEED_TAXONOMY_BY_ID: ReadonlyMap<string, SeedTaxonomyEntry> = new Map(
  (exercisesSeedRaw as readonly SeedTaxonomyEntry[]).map((item) => [
    item.id,
    item,
  ]),
);

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

export function migrateExercisesTaxonomyV3(db: SQLiteDatabase): void {
  const columns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(exercises);',
  );
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('training_type')) {
    db.execSync(
      "ALTER TABLE exercises ADD COLUMN training_type TEXT NOT NULL DEFAULT 'strength_hypertrophy';",
    );
  }
  if (!existing.has('is_favorite')) {
    db.execSync(
      'ALTER TABLE exercises ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;',
    );
  }
  if (!existing.has('sub_muscles_json')) {
    db.execSync(
      "ALTER TABLE exercises ADD COLUMN sub_muscles_json TEXT NOT NULL DEFAULT '[]';",
    );
  }

  const rows = db.getAllSync<LegacyExerciseMigrationRow>(
    `SELECT
       id,
       name,
       discipline,
       tracking_mode,
       primary_muscle,
       secondary_muscles_json,
       equipment,
       is_custom,
       training_type,
       sub_muscles_json
     FROM exercises;`,
  );

  if (rows.length > 0) {
    const updateStmt = db.prepareSync(
      `UPDATE exercises
       SET primary_muscle = ?,
           secondary_muscles_json = ?,
           equipment = ?,
           training_type = ?,
           sub_muscles_json = ?
       WHERE id = ?;`,
    );

    try {
      for (const row of rows) {
        const seedMatch =
          row.is_custom === 0 ? SEED_TAXONOMY_BY_ID.get(row.id) : undefined;

        if (seedMatch) {
          const nextPrimary = seedMatch.primary_muscle;
          const nextSecondaryJson = JSON.stringify(seedMatch.secondary_muscles);
          const nextEquipment = seedMatch.equipment;
          const nextTrainingType = seedMatch.training_type;
          const nextSubMusclesJson = JSON.stringify(seedMatch.sub_muscles ?? []);

          if (
            row.primary_muscle !== nextPrimary ||
            row.secondary_muscles_json !== nextSecondaryJson ||
            row.equipment !== nextEquipment ||
            row.training_type !== nextTrainingType ||
            (row.sub_muscles_json ?? '[]') !== nextSubMusclesJson
          ) {
            updateStmt.executeSync([
              nextPrimary,
              nextSecondaryJson,
              nextEquipment,
              nextTrainingType,
              nextSubMusclesJson,
              row.id,
            ]);
          }
          continue;
        }

        const rawSecondary = parseJsonStringArray(row.secondary_muscles_json);
        const existingSubMuscles = parseJsonStringArray(row.sub_muscles_json);

        const nextPrimary = normalizeMuscleKey(row.primary_muscle);
        const nextSecondary = normalizeSecondaryMuscles(rawSecondary, nextPrimary);
        const nextEquipment = normalizeEquipmentKey(row.equipment, {
          name: row.name,
        });
        const nextTrainingType = normalizeTrainingTypeKey(row.training_type, {
          discipline: row.discipline,
          trackingMode: row.tracking_mode,
          name: row.name,
        });
        const nextSubMuscles = extractSubMusclesFromLegacy(
          row.primary_muscle,
          rawSecondary,
          existingSubMuscles,
        );

        const nextSecondaryJson = JSON.stringify(nextSecondary);
        const nextSubMusclesJson = JSON.stringify(nextSubMuscles);

        if (
          row.primary_muscle !== nextPrimary ||
          row.secondary_muscles_json !== nextSecondaryJson ||
          row.equipment !== nextEquipment ||
          row.training_type !== nextTrainingType ||
          (row.sub_muscles_json ?? '[]') !== nextSubMusclesJson
        ) {
          updateStmt.executeSync([
            nextPrimary,
            nextSecondaryJson,
            nextEquipment,
            nextTrainingType,
            nextSubMusclesJson,
            row.id,
          ]);
        }
      }
    } finally {
      updateStmt.finalizeSync();
    }
  }

  db.execSync(`
    CREATE INDEX IF NOT EXISTS idx_exercises_training_type
      ON exercises(training_type, primary_muscle, equipment);
    CREATE INDEX IF NOT EXISTS idx_exercises_favorite
      ON exercises(is_favorite);
  `);
}

function migrateBodyMeasurementsV2(db: SQLiteDatabase): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS body_measurements (
      id TEXT PRIMARY KEY NOT NULL,
      recorded_at_ms INTEGER NOT NULL,
      body_weight_kg REAL,
      chest_cm REAL,
      waist_cm REAL,
      hips_cm REAL,
      arm_left_cm REAL,
      arm_right_cm REAL,
      thigh_left_cm REAL,
      thigh_right_cm REAL,
      arm_cm REAL,
      thigh_cm REAL,
      notes TEXT,
      created_at_ms INTEGER
    );
  `);

  const columns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(body_measurements);',
  );
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('arm_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN arm_cm REAL;');
  }
  if (!existing.has('thigh_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN thigh_cm REAL;');
  }
  if (!existing.has('created_at_ms')) {
    db.execSync(
      'ALTER TABLE body_measurements ADD COLUMN created_at_ms INTEGER;',
    );
  }

  db.execSync(`
    UPDATE body_measurements
    SET created_at_ms = recorded_at_ms
    WHERE created_at_ms IS NULL;

    UPDATE body_measurements
    SET arm_cm = COALESCE(arm_right_cm, arm_left_cm)
    WHERE arm_cm IS NULL
      AND (arm_right_cm IS NOT NULL OR arm_left_cm IS NOT NULL);

    UPDATE body_measurements
    SET thigh_cm = COALESCE(thigh_right_cm, thigh_left_cm)
    WHERE thigh_cm IS NULL
      AND (thigh_right_cm IS NOT NULL OR thigh_left_cm IS NOT NULL);

    CREATE INDEX IF NOT EXISTS idx_body_measurements_recorded_at
      ON body_measurements(recorded_at_ms DESC);
  `);
}

export function migrateExerciseNotesV4(db: SQLiteDatabase): void {
  const exerciseColumns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(exercises);',
  );
  const existingExerciseCols = new Set(exerciseColumns.map((col) => col.name));
  if (!existingExerciseCols.has('pinned_notes')) {
    db.execSync('ALTER TABLE exercises ADD COLUMN pinned_notes TEXT;');
  }

  const templateExerciseColumns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(template_exercises);',
  );
  const existingTemplateExCols = new Set(
    templateExerciseColumns.map((col) => col.name),
  );
  if (!existingTemplateExCols.has('template_notes')) {
    db.execSync(
      'ALTER TABLE template_exercises ADD COLUMN template_notes TEXT;',
    );
  }

  db.execSync(`
    UPDATE template_exercises
    SET template_notes = recurring_notes
    WHERE template_notes IS NULL
      AND recurring_notes IS NOT NULL
      AND TRIM(recurring_notes) != '';
  `);
}

export function migratePlatesByUnitV5(db: SQLiteDatabase): void {
  const rows = db.getAllSync<{ key: string; value_json: string }>(
    `SELECT key, value_json
     FROM app_settings
     WHERE key IN (
       'weight_unit',
       'available_plates_kg',
       'available_plates_lb',
       'barbell_tare_kg',
       'barbell_tare_lb'
     );`,
  );

  const byKey = new Map<string, unknown>();
  for (const row of rows) {
    try {
      byKey.set(row.key, JSON.parse(row.value_json));
    } catch {
      // Ignore malformed legacy rows
    }
  }

  const nowMs = Date.now();
  const hasLbPlates = byKey.has('available_plates_lb');
  const hasLbTare = byKey.has('barbell_tare_lb');

  const rawUnit = byKey.get('weight_unit');
  const weightUnit = rawUnit === 'lb' ? 'lb' : 'kg';

  const rawPlatesKg = byKey.get('available_plates_kg');
  const legacyAvailablePlatesKg = Array.isArray(rawPlatesKg)
    ? rawPlatesKg.filter((v): v is number => typeof v === 'number')
    : undefined;

  const rawPlatesLb = byKey.get('available_plates_lb');
  const existingAvailablePlatesLb = Array.isArray(rawPlatesLb)
    ? rawPlatesLb.filter((v): v is number => typeof v === 'number')
    : undefined;

  const rawTareKg = byKey.get('barbell_tare_kg');
  const legacyBarbellTareKg =
    typeof rawTareKg === 'number' && Number.isFinite(rawTareKg)
      ? rawTareKg
      : undefined;

  const rawTareLb = byKey.get('barbell_tare_lb');
  const existingBarbellTareLb =
    typeof rawTareLb === 'number' && Number.isFinite(rawTareLb)
      ? rawTareLb
      : undefined;

  const migrated = migrateLegacyPlateSettings({
    weightUnit,
    legacyAvailablePlatesKg,
    legacyBarbellTareKg,
    existingAvailablePlatesLb,
    existingBarbellTareLb,
  });

  if (!hasLbPlates) {
    db.runSync(
      `INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?);`,
      ['available_plates_lb', JSON.stringify(migrated.availablePlatesLb), nowMs],
    );
  }

  if (!hasLbTare) {
    db.runSync(
      `INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?);`,
      ['barbell_tare_lb', JSON.stringify(migrated.barbellTareLb), nowMs],
    );
  }

  if (migrated.migratedFromLegacyLb) {
    db.runSync(
      `INSERT INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at_ms = excluded.updated_at_ms;`,
      ['available_plates_kg', JSON.stringify(migrated.availablePlatesKg), nowMs],
    );
    db.runSync(
      `INSERT INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at_ms = excluded.updated_at_ms;`,
      ['barbell_tare_kg', JSON.stringify(migrated.barbellTareKg), nowMs],
    );
  } else {
    db.runSync(
      `INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?);`,
      ['available_plates_kg', JSON.stringify(migrated.availablePlatesKg), nowMs],
    );
    db.runSync(
      `INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
       VALUES (?, ?, ?);`,
      ['barbell_tare_kg', JSON.stringify(migrated.barbellTareKg), nowMs],
    );
  }
}

export function migrateBodyMeasurementsV6(db: SQLiteDatabase): void {
  const columns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(body_measurements);',
  );
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('body_fat_pct')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN body_fat_pct REAL;');
  }
  if (!existing.has('shoulders_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN shoulders_cm REAL;');
  }
}

export function migrateMesocyclesV7(db: SQLiteDatabase): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS mesocycles (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      planned_weeks INTEGER NOT NULL DEFAULT 5,
      include_deload INTEGER NOT NULL DEFAULT 1,
      starting_rir INTEGER NOT NULL DEFAULT 3,
      ending_rir INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      created_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_mesocycles_status_created
      ON mesocycles(status, created_at DESC);
  `);
}

export function migrateProgressPhotosV8(db: SQLiteDatabase): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS progress_photos (
      id TEXT PRIMARY KEY NOT NULL,
      taken_date TEXT NOT NULL,
      pose TEXT NOT NULL,
      file_uri TEXT NOT NULL,
      weight_kg REAL,
      notes TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_progress_photos_date_created
      ON progress_photos(taken_date DESC, created_at DESC);
  `);
}

export function migrateWorkoutSessionMetadataV9(db: SQLiteDatabase): void {
  const columns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(workout_sessions);',
  );
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('photo_uri')) {
    db.execSync('ALTER TABLE workout_sessions ADD COLUMN photo_uri TEXT;');
  }
  if (!existing.has('gym_name')) {
    db.execSync('ALTER TABLE workout_sessions ADD COLUMN gym_name TEXT;');
  }
  if (!existing.has('visibility')) {
    db.execSync(
      "ALTER TABLE workout_sessions ADD COLUMN visibility TEXT NOT NULL DEFAULT 'private';",
    );
  }
}

export function migrateUserProfileV10(db: SQLiteDatabase): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      display_name TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      avatar_uri TEXT,
      home_gym TEXT,
      goal TEXT NOT NULL DEFAULT 'hypertrophy',
      is_private INTEGER NOT NULL DEFAULT 0,
      show_weight_in_posts INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
}

export function migrateSocialFeedV11(db: SQLiteDatabase): void {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS social_posts (
      id TEXT PRIMARY KEY NOT NULL,
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      author_avatar_uri TEXT,
      is_own INTEGER NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      post_type TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'public',
      caption TEXT NOT NULL DEFAULT '',
      gym_name TEXT,
      photo_uri TEXT,
      payload_json TEXT,
      likes_count INTEGER NOT NULL DEFAULT 0,
      liked_by_me INTEGER NOT NULL DEFAULT 0,
      bookmarked_by_me INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS social_comments (
      id TEXT PRIMARY KEY NOT NULL,
      post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_username TEXT NOT NULL,
      is_own INTEGER NOT NULL DEFAULT 0,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS social_hidden_authors (
      author_id TEXT PRIMARY KEY NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_social_posts_created_at
      ON social_posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_social_posts_author
      ON social_posts(author_id, is_own);
    CREATE INDEX IF NOT EXISTS idx_social_posts_sample
      ON social_posts(is_sample);
    CREATE INDEX IF NOT EXISTS idx_social_comments_post_id
      ON social_comments(post_id, created_at ASC);
  `);
}

export function migrateBodyMeasurementsV12(db: SQLiteDatabase): void {
  const columns = db.getAllSync<TableColumnInfoRow>(
    'PRAGMA table_info(body_measurements);',
  );
  const existing = new Set(columns.map((col) => col.name));

  if (!existing.has('lean_mass_kg')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN lean_mass_kg REAL;');
  }
  if (!existing.has('neck_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN neck_cm REAL;');
  }
  if (!existing.has('forearm_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN forearm_cm REAL;');
  }
  if (!existing.has('glutes_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN glutes_cm REAL;');
  }
  if (!existing.has('calf_cm')) {
    db.execSync('ALTER TABLE body_measurements ADD COLUMN calf_cm REAL;');
  }
}

export function runMigrations(db: SQLiteDatabase): void {
  const versionRow = db.getFirstSync<UserVersionRow>('PRAGMA user_version;');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    return;
  }

  db.withTransactionSync(() => {
    if (currentVersion < 1) {
      db.execSync(SCHEMA_V1_SQL);
      db.execSync('PRAGMA user_version = 1;');
    }
    if (currentVersion < 2) {
      migrateBodyMeasurementsV2(db);
      db.execSync('PRAGMA user_version = 2;');
    }
    if (currentVersion < 3) {
      migrateExercisesTaxonomyV3(db);
      db.execSync('PRAGMA user_version = 3;');
    }
    if (currentVersion < 4) {
      migrateExerciseNotesV4(db);
      db.execSync('PRAGMA user_version = 4;');
    }
    if (currentVersion < 5) {
      migratePlatesByUnitV5(db);
      db.execSync('PRAGMA user_version = 5;');
    }
    if (currentVersion < 6) {
      migrateBodyMeasurementsV6(db);
      db.execSync('PRAGMA user_version = 6;');
    }
    if (currentVersion < 7) {
      migrateMesocyclesV7(db);
      db.execSync('PRAGMA user_version = 7;');
    }
    if (currentVersion < 8) {
      migrateProgressPhotosV8(db);
      db.execSync('PRAGMA user_version = 8;');
    }
    if (currentVersion < 9) {
      migrateWorkoutSessionMetadataV9(db);
      db.execSync('PRAGMA user_version = 9;');
    }
    if (currentVersion < 10) {
      migrateUserProfileV10(db);
      db.execSync('PRAGMA user_version = 10;');
    }
    if (currentVersion < 11) {
      migrateSocialFeedV11(db);
      db.execSync('PRAGMA user_version = 11;');
    }
    if (currentVersion < 12) {
      migrateBodyMeasurementsV12(db);
      db.execSync('PRAGMA user_version = 12;');
    }
  });
}
