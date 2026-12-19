import type { SQLiteDatabase } from 'expo-sqlite';

export const CURRENT_SCHEMA_VERSION = 2;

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
  });
}
