import type { SQLiteBindValue } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import { getExerciseById } from '@/db/repositories/exerciseRepository';
import {
  createInitialClockState,
  type ActiveClockState,
  type ClockMode,
  type StopwatchStatus,
  type TimerStatus,
} from '@/domain/clock';
import { estimateE1RM, type HistoricalBest } from '@/domain/prs';
import { roundClean, type WeightUnit } from '@/domain/units';
import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type VolumeExerciseInput,
} from '@/domain/volume';
import type {
  ActiveWorkoutSession,
  CompletedSessionSummary,
  PreviousSetReference,
  SessionExerciseItem,
  SessionSet,
  SessionStatus,
  SetType,
  Side,
  WeeklySummaryStats,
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
  title: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  manual_duration_sec: number | null;
  total_volume_kg: number;
  working_sets_count: number;
  notes: string | null;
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

export function getPreviousSetsForExercise(
  exerciseId: string,
  excludeSessionId: string,
): PreviousSetReference[] {
  const db = getDatabase();

  const latestExerciseRow = db.getFirstSync<{ session_exercise_id: string }>(
    `SELECT se.id AS session_exercise_id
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
    return [];
  }

  const setRows = db.getAllSync<SessionSetRow>(
    `SELECT *
     FROM session_sets
     WHERE session_exercise_id = ?
       AND is_completed = 1
     ORDER BY set_order ASC;`,
    [latestExerciseRow.session_exercise_id],
  );

  return setRows.map((row) => ({
    setOrder: row.set_order,
    setType: row.set_type as SetType,
    side: row.side as Side,
    weightKg: row.weight_kg,
    reps: row.reps,
    rir: row.rir,
    durationSec: row.duration_sec,
    distanceM: row.distance_m,
    intensityValue: row.intensity_value,
  }));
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

    const previousSets = getPreviousSetsForExercise(
      exRow.exercise_id,
      sessionId,
    );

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
      isSkipped: exRow.is_skipped === 1,
      exercise: exerciseMeta,
      sets: setRows.map(mapSetRow),
      previousSets,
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
  const initialClock = createInitialClockState({
    sessionId,
    defaultTimerSec: 90,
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
        ) VALUES (?, ?, NULL, 0, 'N', ?, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, 0, 0, 0);`,
        [initialSetId, sessionExerciseId, initialSide],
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
    db.runSync(
      'DELETE FROM session_exercises WHERE id = ? AND session_id = ?;',
      [sessionExerciseId, sessionId],
    );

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
  notes: string | null,
): void {
  const db = getDatabase();
  const nowMs = Date.now();
  const normalized = notes && notes.trim().length > 0 ? notes.trim() : null;

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE session_exercises SET notes = ? WHERE id = ? AND session_id = ?;',
      [normalized, sessionExerciseId, sessionId],
    );
    touchSessionUpdatedAt(sessionId, nowMs);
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

export function updateSessionSet(
  sessionId: string,
  setId: string,
  patch: SessionSetUpdatePatch,
): void {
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
    return;
  }

  const nowMs = Date.now();
  params.push(setId);

  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE session_sets SET ${setClauses.join(', ')} WHERE id = ?;`,
      params,
    );
    touchSessionUpdatedAt(sessionId, nowMs);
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

    touchSessionUpdatedAt(sessionId, nowMs);
  });
}

export function updateSessionTotals(
  sessionId: string,
  totalVolumeKg: number,
  workingSetsCount: number,
): void {
  const db = getDatabase();
  const nowMs = Date.now();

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

    const endedAtMs = nowMs;
    const durationSec =
      loaded.manualDurationSec !== null
        ? Math.max(0, loaded.manualDurationSec)
        : Math.max(0, Math.round((endedAtMs - loaded.startedAtMs) / 1000));

    let prCount = 0;
    let exerciseCount = 0;
    for (const ex of loaded.exercises) {
      if (ex.isSkipped) {
        continue;
      }
      const completedInEx = ex.sets.filter((s) => s.isCompleted);
      if (completedInEx.length > 0) {
        exerciseCount += 1;
      }
      for (const s of completedInEx) {
        if (s.isPrWeight || s.isPrE1rm || s.isPrSetVolume) {
          prCount += 1;
        }
      }
    }

    db.runSync(
      `UPDATE workout_sessions
       SET status = 'completed',
           ended_at_ms = ?,
           total_volume_kg = ?,
           working_sets_count = ?,
           notes = ?,
           updated_at_ms = ?
       WHERE id = ?;`,
      [
        endedAtMs,
        metrics.totalVolumeKg,
        metrics.workingSetsCount,
        normalizedNotes,
        nowMs,
        sessionId,
      ],
    );

    db.runSync('DELETE FROM active_clock_state WHERE id = 1;');

    summary = {
      id: loaded.id,
      title: loaded.title,
      startedAtMs: loaded.startedAtMs,
      endedAtMs,
      durationSec,
      totalVolumeKg: metrics.totalVolumeKg,
      workingSetsCount: metrics.workingSetsCount,
      exerciseCount,
      prCount,
      notes: normalizedNotes,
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
       ws.title,
       ws.started_at_ms,
       ws.ended_at_ms,
       ws.manual_duration_sec,
       ws.total_volume_kg,
       ws.working_sets_count,
       ws.notes,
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
      title: row.title,
      startedAtMs: row.started_at_ms,
      endedAtMs,
      durationSec,
      totalVolumeKg: row.total_volume_kg,
      workingSetsCount: row.working_sets_count,
      exerciseCount: row.exercise_count ?? 0,
      prCount: row.pr_count ?? 0,
      notes: row.notes,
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
