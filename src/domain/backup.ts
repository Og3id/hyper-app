import {
  isValidIsoDateString,
  MESOCYCLE_MAX_ENDING_RIR,
  MESOCYCLE_MAX_STARTING_RIR,
  MESOCYCLE_MAX_WEEKS,
  MESOCYCLE_MIN_ENDING_RIR,
  MESOCYCLE_MIN_STARTING_RIR,
  MESOCYCLE_MIN_WEEKS,
  type MesocycleStatus,
} from '@/domain/mesocycle';
import {
  DEFAULT_AVAILABLE_PLATES_KG,
  DEFAULT_AVAILABLE_PLATES_LB,
  DEFAULT_BARBELL_TARE_KG,
  DEFAULT_BARBELL_TARE_LB,
  migrateLegacyPlateSettings,
} from '@/domain/plates';
import {
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  normalizeBackupUserProfile,
  type BackupUserProfileRow,
} from '@/domain/userProfile';
import {
  DEFAULT_APP_SETTINGS,
  extractSubMusclesFromLegacy,
  normalizeEquipmentKey,
  normalizeMuscleKey,
  normalizeSecondaryMuscles,
  normalizeTrainingTypeKey,
} from '@/types/domain';

export const BACKUP_FORMAT = 'hyper-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export interface BackupAppSettingRow {
  readonly key: string;
  readonly value_json: string;
  readonly updated_at_ms: number;
}

export interface BackupExerciseRow {
  readonly id: string;
  readonly name: string;
  readonly discipline: string;
  readonly training_type?: string;
  readonly tracking_mode: string;
  readonly dumbbell_weight_mode: string | null;
  readonly is_unilateral: number;
  readonly primary_muscle: string;
  readonly secondary_muscles_json: string;
  readonly sub_muscles_json?: string;
  readonly equipment: string;
  readonly instructions_json: string;
  readonly tips_json: string;
  readonly default_rest_sec: number;
  readonly default_warmup_rest_sec: number;
  readonly media_poster_key: string | null;
  readonly media_video_url: string | null;
  readonly is_custom: number;
  readonly is_favorite?: number;
  readonly pinned_notes?: string | null;
  readonly created_at_ms: number;
  readonly updated_at_ms: number;
}

export interface BackupExercisePinnedNoteRow {
  readonly exercise_id: string;
  readonly pinned_notes: string | null;
}

export interface BackupWorkoutTemplateRow {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly category: string;
  readonly is_active: number;
  readonly is_preset: number;
  readonly archived_at_ms: number | null;
  readonly created_at_ms: number;
  readonly updated_at_ms: number;
}

export interface BackupTemplateDayRow {
  readonly id: string;
  readonly template_id: string;
  readonly name: string;
  readonly sort_order: number;
  readonly last_completed_at_ms: number | null;
  readonly created_at_ms: number;
  readonly updated_at_ms: number;
}

export interface BackupTemplateExerciseRow {
  readonly id: string;
  readonly template_day_id: string;
  readonly exercise_id: string;
  readonly sort_order: number;
  readonly superset_group_id: string | null;
  readonly rest_sec: number;
  readonly warmup_rest_sec: number;
  readonly myo_rest_sec: number;
  readonly weight_unit_override: string | null;
  readonly recurring_notes: string | null;
  readonly template_notes?: string | null;
  readonly target_sets_json: string;
}

export interface BackupWorkoutSessionRow {
  readonly id: string;
  readonly template_id: string | null;
  readonly template_day_id: string | null;
  readonly title: string;
  readonly status: 'completed';
  readonly started_at_ms: number;
  readonly ended_at_ms: number | null;
  readonly manual_duration_sec: number | null;
  readonly total_volume_kg: number;
  readonly working_sets_count: number;
  readonly notes: string | null;
  readonly photo_uri?: string | null;
  readonly gym_name?: string | null;
  readonly visibility?: SessionVisibility;
  readonly updated_at_ms: number;
}

export interface BackupSessionExerciseRow {
  readonly id: string;
  readonly session_id: string;
  readonly exercise_id: string;
  readonly sort_order: number;
  readonly superset_group_id: string | null;
  readonly rest_sec: number;
  readonly warmup_rest_sec: number;
  readonly myo_rest_sec: number;
  readonly weight_unit_override: string | null;
  readonly notes: string | null;
  readonly is_skipped: number;
}

export interface BackupSessionSetRow {
  readonly id: string;
  readonly session_exercise_id: string;
  readonly parent_set_id: string | null;
  readonly set_order: number;
  readonly set_type: string;
  readonly side: string;
  readonly weight_kg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly duration_sec: number | null;
  readonly distance_m: number | null;
  readonly intensity_value: number | null;
  readonly is_completed: number;
  readonly completed_at_ms: number | null;
  readonly is_pr_weight: number;
  readonly is_pr_e1rm: number;
  readonly is_pr_set_volume: number;
}

export interface BackupBodyMeasurementRow {
  readonly id: string;
  readonly recorded_at_ms: number;
  readonly body_weight_kg: number | null;
  readonly body_fat_pct?: number | null;
  readonly lean_mass_kg?: number | null;
  readonly neck_cm?: number | null;
  readonly chest_cm: number | null;
  readonly waist_cm: number | null;
  readonly shoulders_cm?: number | null;
  readonly hips_cm: number | null;
  readonly glutes_cm?: number | null;
  readonly arm_left_cm: number | null;
  readonly arm_right_cm: number | null;
  readonly thigh_left_cm: number | null;
  readonly thigh_right_cm: number | null;
  readonly arm_cm?: number | null;
  readonly forearm_cm?: number | null;
  readonly thigh_cm?: number | null;
  readonly calf_cm?: number | null;
  readonly notes: string | null;
  readonly created_at_ms?: number | null;
}

export interface BackupMesocycleRow {
  readonly id: string;
  readonly name: string;
  readonly start_date: string;
  readonly planned_weeks: number;
  readonly include_deload: number;
  readonly starting_rir: number;
  readonly ending_rir: number;
  readonly status: MesocycleStatus;
  readonly notes: string | null;
  readonly created_at: number;
  readonly completed_at: number | null;
}

export type { BackupUserProfileRow };

export interface HyperBackupData {
  readonly app_settings: readonly BackupAppSettingRow[];
  readonly custom_exercises: readonly BackupExerciseRow[];
  readonly exercise_pinned_notes?: readonly BackupExercisePinnedNoteRow[];
  readonly workout_templates: readonly BackupWorkoutTemplateRow[];
  readonly template_days: readonly BackupTemplateDayRow[];
  readonly template_exercises: readonly BackupTemplateExerciseRow[];
  readonly workout_sessions: readonly BackupWorkoutSessionRow[];
  readonly session_exercises: readonly BackupSessionExerciseRow[];
  readonly session_sets: readonly BackupSessionSetRow[];
  readonly body_measurements: readonly BackupBodyMeasurementRow[];
  readonly mesocycles?: readonly BackupMesocycleRow[];
  readonly user_profile?: BackupUserProfileRow | null;
}

export interface HyperBackupPayload {
  readonly format: typeof BACKUP_FORMAT;
  readonly schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  readonly exportedAt: string;
  readonly appVersion: string;
  readonly data: HyperBackupData;
}

export interface BackupSummaryCounts {
  readonly customExercisesCount: number;
  readonly routinesCount: number;
  readonly sessionsCount: number;
  readonly setsCount: number;
}

export type BackupValidationResult =
  | {
      readonly ok: true;
      readonly payload: HyperBackupPayload;
      readonly summary: BackupSummaryCounts;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isOptionalNullableFiniteNumber(
  value: unknown,
): value is number | null | undefined {
  return value === undefined || isNullableFiniteNumber(value);
}

function isBinaryFlag(value: unknown): value is number {
  return value === 0 || value === 1;
}

function parseBackupStringArray(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((entry): entry is string => typeof entry === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function parseNumberArraySetting(valueJson: string | undefined): number[] | undefined {
  if (valueJson === undefined) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(valueJson);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is number => typeof item === 'number' && Number.isFinite(item),
      );
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function parseNumberSetting(valueJson: string | undefined): number | undefined {
  if (valueJson === undefined) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(valueJson);
    return typeof parsed === 'number' && Number.isFinite(parsed)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Ensures exported `app_settings` rows always include both `kg` and `lb` plate/tare
 * profiles (falling back to defaults if any key was never explicitly written).
 */
export function ensurePlateSettingsInBackupRows(
  rows: readonly BackupAppSettingRow[],
  fallbackTimestampMs: number,
): BackupAppSettingRow[] {
  const result = [...rows];
  const existingKeys = new Set(rows.map((r) => r.key));

  const requiredDefaults: readonly [string, unknown][] = [
    ['available_plates_kg', DEFAULT_AVAILABLE_PLATES_KG],
    ['available_plates_lb', DEFAULT_AVAILABLE_PLATES_LB],
    ['barbell_tare_kg', DEFAULT_BARBELL_TARE_KG],
    ['barbell_tare_lb', DEFAULT_BARBELL_TARE_LB],
  ];

  for (const [key, defaultValue] of requiredDefaults) {
    if (!existingKeys.has(key)) {
      result.push({
        key,
        value_json: JSON.stringify(defaultValue),
        updated_at_ms: fallbackTimestampMs,
      });
    }
  }

  return result.sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Ensures exported `app_settings` rows always include profile training goal settings
 * (`weekly_workout_goal` and `training_focus`), falling back to defaults if never written.
 */
export function ensureTrainingGoalSettingsInBackupRows(
  rows: readonly BackupAppSettingRow[],
  fallbackTimestampMs: number,
): BackupAppSettingRow[] {
  const result = [...rows];
  const existingKeys = new Set(rows.map((r) => r.key));

  const requiredDefaults: readonly [string, unknown][] = [
    ['weekly_workout_goal', DEFAULT_APP_SETTINGS.weekly_workout_goal],
    ['training_focus', DEFAULT_APP_SETTINGS.training_focus],
  ];

  for (const [key, defaultValue] of requiredDefaults) {
    if (!existingKeys.has(key)) {
      result.push({
        key,
        value_json: JSON.stringify(defaultValue),
        updated_at_ms: fallbackTimestampMs,
      });
    }
  }

  return result.sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Retrocompatibly normalizes `app_settings` rows from imported backups so legacy
 * single-key backups (`available_plates_kg` / `barbell_tare_kg` only) are upgraded
 * cleanly into separate `kg` and `lb` profiles without losing user customizations,
 * while modern backups with both keys are preserved verbatim.
 */
export function normalizeBackupAppSettings(
  rows: readonly BackupAppSettingRow[],
): BackupAppSettingRow[] {
  if (rows.length === 0) {
    return [];
  }

  const byKey = new Map<string, BackupAppSettingRow>();
  for (const row of rows) {
    byKey.set(row.key, row);
  }

  // Retrocompatibly sanitize training goal settings if present in imported backup
  const goalRow = byKey.get('weekly_workout_goal');
  if (goalRow) {
    const parsedGoal = parseNumberSetting(goalRow.value_json);
    const sanitizedGoal =
      parsedGoal !== undefined && parsedGoal >= 1 && parsedGoal <= 7
        ? Math.round(parsedGoal)
        : DEFAULT_APP_SETTINGS.weekly_workout_goal;
    byKey.set('weekly_workout_goal', {
      ...goalRow,
      value_json: JSON.stringify(sanitizedGoal),
    });
  }

  const focusRow = byKey.get('training_focus');
  if (focusRow) {
    let sanitizedFocus = DEFAULT_APP_SETTINGS.training_focus;
    try {
      const parsedFocus: unknown = JSON.parse(focusRow.value_json);
      if (
        parsedFocus === 'hypertrophy' ||
        parsedFocus === 'strength' ||
        parsedFocus === 'conditioning' ||
        parsedFocus === 'general'
      ) {
        sanitizedFocus = parsedFocus;
      }
    } catch {
      sanitizedFocus = DEFAULT_APP_SETTINGS.training_focus;
    }
    byKey.set('training_focus', {
      ...focusRow,
      value_json: JSON.stringify(sanitizedFocus),
    });
  }

  const hasAnyPlateOrUnitKey =
    byKey.has('weight_unit') ||
    byKey.has('available_plates_kg') ||
    byKey.has('available_plates_lb') ||
    byKey.has('barbell_tare_kg') ||
    byKey.has('barbell_tare_lb');

  if (!hasAnyPlateOrUnitKey) {
    return Array.from(byKey.values());
  }

  const unitRow = byKey.get('weight_unit');
  let weightUnit: 'kg' | 'lb' = 'kg';
  if (unitRow) {
    try {
      weightUnit = JSON.parse(unitRow.value_json) === 'lb' ? 'lb' : 'kg';
    } catch {
      weightUnit = 'kg';
    }
  }

  const legacyAvailablePlatesKg = parseNumberArraySetting(
    byKey.get('available_plates_kg')?.value_json,
  );
  const existingAvailablePlatesLb = parseNumberArraySetting(
    byKey.get('available_plates_lb')?.value_json,
  );
  const legacyBarbellTareKg = parseNumberSetting(
    byKey.get('barbell_tare_kg')?.value_json,
  );
  const existingBarbellTareLb = parseNumberSetting(
    byKey.get('barbell_tare_lb')?.value_json,
  );

  const migrated = migrateLegacyPlateSettings({
    weightUnit,
    legacyAvailablePlatesKg,
    legacyBarbellTareKg,
    existingAvailablePlatesLb,
    existingBarbellTareLb,
  });

  const referenceTs =
    byKey.get('available_plates_kg')?.updated_at_ms ??
    byKey.get('weight_unit')?.updated_at_ms ??
    rows[0].updated_at_ms;

  const upsertRow = (key: string, value: unknown) => {
    const prev = byKey.get(key);
    byKey.set(key, {
      key,
      value_json: JSON.stringify(value),
      updated_at_ms: prev?.updated_at_ms ?? referenceTs,
    });
  };

  if (byKey.has('available_plates_kg') || migrated.migratedFromLegacyLb) {
    upsertRow('available_plates_kg', migrated.availablePlatesKg);
  }
  if (
    byKey.has('available_plates_lb') ||
    byKey.has('available_plates_kg') ||
    migrated.migratedFromLegacyLb
  ) {
    upsertRow('available_plates_lb', migrated.availablePlatesLb);
  }
  if (byKey.has('barbell_tare_kg') || migrated.migratedFromLegacyLb) {
    upsertRow('barbell_tare_kg', migrated.barbellTareKg);
  }
  if (
    byKey.has('barbell_tare_lb') ||
    byKey.has('barbell_tare_kg') ||
    migrated.migratedFromLegacyLb
  ) {
    upsertRow('barbell_tare_lb', migrated.barbellTareLb);
  }

  return Array.from(byKey.values());
}

/**
 * Normalizza una riga esercizio di backup (anche da versioni JSON precedenti)
 * verso gli ID canonici di muscoli, attrezzatura, categoria allenamento e sotto-capi.
 */
export function normalizeBackupExerciseRow(
  row: BackupExerciseRow,
): BackupExerciseRow {
  const rawSecondary = parseBackupStringArray(row.secondary_muscles_json);
  const existingSubMuscles = parseBackupStringArray(row.sub_muscles_json);

  const primaryMuscle = normalizeMuscleKey(row.primary_muscle);
  const secondaryMuscles = normalizeSecondaryMuscles(rawSecondary, primaryMuscle);
  const subMuscles = extractSubMusclesFromLegacy(
    row.primary_muscle,
    rawSecondary,
    existingSubMuscles,
  );
  const equipment = normalizeEquipmentKey(row.equipment, { name: row.name });
  const trainingType = normalizeTrainingTypeKey(row.training_type, {
    discipline: row.discipline,
    trackingMode: row.tracking_mode,
    name: row.name,
  });

  return {
    ...row,
    training_type: trainingType,
    primary_muscle: primaryMuscle,
    secondary_muscles_json: JSON.stringify(secondaryMuscles),
    sub_muscles_json: JSON.stringify(subMuscles),
    equipment,
    is_custom: 1,
    is_favorite: row.is_favorite === 1 ? 1 : 0,
    ...(row.pinned_notes !== undefined
      ? { pinned_notes: row.pinned_notes }
      : {}),
  };
}

function validateUniqueIds(
  rows: readonly { readonly id: string }[],
  tableName: string,
): Set<string> | string {
  const ids = new Set<string>();
  for (const row of rows) {
    if (ids.has(row.id)) {
      return `ID duplicato "${row.id}" nella tabella ${tableName}.`;
    }
    ids.add(row.id);
  }
  return ids;
}

/**
 * Pure validator for HYPER JSON backup files.
 * Enforces format, schemaVersion, row shapes, and internal referential integrity.
 */
export function validateBackupPayload(raw: unknown): BackupValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Il file di backup non è un oggetto JSON valido.' };
  }

  if (raw.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      error: 'Formato file non riconosciuto: non è un backup HYPER.',
    };
  }

  if (!isFiniteNumber(raw.schemaVersion)) {
    return { ok: false, error: 'Versione schema del backup mancante o non valida.' };
  }

  if (raw.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versione schema backup non supportata (v${raw.schemaVersion}). Versione supportata: v${BACKUP_SCHEMA_VERSION}.`,
    };
  }

  if (!isNonEmptyString(raw.exportedAt) || Number.isNaN(Date.parse(raw.exportedAt))) {
    return { ok: false, error: 'Data di esportazione del backup non valida.' };
  }

  const appVersion =
    typeof raw.appVersion === 'string' && raw.appVersion.trim().length > 0
      ? raw.appVersion.trim()
      : '1.0.0';

  if (!isRecord(raw.data)) {
    return { ok: false, error: 'Sezione dati mancante nel file di backup.' };
  }

  const data = raw.data;

  const requiredArrays = [
    'app_settings',
    'custom_exercises',
    'workout_templates',
    'template_days',
    'template_exercises',
    'workout_sessions',
    'session_exercises',
    'session_sets',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      return {
        ok: false,
        error: `Tabella "${key}" mancante o corrotta nel backup.`,
      };
    }
  }

  const bodyMeasurementsRaw =
    data.body_measurements === undefined ? [] : data.body_measurements;
  if (!Array.isArray(bodyMeasurementsRaw)) {
    return {
      ok: false,
      error: 'Tabella "body_measurements" corrotta nel backup.',
    };
  }

  // Validate app_settings
  const appSettings: BackupAppSettingRow[] = [];
  for (const item of data.app_settings as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.key) ||
      typeof item.value_json !== 'string' ||
      !isFiniteNumber(item.updated_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "app_settings".' };
    }
    try {
      JSON.parse(item.value_json);
    } catch {
      return {
        ok: false,
        error: `JSON non valido nell'impostazione "${item.key}".`,
      };
    }
    appSettings.push({
      key: item.key,
      value_json: item.value_json,
      updated_at_ms: item.updated_at_ms,
    });
  }

  // Validate custom_exercises (retrocompatibile con backup legacy privi di training_type/is_favorite/sub_muscles_json)
  const customExercises: BackupExerciseRow[] = [];
  for (const item of data.custom_exercises as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.name) ||
      !isNonEmptyString(item.discipline) ||
      !(item.training_type === undefined || isNonEmptyString(item.training_type)) ||
      !isNonEmptyString(item.tracking_mode) ||
      !isNullableString(item.dumbbell_weight_mode) ||
      !isBinaryFlag(item.is_unilateral) ||
      !isNonEmptyString(item.primary_muscle) ||
      typeof item.secondary_muscles_json !== 'string' ||
      !(item.sub_muscles_json === undefined || typeof item.sub_muscles_json === 'string') ||
      !isNonEmptyString(item.equipment) ||
      typeof item.instructions_json !== 'string' ||
      typeof item.tips_json !== 'string' ||
      !isFiniteNumber(item.default_rest_sec) ||
      !isFiniteNumber(item.default_warmup_rest_sec) ||
      !isNullableString(item.media_poster_key) ||
      !isNullableString(item.media_video_url) ||
      !(item.is_favorite === undefined || isBinaryFlag(item.is_favorite)) ||
      !(item.pinned_notes === undefined || isNullableString(item.pinned_notes)) ||
      !isFiniteNumber(item.created_at_ms) ||
      !isFiniteNumber(item.updated_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "custom_exercises".' };
    }
    customExercises.push(
      normalizeBackupExerciseRow({
        id: item.id,
        name: item.name,
        discipline: item.discipline,
        ...(item.training_type !== undefined
          ? { training_type: item.training_type }
          : {}),
        tracking_mode: item.tracking_mode,
        dumbbell_weight_mode: item.dumbbell_weight_mode,
        is_unilateral: item.is_unilateral,
        primary_muscle: item.primary_muscle,
        secondary_muscles_json: item.secondary_muscles_json,
        ...(item.sub_muscles_json !== undefined
          ? { sub_muscles_json: item.sub_muscles_json }
          : {}),
        equipment: item.equipment,
        instructions_json: item.instructions_json,
        tips_json: item.tips_json,
        default_rest_sec: item.default_rest_sec,
        default_warmup_rest_sec: item.default_warmup_rest_sec,
        media_poster_key: item.media_poster_key,
        media_video_url: item.media_video_url,
        is_custom: 1,
        ...(item.is_favorite !== undefined
          ? { is_favorite: item.is_favorite }
          : {}),
        ...(item.pinned_notes !== undefined
          ? { pinned_notes: item.pinned_notes }
          : {}),
        created_at_ms: item.created_at_ms,
        updated_at_ms: item.updated_at_ms,
      }),
    );
  }
  const customExerciseIds = validateUniqueIds(customExercises, 'custom_exercises');
  if (typeof customExerciseIds === 'string') {
    return { ok: false, error: customExerciseIds };
  }

  // Validate optional exercise_pinned_notes (backward-compatible with backups prior to R10)
  const exercisePinnedNotesRaw =
    data.exercise_pinned_notes === undefined ? [] : data.exercise_pinned_notes;
  if (!Array.isArray(exercisePinnedNotesRaw)) {
    return {
      ok: false,
      error: 'Tabella "exercise_pinned_notes" corrotta nel backup.',
    };
  }
  const exercisePinnedNotes: BackupExercisePinnedNoteRow[] = [];
  const seenPinnedExerciseIds = new Set<string>();
  for (const item of exercisePinnedNotesRaw as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.exercise_id) ||
      !isNullableString(item.pinned_notes)
    ) {
      return {
        ok: false,
        error: 'Voce non valida in "exercise_pinned_notes".',
      };
    }
    if (seenPinnedExerciseIds.has(item.exercise_id)) {
      return {
        ok: false,
        error: `ID duplicato "${item.exercise_id}" nella tabella exercise_pinned_notes.`,
      };
    }
    seenPinnedExerciseIds.add(item.exercise_id);
    exercisePinnedNotes.push({
      exercise_id: item.exercise_id,
      pinned_notes: item.pinned_notes,
    });
  }

  // Validate workout_templates
  const workoutTemplates: BackupWorkoutTemplateRow[] = [];
  for (const item of data.workout_templates as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.name) ||
      !isNullableString(item.description) ||
      !isNonEmptyString(item.category) ||
      !isBinaryFlag(item.is_active) ||
      !isBinaryFlag(item.is_preset) ||
      !isNullableFiniteNumber(item.archived_at_ms) ||
      !isFiniteNumber(item.created_at_ms) ||
      !isFiniteNumber(item.updated_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "workout_templates".' };
    }
    workoutTemplates.push({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      is_active: item.is_active,
      is_preset: item.is_preset,
      archived_at_ms: item.archived_at_ms,
      created_at_ms: item.created_at_ms,
      updated_at_ms: item.updated_at_ms,
    });
  }
  const templateIds = validateUniqueIds(workoutTemplates, 'workout_templates');
  if (typeof templateIds === 'string') {
    return { ok: false, error: templateIds };
  }

  // Validate template_days
  const templateDays: BackupTemplateDayRow[] = [];
  for (const item of data.template_days as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.template_id) ||
      !isNonEmptyString(item.name) ||
      !isFiniteNumber(item.sort_order) ||
      !isNullableFiniteNumber(item.last_completed_at_ms) ||
      !isFiniteNumber(item.created_at_ms) ||
      !isFiniteNumber(item.updated_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "template_days".' };
    }
    if (!templateIds.has(item.template_id)) {
      return {
        ok: false,
        error: `Riferimento cartella mancante ("${item.template_id}") in "template_days".`,
      };
    }
    templateDays.push({
      id: item.id,
      template_id: item.template_id,
      name: item.name,
      sort_order: item.sort_order,
      last_completed_at_ms: item.last_completed_at_ms,
      created_at_ms: item.created_at_ms,
      updated_at_ms: item.updated_at_ms,
    });
  }
  const templateDayIds = validateUniqueIds(templateDays, 'template_days');
  if (typeof templateDayIds === 'string') {
    return { ok: false, error: templateDayIds };
  }

  // Validate template_exercises
  const templateExercises: BackupTemplateExerciseRow[] = [];
  for (const item of data.template_exercises as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.template_day_id) ||
      !isNonEmptyString(item.exercise_id) ||
      !isFiniteNumber(item.sort_order) ||
      !isNullableString(item.superset_group_id) ||
      !isFiniteNumber(item.rest_sec) ||
      !isFiniteNumber(item.warmup_rest_sec) ||
      !isFiniteNumber(item.myo_rest_sec) ||
      !isNullableString(item.weight_unit_override) ||
      !isNullableString(item.recurring_notes) ||
      !(
        item.template_notes === undefined ||
        isNullableString(item.template_notes)
      ) ||
      typeof item.target_sets_json !== 'string'
    ) {
      return { ok: false, error: 'Voce non valida in "template_exercises".' };
    }
    if (!templateDayIds.has(item.template_day_id)) {
      return {
        ok: false,
        error: `Riferimento scheda mancante ("${item.template_day_id}") in "template_exercises".`,
      };
    }
    templateExercises.push({
      id: item.id,
      template_day_id: item.template_day_id,
      exercise_id: item.exercise_id,
      sort_order: item.sort_order,
      superset_group_id: item.superset_group_id,
      rest_sec: item.rest_sec,
      warmup_rest_sec: item.warmup_rest_sec,
      myo_rest_sec: item.myo_rest_sec,
      weight_unit_override: item.weight_unit_override,
      recurring_notes: item.recurring_notes,
      ...(item.template_notes !== undefined
        ? { template_notes: item.template_notes }
        : {}),
      target_sets_json: item.target_sets_json,
    });
  }
  const templateExerciseIds = validateUniqueIds(
    templateExercises,
    'template_exercises',
  );
  if (typeof templateExerciseIds === 'string') {
    return { ok: false, error: templateExerciseIds };
  }

  // Validate workout_sessions (only completed sessions are valid in backups)
  const workoutSessions: BackupWorkoutSessionRow[] = [];
  for (const item of data.workout_sessions as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNullableString(item.template_id) ||
      !isNullableString(item.template_day_id) ||
      !isNonEmptyString(item.title) ||
      item.status !== 'completed' ||
      !isFiniteNumber(item.started_at_ms) ||
      !isNullableFiniteNumber(item.ended_at_ms) ||
      !isNullableFiniteNumber(item.manual_duration_sec) ||
      !isFiniteNumber(item.total_volume_kg) ||
      !isFiniteNumber(item.working_sets_count) ||
      !isNullableString(item.notes) ||
      !(item.photo_uri === undefined || isNullableString(item.photo_uri)) ||
      !(item.gym_name === undefined || isNullableString(item.gym_name)) ||
      !(item.visibility === undefined || isNullableString(item.visibility)) ||
      !isFiniteNumber(item.updated_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "workout_sessions".' };
    }
    workoutSessions.push({
      id: item.id,
      template_id:
        item.template_id !== null && templateIds.has(item.template_id)
          ? item.template_id
          : null,
      template_day_id:
        item.template_day_id !== null && templateDayIds.has(item.template_day_id)
          ? item.template_day_id
          : null,
      title: item.title,
      status: 'completed',
      started_at_ms: item.started_at_ms,
      ended_at_ms: item.ended_at_ms,
      manual_duration_sec: item.manual_duration_sec,
      total_volume_kg: item.total_volume_kg,
      working_sets_count: item.working_sets_count,
      notes: item.notes,
      photo_uri: normalizeSessionPhotoUri(item.photo_uri),
      gym_name: normalizeGymName(item.gym_name),
      visibility: normalizeSessionVisibility(item.visibility),
      updated_at_ms: item.updated_at_ms,
    });
  }
  const sessionIds = validateUniqueIds(workoutSessions, 'workout_sessions');
  if (typeof sessionIds === 'string') {
    return { ok: false, error: sessionIds };
  }

  // Validate session_exercises
  const sessionExercises: BackupSessionExerciseRow[] = [];
  for (const item of data.session_exercises as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.session_id) ||
      !isNonEmptyString(item.exercise_id) ||
      !isFiniteNumber(item.sort_order) ||
      !isNullableString(item.superset_group_id) ||
      !isFiniteNumber(item.rest_sec) ||
      !isFiniteNumber(item.warmup_rest_sec) ||
      !isFiniteNumber(item.myo_rest_sec) ||
      !isNullableString(item.weight_unit_override) ||
      !isNullableString(item.notes) ||
      !isBinaryFlag(item.is_skipped)
    ) {
      return { ok: false, error: 'Voce non valida in "session_exercises".' };
    }
    if (!sessionIds.has(item.session_id)) {
      return {
        ok: false,
        error: `Riferimento sessione mancante ("${item.session_id}") in "session_exercises".`,
      };
    }
    sessionExercises.push({
      id: item.id,
      session_id: item.session_id,
      exercise_id: item.exercise_id,
      sort_order: item.sort_order,
      superset_group_id: item.superset_group_id,
      rest_sec: item.rest_sec,
      warmup_rest_sec: item.warmup_rest_sec,
      myo_rest_sec: item.myo_rest_sec,
      weight_unit_override: item.weight_unit_override,
      notes: item.notes,
      is_skipped: item.is_skipped,
    });
  }
  const sessionExerciseIds = validateUniqueIds(
    sessionExercises,
    'session_exercises',
  );
  if (typeof sessionExerciseIds === 'string') {
    return { ok: false, error: sessionExerciseIds };
  }

  // Validate session_sets
  const sessionSets: BackupSessionSetRow[] = [];
  for (const item of data.session_sets as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.session_exercise_id) ||
      !isNullableString(item.parent_set_id) ||
      !isFiniteNumber(item.set_order) ||
      !isNonEmptyString(item.set_type) ||
      !isNonEmptyString(item.side) ||
      !isNullableFiniteNumber(item.weight_kg) ||
      !isNullableFiniteNumber(item.reps) ||
      !isNullableFiniteNumber(item.rir) ||
      !isNullableFiniteNumber(item.duration_sec) ||
      !isNullableFiniteNumber(item.distance_m) ||
      !isNullableFiniteNumber(item.intensity_value) ||
      !isBinaryFlag(item.is_completed) ||
      !isNullableFiniteNumber(item.completed_at_ms) ||
      !isBinaryFlag(item.is_pr_weight) ||
      !isBinaryFlag(item.is_pr_e1rm) ||
      !isBinaryFlag(item.is_pr_set_volume)
    ) {
      return { ok: false, error: 'Voce non valida in "session_sets".' };
    }
    if (!sessionExerciseIds.has(item.session_exercise_id)) {
      return {
        ok: false,
        error: `Riferimento esercizio sessione mancante ("${item.session_exercise_id}") in "session_sets".`,
      };
    }
    sessionSets.push({
      id: item.id,
      session_exercise_id: item.session_exercise_id,
      parent_set_id: item.parent_set_id,
      set_order: item.set_order,
      set_type: item.set_type,
      side: item.side,
      weight_kg: item.weight_kg,
      reps: item.reps,
      rir: item.rir,
      duration_sec: item.duration_sec,
      distance_m: item.distance_m,
      intensity_value: item.intensity_value,
      is_completed: item.is_completed,
      completed_at_ms: item.completed_at_ms,
      is_pr_weight: item.is_pr_weight,
      is_pr_e1rm: item.is_pr_e1rm,
      is_pr_set_volume: item.is_pr_set_volume,
    });
  }
  const sessionSetIds = validateUniqueIds(sessionSets, 'session_sets');
  if (typeof sessionSetIds === 'string') {
    return { ok: false, error: sessionSetIds };
  }
  for (const s of sessionSets) {
    if (s.parent_set_id !== null && !sessionSetIds.has(s.parent_set_id)) {
      return {
        ok: false,
        error: `Riferimento parent_set_id mancante ("${s.parent_set_id}") in "session_sets".`,
      };
    }
  }

  // Validate body_measurements (backward-compatible with v1/v2/v11 backups lacking newer columns)
  const bodyMeasurements: BackupBodyMeasurementRow[] = [];
  for (const item of bodyMeasurementsRaw as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isFiniteNumber(item.recorded_at_ms) ||
      !isNullableFiniteNumber(item.body_weight_kg) ||
      !isOptionalNullableFiniteNumber(item.body_fat_pct) ||
      !isOptionalNullableFiniteNumber(item.lean_mass_kg) ||
      !isOptionalNullableFiniteNumber(item.neck_cm) ||
      !isOptionalNullableFiniteNumber(item.chest_cm) ||
      !isOptionalNullableFiniteNumber(item.waist_cm) ||
      !isOptionalNullableFiniteNumber(item.shoulders_cm) ||
      !isOptionalNullableFiniteNumber(item.hips_cm) ||
      !isOptionalNullableFiniteNumber(item.glutes_cm) ||
      !isOptionalNullableFiniteNumber(item.arm_left_cm) ||
      !isOptionalNullableFiniteNumber(item.arm_right_cm) ||
      !isOptionalNullableFiniteNumber(item.thigh_left_cm) ||
      !isOptionalNullableFiniteNumber(item.thigh_right_cm) ||
      !isOptionalNullableFiniteNumber(item.arm_cm) ||
      !isOptionalNullableFiniteNumber(item.forearm_cm) ||
      !isOptionalNullableFiniteNumber(item.thigh_cm) ||
      !isOptionalNullableFiniteNumber(item.calf_cm) ||
      !(item.notes === undefined || isNullableString(item.notes)) ||
      !isOptionalNullableFiniteNumber(item.created_at_ms)
    ) {
      return { ok: false, error: 'Voce non valida in "body_measurements".' };
    }
    bodyMeasurements.push({
      id: item.id,
      recorded_at_ms: item.recorded_at_ms,
      body_weight_kg: item.body_weight_kg,
      ...(item.body_fat_pct !== undefined
        ? { body_fat_pct: item.body_fat_pct }
        : {}),
      ...(item.lean_mass_kg !== undefined
        ? { lean_mass_kg: item.lean_mass_kg }
        : {}),
      ...(item.neck_cm !== undefined ? { neck_cm: item.neck_cm } : {}),
      chest_cm: item.chest_cm ?? null,
      waist_cm: item.waist_cm ?? null,
      ...(item.shoulders_cm !== undefined
        ? { shoulders_cm: item.shoulders_cm }
        : {}),
      hips_cm: item.hips_cm ?? null,
      ...(item.glutes_cm !== undefined ? { glutes_cm: item.glutes_cm } : {}),
      arm_left_cm: item.arm_left_cm ?? null,
      arm_right_cm: item.arm_right_cm ?? null,
      thigh_left_cm: item.thigh_left_cm ?? null,
      thigh_right_cm: item.thigh_right_cm ?? null,
      ...(item.arm_cm !== undefined ? { arm_cm: item.arm_cm } : {}),
      ...(item.forearm_cm !== undefined ? { forearm_cm: item.forearm_cm } : {}),
      ...(item.thigh_cm !== undefined ? { thigh_cm: item.thigh_cm } : {}),
      ...(item.calf_cm !== undefined ? { calf_cm: item.calf_cm } : {}),
      notes: item.notes ?? null,
      ...(item.created_at_ms !== undefined
        ? { created_at_ms: item.created_at_ms }
        : {}),
    });
  }
  const measurementIds = validateUniqueIds(bodyMeasurements, 'body_measurements');
  if (typeof measurementIds === 'string') {
    return { ok: false, error: measurementIds };
  }

  // Validate optional mesocycles (100% backward-compatible with backups prior to R15A)
  const mesocyclesRaw =
    data.mesocycles === undefined ? [] : data.mesocycles;
  if (!Array.isArray(mesocyclesRaw)) {
    return {
      ok: false,
      error: 'Tabella "mesocycles" corrotta nel backup.',
    };
  }
  const mesocycles: BackupMesocycleRow[] = [];
  for (const item of mesocyclesRaw as unknown[]) {
    if (
      !isRecord(item) ||
      !isNonEmptyString(item.id) ||
      !isNonEmptyString(item.name) ||
      !isNonEmptyString(item.start_date) ||
      !isValidIsoDateString(item.start_date) ||
      !isFiniteNumber(item.planned_weeks) ||
      !Number.isInteger(item.planned_weeks) ||
      item.planned_weeks < MESOCYCLE_MIN_WEEKS ||
      item.planned_weeks > MESOCYCLE_MAX_WEEKS ||
      !(isBinaryFlag(item.include_deload) || typeof item.include_deload === 'boolean') ||
      !isFiniteNumber(item.starting_rir) ||
      !Number.isInteger(item.starting_rir) ||
      item.starting_rir < MESOCYCLE_MIN_STARTING_RIR ||
      item.starting_rir > MESOCYCLE_MAX_STARTING_RIR ||
      !isFiniteNumber(item.ending_rir) ||
      !Number.isInteger(item.ending_rir) ||
      item.ending_rir < MESOCYCLE_MIN_ENDING_RIR ||
      item.ending_rir > MESOCYCLE_MAX_ENDING_RIR ||
      item.ending_rir > item.starting_rir ||
      (item.status !== 'active' &&
        item.status !== 'completed' &&
        item.status !== 'archived') ||
      !(item.notes === undefined || isNullableString(item.notes)) ||
      !isFiniteNumber(item.created_at) ||
      !isOptionalNullableFiniteNumber(item.completed_at)
    ) {
      return { ok: false, error: 'Voce non valida in "mesocycles".' };
    }
    mesocycles.push({
      id: item.id,
      name: item.name.trim(),
      start_date: item.start_date.trim(),
      planned_weeks: item.planned_weeks,
      include_deload:
        item.include_deload === true || item.include_deload === 1 ? 1 : 0,
      starting_rir: item.starting_rir,
      ending_rir: item.ending_rir,
      status: item.status,
      notes: item.notes ?? null,
      created_at: item.created_at,
      completed_at: item.completed_at ?? null,
    });
  }
  const mesocycleIds = validateUniqueIds(mesocycles, 'mesocycles');
  if (typeof mesocycleIds === 'string') {
    return { ok: false, error: mesocycleIds };
  }

  // Enforce single-active invariant if a backup manually edited multiple active blocks
  let activeKeeperId: string | null = null;
  let activeKeeperCreatedAt = -Infinity;
  for (const meso of mesocycles) {
    if (meso.status === 'active' && meso.created_at >= activeKeeperCreatedAt) {
      activeKeeperId = meso.id;
      activeKeeperCreatedAt = meso.created_at;
    }
  }
  const normalizedMesocycles: BackupMesocycleRow[] = mesocycles.map((meso) => {
    if (meso.status === 'active' && meso.id !== activeKeeperId) {
      return {
        ...meso,
        status: 'completed',
        completed_at: meso.completed_at ?? meso.created_at,
      };
    }
    return meso;
  });

  // Validate optional user_profile / userProfile (100% backward-compatible with older backups)
  const rawUserProfile =
    data.user_profile !== undefined ? data.user_profile : data.userProfile;
  if (
    rawUserProfile !== undefined &&
    rawUserProfile !== null &&
    !isRecord(rawUserProfile)
  ) {
    return {
      ok: false,
      error: 'Sezione "user_profile" corrotta nel backup.',
    };
  }
  const normalizedUserProfile = normalizeBackupUserProfile(
    rawUserProfile,
    raw.exportedAt,
  );

  const normalizedAppSettings = normalizeBackupAppSettings(appSettings);

  const payload: HyperBackupPayload = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: raw.exportedAt,
    appVersion,
    data: {
      app_settings: normalizedAppSettings,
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
      mesocycles: normalizedMesocycles,
      ...(normalizedUserProfile !== null
        ? { user_profile: normalizedUserProfile }
        : {}),
    },
  };

  return {
    ok: true,
    payload,
    summary: {
      customExercisesCount: customExercises.length,
      routinesCount: templateDays.length,
      sessionsCount: workoutSessions.length,
      setsCount: sessionSets.length,
    },
  };
}

export interface HistoryCsvRow {
  readonly date: string;
  readonly sessionName: string;
  readonly exerciseName: string;
  readonly setType: string;
  readonly weight: number | null;
  readonly unit: string;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly rir: number | null;
  readonly notes: string | null;
}

export const HISTORY_CSV_HEADERS = [
  'Data',
  'Sessione',
  'Esercizio',
  'Tipo Serie',
  'Peso',
  'Unità',
  'Ripetizioni',
  'Durata (s)',
  'Distanza (m)',
  'RIR',
  'Note',
] as const;

/**
 * RFC 4180 CSV field escaping: wraps fields containing commas, double quotes,
 * or line breaks in double quotes and doubles internal quotes.
 */
export function escapeCsvField(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates a well-formed UTF-8 CSV document for completed workout sets.
 */
export function generateHistoryCsv(rows: readonly HistoryCsvRow[]): string {
  const lines: string[] = [
    HISTORY_CSV_HEADERS.map((header) => escapeCsvField(header)).join(','),
  ];

  for (const row of rows) {
    lines.push(
      [
        escapeCsvField(row.date),
        escapeCsvField(row.sessionName),
        escapeCsvField(row.exerciseName),
        escapeCsvField(row.setType),
        escapeCsvField(row.weight),
        escapeCsvField(row.unit),
        escapeCsvField(row.reps),
        escapeCsvField(row.durationSec),
        escapeCsvField(row.distanceM),
        escapeCsvField(row.rir),
        escapeCsvField(row.notes),
      ].join(','),
    );
  }

  return lines.join('\n');
}
