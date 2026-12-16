# DATA_MODEL.md — Schema Database Locale (SQLite)

Single source of truth locale tramite `expo-sqlite` (`PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`).
Tutti gli ID creati dall'utente sono UUID v4 (`TEXT`), mentre gli esercizi precaricati nel seed (`exercises.seed.json`) usano UUID v5 deterministici per garantire idempotenza e facilitare una futura sincronizzazione cloud senza collisioni.
Tutti i timestamp sono salvati come epoch UTC in millisecondi (`INTEGER`).

## 1. Enum di Dominio
- **TrackingMode (`tracking_mode`):** `'strength' | 'dumbbell' | 'bodyweight' | 'timed' | 'cardio'`
- **DumbbellWeightMode (`dumbbell_weight_mode`):** `'per_hand' | 'total_pair' | NULL`
- **SetType (`set_type`):** `'N' | 'W' | 'D' | 'F' | 'M'`
- **Side (`side`):** `'both' | 'left' | 'right'`
- **SessionStatus (`status`):** `'in_progress' | 'completed' | 'discarded'`

## 2. Tabelle SQL

```sql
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
```

## 3. Chiavi Default in `app_settings`
- `theme_mode`: `'obsidian'` | `'highContrast'`
- `weight_unit`: `'kg'` | `'lb'`
- `distance_unit`: `'km'` | `'mi'`
- `beginner_guide_enabled`: `true`
- `show_rir_column`: `true`
- `auto_start_rest`: `true`
- `rest_countdown_warning_sec`: `3`
- `sound_enabled`: `true`
- `audio_ducking_enabled`: `true`
- `haptics_enabled`: `true`
- `keep_awake_enabled`: `true`
- `prefill_mode`: `'last_session'` | `'previous_set'` | `'empty'`
- `quick_weight_increment_kg`: `2.5`
- `barbell_tare_kg`: `20`
- `available_plates_kg`: `[25, 20, 15, 10, 5, 2.5, 1.25]`
- `onboarding_completed`: `false`

## 4. Indici Consigliati
```sql
CREATE INDEX IF NOT EXISTS idx_sessions_status ON workout_sessions(status, started_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_session_exercises_exercise ON session_exercises(exercise_id);
CREATE INDEX IF NOT EXISTS idx_session_sets_exercise ON session_sets(session_exercise_id, set_order);
CREATE INDEX IF NOT EXISTS idx_exercises_filters ON exercises(discipline, primary_muscle, equipment);
```
