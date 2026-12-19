import type { SFSymbol } from 'sf-symbols-typescript';

import taxonomyRaw from '@/data/taxonomy.json';
import type { ThemeMode } from '@/theme/tokens';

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

export type EquipmentKey =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'kettlebell'
  | 'cardio_machine'
  | 'other';

export type MuscleKey =
  | 'chest'
  | 'back_lats'
  | 'back_upper'
  | 'lower_back'
  | 'shoulders_front'
  | 'shoulders_side'
  | 'shoulders_rear'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'abductors'
  | 'calves'
  | 'abs'
  | 'obliques'
  | 'cardio_full'
  | 'full_body';

export interface TaxonomyDiscipline {
  readonly key: DisciplineKey;
  readonly label: string;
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
  readonly group: string;
}

export interface TaxonomyTrackingMode {
  readonly key: TrackingMode;
  readonly label: string;
  readonly description: string;
}

export interface TaxonomyData {
  readonly disciplines: readonly TaxonomyDiscipline[];
  readonly equipment: readonly TaxonomyEquipment[];
  readonly muscles: readonly TaxonomyMuscle[];
  readonly trackingModes: readonly TaxonomyTrackingMode[];
}

export const TAXONOMY = taxonomyRaw as unknown as TaxonomyData;

const DISCIPLINE_MAP: Record<string, TaxonomyDiscipline> = Object.fromEntries(
  TAXONOMY.disciplines.map((item) => [item.key, item]),
);

const EQUIPMENT_MAP: Record<string, TaxonomyEquipment> = Object.fromEntries(
  TAXONOMY.equipment.map((item) => [item.key, item]),
);

const MUSCLE_MAP: Record<string, TaxonomyMuscle> = Object.fromEntries(
  TAXONOMY.muscles.map((item) => [item.key, item]),
);

const TRACKING_MODE_MAP: Record<string, TaxonomyTrackingMode> =
  Object.fromEntries(TAXONOMY.trackingModes.map((item) => [item.key, item]));

export function getDisciplineMeta(key: string): TaxonomyDiscipline {
  return (
    DISCIPLINE_MAP[key] ?? {
      key: 'free_weights',
      label: key,
      sfSymbol: 'dumbbell.fill',
    }
  );
}

export function getEquipmentMeta(key: string): TaxonomyEquipment {
  return (
    EQUIPMENT_MAP[key] ?? {
      key: 'other',
      label: key,
      sfSymbol: 'circle.grid.2x2',
    }
  );
}

export function getMuscleLabel(key: string): string {
  return MUSCLE_MAP[key]?.label ?? key;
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
  readonly trackingMode: TrackingMode;
  readonly dumbbellWeightMode: DumbbellWeightMode;
  readonly isUnilateral: boolean;
  readonly primaryMuscle: MuscleKey;
  readonly secondaryMuscles: readonly MuscleKey[];
  readonly equipment: EquipmentKey;
  readonly instructions: readonly string[];
  readonly tips: readonly string[];
  readonly defaultRestSec: number;
  readonly defaultWarmupRestSec: number;
  readonly mediaPosterKey: string | null;
  readonly mediaVideoUrl: string | null;
  readonly isCustom: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface ExerciseFilterParams {
  query: string;
  discipline: DisciplineKey | null;
  primaryMuscle: MuscleKey | null;
  equipment: EquipmentKey | null;
  onlyCustom: boolean;
}

export const EMPTY_EXERCISE_FILTERS: ExerciseFilterParams = {
  query: '',
  discipline: null,
  primaryMuscle: null,
  equipment: null,
  onlyCustom: false,
};

export interface CustomExerciseInput {
  name: string;
  discipline: DisciplineKey;
  trackingMode: TrackingMode;
  dumbbellWeightMode: DumbbellWeightMode;
  isUnilateral: boolean;
  primaryMuscle: MuscleKey;
  secondaryMuscles: readonly MuscleKey[];
  equipment: EquipmentKey;
  defaultRestSec: number;
  defaultWarmupRestSec?: number;
  instructions: readonly string[];
  tips: readonly string[];
}

export interface AppSettingsMap {
  theme_mode: ThemeMode;
  weight_unit: 'kg' | 'lb';
  distance_unit: 'km' | 'mi';
  user_bodyweight_kg: number | null;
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
  available_plates_kg: number[];
  onboarding_completed: boolean;
  routine_folder_order: string[];
  routine_day_notes: Record<string, string>;
}

export type AppSettingKey = keyof AppSettingsMap;

export const DEFAULT_APP_SETTINGS: AppSettingsMap = {
  theme_mode: 'obsidian',
  weight_unit: 'kg',
  distance_unit: 'km',
  user_bodyweight_kg: null,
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
  available_plates_kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  onboarding_completed: false,
  routine_folder_order: [],
  routine_day_notes: {},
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
  readonly prDetails?: readonly SessionPrDetail[];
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
  readonly targetSets: readonly RoutineTargetSet[];
}

export interface SaveRoutineInput {
  readonly id?: string;
  readonly folderId: string | null;
  readonly name: string;
  readonly notes?: string | null;
  readonly exercises: readonly SaveRoutineExerciseInput[];
}
