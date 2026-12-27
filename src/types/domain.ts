import type { SFSymbol } from 'sf-symbols-typescript';

import taxonomyRaw from '@/data/taxonomy.json';
import type { SessionVisibility } from '@/domain/sessionMetadata';
import type { ColorBlindMode } from '@/theme/colorBlind';
import type { ThemeMode } from '@/theme/tokens';

export type { SessionVisibility };

export type TrackingMode =
  | 'strength'
  | 'dumbbell'
  | 'bodyweight'
  | 'timed'
  | 'cardio';

export type DumbbellWeightMode = 'per_hand' | 'total_pair' | null;

export type SetType = 'N' | 'W' | 'D' | 'F' | 'M';

export type Side = 'both' | 'left' | 'right';

export type SessionStatus = 'in_progress' | 'completed' | 'discarded';

export type DisciplineKey =
  | 'free_weights'
  | 'machines_cables'
  | 'bodyweight'
  | 'core_mobility'
  | 'cardio';

export type TrainingTypeKey =
  | 'strength_hypertrophy'
  | 'cardio'
  | 'mobility_stretching'
  | 'plyometrics_power'
  | 'isometric'
  | 'olympic_weightlifting';

export type EquipmentKey =
  | 'bodyweight'
  | 'barbell'
  | 'ez_special_bar'
  | 'dumbbell'
  | 'cable'
  | 'machine'
  | 'smith_machine'
  | 'kettlebell'
  | 'resistance_band'
  | 'suspension'
  | 'cardio_machine'
  | 'other';

export type MuscleGroupSectionKey =
  | 'upper_push'
  | 'upper_pull'
  | 'lower'
  | 'core_other';

export type MuscleKey =
  | 'chest'
  | 'shoulders'
  | 'triceps'
  | 'back_lats'
  | 'back_upper'
  | 'lower_back'
  | 'biceps'
  | 'forearms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'adductors'
  | 'abductors'
  | 'abs'
  | 'neck'
  | 'full_body';

export const CANONICAL_MUSCLE_KEYS: readonly MuscleKey[] = [
  'chest',
  'shoulders',
  'triceps',
  'back_lats',
  'back_upper',
  'lower_back',
  'biceps',
  'forearms',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'adductors',
  'abductors',
  'abs',
  'neck',
  'full_body',
] as const;

export const CANONICAL_EQUIPMENT_KEYS: readonly EquipmentKey[] = [
  'bodyweight',
  'barbell',
  'ez_special_bar',
  'dumbbell',
  'cable',
  'machine',
  'smith_machine',
  'kettlebell',
  'resistance_band',
  'suspension',
  'cardio_machine',
  'other',
] as const;

export const CANONICAL_TRAINING_TYPE_KEYS: readonly TrainingTypeKey[] = [
  'strength_hypertrophy',
  'cardio',
  'mobility_stretching',
  'plyometrics_power',
  'isometric',
  'olympic_weightlifting',
] as const;

export interface TaxonomyDiscipline {
  readonly key: DisciplineKey;
  readonly label: string;
  readonly sfSymbol: SFSymbol;
}

export interface TaxonomyTrainingType {
  readonly key: TrainingTypeKey;
  readonly label: string;
  readonly description: string;
  readonly sfSymbol: SFSymbol;
}

export interface TaxonomyEquipment {
  readonly key: EquipmentKey;
  readonly label: string;
  readonly sfSymbol: SFSymbol;
}

export interface TaxonomyMuscle {
  readonly key: MuscleKey;
  readonly label: string;
  readonly group: MuscleGroupSectionKey;
}

export interface TaxonomyTrackingMode {
  readonly key: TrackingMode;
  readonly label: string;
  readonly description: string;
}

export interface TaxonomyData {
  readonly disciplines: readonly TaxonomyDiscipline[];
  readonly trainingTypes: readonly TaxonomyTrainingType[];
  readonly equipment: readonly TaxonomyEquipment[];
  readonly muscles: readonly TaxonomyMuscle[];
  readonly trackingModes: readonly TaxonomyTrackingMode[];
}

export const TAXONOMY = taxonomyRaw as unknown as TaxonomyData;

const DISCIPLINE_MAP: Record<string, TaxonomyDiscipline> = Object.fromEntries(
  TAXONOMY.disciplines.map((item) => [item.key, item]),
);

const TRAINING_TYPE_MAP: Record<string, TaxonomyTrainingType> =
  Object.fromEntries(TAXONOMY.trainingTypes.map((item) => [item.key, item]));

const EQUIPMENT_MAP: Record<string, TaxonomyEquipment> = Object.fromEntries(
  TAXONOMY.equipment.map((item) => [item.key, item]),
);

const MUSCLE_MAP: Record<string, TaxonomyMuscle> = Object.fromEntries(
  TAXONOMY.muscles.map((item) => [item.key, item]),
);

const TRACKING_MODE_MAP: Record<string, TaxonomyTrackingMode> =
  Object.fromEntries(TAXONOMY.trackingModes.map((item) => [item.key, item]));

const LEGACY_MUSCLE_MAP: Readonly<Record<string, MuscleKey>> = {
  chest: 'chest',
  petto: 'chest',
  pectorals: 'chest',
  shoulders: 'shoulders',
  spalle: 'shoulders',
  deltoids: 'shoulders',
  shoulders_front: 'shoulders',
  shoulders_side: 'shoulders',
  shoulders_rear: 'shoulders',
  triceps: 'triceps',
  tricipiti: 'triceps',
  back_lats: 'back_lats',
  lats: 'back_lats',
  dorsali: 'back_lats',
  back_upper: 'back_upper',
  upper_back: 'back_upper',
  traps: 'back_upper',
  trapezius: 'back_upper',
  rhomboids: 'back_upper',
  lower_back: 'lower_back',
  lombari: 'lower_back',
  biceps: 'biceps',
  bicipiti: 'biceps',
  forearms: 'forearms',
  avambracci: 'forearms',
  quads: 'quads',
  quadriceps: 'quads',
  quadricipiti: 'quads',
  hamstrings: 'hamstrings',
  femorali: 'hamstrings',
  glutes: 'glutes',
  glutei: 'glutes',
  calves: 'calves',
  polpacci: 'calves',
  tibialis: 'calves',
  adductors: 'adductors',
  adduttori: 'adductors',
  abductors: 'abductors',
  abduttori: 'abductors',
  abs: 'abs',
  abdominals: 'abs',
  addominali: 'abs',
  addome: 'abs',
  obliques: 'abs',
  obliqui: 'abs',
  core: 'abs',
  neck: 'neck',
  collo: 'neck',
  full_body: 'full_body',
  corpo_intero: 'full_body',
  cardio_full: 'full_body',
  cardio: 'full_body',
};

const LEGACY_SUB_MUSCLE_TAG_MAP: Readonly<Record<string, string>> = {
  shoulders_front: 'deltoide_anteriore',
  shoulders_side: 'deltoide_laterale',
  shoulders_rear: 'deltoide_posteriore',
  obliques: 'obliqui',
};

const LEGACY_EQUIPMENT_MAP: Readonly<Record<string, EquipmentKey>> = {
  bodyweight: 'bodyweight',
  corpo_libero: 'bodyweight',
  barbell: 'barbell',
  bilanciere: 'barbell',
  ez_special_bar: 'ez_special_bar',
  ez_bar: 'ez_special_bar',
  trap_bar: 'ez_special_bar',
  hex_bar: 'ez_special_bar',
  dumbbell: 'dumbbell',
  dumbbells: 'dumbbell',
  manubri: 'dumbbell',
  cable: 'cable',
  cables: 'cable',
  cavi: 'cable',
  machine: 'machine',
  machines: 'machine',
  macchine: 'machine',
  smith_machine: 'smith_machine',
  smith: 'smith_machine',
  multipower: 'smith_machine',
  kettlebell: 'kettlebell',
  resistance_band: 'resistance_band',
  band: 'resistance_band',
  bands: 'resistance_band',
  suspension: 'suspension',
  trx: 'suspension',
  rings: 'suspension',
  cardio_machine: 'cardio_machine',
  ergometer: 'cardio_machine',
  other: 'other',
  altro: 'other',
  bench: 'other',
};

const LEGACY_TRAINING_TYPE_MAP: Readonly<Record<string, TrainingTypeKey>> = {
  strength_hypertrophy: 'strength_hypertrophy',
  strength: 'strength_hypertrophy',
  hypertrophy: 'strength_hypertrophy',
  free_weights: 'strength_hypertrophy',
  machines_cables: 'strength_hypertrophy',
  bodyweight: 'strength_hypertrophy',
  dumbbell: 'strength_hypertrophy',
  cardio: 'cardio',
  mobility_stretching: 'mobility_stretching',
  mobility: 'mobility_stretching',
  stretching: 'mobility_stretching',
  plyometrics_power: 'plyometrics_power',
  plyometrics: 'plyometrics_power',
  power: 'plyometrics_power',
  isometric: 'isometric',
  timed: 'isometric',
  olympic_weightlifting: 'olympic_weightlifting',
  olympic: 'olympic_weightlifting',
  weightlifting: 'olympic_weightlifting',
};

export interface EquipmentNormalizationHints {
  readonly slug?: string | null;
  readonly name?: string | null;
}

export interface TrainingTypeNormalizationHints {
  readonly discipline?: string | null;
  readonly trackingMode?: string | null;
  readonly slug?: string | null;
  readonly name?: string | null;
}

/**
 * Normalizza qualsiasi chiave muscolare (canonica o legacy) verso uno dei 17 ID canonici.
 * Garantisce che `"cardio_full"` o slug legacy non producano mai valori fuori tassonomia.
 */
export function normalizeMuscleKey(
  raw: string | null | undefined,
  fallback: MuscleKey = 'full_body',
): MuscleKey {
  if (!raw) {
    return fallback;
  }
  const key = raw.trim().toLowerCase();
  return LEGACY_MUSCLE_MAP[key] ?? fallback;
}

/**
 * Estrae eventuali tag di sotto-capi (subMuscles) dai vecchi slug muscolari
 * prima del consolidamento sui 17 gruppi canonici.
 */
export function extractSubMusclesFromLegacy(
  rawPrimary: string | null | undefined,
  rawSecondary: readonly string[] = [],
  existingSubMuscles: readonly string[] = [],
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (tag: string) => {
    const clean = tag.trim().toLowerCase();
    if (clean.length > 0 && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  };

  for (const tag of existingSubMuscles) {
    pushUnique(tag);
  }

  const allRaw = [rawPrimary, ...rawSecondary];
  for (const raw of allRaw) {
    if (!raw) {
      continue;
    }
    const mapped = LEGACY_SUB_MUSCLE_TAG_MAP[raw.trim().toLowerCase()];
    if (mapped) {
      pushUnique(mapped);
    }
  }

  return result;
}

/**
 * Normalizza i muscoli secondari sui 17 ID canonici:
 * - esclude `"cardio_full"` / `"cardio"` (non è un muscolo)
 * - esclude il muscolo primario e rimuove duplicati
 */
export function normalizeSecondaryMuscles(
  rawSecondary: readonly string[] | null | undefined,
  primaryMuscle: MuscleKey,
): MuscleKey[] {
  if (!rawSecondary || rawSecondary.length === 0) {
    return [];
  }

  const seen = new Set<MuscleKey>([primaryMuscle]);
  const result: MuscleKey[] = [];

  for (const raw of rawSecondary) {
    if (typeof raw !== 'string') {
      continue;
    }
    const lower = raw.trim().toLowerCase();
    if (!lower || lower === 'cardio_full' || lower === 'cardio') {
      continue;
    }
    const normalized = LEGACY_MUSCLE_MAP[lower];
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

/**
 * Normalizza qualsiasi chiave attrezzatura (canonica o legacy) verso una delle 12 voci canoniche,
 * sfruttando eventuali indizi da slug/nome per EZ/Trap bar, Multipower, TRX/anelli o bande.
 */
export function normalizeEquipmentKey(
  raw: string | null | undefined,
  hints?: EquipmentNormalizationHints,
): EquipmentKey {
  const lower = (raw ?? '').trim().toLowerCase();
  const hintText = `${hints?.slug ?? ''} ${hints?.name ?? ''}`.toLowerCase();

  if (lower === 'barbell' || lower === 'bilanciere') {
    if (
      /\b(ez|trap[\s_-]?bar|hex[\s_-]?bar|quad[\s_-]?bar|safety[\s_-]?squat)\b/.test(
        hintText,
      )
    ) {
      return 'ez_special_bar';
    }
  }

  if (lower === 'machine' || lower === 'macchine') {
    if (/\b(smith|multipower)\b/.test(hintText)) {
      return 'smith_machine';
    }
  }

  if (lower === 'other' || lower === 'bodyweight' || lower === '') {
    if (/\b(trx|anelli|gymnastic[\s_-]?rings|suspension|sospensione)\b/.test(hintText)) {
      return 'suspension';
    }
    if (/\b(band|banda|bande|elastico|elastici|resistance[\s_-]?band)\b/.test(hintText)) {
      return 'resistance_band';
    }
  }

  if (lower && lower in LEGACY_EQUIPMENT_MAP) {
    return LEGACY_EQUIPMENT_MAP[lower];
  }

  return 'other';
}

/**
 * Normalizza o inferisce la categoria allenamento (`TrainingTypeKey`, 6 voci canoniche),
 * completamente disaccoppiata da `trackingMode` e senza mai restituire `"bodyweight"`.
 */
export function normalizeTrainingTypeKey(
  raw: string | null | undefined,
  hints?: TrainingTypeNormalizationHints,
): TrainingTypeKey {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower && lower in TRAINING_TYPE_MAP) {
    return lower as TrainingTypeKey;
  }

  const hintText = `${hints?.slug ?? ''} ${hints?.name ?? ''}`.toLowerCase();

  if (
    /\b(snatch|clean[\s_-]?and[\s_-]?jerk|power[\s_-]?clean|hang[\s_-]?clean|strappo|slancio)\b/.test(
      hintText,
    )
  ) {
    return 'olympic_weightlifting';
  }
  if (
    /\b(mobilit[aà]|mobility|stretch|stretching|allungamento|open[\s_-]?book|foam[\s_-]?roll)\b/.test(
      hintText,
    )
  ) {
    return 'mobility_stretching';
  }
  if (
    /\b(box[\s_-]?jump|jump[\s_-]?squat|plyo|pliometr|broad[\s_-]?jump|kettlebell[\s_-]?swing|medicine[\s_-]?ball[\s_-]?slam)\b/.test(
      hintText,
    )
  ) {
    return 'plyometrics_power';
  }
  if (
    /\b(plank|hollow[\s_-]?body|wall[\s_-]?sit|dead[\s_-]?hang|isometr)\b/.test(
      hintText,
    )
  ) {
    return 'isometric';
  }

  if (
    hints?.trackingMode === 'cardio' ||
    hints?.discipline === 'cardio' ||
    lower === 'cardio'
  ) {
    return 'cardio';
  }

  if (lower && lower in LEGACY_TRAINING_TYPE_MAP) {
    return LEGACY_TRAINING_TYPE_MAP[lower];
  }

  if (hints?.trackingMode === 'timed') {
    return 'isometric';
  }

  return 'strength_hypertrophy';
}

export function getDisciplineMeta(key: string): TaxonomyDiscipline {
  return (
    DISCIPLINE_MAP[key] ?? {
      key: 'free_weights',
      label: key,
      sfSymbol: 'dumbbell.fill',
    }
  );
}

export function getTrainingTypeMeta(key: string): TaxonomyTrainingType {
  const normalized = normalizeTrainingTypeKey(key);
  return TRAINING_TYPE_MAP[normalized];
}

export function getEquipmentMeta(key: string): TaxonomyEquipment {
  const normalized = normalizeEquipmentKey(key);
  return EQUIPMENT_MAP[normalized];
}

export function getMuscleLabel(key: string): string {
  const normalized = normalizeMuscleKey(key);
  return MUSCLE_MAP[normalized]?.label ?? MUSCLE_MAP.full_body.label;
}

export function getTrackingModeMeta(key: TrackingMode): TaxonomyTrackingMode {
  return (
    TRACKING_MODE_MAP[key] ?? {
      key: 'strength',
      label: 'Forza',
      description: '',
    }
  );
}

export interface Exercise {
  readonly id: string;
  readonly name: string;
  readonly discipline: DisciplineKey;
  readonly trainingType: TrainingTypeKey;
  readonly trackingMode: TrackingMode;
  readonly dumbbellWeightMode: DumbbellWeightMode;
  readonly isUnilateral: boolean;
  readonly primaryMuscle: MuscleKey;
  readonly secondaryMuscles: readonly MuscleKey[];
  readonly subMuscles?: readonly string[];
  readonly equipment: EquipmentKey;
  readonly instructions: readonly string[];
  readonly tips: readonly string[];
  readonly defaultRestSec: number;
  readonly defaultWarmupRestSec: number;
  readonly mediaPosterKey: string | null;
  readonly mediaVideoUrl: string | null;
  readonly isCustom: boolean;
  readonly isFavorite: boolean;
  readonly pinnedNotes?: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface ExerciseFilterParams {
  query: string;
  discipline: DisciplineKey | null;
  trainingType?: TrainingTypeKey | null;
  primaryMuscle: MuscleKey | null;
  equipment: EquipmentKey | null;
  onlyCustom: boolean;
  onlyFavorite?: boolean;
}

export const EMPTY_EXERCISE_FILTERS: ExerciseFilterParams = {
  query: '',
  discipline: null,
  trainingType: null,
  primaryMuscle: null,
  equipment: null,
  onlyCustom: false,
  onlyFavorite: false,
};

export interface CustomExerciseInput {
  name: string;
  discipline: DisciplineKey;
  trainingType?: TrainingTypeKey;
  trackingMode: TrackingMode;
  dumbbellWeightMode: DumbbellWeightMode;
  isUnilateral: boolean;
  primaryMuscle: MuscleKey;
  secondaryMuscles: readonly MuscleKey[];
  subMuscles?: readonly string[];
  equipment: EquipmentKey;
  defaultRestSec: number;
  defaultWarmupRestSec?: number;
  instructions: readonly string[];
  tips: readonly string[];
}

export type TrainingFocus =
  | 'hypertrophy'
  | 'strength'
  | 'conditioning'
  | 'general';

export const TRAINING_FOCUS_OPTIONS: readonly {
  readonly key: TrainingFocus;
  readonly label: string;
}[] = [
  { key: 'hypertrophy', label: 'Ipertrofia' },
  { key: 'strength', label: 'Forza' },
  { key: 'conditioning', label: 'Condizionamento' },
  { key: 'general', label: 'Generale' },
] as const;

export const TRAINING_FOCUS_LABELS: Readonly<Record<TrainingFocus, string>> = {
  hypertrophy: 'Ipertrofia',
  strength: 'Forza',
  conditioning: 'Condizionamento',
  general: 'Generale',
};

export function getTrainingFocusLabel(focus: TrainingFocus): string {
  return TRAINING_FOCUS_LABELS[focus] ?? 'Ipertrofia';
}

export function clampWeeklyWorkoutGoal(goal: number): number {
  if (!Number.isFinite(goal)) {
    return 4;
  }
  return Math.max(1, Math.min(7, Math.round(goal)));
}

export interface AppSettingsMap {
  theme_mode: ThemeMode;
  color_blind_mode: ColorBlindMode;
  weight_unit: 'kg' | 'lb';
  distance_unit: 'km' | 'mi';
  user_bodyweight_kg: number | null;
  weekly_workout_goal: number;
  training_focus: TrainingFocus;
  default_rest_sec: number;
  default_warmup_rest_sec: number;
  myo_rep_rest_sec: number;
  beginner_guide_enabled: boolean;
  show_rir_column: boolean;
  auto_start_rest: boolean;
  rest_countdown_warning_sec: number;
  sound_enabled: boolean;
  audio_ducking_enabled: boolean;
  notifications_enabled: boolean;
  haptics_enabled: boolean;
  keep_awake_enabled: boolean;
  prefill_mode: 'last_session' | 'previous_set' | 'empty';
  quick_weight_increment_kg: number;
  barbell_tare_kg: number;
  barbell_tare_lb: number;
  available_plates_kg: number[];
  available_plates_lb: number[];
  onboarding_completed: boolean;
  routine_folder_order: string[];
  routine_day_notes: Record<string, string>;
  last_gym_name: string | null;
  sample_feed_dismissed: boolean;
}

export type AppSettingKey = keyof AppSettingsMap;

export const DEFAULT_APP_SETTINGS: AppSettingsMap = {
  theme_mode: 'obsidian',
  color_blind_mode: 'none',
  weight_unit: 'kg',
  distance_unit: 'km',
  user_bodyweight_kg: null,
  weekly_workout_goal: 4,
  training_focus: 'hypertrophy',
  default_rest_sec: 120,
  default_warmup_rest_sec: 60,
  myo_rep_rest_sec: 15,
  beginner_guide_enabled: true,
  show_rir_column: true,
  auto_start_rest: true,
  rest_countdown_warning_sec: 3,
  sound_enabled: true,
  audio_ducking_enabled: true,
  notifications_enabled: true,
  haptics_enabled: true,
  keep_awake_enabled: true,
  prefill_mode: 'last_session',
  quick_weight_increment_kg: 2.5,
  barbell_tare_kg: 20,
  barbell_tare_lb: 45,
  available_plates_kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  available_plates_lb: [45, 35, 25, 10, 5, 2.5],
  onboarding_completed: false,
  routine_folder_order: [],
  routine_day_notes: {},
  last_gym_name: null,
  sample_feed_dismissed: false,
};

export interface SessionSet {
  readonly id: string;
  readonly sessionExerciseId: string;
  readonly parentSetId: string | null;
  readonly setOrder: number;
  readonly setType: SetType;
  readonly side: Side;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly intensityValue: number | null;
  readonly isCompleted: boolean;
  readonly completedAtMs: number | null;
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
}

export interface PreviousSetReference {
  readonly setOrder: number;
  readonly setType: SetType;
  readonly side: Side;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
  readonly intensityValue: number | null;
}

export interface SessionExerciseItem {
  readonly id: string;
  readonly sessionId: string;
  readonly exerciseId: string;
  readonly sortOrder: number;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: 'kg' | 'lb' | null;
  readonly notes: string | null;
  readonly pinnedNotes?: string | null;
  readonly templateNotes?: string | null;
  readonly templateExerciseId?: string | null;
  readonly previousSessionNotes?: readonly string[];
  readonly targetRepRange?: { readonly min: number; readonly max: number } | null;
  readonly isSkipped: boolean;
  readonly exercise: Exercise;
  readonly sets: readonly SessionSet[];
  readonly previousSets: readonly PreviousSetReference[];
}

export interface ActiveWorkoutSession {
  readonly id: string;
  readonly templateId: string | null;
  readonly templateDayId: string | null;
  readonly title: string;
  readonly status: SessionStatus;
  readonly startedAtMs: number;
  readonly endedAtMs: number | null;
  readonly manualDurationSec: number | null;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly notes: string | null;
  readonly photoUri?: string | null;
  readonly gymName?: string | null;
  readonly visibility?: SessionVisibility;
  readonly updatedAtMs: number;
  readonly exercises: readonly SessionExerciseItem[];
}

export interface SessionPrDetail {
  readonly setId: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly labels: readonly string[];
  readonly weightKg: number | null;
  readonly reps: number | null;
}

export interface SessionExerciseSummary {
  readonly exerciseName: string;
  readonly primaryMuscleLabel?: string | null;
  readonly workingSetsCount: number;
  readonly topWeightKg?: number | null;
  readonly topReps?: number | null;
}

export interface CompletedSessionSummary {
  readonly id: string;
  readonly templateId?: string | null;
  readonly templateDayId?: string | null;
  readonly title: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly exerciseCount: number;
  readonly prCount: number;
  readonly notes: string | null;
  readonly photoUri?: string | null;
  readonly gymName?: string | null;
  readonly visibility?: SessionVisibility;
  readonly prDetails?: readonly SessionPrDetail[];
  readonly exerciseSummaries?: readonly SessionExerciseSummary[];
}

export interface WeeklySummaryStats {
  readonly sessionsCount: number;
  readonly workingSetsCount: number;
  readonly totalVolumeKg: number;
  readonly prCount: number;
}

export interface CompletedSessionListItem extends CompletedSessionSummary {
  readonly routineName: string | null;
  readonly exercisePreviewNames: readonly string[];
  readonly exerciseNames?: readonly string[];
  readonly localDateKey: string;
}

export interface CompletedSessionExerciseDetail {
  readonly id: string;
  readonly sessionId: string;
  readonly exerciseId: string;
  readonly sortOrder: number;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: 'kg' | 'lb' | null;
  readonly notes: string | null;
  readonly isSkipped: boolean;
  readonly exercise: Exercise;
  readonly sets: readonly SessionSet[];
}

export interface CompletedSessionDetail {
  readonly id: string;
  readonly templateId: string | null;
  readonly templateDayId: string | null;
  readonly routineName: string | null;
  readonly title: string;
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly durationSec: number;
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
  readonly completedSetsCount: number;
  readonly exerciseCount: number;
  readonly prCount: number;
  readonly notes: string | null;
  readonly photoUri?: string | null;
  readonly gymName?: string | null;
  readonly visibility?: SessionVisibility;
  readonly prDetails: readonly SessionPrDetail[];
  readonly exercises: readonly CompletedSessionExerciseDetail[];
}

export interface RoutineFolder {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly category: string;
  readonly isActive: boolean;
  readonly isPreset: boolean;
  readonly sortOrder: number;
  readonly routineCount: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface RoutineTargetSet {
  readonly id: string;
  readonly setType: SetType;
  readonly side: Side;
  readonly parentSetId: string | null;
  readonly weightKg: number | null;
  readonly reps: number | null;
  readonly repsMax: number | null;
  readonly rir: number | null;
  readonly durationSec: number | null;
  readonly distanceM: number | null;
}

export interface RoutineExerciseItem {
  readonly id: string;
  readonly routineId: string;
  readonly exerciseId: string;
  readonly sortOrder: number;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: 'kg' | 'lb' | null;
  readonly recurringNotes: string | null;
  readonly templateNotes?: string | null;
  readonly targetSets: readonly RoutineTargetSet[];
  readonly exercise: Exercise;
}

export interface RoutineDetail {
  readonly id: string;
  readonly folderId: string | null;
  readonly folderName: string | null;
  readonly name: string;
  readonly notes: string | null;
  readonly sortOrder: number;
  readonly lastPerformedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly exercises: readonly RoutineExerciseItem[];
}

export interface RoutineSummary {
  readonly id: string;
  readonly folderId: string | null;
  readonly folderName: string | null;
  readonly name: string;
  readonly notes: string | null;
  readonly sortOrder: number;
  readonly exerciseCount: number;
  readonly totalSetsCount: number;
  readonly workingSetsCount: number;
  readonly exercisePreviewNames: readonly string[];
  readonly primaryMuscles: readonly MuscleKey[];
  readonly lastPerformedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface SaveRoutineExerciseInput {
  readonly id?: string;
  readonly exerciseId: string;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: 'kg' | 'lb' | null;
  readonly recurringNotes: string | null;
  readonly templateNotes?: string | null;
  readonly targetSets: readonly RoutineTargetSet[];
}

export interface SaveRoutineInput {
  readonly id?: string;
  readonly folderId: string | null;
  readonly name: string;
  readonly notes?: string | null;
  readonly exercises: readonly SaveRoutineExerciseInput[];
}
