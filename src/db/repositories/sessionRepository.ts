import type { SQLiteBindValue } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import { getExerciseById } from '@/db/repositories/exerciseRepository';
import { getSetting } from '@/db/repositories/settingsRepository';
import {
  createInitialClockState,
  type ActiveClockState,
  type ClockMode,
  type StopwatchStatus,
  type TimerStatus,
} from '@/domain/clock';
import {
  extractPreviousSessionNotes,
  parseRawNotesList,
  serializeNotesList,
} from '@/domain/exerciseNotes';
import type { SessionDeloadPlan } from '@/domain/mesocycleProgression';
import { estimateE1RM, type HistoricalBest } from '@/domain/prs';
import { getLocalIsoDate } from '@/domain/progressPhotos';
import { parseTargetSetsJson } from '@/domain/routines';
import {
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  resolveSessionTimestampsForIsoDate,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  normalizeReorderedExercises,
  sanitizeSetsForExerciseReplacement,
} from '@/domain/sessionReorder';
import {
  calculateDropSetWeightKg,
  matchPreviousSetsForPrefill,
  resolveInitialSessionSetPrefill,
} from '@/domain/sessionTools';
import { roundClean, type WeightUnit } from '@/domain/units';
import { normalizeExerciseNotesForStorage } from '@/domain/validation';
import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type VolumeExerciseInput,
} from '@/domain/volume';
import {
  getMuscleLabel,
  type ActiveWorkoutSession,
  type CompletedSessionSummary,
  type PreviousSetReference,
  type SessionExerciseItem,
  type SessionExerciseSummary,
  type SessionPrDetail,
  type SessionSet,
  type SessionStatus,
  type SetType,
  type Side,
  type WeeklySummaryStats,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

interface WorkoutSessionRow {
  id: string;
  template_id: string | null;
  template_day_id: string | null;
  title: string;
  status: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  manual_duration_sec: number | null;
  total_volume_kg: number;
  working_sets_count: number;
  notes: string | null;
  photo_uri: string | null;
  gym_name: string | null;
  visibility: string | null;
  updated_at_ms: number;
}

interface SessionExerciseRow {
  id: string;
  session_id: string;
  exercise_id: string;
  sort_order: number;
  superset_group_id: string | null;
  rest_sec: number;
  warmup_rest_sec: number;
  myo_rest_sec: number;
  weight_unit_override: string | null;
  notes: string | null;
  is_skipped: number;
}

interface SessionSetRow {
  id: string;
  session_exercise_id: string;
  parent_set_id: string | null;
  set_order: number;
  set_type: string;
  side: string;
  weight_kg: number | null;
  reps: number | null;
  rir: number | null;
  duration_sec: number | null;
  distance_m: number | null;
  intensity_value: number | null;
  is_completed: number;
  completed_at_ms: number | null;
  is_pr_weight: number;
  is_pr_e1rm: number;
  is_pr_set_volume: number;
}

interface ActiveClockRow {
  id: number;
  session_id: string | null;
  mode: string;
  timer_status: string;
  timer_total_sec: number;
  timer_target_end_at_ms: number | null;
  timer_paused_remaining_ms: number | null;
  stopwatch_status: string;
  stopwatch_started_at_ms: number | null;
  stopwatch_accumulated_ms: number;
  updated_at_ms: number;
}

interface MaxOrderRow {
  max_order: number | null;
}

interface BodyWeightRow {
  body_weight_kg: number | null;
}

interface CompletedSessionSummaryRow {
  id: string;
  template_id: string | null;
  template_day_id: string | null;
  title: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  manual_duration_sec: number | null;
  total_volume_kg: number;
  working_sets_count: number;
  notes: string | null;
  photo_uri: string | null;
  gym_name: string | null;
  visibility: string | null;
  exercise_count: number;
  pr_count: number;
}

interface WeeklyStatsRow {
  sessions_count: number;
  working_sets_count: number;
  total_volume_kg: number;
  pr_count: number;
}

export interface HydratedActiveSession {
  readonly session: ActiveWorkoutSession;
  readonly clock: ActiveClockState;
}

export interface SessionSetUpdatePatch {
  setType?: SetType;
  side?: Side;
  weightKg?: number | null;
  reps?: number | null;
  rir?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  intensityValue?: number | null;
  parentSetId?: string | null;
  isCompleted?: boolean;
  completedAtMs?: number | null;
  isPrWeight?: boolean;
  isPrE1rm?: boolean;
  isPrSetVolume?: boolean;
}

export interface AddSessionSetInput {
  setType?: SetType;
  side?: Side;
  parentSetId?: string | null;
  weightKg?: number | null;
  reps?: number | null;
  rir?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  intensityValue?: number | null;
}

export interface FinishSessionOptions {
  notes?: string | null;
  removeIncompleteSets?: boolean;
  userBodyWeightKg?: number | null;
  sessionDateIso?: string | null;
  gymName?: string | null;
  visibility?: SessionVisibility;
  photoUri?: string | null;
}

export interface SessionPrFlagsPatch {
  readonly isPrWeight: boolean;
  readonly isPrE1rm: boolean;
  readonly isPrSetVolume: boolean;
}

export interface SessionTotalsPatch {
  readonly totalVolumeKg: number;
  readonly workingSetsCount: number;
}

export interface UpdateSessionSetAtomicParams {
  readonly sessionId: string;
  readonly setId: string;
  readonly patch: SessionSetUpdatePatch;
  readonly extraSetUpdates?: readonly {
    readonly setId: string;
    readonly patch: SessionSetUpdatePatch;
  }[];
  readonly siblingPrUpdates?: readonly {
    readonly setId: string;
    readonly flags: SessionPrFlagsPatch;
  }[];
  readonly totals?: SessionTotalsPatch;
  readonly clock?: ActiveClockState;
}

export interface DeleteSessionSetAtomicParams {
  readonly sessionId: string;
  readonly sessionExerciseId: string;
  readonly setId: string;
  readonly siblingPrUpdates?: readonly {
    readonly setId: string;
    readonly flags: SessionPrFlagsPatch;
  }[];
  readonly totals: SessionTotalsPatch;
}

export interface RestoreSessionSetAtomicParams {
  readonly sessionId: string;
  readonly sessionExerciseId: string;
  readonly setSnapshot: SessionSet;
  readonly orderedSetIds: readonly string[];
  readonly siblingPrUpdates?: readonly {
    readonly setId: string;
    readonly flags: SessionPrFlagsPatch;
  }[];
  readonly totals: SessionTotalsPatch;
}

function mapSetRow(row: SessionSetRow): SessionSet {
  return {
    id: row.id,
    sessionExerciseId: row.session_exercise_id,
    parentSetId: row.parent_set_id,
    setOrder: row.set_order,
    setType: row.set_type as SetType,
    side: row.side as Side,
    weightKg: row.weight_kg,
    reps: row.reps,
    rir: row.rir,
    durationSec: row.duration_sec,
    distanceM: row.distance_m,
    intensityValue: row.intensity_value,
    isCompleted: row.is_completed === 1,
    completedAtMs: row.completed_at_ms,
    isPrWeight: row.is_pr_weight === 1,
    isPrE1rm: row.is_pr_e1rm === 1,
    isPrSetVolume: row.is_pr_set_volume === 1,
  };
}

function mapClockRow(row: ActiveClockRow): ActiveClockState {
  const mode: ClockMode = row.mode === 'stopwatch' ? 'stopwatch' : 'timer';
  const timerStatus: TimerStatus =
    row.timer_status === 'running' || row.timer_status === 'paused'
      ? row.timer_status
      : 'idle';
  const stopwatchStatus: StopwatchStatus =
    row.stopwatch_status === 'running' ? 'running' : 'idle';

  return {
    sessionId: row.session_id,
    mode,
    timerStatus,
    timerTotalSec: row.timer_total_sec,
    timerTargetEndAtMs: row.timer_target_end_at_ms,
    timerPausedRemainingMs: row.timer_paused_remaining_ms,
    stopwatchStatus,
    stopwatchStartedAtMs: row.stopwatch_started_at_ms,
    stopwatchAccumulatedMs: row.stopwatch_accumulated_ms,
    updatedAtMs: row.updated_at_ms,
  };
}

function normalizeUnitOverride(raw: string | null): WeightUnit | null {
  return raw === 'kg' || raw === 'lb' ? raw : null;
}

function touchSessionUpdatedAt(sessionId: string, nowMs: number): void {
  const db = getDatabase();
  db.runSync(
    'UPDATE workout_sessions SET updated_at_ms = ? WHERE id = ?;',
    [nowMs, sessionId],
  );
}

export function getLatestBodyWeightKg(): number | null {
  const settingWeight = getSetting('user_bodyweight_kg');
  if (
    settingWeight !== null &&
    Number.isFinite(settingWeight) &&
    settingWeight > 0
  ) {
    return settingWeight;
  }

  const db = getDatabase();
  const row = db.getFirstSync<BodyWeightRow>(
    `SELECT body_weight_kg
     FROM body_measurements
     WHERE body_weight_kg IS NOT NULL AND body_weight_kg > 0
     ORDER BY recorded_at_ms DESC
     LIMIT 1;`,
  );
  return row?.body_weight_kg ?? null;
}

export interface PreviousExerciseReference {
  readonly sets: PreviousSetReference[];
  readonly sessionNotes: string[];
}

export function getPreviousReferenceForExercise(
  exerciseId: string,
  excludeSessionId: string,
): PreviousExerciseReference {
  const db = getDatabase();

  const latestExerciseRow = db.getFirstSync<{
    session_exercise_id: string;
    notes: string | null;
  }>(
    `SELECT se.id AS session_exercise_id, se.notes AS notes
     FROM session_exercises se
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND se.is_skipped = 0
       AND ws.status = 'completed'
       AND ws.id != ?
       AND EXISTS (
         SELECT 1
         FROM session_sets ss
         WHERE ss.session_exercise_id = se.id
           AND ss.is_completed = 1
       )
     ORDER BY COALESCE(ws.ended_at_ms, ws.started_at_ms) DESC, se.sort_order ASC
     LIMIT 1;`,
    [exerciseId, excludeSessionId],
  );

  if (!latestExerciseRow) {
    return { sets: [], sessionNotes: [] };
  }

  const setRows = db.getAllSync<SessionSetRow>(
    `SELECT *
     FROM session_sets
     WHERE session_exercise_id = ?
       AND is_completed = 1
     ORDER BY set_order ASC;`,
    [latestExerciseRow.session_exercise_id],
  );

  return {
    sets: setRows.map((row) => ({
      setOrder: row.set_order,
      setType: row.set_type as SetType,
      side: row.side as Side,
      weightKg: row.weight_kg,
      reps: row.reps,
      rir: row.rir,
      durationSec: row.duration_sec,
      distanceM: row.distance_m,
      intensityValue: row.intensity_value,
    })),
    sessionNotes: extractPreviousSessionNotes(latestExerciseRow.notes),
  };
}

export function getPreviousSetsForExercise(
  exerciseId: string,
  excludeSessionId: string,
): PreviousSetReference[] {
  return getPreviousReferenceForExercise(exerciseId, excludeSessionId).sets;
}

export function getPreviousSessionNotesForExercise(
  exerciseId: string,
  excludeSessionId: string,
): string[] {
  return getPreviousReferenceForExercise(exerciseId, excludeSessionId)
    .sessionNotes;
}

export async function getPreviousSessionNotesForExerciseAsync(
  exerciseId: string,
  excludeSessionId: string,
): Promise<string[]> {
  const db = getDatabase();
  const latestExerciseRow = await db.getFirstAsync<{ notes: string | null }>(
    `SELECT se.notes AS notes
     FROM session_exercises se
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND se.is_skipped = 0
       AND ws.status = 'completed'
       AND ws.id != ?
       AND EXISTS (
         SELECT 1
         FROM session_sets ss
         WHERE ss.session_exercise_id = se.id
           AND ss.is_completed = 1
       )
     ORDER BY COALESCE(ws.ended_at_ms, ws.started_at_ms) DESC, se.sort_order ASC
     LIMIT 1;`,
    [exerciseId, excludeSessionId],
  );

  return extractPreviousSessionNotes(latestExerciseRow?.notes ?? null);
}

export function getHistoricalBestForExercise(
  exerciseId: string,
  excludeSessionId: string,
  exerciseMeta: VolumeExerciseInput,
  userBodyWeightKg?: number | null,
): HistoricalBest {
  const db = getDatabase();

  const rows = db.getAllSync<SessionSetRow>(
    `SELECT ss.*
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND se.is_skipped = 0
       AND ws.status = 'completed'
       AND ws.id != ?
       AND ss.is_completed = 1
       AND ss.set_type != 'W';`,
    [exerciseId, excludeSessionId],
  );

  if (rows.length === 0) {
    return {
      hasHistory: false,
      maxEffectiveLoadKg: null,
      maxE1rmKg: null,
      maxSetVolumeKg: null,
    };
  }

  let hasValidResistanceHistory = false;
  let maxEffectiveLoadKg: number | null = null;
  let maxE1rmKg: number | null = null;
  let maxSetVolumeKg: number | null = null;

  for (const row of rows) {
    const reps = row.reps !== null && Number.isFinite(row.reps) ? row.reps : 0;
    if (reps <= 0) {
      continue;
    }

    const mappedSet = mapSetRow(row);
    const effectiveLoadKg = getEffectiveLoadKg(
      mappedSet,
      exerciseMeta,
      userBodyWeightKg,
    );
    const e1rmKg = estimateE1RM(effectiveLoadKg, reps);
    const setVolumeKg = roundClean(
      calculateSetVolumeKg(mappedSet, exerciseMeta, userBodyWeightKg),
      2,
    );

    if (effectiveLoadKg > 0 || setVolumeKg > 0) {
      hasValidResistanceHistory = true;
    }

    if (
      effectiveLoadKg > 0 &&
      (maxEffectiveLoadKg === null || effectiveLoadKg > maxEffectiveLoadKg)
    ) {
      maxEffectiveLoadKg = effectiveLoadKg;
    }

    if (e1rmKg !== null && (maxE1rmKg === null || e1rmKg > maxE1rmKg)) {
      maxE1rmKg = e1rmKg;
    }

    if (
      setVolumeKg > 0 &&
      (maxSetVolumeKg === null || setVolumeKg > maxSetVolumeKg)
    ) {
      maxSetVolumeKg = setVolumeKg;
    }
  }

  return {
    hasHistory: hasValidResistanceHistory,
    maxEffectiveLoadKg,
    maxE1rmKg,
    maxSetVolumeKg,
  };
}

export function saveClockState(clock: ActiveClockState): void {
  const db = getDatabase();
  const nowMs = Number.isFinite(clock.updatedAtMs)
    ? clock.updatedAtMs
    : Date.now();

  db.runSync(
    `INSERT INTO active_clock_state (
      id,
      session_id,
      mode,
      timer_status,
      timer_total_sec,
      timer_target_end_at_ms,
      timer_paused_remaining_ms,
      stopwatch_status,
      stopwatch_started_at_ms,
      stopwatch_accumulated_ms,
      updated_at_ms
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      session_id = excluded.session_id,
      mode = excluded.mode,
      timer_status = excluded.timer_status,
      timer_total_sec = excluded.timer_total_sec,
      timer_target_end_at_ms = excluded.timer_target_end_at_ms,
      timer_paused_remaining_ms = excluded.timer_paused_remaining_ms,
      stopwatch_status = excluded.stopwatch_status,
      stopwatch_started_at_ms = excluded.stopwatch_started_at_ms,
      stopwatch_accumulated_ms = excluded.stopwatch_accumulated_ms,
      updated_at_ms = excluded.updated_at_ms;`,
    [
      clock.sessionId,
      clock.mode,
      clock.timerStatus,
      Math.max(0, Math.round(clock.timerTotalSec)),
      clock.timerTargetEndAtMs,
      clock.timerPausedRemainingMs,
      clock.stopwatchStatus,
      clock.stopwatchStartedAtMs,
      Math.max(0, Math.round(clock.stopwatchAccumulatedMs)),
      nowMs,
    ],
  );
}

export function clearClockState(): void {
  const db = getDatabase();
  db.runSync('DELETE FROM active_clock_state WHERE id = 1;');
}

function loadSessionById(sessionId: string): ActiveWorkoutSession | null {
  const db = getDatabase();
  const sessionRow = db.getFirstSync<WorkoutSessionRow>(
    'SELECT * FROM workout_sessions WHERE id = ?;',
    [sessionId],
  );

  if (!sessionRow) {
    return null;
  }

  const exerciseRows = db.getAllSync<SessionExerciseRow>(
    `SELECT *
     FROM session_exercises
     WHERE session_id = ?
     ORDER BY sort_order ASC;`,
    [sessionId],
  );

  const templateExerciseBuckets = new Map<
    string,
    {
      id: string;
      notes: string | null;
      targetRepRange: { readonly min: number; readonly max: number } | null;
    }[]
  >();
  if (sessionRow.template_day_id) {
    const templateExRows = db.getAllSync<{
      id: string;
      exercise_id: string;
      template_notes: string | null;
      recurring_notes: string | null;
      target_sets_json: string | null;
    }>(
      `SELECT id, exercise_id, template_notes, recurring_notes, target_sets_json
       FROM template_exercises
       WHERE template_day_id = ?
       ORDER BY sort_order ASC;`,
      [sessionRow.template_day_id],
    );
    for (const tRow of templateExRows) {
      const resolvedTemplateNotes =
        tRow.template_notes ?? tRow.recurring_notes ?? null;
      let targetRepRange: { readonly min: number; readonly max: number } | null =
        null;
      if (tRow.target_sets_json) {
        const parsedTargets = parseTargetSetsJson(tRow.target_sets_json, tRow.id);
        const workingTargets = parsedTargets.filter(
          (s) =>
            s.setType !== 'W' &&
            s.setType !== 'D' &&
            s.parentSetId === null &&
            s.reps !== null &&
            Number.isFinite(s.reps) &&
            s.reps > 0,
        );
        if (workingTargets.length > 0) {
          const minReps = Math.min(
            ...workingTargets.map((s) => Math.round(s.reps!)),
          );
          const maxReps = Math.max(
            ...workingTargets.map((s) =>
              Math.round(
                s.repsMax !== null && Number.isFinite(s.repsMax) && s.repsMax >= s.reps!
                  ? s.repsMax
                  : s.reps!,
              ),
            ),
          );
          if (minReps > 0 && maxReps >= minReps) {
            targetRepRange = { min: minReps, max: maxReps };
          }
        }
      }
      const bucket = templateExerciseBuckets.get(tRow.exercise_id);
      if (bucket) {
        bucket.push({ id: tRow.id, notes: resolvedTemplateNotes, targetRepRange });
      } else {
        templateExerciseBuckets.set(tRow.exercise_id, [
          { id: tRow.id, notes: resolvedTemplateNotes, targetRepRange },
        ]);
      }
    }
  }
  const templateConsumeIndex = new Map<string, number>();

  const exercises: SessionExerciseItem[] = [];

  for (const exRow of exerciseRows) {
    const exerciseMeta = getExerciseById(exRow.exercise_id);
    if (!exerciseMeta) {
      continue;
    }

    const setRows = db.getAllSync<SessionSetRow>(
      `SELECT *
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [exRow.id],
    );

    const previousReference = getPreviousReferenceForExercise(
      exRow.exercise_id,
      sessionId,
    );

    const templateBucket = templateExerciseBuckets.get(exRow.exercise_id);
    const consumedIdx = templateConsumeIndex.get(exRow.exercise_id) ?? 0;
    const matchedTemplateEx =
      templateBucket && consumedIdx < templateBucket.length
        ? templateBucket[consumedIdx]
        : null;
    if (matchedTemplateEx) {
      templateConsumeIndex.set(exRow.exercise_id, consumedIdx + 1);
    }

    exercises.push({
      id: exRow.id,
      sessionId: exRow.session_id,
      exerciseId: exRow.exercise_id,
      sortOrder: exRow.sort_order,
      supersetGroupId: exRow.superset_group_id,
      restSec: exRow.rest_sec,
      warmupRestSec: exRow.warmup_rest_sec,
      myoRestSec: exRow.myo_rest_sec,
      weightUnitOverride: normalizeUnitOverride(exRow.weight_unit_override),
      notes: exRow.notes,
      pinnedNotes: exerciseMeta.pinnedNotes ?? null,
      templateNotes: matchedTemplateEx?.notes ?? null,
      templateExerciseId: matchedTemplateEx?.id ?? null,
      previousSessionNotes: previousReference.sessionNotes,
      targetRepRange: matchedTemplateEx?.targetRepRange ?? null,
      isSkipped: exRow.is_skipped === 1,
      exercise: exerciseMeta,
      sets: setRows.map(mapSetRow),
      previousSets: previousReference.sets,
    });
  }

  return {
    id: sessionRow.id,
    templateId: sessionRow.template_id,
    templateDayId: sessionRow.template_day_id,
    title: sessionRow.title,
    status: sessionRow.status as SessionStatus,
    startedAtMs: sessionRow.started_at_ms,
    endedAtMs: sessionRow.ended_at_ms,
    manualDurationSec: sessionRow.manual_duration_sec,
    totalVolumeKg: sessionRow.total_volume_kg,
    workingSetsCount: sessionRow.working_sets_count,
    notes: sessionRow.notes,
    photoUri: normalizeSessionPhotoUri(sessionRow.photo_uri),
    gymName: normalizeGymName(sessionRow.gym_name),
    visibility: normalizeSessionVisibility(sessionRow.visibility),
    updatedAtMs: sessionRow.updated_at_ms,
    exercises,
  };
}

export function getActiveSession(): HydratedActiveSession | null {
  const db = getDatabase();
  const activeRow = db.getFirstSync<{ id: string }>(
    `SELECT id
     FROM workout_sessions
     WHERE status = 'in_progress'
     ORDER BY started_at_ms DESC
     LIMIT 1;`,
  );

  if (!activeRow) {
    return null;
  }

  const session = loadSessionById(activeRow.id);
  if (!session) {
    return null;
  }

  const clockRow = db.getFirstSync<ActiveClockRow>(
    'SELECT * FROM active_clock_state WHERE id = 1;',
  );

  const clock =
    clockRow && clockRow.session_id === session.id
      ? mapClockRow(clockRow)
      : createInitialClockState({
          sessionId: session.id,
          defaultTimerSec: 90,
          nowMs: Date.now(),
        });

  return { session, clock };
}

export function startEmptySession(name?: string): HydratedActiveSession {
  const existing = getActiveSession();
  if (existing) {
    return existing;
  }

  const db = getDatabase();
  const sessionId = generateUuidV4();
  const nowMs = Date.now();
  const trimmedTitle = name?.trim() || 'Allenamento Libero';
  const defaultRestSec = getSetting('default_rest_sec');
  const initialClock = createInitialClockState({
    sessionId,
    defaultTimerSec: defaultRestSec > 0 ? defaultRestSec : 120,
    nowMs,
  });

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO workout_sessions (
        id,
        template_id,
        template_day_id,
        title,
        status,
        started_at_ms,
        ended_at_ms,
        manual_duration_sec,
        total_volume_kg,
        working_sets_count,
        notes,
        updated_at_ms
      ) VALUES (?, NULL, NULL, ?, 'in_progress', ?, NULL, NULL, 0, 0, NULL, ?);`,
      [sessionId, trimmedTitle, nowMs, nowMs],
    );

    saveClockState(initialClock);
  });

  const hydrated = getActiveSession();
  if (!hydrated) {
    throw new Error("Impossibile avviare la nuova sessione d'allenamento.");
  }
  return hydrated;
}

export interface StartSessionFromRoutineOptions {
  readonly discardExisting?: boolean;
}

export function startSessionFromRoutine(
  routineId: string,
  options?: StartSessionFromRoutineOptions,
): HydratedActiveSession {
  const db = getDatabase();
  const nowMs = Date.now();
  const sessionId = generateUuidV4();

  db.withTransactionSync(() => {
    const existingActive = db.getFirstSync<{ id: string }>(
      `SELECT id
       FROM workout_sessions
       WHERE status = 'in_progress'
       ORDER BY started_at_ms DESC
       LIMIT 1;`,
    );

    if (existingActive) {
      if (!options?.discardExisting) {
        throw new Error('ACTIVE_SESSION_CONFLICT');
      }

      db.runSync(
        `UPDATE workout_sessions
         SET status = 'discarded',
             ended_at_ms = ?,
             updated_at_ms = ?
         WHERE status = 'in_progress';`,
        [nowMs, nowMs],
      );
      db.runSync('DELETE FROM active_clock_state WHERE id = 1;');
    }

    const dayRow = db.getFirstSync<{
      id: string;
      template_id: string;
      name: string;
    }>(
      `SELECT td.id, td.template_id, td.name
       FROM template_days td
       INNER JOIN workout_templates wt ON wt.id = td.template_id
       WHERE td.id = ?
         AND wt.archived_at_ms IS NULL;`,
      [routineId],
    );

    if (!dayRow) {
      throw new Error('Seduta non trovata.');
    }

    const templateExerciseRows = db.getAllSync<{
      id: string;
      exercise_id: string;
      sort_order: number;
      superset_group_id: string | null;
      rest_sec: number;
      warmup_rest_sec: number;
      myo_rest_sec: number;
      weight_unit_override: string | null;
      recurring_notes: string | null;
      target_sets_json: string;
    }>(
      `SELECT *
       FROM template_exercises
       WHERE template_day_id = ?
       ORDER BY sort_order ASC;`,
      [dayRow.id],
    );

    db.runSync(
      `INSERT INTO workout_sessions (
        id,
        template_id,
        template_day_id,
        title,
        status,
        started_at_ms,
        ended_at_ms,
        manual_duration_sec,
        total_volume_kg,
        working_sets_count,
        notes,
        updated_at_ms
      ) VALUES (?, ?, ?, ?, 'in_progress', ?, NULL, NULL, 0, 0, NULL, ?);`,
      [
        sessionId,
        dayRow.template_id,
        dayRow.id,
        dayRow.name.trim() || 'Allenamento',
        nowMs,
        nowMs,
      ],
    );

    const supersetMap = new Map<string, string>();
    let nextSortOrder = 0;
    let firstExerciseRestSec = 90;

    for (const exRow of templateExerciseRows) {
      const exerciseMeta = getExerciseById(exRow.exercise_id);
      if (!exerciseMeta) {
        continue;
      }

      if (nextSortOrder === 0 && exRow.rest_sec > 0) {
        firstExerciseRestSec = exRow.rest_sec;
      }

      let mappedSupersetId: string | null = null;
      if (exRow.superset_group_id) {
        const existingGroup = supersetMap.get(exRow.superset_group_id);
        if (existingGroup) {
          mappedSupersetId = existingGroup;
        } else {
          const freshGroup = generateUuidV4();
          supersetMap.set(exRow.superset_group_id, freshGroup);
          mappedSupersetId = freshGroup;
        }
      }

      const sessionExerciseId = generateUuidV4();
      db.runSync(
        `INSERT INTO session_exercises (
          id,
          session_id,
          exercise_id,
          sort_order,
          superset_group_id,
          rest_sec,
          warmup_rest_sec,
          myo_rest_sec,
          weight_unit_override,
          notes,
          is_skipped
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0);`,
        [
          sessionExerciseId,
          sessionId,
          exerciseMeta.id,
          nextSortOrder,
          mappedSupersetId,
          Math.max(0, Math.round(exRow.rest_sec)),
          Math.max(0, Math.round(exRow.warmup_rest_sec)),
          Math.max(0, Math.round(exRow.myo_rest_sec)),
          normalizeUnitOverride(exRow.weight_unit_override),
          null,
        ],
      );

      const previousSets = getPreviousReferenceForExercise(
        exerciseMeta.id,
        sessionId,
      ).sets;
      const plannedSets = parseTargetSetsJson(exRow.target_sets_json, exRow.id);
      if (plannedSets.length === 0) {
        const initialSide: Side = exerciseMeta.isUnilateral ? 'left' : 'both';
        const firstPrev = previousSets.find((p) => p.setType !== 'W') ?? previousSets[0];
        const prefill = resolveInitialSessionSetPrefill({
          trackingMode: exerciseMeta.trackingMode,
          previousWeightKg: firstPrev?.weightKg,
          previousReps: firstPrev?.reps,
        });
        db.runSync(
          `INSERT INTO session_sets (
            id,
            session_exercise_id,
            parent_set_id,
            set_order,
            set_type,
            side,
            weight_kg,
            reps,
            rir,
            duration_sec,
            distance_m,
            intensity_value,
            is_completed,
            completed_at_ms,
            is_pr_weight,
            is_pr_e1rm,
            is_pr_set_volume
          ) VALUES (?, ?, NULL, 0, 'N', ?, ?, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
          [generateUuidV4(), sessionExerciseId, initialSide, prefill.weightKg],
        );
      } else {
        const matchedPrevious = matchPreviousSetsForPrefill(
          plannedSets,
          previousSets,
        );
        const setIdMap = new Map<string, string>();
        plannedSets.forEach((planned, setOrder) => {
          const newSetId = generateUuidV4();
          setIdMap.set(planned.id, newSetId);
          const mappedParentId = planned.parentSetId
            ? (setIdMap.get(planned.parentSetId) ?? null)
            : null;
          const prevMatch = matchedPrevious[setOrder];
          const prefill = resolveInitialSessionSetPrefill({
            trackingMode: exerciseMeta.trackingMode,
            previousWeightKg: prevMatch?.weightKg,
            plannedWeightKg: planned.weightKg,
            previousReps: prevMatch?.reps,
            plannedReps: planned.reps,
          });

          db.runSync(
            `INSERT INTO session_sets (
              id,
              session_exercise_id,
              parent_set_id,
              set_order,
              set_type,
              side,
              weight_kg,
              reps,
              rir,
              duration_sec,
              distance_m,
              intensity_value,
              is_completed,
              completed_at_ms,
              is_pr_weight,
              is_pr_e1rm,
              is_pr_set_volume
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, 0, NULL, 0, 0, 0);`,
            [
              newSetId,
              sessionExerciseId,
              mappedParentId,
              setOrder,
              planned.setType,
              planned.side,
              prefill.weightKg,
              planned.rir,
              planned.durationSec,
              planned.distanceM,
            ],
          );
        });
      }

      nextSortOrder += 1;
    }

    const initialClock = createInitialClockState({
      sessionId,
      defaultTimerSec: firstExerciseRestSec,
      nowMs,
    });
    saveClockState(initialClock);
  });

  const hydrated = getActiveSession();
  if (!hydrated) {
    throw new Error('Impossibile avviare la sessione dalla seduta.');
  }
  return hydrated;
}

export function startSessionFromPastSession(
  pastSessionId: string,
  options?: StartSessionFromRoutineOptions,
): HydratedActiveSession {
  const db = getDatabase();
  const nowMs = Date.now();
  const sessionId = generateUuidV4();

  db.withTransactionSync(() => {
    const existingActive = db.getFirstSync<{ id: string }>(
      `SELECT id
       FROM workout_sessions
       WHERE status = 'in_progress'
       ORDER BY started_at_ms DESC
       LIMIT 1;`,
    );

    if (existingActive) {
      if (!options?.discardExisting) {
        throw new Error('ACTIVE_SESSION_CONFLICT');
      }

      db.runSync(
        `UPDATE workout_sessions
         SET status = 'discarded',
             ended_at_ms = ?,
             updated_at_ms = ?
         WHERE status = 'in_progress';`,
        [nowMs, nowMs],
      );
      db.runSync('DELETE FROM active_clock_state WHERE id = 1;');
    }

    const pastSession = db.getFirstSync<{
      id: string;
      template_id: string | null;
      template_day_id: string | null;
      title: string;
    }>(
      `SELECT id, template_id, template_day_id, title
       FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [pastSessionId],
    );

    if (!pastSession) {
      throw new Error('Sessione passata non trovata.');
    }

    const pastExercises = db.getAllSync<SessionExerciseRow>(
      `SELECT *
       FROM session_exercises
       WHERE session_id = ?
         AND is_skipped = 0
       ORDER BY sort_order ASC;`,
      [pastSession.id],
    );

    db.runSync(
      `INSERT INTO workout_sessions (
        id,
        template_id,
        template_day_id,
        title,
        status,
        started_at_ms,
        ended_at_ms,
        manual_duration_sec,
        total_volume_kg,
        working_sets_count,
        notes,
        updated_at_ms
      ) VALUES (?, ?, ?, ?, 'in_progress', ?, NULL, NULL, 0, 0, NULL, ?);`,
      [
        sessionId,
        pastSession.template_id,
        pastSession.template_day_id,
        pastSession.title.trim() || 'Allenamento',
        nowMs,
        nowMs,
      ],
    );

    // Count superset group memberships among valid non-skipped exercises
    const supersetCounts = new Map<string, number>();
    const validPastExercises: {
      row: SessionExerciseRow;
      exercise: NonNullable<ReturnType<typeof getExerciseById>>;
    }[] = [];

    for (const exRow of pastExercises) {
      const exerciseMeta = getExerciseById(exRow.exercise_id);
      if (!exerciseMeta) {
        continue;
      }
      validPastExercises.push({ row: exRow, exercise: exerciseMeta });
      if (exRow.superset_group_id) {
        supersetCounts.set(
          exRow.superset_group_id,
          (supersetCounts.get(exRow.superset_group_id) ?? 0) + 1,
        );
      }
    }

    const supersetMap = new Map<string, string>();
    let nextSortOrder = 0;
    let firstExerciseRestSec = 90;

    for (const { row: exRow, exercise: exerciseMeta } of validPastExercises) {
      if (nextSortOrder === 0 && exRow.rest_sec > 0) {
        firstExerciseRestSec = exRow.rest_sec;
      }

      let mappedSupersetId: string | null = null;
      if (
        exRow.superset_group_id &&
        (supersetCounts.get(exRow.superset_group_id) ?? 0) >= 2
      ) {
        const existingGroup = supersetMap.get(exRow.superset_group_id);
        if (existingGroup) {
          mappedSupersetId = existingGroup;
        } else {
          const freshGroup = generateUuidV4();
          supersetMap.set(exRow.superset_group_id, freshGroup);
          mappedSupersetId = freshGroup;
        }
      }

      const newSessionExerciseId = generateUuidV4();
      db.runSync(
        `INSERT INTO session_exercises (
          id,
          session_id,
          exercise_id,
          sort_order,
          superset_group_id,
          rest_sec,
          warmup_rest_sec,
          myo_rest_sec,
          weight_unit_override,
          notes,
          is_skipped
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0);`,
        [
          newSessionExerciseId,
          sessionId,
          exerciseMeta.id,
          nextSortOrder,
          mappedSupersetId,
          Math.max(0, Math.round(exRow.rest_sec)),
          Math.max(0, Math.round(exRow.warmup_rest_sec)),
          Math.max(0, Math.round(exRow.myo_rest_sec)),
          normalizeUnitOverride(exRow.weight_unit_override),
          null,
        ],
      );

      const pastSets = db.getAllSync<SessionSetRow>(
        `SELECT *
         FROM session_sets
         WHERE session_exercise_id = ?
         ORDER BY set_order ASC;`,
        [exRow.id],
      );

      const completedPastSets = pastSets.filter((s) => s.is_completed === 1);
      const sourceSets =
        completedPastSets.length > 0 ? completedPastSets : pastSets;

      if (sourceSets.length === 0) {
        const initialSide: Side = exerciseMeta.isUnilateral ? 'left' : 'both';
        db.runSync(
          `INSERT INTO session_sets (
            id,
            session_exercise_id,
            parent_set_id,
            set_order,
            set_type,
            side,
            weight_kg,
            reps,
            rir,
            duration_sec,
            distance_m,
            intensity_value,
            is_completed,
            completed_at_ms,
            is_pr_weight,
            is_pr_e1rm,
            is_pr_set_volume
          ) VALUES (?, ?, NULL, 0, 'N', ?, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
          [generateUuidV4(), newSessionExerciseId, initialSide],
        );
      } else {
        const setIdMap = new Map<string, string>();
        sourceSets.forEach((pastSet, setOrder) => {
          const newSetId = generateUuidV4();
          setIdMap.set(pastSet.id, newSetId);
          const mappedParentId = pastSet.parent_set_id
            ? (setIdMap.get(pastSet.parent_set_id) ?? null)
            : null;
          const prefill = resolveInitialSessionSetPrefill({
            trackingMode: exerciseMeta.trackingMode,
            previousWeightKg: pastSet.weight_kg,
            previousReps: pastSet.reps,
          });

          db.runSync(
            `INSERT INTO session_sets (
              id,
              session_exercise_id,
              parent_set_id,
              set_order,
              set_type,
              side,
              weight_kg,
              reps,
              rir,
              duration_sec,
              distance_m,
              intensity_value,
              is_completed,
              completed_at_ms,
              is_pr_weight,
              is_pr_e1rm,
              is_pr_set_volume
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
            [
              newSetId,
              newSessionExerciseId,
              mappedParentId,
              setOrder,
              pastSet.set_type,
              pastSet.side,
              prefill.weightKg,
            ],
          );
        });
      }

      nextSortOrder += 1;
    }

    const initialClock = createInitialClockState({
      sessionId,
      defaultTimerSec: firstExerciseRestSec,
      nowMs,
    });
    saveClockState(initialClock);
  });

  const hydrated = getActiveSession();
  if (!hydrated) {
    throw new Error('Impossibile ripetere la sessione selezionata.');
  }
  return hydrated;
}

export function addExercisesToSession(
  sessionId: string,
  exerciseIds: readonly string[],
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const orderRow = db.getFirstSync<MaxOrderRow>(
      'SELECT MAX(sort_order) AS max_order FROM session_exercises WHERE session_id = ?;',
      [sessionId],
    );
    let nextOrder = (orderRow?.max_order ?? -1) + 1;

    for (const exerciseId of exerciseIds) {
      const exerciseMeta = getExerciseById(exerciseId);
      if (!exerciseMeta) {
        continue;
      }

      const sessionExerciseId = generateUuidV4();
      db.runSync(
        `INSERT INTO session_exercises (
          id,
          session_id,
          exercise_id,
          sort_order,
          superset_group_id,
          rest_sec,
          warmup_rest_sec,
          myo_rest_sec,
          weight_unit_override,
          notes,
          is_skipped
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, 15, NULL, NULL, 0);`,
        [
          sessionExerciseId,
          sessionId,
          exerciseMeta.id,
          nextOrder,
          exerciseMeta.defaultRestSec,
          exerciseMeta.defaultWarmupRestSec,
        ],
      );

      const previousSets = getPreviousReferenceForExercise(
        exerciseMeta.id,
        sessionId,
      ).sets;
      const firstPrev =
        previousSets.find((p) => p.setType !== 'W') ?? previousSets[0];
      const prefill = resolveInitialSessionSetPrefill({
        trackingMode: exerciseMeta.trackingMode,
        previousWeightKg: firstPrev?.weightKg,
        previousReps: firstPrev?.reps,
      });

      const initialSide: Side = exerciseMeta.isUnilateral ? 'left' : 'both';
      const initialSetId = generateUuidV4();
      db.runSync(
        `INSERT INTO session_sets (
          id,
          session_exercise_id,
          parent_set_id,
          set_order,
          set_type,
          side,
          weight_kg,
          reps,
          rir,
          duration_sec,
          distance_m,
          intensity_value,
          is_completed,
          completed_at_ms,
          is_pr_weight,
          is_pr_e1rm,
          is_pr_set_volume
        ) VALUES (?, ?, NULL, 0, 'N', ?, ?, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
        [initialSetId, sessionExerciseId, initialSide, prefill.weightKg],
      );

      nextOrder += 1;
    }

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function removeSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const targetRow = db.getFirstSync<{ superset_group_id: string | null }>(
      'SELECT superset_group_id FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );

    db.runSync(
      'DELETE FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );

    if (targetRow?.superset_group_id) {
      const peers = db.getAllSync<{ id: string }>(
        `SELECT id
         FROM session_exercises
         WHERE session_id = ? AND superset_group_id = ?;`,
        [sessionId, targetRow.superset_group_id],
      );
      if (peers.length <= 1) {
        db.runSync(
          'UPDATE session_exercises SET superset_group_id = NULL WHERE session_id = ? AND superset_group_id = ?;',
          [sessionId, targetRow.superset_group_id],
        );
      }
    }

    const remaining = db.getAllSync<{ id: string }>(
      `SELECT id
       FROM session_exercises
       WHERE session_id = ?
       ORDER BY sort_order ASC;`,
      [sessionId],
    );

    remaining.forEach((row, index) => {
      db.runSync(
        'UPDATE session_exercises SET sort_order = ? WHERE id = ?;',
        [index, row.id],
      );
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function reorderSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  direction: 'up' | 'down',
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const ordered = db.getAllSync<{ id: string; sort_order: number }>(
      `SELECT id, sort_order
       FROM session_exercises
       WHERE session_id = ?
       ORDER BY sort_order ASC;`,
      [sessionId],
    );

    const currentIndex = ordered.findIndex(
      (item) => item.id === sessionExerciseId,
    );
    if (currentIndex < 0) {
      return;
    }

    const targetIndex =
      direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= ordered.length) {
      return;
    }

    const nextOrdered = [...ordered];
    const [moved] = nextOrdered.splice(currentIndex, 1);
    nextOrdered.splice(targetIndex, 0, moved);

    nextOrdered.forEach((item, idx) => {
      db.runSync(
        'UPDATE session_exercises SET sort_order = ? WHERE id = ?;',
        [idx, item.id],
      );
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export interface ReorderSessionExercisesResult {
  readonly session: ActiveWorkoutSession;
  readonly detachedSupersetGroupIds: readonly string[];
}

export function reorderSessionExercises(
  sessionId: string,
  orderedExerciseIds: readonly string[],
): ReorderSessionExercisesResult {
  const db = getDatabase();
  const nowMs = Date.now();
  let detachedSupersetGroupIds: readonly string[] = [];

  db.withTransactionSync(() => {
    const existing = db.getAllSync<{
      id: string;
      superset_group_id: string | null;
    }>(
      `SELECT id, superset_group_id
       FROM session_exercises
       WHERE session_id = ?
       ORDER BY sort_order ASC;`,
      [sessionId],
    );

    if (existing.length === 0) {
      return;
    }

    const normalized = normalizeReorderedExercises(
      existing.map((row) => ({
        id: row.id,
        supersetGroupId: row.superset_group_id,
      })),
      orderedExerciseIds,
    );

    detachedSupersetGroupIds = normalized.detachedSupersetGroupIds;

    for (const entry of normalized.entries) {
      db.runSync(
        `UPDATE session_exercises
         SET sort_order = ?, superset_group_id = ?
         WHERE id = ? AND session_id = ?;`,
        [entry.sortOrder, entry.supersetGroupId, entry.id, sessionId],
      );
    }

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return {
    session: updated,
    detachedSupersetGroupIds,
  };
}

export function replaceSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  newExerciseId: string,
  userBodyWeightKg: number | null,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const existingExRow = db.getFirstSync<SessionExerciseRow>(
      'SELECT * FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );
    if (!existingExRow) {
      return;
    }

    if (existingExRow.exercise_id === newExerciseId) {
      return;
    }

    const oldExercise = getExerciseById(existingExRow.exercise_id);
    const newExercise = getExerciseById(newExerciseId);
    if (!oldExercise || !newExercise) {
      throw new Error('Esercizio non trovato nel catalogo.');
    }

    const setRows = db.getAllSync<SessionSetRow>(
      `SELECT *
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [sessionExerciseId],
    );

    const mappedSets = setRows.map(mapSetRow);
    const sanitizedSets = sanitizeSetsForExerciseReplacement({
      sets: mappedSets,
      fromMode: oldExercise.trackingMode,
      toMode: newExercise.trackingMode,
      toIsUnilateral: newExercise.isUnilateral,
      userBodyWeightKg,
    });

    // Preserve sort_order, rest_sec, superset_group_id, notes, weight_unit_override, is_skipped
    db.runSync(
      `UPDATE session_exercises
       SET exercise_id = ?
       WHERE id = ? AND session_id = ?;`,
      [newExerciseId, sessionExerciseId, sessionId],
    );

    for (const s of sanitizedSets) {
      db.runSync(
        `UPDATE session_sets
         SET parent_set_id = ?,
             set_type = ?,
             side = ?,
             weight_kg = ?,
             reps = ?,
             rir = ?,
             duration_sec = ?,
             distance_m = ?,
             intensity_value = ?,
             is_completed = ?,
             completed_at_ms = ?,
             is_pr_weight = ?,
             is_pr_e1rm = ?,
             is_pr_set_volume = ?
         WHERE id = ? AND session_exercise_id = ?;`,
        [
          s.parentSetId,
          s.setType,
          s.side,
          s.weightKg,
          s.reps,
          s.rir,
          s.durationSec,
          s.distanceM,
          s.intensityValue,
          s.isCompleted ? 1 : 0,
          s.completedAtMs,
          s.isPrWeight ? 1 : 0,
          s.isPrE1rm ? 1 : 0,
          s.isPrSetVolume ? 1 : 0,
          s.id,
          sessionExerciseId,
        ],
      );
    }

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function setSessionExerciseSkipped(
  sessionId: string,
  sessionExerciseId: string,
  isSkipped: boolean,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE session_exercises SET is_skipped = ? WHERE id = ? AND session_id = ?;',
      [isSkipped ? 1 : 0, sessionExerciseId, sessionId],
    );
    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export function updateSessionExerciseNotes(
  sessionId: string,
  sessionExerciseId: string,
  notes: string | readonly string[] | null,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const normalized = normalizeExerciseNotesForStorage(notes);

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE session_exercises SET notes = ? WHERE id = ? AND session_id = ?;',
      [normalized, sessionExerciseId, sessionId],
    );
    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export interface SaveExerciseNotesByScopeParams {
  readonly sessionId: string;
  readonly sessionExerciseId: string;
  readonly exerciseId: string;
  readonly templateExerciseId: string | null;
  readonly pinnedNotes: string | null;
  readonly templateNotes: string | null;
  readonly sessionNotes: string | null;
  readonly persistTemplateNotes: boolean;
}

/**
 * Atomically persists all 3 note scopes (global pinned, routine template, and session)
 * in a single SQLite transaction so scope switches never duplicate or lose notes.
 */
export function saveExerciseNotesByScopeAtomic(
  params: SaveExerciseNotesByScopeParams,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const safePinned = serializeNotesList(parseRawNotesList(params.pinnedNotes));
  const safeTemplate = serializeNotesList(
    parseRawNotesList(params.templateNotes),
  );
  const safeSession = serializeNotesList(
    parseRawNotesList(params.sessionNotes),
  );

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE exercises SET pinned_notes = ?, updated_at_ms = ? WHERE id = ?;',
      [safePinned, nowMs, params.exerciseId],
    );

    if (params.persistTemplateNotes && params.templateExerciseId) {
      db.runSync(
        `UPDATE template_exercises
         SET template_notes = ?,
             recurring_notes = ?
         WHERE id = ?;`,
        [safeTemplate, safeTemplate, params.templateExerciseId],
      );
    }

    db.runSync(
      'UPDATE session_exercises SET notes = ? WHERE id = ? AND session_id = ?;',
      [safeSession, params.sessionExerciseId, params.sessionId],
    );

    touchSessionUpdatedAt(params.sessionId, nowMs);
  });
}

export function updateSessionExerciseWeightUnit(
  sessionId: string,
  sessionExerciseId: string,
  unitOverride: WeightUnit | null,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE session_exercises SET weight_unit_override = ? WHERE id = ? AND session_id = ?;',
      [unitOverride, sessionExerciseId, sessionId],
    );
    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export function updateSessionExerciseRestSec(
  sessionId: string,
  sessionExerciseId: string,
  restSec: number,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const safeRestSec = Math.max(0, Math.round(restSec));

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE session_exercises SET rest_sec = ? WHERE id = ? AND session_id = ?;',
      [safeRestSec, sessionExerciseId, sessionId],
    );
    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export function linkSuperset(
  sessionId: string,
  exerciseAId: string,
  exerciseBId: string,
): ActiveWorkoutSession {
  if (exerciseAId === exerciseBId) {
    const existing = loadSessionById(sessionId);
    if (!existing) {
      throw new Error('Sessione attiva non trovata.');
    }
    return existing;
  }

  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const ordered = db.getAllSync<{
      id: string;
      sort_order: number;
      superset_group_id: string | null;
    }>(
      `SELECT id, sort_order, superset_group_id
       FROM session_exercises
       WHERE session_id = ?
       ORDER BY sort_order ASC;`,
      [sessionId],
    );

    const exA = ordered.find((row) => row.id === exerciseAId);
    const exB = ordered.find((row) => row.id === exerciseBId);
    if (!exA || !exB) {
      return;
    }

    const oldGroupB = exB.superset_group_id;
    const targetGroupId =
      exA.superset_group_id ?? exB.superset_group_id ?? generateUuidV4();

    // Assign group ID to A and B (and if B belonged to a different group, detach B cleanly first)
    db.runSync(
      'UPDATE session_exercises SET superset_group_id = ? WHERE id IN (?, ?) AND session_id = ?;',
      [targetGroupId, exerciseAId, exerciseBId, sessionId],
    );

    if (oldGroupB && oldGroupB !== targetGroupId) {
      const remainingInOldB = db.getAllSync<{ id: string }>(
        `SELECT id
         FROM session_exercises
         WHERE session_id = ? AND superset_group_id = ?;`,
        [sessionId, oldGroupB],
      );
      if (remainingInOldB.length <= 1) {
        db.runSync(
          'UPDATE session_exercises SET superset_group_id = NULL WHERE session_id = ? AND superset_group_id = ?;',
          [sessionId, oldGroupB],
        );
      }
    }

    // Position B immediately adjacent to A's group (or directly after A)
    const withoutB = ordered.filter((row) => row.id !== exerciseBId);
    let insertAfterIdx = withoutB.findIndex((row) => row.id === exerciseAId);
    if (insertAfterIdx < 0) {
      return;
    }

    // If A already has group peers adjacent after it, place B at the end of A's group
    for (let i = insertAfterIdx + 1; i < withoutB.length; i += 1) {
      if (withoutB[i].superset_group_id === targetGroupId) {
        insertAfterIdx = i;
      } else {
        break;
      }
    }

    const reordered = [...withoutB];
    reordered.splice(insertAfterIdx + 1, 0, {
      ...exB,
      superset_group_id: targetGroupId,
    });

    reordered.forEach((row, index) => {
      db.runSync(
        'UPDATE session_exercises SET sort_order = ? WHERE id = ?;',
        [index, row.id],
      );
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function unlinkSuperset(
  sessionId: string,
  sessionExerciseId: string,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const targetRow = db.getFirstSync<{ superset_group_id: string | null }>(
      'SELECT superset_group_id FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );

    if (!targetRow?.superset_group_id) {
      return;
    }

    const oldGroupId = targetRow.superset_group_id;
    db.runSync(
      'UPDATE session_exercises SET superset_group_id = NULL WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );

    const remainingPeers = db.getAllSync<{ id: string }>(
      `SELECT id
       FROM session_exercises
       WHERE session_id = ? AND superset_group_id = ?;`,
      [sessionId, oldGroupId],
    );

    if (remainingPeers.length <= 1) {
      db.runSync(
        'UPDATE session_exercises SET superset_group_id = NULL WHERE session_id = ? AND superset_group_id = ?;',
        [sessionId, oldGroupId],
      );
    }

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function addDropSetChild(
  sessionId: string,
  sessionExerciseId: string,
  parentSetId: string,
  weightUnit: WeightUnit = 'kg',
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();
  const newSetId = generateUuidV4();

  db.withTransactionSync(() => {
    const sets = db.getAllSync<SessionSetRow>(
      `SELECT *
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [sessionExerciseId],
    );

    const targetIndex = sets.findIndex((row) => row.id === parentSetId);
    if (targetIndex < 0) {
      return;
    }

    const targetRow = sets[targetIndex];
    const clusterRootId = targetRow.parent_set_id ?? targetRow.id;

    let lastClusterIndex = targetIndex;
    for (let i = 0; i < sets.length; i += 1) {
      if (sets[i].id === clusterRootId || sets[i].parent_set_id === clusterRootId) {
        lastClusterIndex = Math.max(lastClusterIndex, i);
      }
    }

    const sourceRow = sets[lastClusterIndex] ?? targetRow;
    const suggestedWeightKg = calculateDropSetWeightKg(
      sourceRow.weight_kg,
      weightUnit,
    );

    db.runSync(
      `INSERT INTO session_sets (
        id,
        session_exercise_id,
        parent_set_id,
        set_order,
        set_type,
        side,
        weight_kg,
        reps,
        rir,
        duration_sec,
        distance_m,
        intensity_value,
        is_completed,
        completed_at_ms,
        is_pr_weight,
        is_pr_e1rm,
        is_pr_set_volume
      ) VALUES (?, ?, ?, ?, 'D', ?, ?, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
      [
        newSetId,
        sessionExerciseId,
        clusterRootId,
        sets.length,
        targetRow.side,
        suggestedWeightKg,
      ],
    );

    const nextIds = sets.map((row) => row.id);
    nextIds.splice(lastClusterIndex + 1, 0, newSetId);

    nextIds.forEach((id, idx) => {
      db.runSync('UPDATE session_sets SET set_order = ? WHERE id = ?;', [
        idx,
        id,
      ]);
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function addMyoRepSet(
  sessionId: string,
  sessionExerciseId: string,
  parentSetId: string,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();
  const newSetId = generateUuidV4();

  db.withTransactionSync(() => {
    const sets = db.getAllSync<SessionSetRow>(
      `SELECT *
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [sessionExerciseId],
    );

    const targetIndex = sets.findIndex((row) => row.id === parentSetId);
    if (targetIndex < 0) {
      return;
    }

    const targetRow = sets[targetIndex];
    const clusterRootId = targetRow.parent_set_id ?? targetRow.id;

    let lastClusterIndex = targetIndex;
    for (let i = 0; i < sets.length; i += 1) {
      if (sets[i].id === clusterRootId || sets[i].parent_set_id === clusterRootId) {
        lastClusterIndex = Math.max(lastClusterIndex, i);
      }
    }

    const sourceRow = sets[lastClusterIndex] ?? targetRow;

    db.runSync(
      `INSERT INTO session_sets (
        id,
        session_exercise_id,
        parent_set_id,
        set_order,
        set_type,
        side,
        weight_kg,
        reps,
        rir,
        duration_sec,
        distance_m,
        intensity_value,
        is_completed,
        completed_at_ms,
        is_pr_weight,
        is_pr_e1rm,
        is_pr_set_volume
      ) VALUES (?, ?, ?, ?, 'M', ?, ?, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
      [
        newSetId,
        sessionExerciseId,
        clusterRootId,
        sets.length,
        targetRow.side,
        sourceRow.weight_kg,
      ],
    );

    const nextIds = sets.map((row) => row.id);
    nextIds.splice(lastClusterIndex + 1, 0, newSetId);

    nextIds.forEach((id, idx) => {
      db.runSync('UPDATE session_sets SET set_order = ? WHERE id = ?;', [
        idx,
        id,
      ]);
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export interface WarmupSetInsertInput {
  readonly weightKg?: number | null;
  readonly reps?: number | null;
  readonly durationSec?: number | null;
  readonly distanceM?: number | null;
  readonly intensityValue?: number | null;
}

export function insertWarmupSets(
  sessionId: string,
  sessionExerciseId: string,
  warmupSets: readonly WarmupSetInsertInput[],
  replaceUncompletedWarmups: boolean,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const exRow = db.getFirstSync<{ exercise_id: string }>(
      'SELECT exercise_id FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );
    if (!exRow) {
      return;
    }

    const exerciseMeta = getExerciseById(exRow.exercise_id);
    const defaultSide: Side = exerciseMeta?.isUnilateral ? 'left' : 'both';
    const mode = exerciseMeta?.trackingMode ?? 'strength';

    if (replaceUncompletedWarmups) {
      db.runSync(
        `DELETE FROM session_sets
         WHERE session_exercise_id = ?
           AND set_type = 'W'
           AND is_completed = 0;`,
        [sessionExerciseId],
      );
    }

    const remaining = db.getAllSync<{
      id: string;
      set_type: string;
      is_completed: number;
    }>(
      `SELECT id, set_type, is_completed
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [sessionExerciseId],
    );

    const insertedIds: string[] = [];
    for (let i = 0; i < warmupSets.length; i += 1) {
      const preset = warmupSets[i];
      const newId = generateUuidV4();
      insertedIds.push(newId);

      const safeWeightKg =
        mode === 'cardio'
          ? null
          : preset.weightKg !== undefined &&
              preset.weightKg !== null &&
              Number.isFinite(preset.weightKg)
            ? mode === 'bodyweight' || mode === 'timed'
              ? preset.weightKg === 0
                ? null
                : roundClean(preset.weightKg, 2)
              : roundClean(preset.weightKg, 2)
            : null;

      const safeReps =
        mode === 'timed' || mode === 'cardio'
          ? null
          : preset.reps !== undefined &&
              preset.reps !== null &&
              Number.isFinite(preset.reps) &&
              preset.reps > 0
            ? Math.max(1, Math.round(preset.reps))
            : null;

      const safeDurationSec =
        mode === 'timed' || mode === 'cardio'
          ? preset.durationSec !== undefined &&
            preset.durationSec !== null &&
            Number.isFinite(preset.durationSec) &&
            preset.durationSec > 0
            ? Math.max(1, Math.round(preset.durationSec))
            : null
          : null;

      const safeDistanceM =
        mode === 'cardio' &&
        preset.distanceM !== undefined &&
        preset.distanceM !== null &&
        Number.isFinite(preset.distanceM) &&
        preset.distanceM > 0
          ? roundClean(preset.distanceM, 1)
          : null;

      const safeIntensityValue =
        mode === 'cardio' &&
        preset.intensityValue !== undefined &&
        preset.intensityValue !== null &&
        Number.isFinite(preset.intensityValue) &&
        preset.intensityValue >= 0
          ? roundClean(preset.intensityValue, 2)
          : null;

      db.runSync(
        `INSERT INTO session_sets (
          id,
          session_exercise_id,
          parent_set_id,
          set_order,
          set_type,
          side,
          weight_kg,
          reps,
          rir,
          duration_sec,
          distance_m,
          intensity_value,
          is_completed,
          completed_at_ms,
          is_pr_weight,
          is_pr_e1rm,
          is_pr_set_volume
        ) VALUES (?, ?, NULL, ?, 'W', ?, ?, ?, NULL, ?, ?, ?, 0, NULL, 0, 0, 0);`,
        [
          newId,
          sessionExerciseId,
          remaining.length + i,
          defaultSide,
          safeWeightKg,
          safeReps,
          safeDurationSec,
          safeDistanceM,
          safeIntensityValue,
        ],
      );
    }

    // Keep any already-completed leading 'W' sets first, then insert new 'W' sets ahead of working sets
    let insertIndex = 0;
    while (
      insertIndex < remaining.length &&
      remaining[insertIndex].set_type === 'W' &&
      remaining[insertIndex].is_completed === 1
    ) {
      insertIndex += 1;
    }

    const finalOrderIds = remaining.map((row) => row.id);
    finalOrderIds.splice(insertIndex, 0, ...insertedIds);

    finalOrderIds.forEach((id, idx) => {
      db.runSync('UPDATE session_sets SET set_order = ? WHERE id = ?;', [
        idx,
        id,
      ]);
    });

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata.');
  }
  return updated;
}

export function updateCompletedSessionNotes(
  sessionId: string,
  notes: string | null,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const normalized = notes && notes.trim().length > 0 ? notes.trim() : null;

  db.runSync(
    'UPDATE workout_sessions SET notes = ?, updated_at_ms = ? WHERE id = ?;',
    [normalized, nowMs, sessionId],
  );
}

export function addSessionSet(
  sessionId: string,
  sessionExerciseId: string,
  input?: AddSessionSetInput,
): SessionSet {
  const db = getDatabase();
  const nowMs = Date.now();
  const setId = generateUuidV4();
  let createdOrder = 0;

  db.withTransactionSync(() => {
    const orderRow = db.getFirstSync<MaxOrderRow>(
      'SELECT MAX(set_order) AS max_order FROM session_sets WHERE session_exercise_id = ?;',
      [sessionExerciseId],
    );
    createdOrder = (orderRow?.max_order ?? -1) + 1;

    db.runSync(
      `INSERT INTO session_sets (
        id,
        session_exercise_id,
        parent_set_id,
        set_order,
        set_type,
        side,
        weight_kg,
        reps,
        rir,
        duration_sec,
        distance_m,
        intensity_value,
        is_completed,
        completed_at_ms,
        is_pr_weight,
        is_pr_e1rm,
        is_pr_set_volume
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, 0, 0);`,
      [
        setId,
        sessionExerciseId,
        input?.parentSetId ?? null,
        createdOrder,
        input?.setType ?? 'N',
        input?.side ?? 'both',
        input?.weightKg ?? null,
        input?.reps ?? null,
        input?.rir ?? null,
        input?.durationSec ?? null,
        input?.distanceM ?? null,
        input?.intensityValue ?? null,
      ],
    );

    touchSessionUpdatedAt(sessionId, nowMs);
  });

  const row = db.getFirstSync<SessionSetRow>(
    'SELECT * FROM session_sets WHERE id = ?;',
    [setId],
  );
  if (!row) {
    throw new Error('Errore nel salvataggio della nuova serie.');
  }
  return mapSetRow(row);
}

function runUpdateSessionSetQuery(
  setId: string,
  patch: SessionSetUpdatePatch,
): boolean {
  const db = getDatabase();
  const setClauses: string[] = [];
  const params: SQLiteBindValue[] = [];

  if (patch.setType !== undefined) {
    setClauses.push('set_type = ?');
    params.push(patch.setType);
  }
  if (patch.side !== undefined) {
    setClauses.push('side = ?');
    params.push(patch.side);
  }
  if (patch.weightKg !== undefined) {
    setClauses.push('weight_kg = ?');
    params.push(patch.weightKg);
  }
  if (patch.reps !== undefined) {
    setClauses.push('reps = ?');
    params.push(patch.reps);
  }
  if (patch.rir !== undefined) {
    setClauses.push('rir = ?');
    params.push(patch.rir);
  }
  if (patch.durationSec !== undefined) {
    setClauses.push('duration_sec = ?');
    params.push(patch.durationSec);
  }
  if (patch.distanceM !== undefined) {
    setClauses.push('distance_m = ?');
    params.push(patch.distanceM);
  }
  if (patch.intensityValue !== undefined) {
    setClauses.push('intensity_value = ?');
    params.push(patch.intensityValue);
  }
  if (patch.parentSetId !== undefined) {
    setClauses.push('parent_set_id = ?');
    params.push(patch.parentSetId);
  }
  if (patch.isCompleted !== undefined) {
    setClauses.push('is_completed = ?');
    params.push(patch.isCompleted ? 1 : 0);
  }
  if (patch.completedAtMs !== undefined) {
    setClauses.push('completed_at_ms = ?');
    params.push(patch.completedAtMs);
  }
  if (patch.isPrWeight !== undefined) {
    setClauses.push('is_pr_weight = ?');
    params.push(patch.isPrWeight ? 1 : 0);
  }
  if (patch.isPrE1rm !== undefined) {
    setClauses.push('is_pr_e1rm = ?');
    params.push(patch.isPrE1rm ? 1 : 0);
  }
  if (patch.isPrSetVolume !== undefined) {
    setClauses.push('is_pr_set_volume = ?');
    params.push(patch.isPrSetVolume ? 1 : 0);
  }

  if (setClauses.length === 0) {
    return false;
  }

  params.push(setId);
  db.runSync(
    `UPDATE session_sets SET ${setClauses.join(', ')} WHERE id = ?;`,
    params,
  );
  return true;
}

function runDeleteSessionSetQueries(
  sessionExerciseId: string,
  setId: string,
): void {
  const db = getDatabase();
  db.runSync(
    'DELETE FROM session_sets WHERE id = ? AND session_exercise_id = ?;',
    [setId, sessionExerciseId],
  );

  const remaining = db.getAllSync<{ id: string }>(
    `SELECT id
     FROM session_sets
     WHERE session_exercise_id = ?
     ORDER BY set_order ASC;`,
    [sessionExerciseId],
  );

  remaining.forEach((row, index) => {
    db.runSync('UPDATE session_sets SET set_order = ? WHERE id = ?;', [
      index,
      row.id,
    ]);
  });
}

function runUpdateSessionTotalsQuery(
  sessionId: string,
  totalVolumeKg: number,
  workingSetsCount: number,
  nowMs: number,
): void {
  const db = getDatabase();
  db.runSync(
    `UPDATE workout_sessions
     SET total_volume_kg = ?,
         working_sets_count = ?,
         updated_at_ms = ?
     WHERE id = ?;`,
    [
      roundClean(Math.max(0, totalVolumeKg), 2),
      roundClean(Math.max(0, workingSetsCount), 1),
      nowMs,
      sessionId,
    ],
  );
}

export function updateSessionSet(
  sessionId: string,
  setId: string,
  patch: SessionSetUpdatePatch,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    if (runUpdateSessionSetQuery(setId, patch)) {
      touchSessionUpdatedAt(sessionId, nowMs);
    }
  });
}

export function updateSessionSetAtomic(
  params: UpdateSessionSetAtomicParams,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    runUpdateSessionSetQuery(params.setId, params.patch);

    if (params.extraSetUpdates) {
      for (const extra of params.extraSetUpdates) {
        if (extra.setId === params.setId) {
          continue;
        }
        runUpdateSessionSetQuery(extra.setId, extra.patch);
      }
    }

    if (params.siblingPrUpdates) {
      for (const sibling of params.siblingPrUpdates) {
        if (sibling.setId === params.setId) {
          continue;
        }
        runUpdateSessionSetQuery(sibling.setId, sibling.flags);
      }
    }

    if (params.totals) {
      runUpdateSessionTotalsQuery(
        params.sessionId,
        params.totals.totalVolumeKg,
        params.totals.workingSetsCount,
        nowMs,
      );
    } else {
      touchSessionUpdatedAt(params.sessionId, nowMs);
    }

    if (params.clock) {
      saveClockState(params.clock);
    }
  });
}

export function deleteSessionSet(
  sessionId: string,
  sessionExerciseId: string,
  setId: string,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    runDeleteSessionSetQueries(sessionExerciseId, setId);
    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export function deleteSessionSetAtomic(
  params: DeleteSessionSetAtomicParams,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    runDeleteSessionSetQueries(params.sessionExerciseId, params.setId);

    if (params.siblingPrUpdates) {
      for (const sibling of params.siblingPrUpdates) {
        runUpdateSessionSetQuery(sibling.setId, sibling.flags);
      }
    }

    runUpdateSessionTotalsQuery(
      params.sessionId,
      params.totals.totalVolumeKg,
      params.totals.workingSetsCount,
      nowMs,
    );
  });
}

export function restoreSessionSetAtomic(
  params: RestoreSessionSetAtomicParams,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const s = params.setSnapshot;

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO session_sets (
        id,
        session_exercise_id,
        parent_set_id,
        set_order,
        set_type,
        side,
        weight_kg,
        reps,
        rir,
        duration_sec,
        distance_m,
        intensity_value,
        is_completed,
        completed_at_ms,
        is_pr_weight,
        is_pr_e1rm,
        is_pr_set_volume
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        s.id,
        params.sessionExerciseId,
        s.parentSetId,
        s.setOrder,
        s.setType,
        s.side,
        s.weightKg,
        s.reps,
        s.rir,
        s.durationSec,
        s.distanceM,
        s.intensityValue,
        s.isCompleted ? 1 : 0,
        s.completedAtMs,
        s.isPrWeight ? 1 : 0,
        s.isPrE1rm ? 1 : 0,
        s.isPrSetVolume ? 1 : 0,
      ],
    );

    params.orderedSetIds.forEach((id, index) => {
      db.runSync(
        'UPDATE session_sets SET set_order = ? WHERE id = ? AND session_exercise_id = ?;',
        [index, id, params.sessionExerciseId],
      );
    });

    if (params.siblingPrUpdates) {
      for (const sibling of params.siblingPrUpdates) {
        if (sibling.setId === s.id) {
          continue;
        }
        runUpdateSessionSetQuery(sibling.setId, sibling.flags);
      }
    }

    runUpdateSessionTotalsQuery(
      params.sessionId,
      params.totals.totalVolumeKg,
      params.totals.workingSetsCount,
      nowMs,
    );
  });
}

export function updateSessionTotals(
  sessionId: string,
  totalVolumeKg: number,
  workingSetsCount: number,
): void {
  runUpdateSessionTotalsQuery(
    sessionId,
    totalVolumeKg,
    workingSetsCount,
    Date.now(),
  );
}

export function finishSession(
  sessionId: string,
  notesOrOptions?: string | null | FinishSessionOptions,
): CompletedSessionSummary {
  const db = getDatabase();
  const options: FinishSessionOptions =
    typeof notesOrOptions === 'string' ||
    notesOrOptions === null ||
    notesOrOptions === undefined
      ? { notes: notesOrOptions ?? null }
      : notesOrOptions;

  const nowMs = Date.now();
  const userBodyWeightKg =
    options.userBodyWeightKg !== undefined
      ? options.userBodyWeightKg
      : getLatestBodyWeightKg();

  let summary: CompletedSessionSummary | null = null;

  db.withTransactionSync(() => {
    if (options.removeIncompleteSets) {
      db.runSync(
        `DELETE FROM session_sets
         WHERE is_completed = 0
           AND session_exercise_id IN (
             SELECT id FROM session_exercises WHERE session_id = ?
           );`,
        [sessionId],
      );
    }

    const loaded = loadSessionById(sessionId);
    if (!loaded) {
      throw new Error('Sessione da concludere non trovata.');
    }

    const metrics = calculateSessionMetrics(
      loaded.exercises
        .filter((item) => !item.isSkipped)
        .map((item) => ({
          exercise: {
            trackingMode: item.exercise.trackingMode,
            dumbbellWeightMode: item.exercise.dumbbellWeightMode,
            primaryMuscle: item.exercise.primaryMuscle,
          },
          sets: item.sets.map((s) => ({
            setType: s.setType,
            weightKg: s.weightKg,
            reps: s.reps,
            isCompleted: s.isCompleted,
            parentSetId: s.parentSetId,
            side: s.side,
          })),
        })),
      userBodyWeightKg,
    );

    const normalizedNotes =
      options.notes !== undefined
        ? options.notes && options.notes.trim().length > 0
          ? options.notes.trim()
          : null
        : loaded.notes;

    const normalizedGymName =
      options.gymName !== undefined
        ? normalizeGymName(options.gymName)
        : normalizeGymName(loaded.gymName);

    const normalizedVisibility =
      options.visibility !== undefined
        ? normalizeSessionVisibility(options.visibility)
        : normalizeSessionVisibility(loaded.visibility);

    const normalizedPhotoUri =
      options.photoUri !== undefined
        ? normalizeSessionPhotoUri(options.photoUri)
        : normalizeSessionPhotoUri(loaded.photoUri);

    const resolvedTimestamps =
      typeof options.sessionDateIso === 'string' &&
      options.sessionDateIso.trim().length > 0
        ? resolveSessionTimestampsForIsoDate({
            selectedIsoDate: options.sessionDateIso,
            originalStartedAtMs: loaded.startedAtMs,
            originalEndedAtMs: nowMs,
            manualDurationSec: loaded.manualDurationSec,
            todayIso: getLocalIsoDate(nowMs),
          })
        : {
            startedAtMs: loaded.startedAtMs,
            endedAtMs: nowMs,
            durationSec:
              loaded.manualDurationSec !== null
                ? Math.max(0, loaded.manualDurationSec)
                : Math.max(0, Math.round((nowMs - loaded.startedAtMs) / 1000)),
          };

    const startedAtMs = resolvedTimestamps.startedAtMs;
    const endedAtMs = resolvedTimestamps.endedAtMs;
    const durationSec = resolvedTimestamps.durationSec;

    let prCount = 0;
    let exerciseCount = 0;
    const prDetails: SessionPrDetail[] = [];
    const exerciseSummaries: SessionExerciseSummary[] = [];

    for (const ex of loaded.exercises) {
      if (ex.isSkipped) {
        continue;
      }
      const completedInEx = ex.sets.filter((s) => s.isCompleted);
      if (completedInEx.length > 0) {
        exerciseCount += 1;
        const workingInEx = completedInEx.filter((s) => s.setType !== 'W');
        let bestWeightKg: number | null = null;
        let bestReps: number | null = null;
        for (const s of workingInEx) {
          const w = s.weightKg ?? null;
          const r = s.reps ?? null;
          if (w !== null && Number.isFinite(w) && w > 0) {
            if (
              bestWeightKg === null ||
              w > bestWeightKg ||
              (w === bestWeightKg && (r ?? 0) > (bestReps ?? 0))
            ) {
              bestWeightKg = w;
              bestReps = r;
            }
          } else if (
            bestWeightKg === null &&
            r !== null &&
            Number.isFinite(r) &&
            r > 0 &&
            (bestReps === null || r > bestReps)
          ) {
            bestReps = r;
          }
        }
        exerciseSummaries.push({
          exerciseName: ex.exercise.name,
          primaryMuscleLabel: getMuscleLabel(ex.exercise.primaryMuscle),
          workingSetsCount: workingInEx.length,
          topWeightKg: bestWeightKg,
          topReps: bestReps,
        });
      }
      for (const s of completedInEx) {
        if (s.isPrWeight || s.isPrE1rm || s.isPrSetVolume) {
          prCount += 1;
          const labels: string[] = [];
          if (s.isPrWeight) {
            labels.push('Peso Max');
          }
          if (s.isPrE1rm) {
            labels.push('1RM Stimato');
          }
          if (s.isPrSetVolume) {
            labels.push('Volume Serie');
          }
          prDetails.push({
            setId: s.id,
            exerciseId: ex.exerciseId,
            exerciseName: ex.exercise.name,
            labels,
            weightKg: s.weightKg,
            reps: s.reps,
          });
        }
      }
    }

    db.runSync(
      `UPDATE workout_sessions
       SET status = 'completed',
           started_at_ms = ?,
           ended_at_ms = ?,
           total_volume_kg = ?,
           working_sets_count = ?,
           notes = ?,
           photo_uri = ?,
           gym_name = ?,
           visibility = ?,
           updated_at_ms = ?
       WHERE id = ?;`,
      [
        startedAtMs,
        endedAtMs,
        metrics.totalVolumeKg,
        metrics.workingSetsCount,
        normalizedNotes,
        normalizedPhotoUri,
        normalizedGymName,
        normalizedVisibility,
        nowMs,
        sessionId,
      ],
    );

    if (loaded.templateDayId) {
      const latestRow = db.getFirstSync<{ latest_ms: number | null }>(
        `SELECT MAX(COALESCE(ended_at_ms, started_at_ms)) AS latest_ms
         FROM workout_sessions
         WHERE template_day_id = ?
           AND status = 'completed';`,
        [loaded.templateDayId],
      );
      db.runSync(
        `UPDATE template_days
         SET last_completed_at_ms = ?,
             updated_at_ms = ?
         WHERE id = ?;`,
        [latestRow?.latest_ms ?? endedAtMs, nowMs, loaded.templateDayId],
      );
    }

    db.runSync('DELETE FROM active_clock_state WHERE id = 1;');

    summary = {
      id: loaded.id,
      templateId: loaded.templateId,
      templateDayId: loaded.templateDayId,
      title: loaded.title,
      startedAtMs,
      endedAtMs,
      durationSec,
      totalVolumeKg: metrics.totalVolumeKg,
      workingSetsCount: metrics.workingSetsCount,
      exerciseCount,
      prCount,
      notes: normalizedNotes,
      photoUri: normalizedPhotoUri,
      gymName: normalizedGymName,
      visibility: normalizedVisibility,
      prDetails,
      exerciseSummaries,
    };
  });

  if (!summary) {
    throw new Error('Errore durante la chiusura della sessione.');
  }
  return summary;
}

export function discardSession(sessionId: string): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE workout_sessions
       SET status = 'discarded',
           ended_at_ms = ?,
           updated_at_ms = ?
       WHERE id = ?;`,
      [nowMs, nowMs, sessionId],
    );
    db.runSync('DELETE FROM active_clock_state WHERE id = 1;');
  });
}

export function getRecentCompletedSessions(
  limit = 5,
): CompletedSessionSummary[] {
  const db = getDatabase();
  const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));

  const rows = db.getAllSync<CompletedSessionSummaryRow>(
    `SELECT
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
       ws.photo_uri,
       ws.gym_name,
       ws.visibility,
       (
         SELECT COUNT(DISTINCT se.id)
         FROM session_exercises se
         INNER JOIN session_sets ss ON ss.session_exercise_id = se.id
         WHERE se.session_id = ws.id
           AND se.is_skipped = 0
           AND ss.is_completed = 1
       ) AS exercise_count,
       (
         SELECT COUNT(*)
         FROM session_sets ss
         INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
         WHERE se.session_id = ws.id
           AND se.is_skipped = 0
           AND ss.is_completed = 1
           AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1)
       ) AS pr_count
     FROM workout_sessions ws
     WHERE ws.status = 'completed'
     ORDER BY COALESCE(ws.ended_at_ms, ws.started_at_ms) DESC
     LIMIT ?;`,
    [safeLimit],
  );

  return rows.map((row) => {
    const endedAtMs = row.ended_at_ms ?? row.started_at_ms;
    const durationSec =
      row.manual_duration_sec !== null
        ? Math.max(0, row.manual_duration_sec)
        : Math.max(0, Math.round((endedAtMs - row.started_at_ms) / 1000));

    return {
      id: row.id,
      templateId: row.template_id,
      templateDayId: row.template_day_id,
      title: row.title,
      startedAtMs: row.started_at_ms,
      endedAtMs,
      durationSec,
      totalVolumeKg: row.total_volume_kg,
      workingSetsCount: row.working_sets_count,
      exerciseCount: row.exercise_count ?? 0,
      prCount: row.pr_count ?? 0,
      notes: row.notes,
      photoUri: normalizeSessionPhotoUri(row.photo_uri),
      gymName: normalizeGymName(row.gym_name),
      visibility: normalizeSessionVisibility(row.visibility),
    };
  });
}

function getStartOfCurrentWeekMs(nowMs: number): number {
  const date = new Date(nowMs);
  const day = date.getDay(); // 0 = Sunday, 1 = Monday, ...
  const diffFromMonday = day === 0 ? 6 : day - 1;
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - diffFromMonday);
  return date.getTime();
}

export function getWeeklyCompletedSummary(
  nowMs = Date.now(),
): WeeklySummaryStats {
  const db = getDatabase();
  const weekStartMs = getStartOfCurrentWeekMs(nowMs);

  const row = db.getFirstSync<WeeklyStatsRow>(
    `SELECT
       COUNT(*) AS sessions_count,
       COALESCE(SUM(ws.working_sets_count), 0) AS working_sets_count,
       COALESCE(SUM(ws.total_volume_kg), 0) AS total_volume_kg,
       COALESCE((
         SELECT COUNT(*)
         FROM session_sets ss
         INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
         INNER JOIN workout_sessions ws2 ON ws2.id = se.session_id
         WHERE ws2.status = 'completed'
           AND ws2.started_at_ms >= ?
           AND se.is_skipped = 0
           AND ss.is_completed = 1
           AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1)
       ), 0) AS pr_count
     FROM workout_sessions ws
     WHERE ws.status = 'completed'
       AND ws.started_at_ms >= ?;`,
    [weekStartMs, weekStartMs],
  );

  return {
    sessionsCount: row?.sessions_count ?? 0,
    workingSetsCount: roundClean(row?.working_sets_count ?? 0, 1),
    totalVolumeKg: roundClean(row?.total_volume_kg ?? 0, 2),
    prCount: row?.pr_count ?? 0,
  };
}

/**
 * Atomically applies a planned deload adjustment (weight scaling + uncompleted set
 * removal + set_order re-indexing) to an active session in SQLite.
 */
export function applyDeloadToSessionAtomic(
  sessionId: string,
  plan: SessionDeloadPlan,
): ActiveWorkoutSession {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const affectedExerciseIds = new Set<string>();

    for (const removal of plan.removeSetIds) {
      db.runSync(
        `DELETE FROM session_sets
         WHERE id = ? OR parent_set_id = ?;`,
        [removal.setId, removal.setId],
      );
      affectedExerciseIds.add(removal.sessionExerciseId);
    }

    for (const sessionExerciseId of affectedExerciseIds) {
      const remaining = db.getAllSync<{ id: string }>(
        `SELECT id
         FROM session_sets
         WHERE session_exercise_id = ?
         ORDER BY set_order ASC;`,
        [sessionExerciseId],
      );
      remaining.forEach((row, idx) => {
        db.runSync(
          'UPDATE session_sets SET set_order = ? WHERE id = ?;',
          [idx, row.id],
        );
      });
    }

    for (const update of plan.weightUpdates) {
      db.runSync(
        `UPDATE session_sets
         SET weight_kg = ?
         WHERE id = ? AND is_completed = 0;`,
        [update.weightKg, update.setId],
      );
    }

    db.runSync(
      'UPDATE workout_sessions SET updated_at_ms = ? WHERE id = ?;',
      [nowMs, sessionId],
    );
  });

  const updated = loadSessionById(sessionId);
  if (!updated) {
    throw new Error('Sessione attiva non trovata dopo applicazione deload.');
  }
  return updated;
}
