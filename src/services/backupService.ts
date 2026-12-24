import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getDatabase } from '@/db/client';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ensurePlateSettingsInBackupRows,
  ensureTrainingGoalSettingsInBackupRows,
  generateHistoryCsv,
  normalizeBackupExerciseRow,
  validateBackupPayload,
  type BackupAppSettingRow,
  type BackupBodyMeasurementRow,
  type BackupExercisePinnedNoteRow,
  type BackupExerciseRow,
  type BackupSessionExerciseRow,
  type BackupSessionSetRow,
  type BackupSummaryCounts,
  type BackupTemplateDayRow,
  type BackupTemplateExerciseRow,
  type BackupWorkoutSessionRow,
  type BackupWorkoutTemplateRow,
  type HistoryCsvRow,
  type HyperBackupPayload,
} from '@/domain/backup';
import { toLocalDateKey } from '@/domain/history';
import {
  kgToLb,
  resolveExerciseWeightUnit,
  roundClean,
  type WeightUnit,
} from '@/domain/units';
import { cancelRestTimerNotification } from '@/services/timerFeedback';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { DEFAULT_APP_SETTINGS, type AppSettingKey } from '@/types/domain';

export type PickBackupResult =
  | { readonly status: 'cancelled' }
  | { readonly status: 'invalid'; readonly error: string }
  | {
      readonly status: 'ready';
      readonly fileName: string;
      readonly payload: HyperBackupPayload;
      readonly summary: BackupSummaryCounts;
    };

export interface ExportResult {
  readonly fileName: string;
  readonly rowCount: number;
}

function formatLocalDateTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  const dateKey = toLocalDateKey(timestampMs);
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${dateKey} ${hours}:${mins}`;
}

async function writeCacheFileAndShare(params: {
  readonly fileName: string;
  readonly content: string;
  readonly mimeType: string;
  readonly dialogTitle: string;
  readonly uti: string;
}): Promise<void> {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error(
      'La condivisione file nativa non è disponibile su questo dispositivo.',
    );
  }

  const file = new File(Paths.cache, params.fileName);
  if (file.exists) {
    file.delete();
  }
  file.create();
  await file.write(params.content);

  await Sharing.shareAsync(file.uri, {
    mimeType: params.mimeType,
    dialogTitle: params.dialogTitle,
    UTI: params.uti,
  });
}

/**
 * Builds a complete, versioned JSON backup of all user tables and opens the native Share Sheet.
 */
export async function exportFullBackupJson(): Promise<ExportResult> {
  const db = getDatabase();
  const now = new Date();
  const dateTag = toLocalDateKey(now.getTime());
  const fileName = `hyper-backup-${dateTag}.json`;

  const rawAppSettings = db.getAllSync<BackupAppSettingRow>(
    'SELECT key, value_json, updated_at_ms FROM app_settings ORDER BY key ASC;',
  );
  const appSettings = ensureTrainingGoalSettingsInBackupRows(
    ensurePlateSettingsInBackupRows(rawAppSettings, now.getTime()),
    now.getTime(),
  );
  const customExercises = db.getAllSync<BackupExerciseRow>(
    'SELECT * FROM exercises WHERE is_custom = 1 ORDER BY created_at_ms ASC;',
  );
  const exercisePinnedNotes = db.getAllSync<BackupExercisePinnedNoteRow>(
    `SELECT id AS exercise_id, pinned_notes
     FROM exercises
     WHERE is_custom = 0
       AND pinned_notes IS NOT NULL
       AND TRIM(pinned_notes) != ''
     ORDER BY id ASC;`,
  );
  const workoutTemplates = db.getAllSync<BackupWorkoutTemplateRow>(
    'SELECT * FROM workout_templates ORDER BY created_at_ms ASC;',
  );
  const templateDays = db.getAllSync<BackupTemplateDayRow>(
    'SELECT * FROM template_days ORDER BY template_id ASC, sort_order ASC;',
  );
  const templateExercises = db.getAllSync<BackupTemplateExerciseRow>(
    'SELECT * FROM template_exercises ORDER BY template_day_id ASC, sort_order ASC;',
  );
  const workoutSessions = db.getAllSync<BackupWorkoutSessionRow>(
    `SELECT * FROM workout_sessions
     WHERE status = 'completed'
     ORDER BY started_at_ms ASC;`,
  );
  const sessionExercises = db.getAllSync<BackupSessionExerciseRow>(
    `SELECT se.*
     FROM session_exercises se
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE ws.status = 'completed'
     ORDER BY se.session_id ASC, se.sort_order ASC;`,
  );
  const sessionSets = db.getAllSync<BackupSessionSetRow>(
    `SELECT ss.*
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE ws.status = 'completed'
     ORDER BY ss.session_exercise_id ASC, ss.set_order ASC;`,
  );
  const bodyMeasurements = db.getAllSync<BackupBodyMeasurementRow>(
    `SELECT
       id,
       recorded_at_ms,
       body_weight_kg,
       chest_cm,
       waist_cm,
       hips_cm,
       arm_left_cm,
       arm_right_cm,
       thigh_left_cm,
       thigh_right_cm,
       arm_cm,
       thigh_cm,
       notes,
       created_at_ms
     FROM body_measurements
     ORDER BY recorded_at_ms ASC;`,
  );

  const payload: HyperBackupPayload = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    appVersion: Constants.expoConfig?.version ?? '1.0.0',
    data: {
      app_settings: appSettings,
      custom_exercises: customExercises,
      ...(exercisePinnedNotes.length > 0
        ? { exercise_pinned_notes: exercisePinnedNotes }
        : {}),
      workout_templates: workoutTemplates,
      template_days: templateDays,
      template_exercises: templateExercises,
      workout_sessions: workoutSessions,
      session_exercises: sessionExercises,
      session_sets: sessionSets,
      body_measurements: bodyMeasurements,
    },
  };

  const jsonContent = JSON.stringify(payload, null, 2);

  await writeCacheFileAndShare({
    fileName,
    content: jsonContent,
    mimeType: 'application/json',
    dialogTitle: 'Esporta Backup HYPER',
    uti: 'public.json',
  });

  return {
    fileName,
    rowCount: workoutSessions.length,
  };
}

interface HistoryCsvQueryRow {
  started_at_ms: number;
  session_title: string;
  session_notes: string | null;
  exercise_name: string;
  exercise_notes: string | null;
  weight_unit_override: string | null;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  duration_sec: number | null;
  distance_m: number | null;
  rir: number | null;
}

/**
 * Exports all completed sets across completed sessions as a properly escaped CSV file
 * and opens the native Share Sheet.
 */
export async function exportHistoryCsv(
  globalWeightUnit: WeightUnit,
): Promise<ExportResult> {
  const db = getDatabase();
  const dateTag = toLocalDateKey(Date.now());
  const fileName = `hyper-storico-${dateTag}.csv`;

  const rows = db.getAllSync<HistoryCsvQueryRow>(
    `SELECT
       ws.started_at_ms,
       ws.title AS session_title,
       ws.notes AS session_notes,
       e.name AS exercise_name,
       se.notes AS exercise_notes,
       se.weight_unit_override,
       ss.set_type,
       ss.weight_kg,
       ss.reps,
       ss.duration_sec,
       ss.distance_m,
       ss.rir
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
       AND ss.is_completed = 1
     ORDER BY ws.started_at_ms DESC, se.sort_order ASC, ss.set_order ASC;`,
  );

  const csvRows: HistoryCsvRow[] = rows.map((row) => {
    const unitOverride =
      row.weight_unit_override === 'kg' || row.weight_unit_override === 'lb'
        ? row.weight_unit_override
        : null;
    const effectiveUnit = resolveExerciseWeightUnit(
      unitOverride,
      globalWeightUnit,
    );
    const displayWeight =
      row.weight_kg !== null && Number.isFinite(row.weight_kg)
        ? effectiveUnit === 'lb'
          ? roundClean(kgToLb(row.weight_kg), 2)
          : roundClean(row.weight_kg, 2)
        : null;

    const noteParts: string[] = [];
    if (row.exercise_notes && row.exercise_notes.trim().length > 0) {
      noteParts.push(row.exercise_notes.trim());
    }
    if (row.session_notes && row.session_notes.trim().length > 0) {
      noteParts.push(row.session_notes.trim());
    }

    return {
      date: formatLocalDateTime(row.started_at_ms),
      sessionName: row.session_title,
      exerciseName: row.exercise_name,
      setType: row.set_type,
      weight: displayWeight,
      unit: effectiveUnit,
      reps: row.reps,
      durationSec: row.duration_sec,
      distanceM: row.distance_m,
      rir: row.rir,
      notes: noteParts.length > 0 ? noteParts.join(' | ') : null,
    };
  });

  const csvContent = generateHistoryCsv(csvRows);

  await writeCacheFileAndShare({
    fileName,
    content: csvContent,
    mimeType: 'text/csv',
    dialogTitle: 'Esporta Storico HYPER (CSV)',
    uti: 'public.comma-separated-values-text',
  });

  return {
    fileName,
    rowCount: csvRows.length,
  };
}

/**
 * Opens the system document picker, reads the selected JSON file, and validates
 * its schema and referential integrity before asking the user for restore confirmation.
 */
export async function pickAndValidateBackupFile(): Promise<PickBackupResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'public.json', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return { status: 'cancelled' };
  }

  const asset = picked.assets[0];
  let rawText: string;
  try {
    const file = new File(asset.uri);
    rawText = await file.text();
  } catch {
    return {
      status: 'invalid',
      error: 'Impossibile leggere il file selezionato.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      status: 'invalid',
      error: 'Il file selezionato non contiene JSON valido.',
    };
  }

  const validation = validateBackupPayload(parsed);
  if (!validation.ok) {
    return { status: 'invalid', error: validation.error };
  }

  return {
    status: 'ready',
    fileName: asset.name,
    payload: validation.payload,
    summary: validation.summary,
  };
}

/**
 * Atomically restores a validated HYPER backup inside a single SQLite transaction,
 * enforcing FK integrity and reloading all in-memory Zustand stores afterwards.
 */
export function restoreBackupPayload(payload: HyperBackupPayload): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const activeSession = db.getFirstSync<{ id: string }>(
      `SELECT id FROM workout_sessions WHERE status = 'in_progress' LIMIT 1;`,
    );
    if (activeSession) {
      throw new Error(
        'Termina o scarta la sessione di allenamento in corso prima di ripristinare un backup.',
      );
    }

    // Verify every exercise_id referenced by templates or sessions exists in built-in
    // seeded exercises or in payload.data.custom_exercises.
    const builtinRows = db.getAllSync<{ id: string }>(
      'SELECT id FROM exercises WHERE is_custom = 0;',
    );
    const availableExerciseIds = new Set<string>(builtinRows.map((r) => r.id));
    for (const customEx of payload.data.custom_exercises) {
      availableExerciseIds.add(customEx.id);
    }

    for (const te of payload.data.template_exercises) {
      if (!availableExerciseIds.has(te.exercise_id)) {
        throw new Error(
          `Esercizio "${te.exercise_id}" referenziato da una scheda non trovato nel catalogo o nel backup.`,
        );
      }
    }
    for (const se of payload.data.session_exercises) {
      if (!availableExerciseIds.has(se.exercise_id)) {
        throw new Error(
          `Esercizio "${se.exercise_id}" referenziato dallo storico non trovato nel catalogo o nel backup.`,
        );
      }
    }

    // Clear user tables in child-to-parent FK-safe order
    db.runSync('DELETE FROM active_clock_state;');
    db.runSync('DELETE FROM session_sets;');
    db.runSync('DELETE FROM session_exercises;');
    db.runSync('DELETE FROM workout_sessions;');
    db.runSync('DELETE FROM template_exercises;');
    db.runSync('DELETE FROM template_days;');
    db.runSync('DELETE FROM workout_templates;');
    db.runSync('DELETE FROM body_measurements;');
    db.runSync('DELETE FROM exercises WHERE is_custom = 1;');
    db.runSync('UPDATE exercises SET pinned_notes = NULL WHERE is_custom = 0;');
    db.runSync('DELETE FROM app_settings;');

    // Re-seed default settings first so any newer keys always exist
    const settingKeys = Object.keys(DEFAULT_APP_SETTINGS) as AppSettingKey[];
    for (const key of settingKeys) {
      db.runSync(
        `INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
         VALUES (?, ?, ?);`,
        [key, JSON.stringify(DEFAULT_APP_SETTINGS[key]), nowMs],
      );
    }
    for (const row of payload.data.app_settings) {
      db.runSync(
        `INSERT OR REPLACE INTO app_settings (key, value_json, updated_at_ms)
         VALUES (?, ?, ?);`,
        [row.key, row.value_json, row.updated_at_ms],
      );
    }

    // Insert custom exercises before templates/sessions (FK parent)
    for (const rawEx of payload.data.custom_exercises) {
      const ex = normalizeBackupExerciseRow(rawEx);
      db.runSync(
        `INSERT OR REPLACE INTO exercises (
          id, name, discipline, training_type, tracking_mode, dumbbell_weight_mode,
          is_unilateral, primary_muscle, secondary_muscles_json, sub_muscles_json,
          equipment, instructions_json, tips_json, default_rest_sec,
          default_warmup_rest_sec, media_poster_key, media_video_url,
          is_custom, is_favorite, pinned_notes, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?);`,
        [
          ex.id,
          ex.name,
          ex.discipline,
          ex.training_type ?? 'strength_hypertrophy',
          ex.tracking_mode,
          ex.dumbbell_weight_mode,
          ex.is_unilateral,
          ex.primary_muscle,
          ex.secondary_muscles_json,
          ex.sub_muscles_json ?? '[]',
          ex.equipment,
          ex.instructions_json,
          ex.tips_json,
          ex.default_rest_sec,
          ex.default_warmup_rest_sec,
          ex.media_poster_key,
          ex.media_video_url,
          ex.is_favorite ?? 0,
          ex.pinned_notes ?? null,
          ex.created_at_ms,
          ex.updated_at_ms,
        ],
      );
    }

    // Restore pinned notes on built-in catalog exercises (optional in older backups)
    for (const pinnedEntry of payload.data.exercise_pinned_notes ?? []) {
      db.runSync(
        `UPDATE exercises
         SET pinned_notes = ?, updated_at_ms = ?
         WHERE id = ? AND is_custom = 0;`,
        [pinnedEntry.pinned_notes, nowMs, pinnedEntry.exercise_id],
      );
    }

    // Insert folders, routines, and routine exercises
    for (const tpl of payload.data.workout_templates) {
      db.runSync(
        `INSERT INTO workout_templates (
          id, name, description, category, is_active, is_preset,
          archived_at_ms, created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          tpl.id,
          tpl.name,
          tpl.description,
          tpl.category,
          tpl.is_active,
          tpl.is_preset,
          tpl.archived_at_ms,
          tpl.created_at_ms,
          tpl.updated_at_ms,
        ],
      );
    }

    for (const day of payload.data.template_days) {
      db.runSync(
        `INSERT INTO template_days (
          id, template_id, name, sort_order, last_completed_at_ms,
          created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [
          day.id,
          day.template_id,
          day.name,
          day.sort_order,
          day.last_completed_at_ms,
          day.created_at_ms,
          day.updated_at_ms,
        ],
      );
    }

    for (const te of payload.data.template_exercises) {
      const resolvedTemplateNotes =
        te.template_notes !== undefined
          ? te.template_notes
          : te.recurring_notes;
      db.runSync(
        `INSERT INTO template_exercises (
          id, template_day_id, exercise_id, sort_order, superset_group_id,
          rest_sec, warmup_rest_sec, myo_rest_sec, weight_unit_override,
          recurring_notes, template_notes, target_sets_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          te.id,
          te.template_day_id,
          te.exercise_id,
          te.sort_order,
          te.superset_group_id,
          te.rest_sec,
          te.warmup_rest_sec,
          te.myo_rest_sec,
          te.weight_unit_override,
          te.recurring_notes,
          resolvedTemplateNotes,
          te.target_sets_json,
        ],
      );
    }

    // Insert completed sessions, session exercises, and sets (root sets first for self-FK)
    for (const ws of payload.data.workout_sessions) {
      db.runSync(
        `INSERT INTO workout_sessions (
          id, template_id, template_day_id, title, status, started_at_ms,
          ended_at_ms, manual_duration_sec, total_volume_kg,
          working_sets_count, notes, updated_at_ms
        ) VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?);`,
        [
          ws.id,
          ws.template_id,
          ws.template_day_id,
          ws.title,
          ws.started_at_ms,
          ws.ended_at_ms,
          ws.manual_duration_sec,
          ws.total_volume_kg,
          ws.working_sets_count,
          ws.notes,
          ws.updated_at_ms,
        ],
      );
    }

    for (const se of payload.data.session_exercises) {
      db.runSync(
        `INSERT INTO session_exercises (
          id, session_id, exercise_id, sort_order, superset_group_id,
          rest_sec, warmup_rest_sec, myo_rest_sec, weight_unit_override,
          notes, is_skipped
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          se.id,
          se.session_id,
          se.exercise_id,
          se.sort_order,
          se.superset_group_id,
          se.rest_sec,
          se.warmup_rest_sec,
          se.myo_rest_sec,
          se.weight_unit_override,
          se.notes,
          se.is_skipped,
        ],
      );
    }

    const rootSets = payload.data.session_sets.filter(
      (s) => s.parent_set_id === null,
    );
    const childSets = payload.data.session_sets.filter(
      (s) => s.parent_set_id !== null,
    );

    const insertSetRow = (s: BackupSessionSetRow) => {
      db.runSync(
        `INSERT INTO session_sets (
          id, session_exercise_id, parent_set_id, set_order, set_type, side,
          weight_kg, reps, rir, duration_sec, distance_m, intensity_value,
          is_completed, completed_at_ms, is_pr_weight, is_pr_e1rm, is_pr_set_volume
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          s.id,
          s.session_exercise_id,
          s.parent_set_id,
          s.set_order,
          s.set_type,
          s.side,
          s.weight_kg,
          s.reps,
          s.rir,
          s.duration_sec,
          s.distance_m,
          s.intensity_value,
          s.is_completed,
          s.completed_at_ms,
          s.is_pr_weight,
          s.is_pr_e1rm,
          s.is_pr_set_volume,
        ],
      );
    };

    for (const s of rootSets) {
      insertSetRow(s);
    }
    for (const s of childSets) {
      insertSetRow(s);
    }

    for (const bm of payload.data.body_measurements) {
      db.runSync(
        `INSERT INTO body_measurements (
          id, recorded_at_ms, body_weight_kg, chest_cm, waist_cm, hips_cm,
          arm_left_cm, arm_right_cm, thigh_left_cm, thigh_right_cm,
          arm_cm, thigh_cm, notes, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          bm.id,
          bm.recorded_at_ms,
          bm.body_weight_kg,
          bm.chest_cm,
          bm.waist_cm,
          bm.hips_cm,
          bm.arm_left_cm,
          bm.arm_right_cm,
          bm.thigh_left_cm,
          bm.thigh_right_cm,
          bm.arm_cm ?? null,
          bm.thigh_cm ?? null,
          bm.notes,
          bm.created_at_ms ?? bm.recorded_at_ms,
        ],
      );
    }
  });

  void cancelRestTimerNotification();

  // Reload all reactive stores from restored SQLite state
  useSettingsStore.getState().hydrateSettings();
  useExerciseStore.getState().refreshExercises();
  useRoutineStore.getState().hydrateRoutines();
  const initialSessionState = useActiveSessionStore.getInitialState();
  useActiveSessionStore.setState({
    session: initialSessionState.session,
    clock: { ...initialSessionState.clock },
    isSessionScreenOpen: false,
  });
  useActiveSessionStore.getState().hydrateActiveSession();
}
