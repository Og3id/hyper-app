import type { SQLiteBindValue } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import { getExerciseById } from '@/db/repositories/exerciseRepository';
import { getLatestBodyWeightKg } from '@/db/repositories/sessionRepository';
import {
  aggregateWeeklyMuscleVolume,
  computeExerciseProgress,
  getLocalMonthBounds,
  getLocalWeekBounds,
  parseYearMonth,
  toLocalDateKey,
  type ComputedExerciseProgress,
  type ExerciseProgressSessionInput,
  type ExerciseProgressSetInput,
  type WeeklyMuscleVolumeItem,
} from '@/domain/history';
import {
  calculateWeeklyStreak,
  type LifetimeProfileStats,
  type MuscleVolumeSessionExerciseInput,
  type PrBoardCandidate,
  type ProfileSessionSnapshot,
  type RecentPrItem,
  type RecentPrKind,
} from '@/domain/profileStats';
import type { Mesocycle } from '@/domain/mesocycle';
import type {
  MesocycleReportPrEvent,
  MesocycleReportSessionExercise,
  MesocycleReportSessionInput,
  MesocycleReportSetInput,
} from '@/domain/mesocycleProgression';
import {
  buildExercisePrTrendSeries,
  EMPTY_PR_TREND_SERIES,
  type ExercisePrTrendSeries,
  type ExerciseTrendSetRow,
  type PerformedExerciseSummary,
} from '@/domain/prTrends';
import { estimateE1RM, evaluateSetPRs } from '@/domain/prs';
import { getLocalIsoDate } from '@/domain/progressPhotos';
import {
  normalizeGymName,
  normalizeSessionPhotoUri,
  normalizeSessionVisibility,
  resolveSessionTimestampsForIsoDate,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import { roundClean, type WeightUnit } from '@/domain/units';
import { deleteStoredWorkoutPhoto } from '@/services/workoutPhotoStorage';
import {
  calculateSessionMetrics,
  calculateSetVolumeKg,
  getEffectiveLoadKg,
  type ExerciseWithSetsInput,
  type VolumeExerciseInput,
} from '@/domain/volume';
import {
  getMuscleLabel,
  type CompletedSessionDetail,
  type CompletedSessionExerciseDetail,
  type CompletedSessionListItem,
  type DumbbellWeightMode,
  type Exercise,
  type SessionPrDetail,
  type SessionSet,
  type SetType,
  type Side,
  type TrackingMode,
} from '@/types/domain';

interface CompletedSessionQueryRow {
  id: string;
  template_id: string | null;
  template_day_id: string | null;
  routine_name: string | null;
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

interface SessionPreviewExerciseRow {
  session_id: string;
  exercise_name: string;
}

interface SessionDetailExerciseRow {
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

interface SessionDetailSetRow {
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

interface WeeklyMuscleSetRow {
  session_exercise_id: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  primary_muscle: string;
  set_type: string;
  side: string;
  parent_set_id: string | null;
  weight_kg: number | null;
  reps: number | null;
  is_completed: number;
}

interface ExerciseHistorySetRow {
  session_id: string;
  session_title: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  session_exercise_id: string;
  ex_sort_order: number;
  exercise_notes: string | null;
  weight_unit_override: string | null;
  set_id: string;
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

export interface GetCompletedSessionsOptions {
  readonly limit?: number;
  readonly offset?: number;
  /** Optional local month filter in 'YYYY-MM' format. */
  readonly yearMonth?: string;
  /** Optional inclusive start timestamp filter (ms). */
  readonly startMs?: number;
  /** Optional exclusive end timestamp filter (ms). */
  readonly endExclusiveMs?: number;
}

export interface ExerciseHistoryAndProgress extends ComputedExerciseProgress {
  readonly exercise: Exercise;
}

function normalizeUnitOverride(raw: string | null): WeightUnit | null {
  return raw === 'kg' || raw === 'lb' ? raw : null;
}

function normalizeDumbbellMode(raw: string | null): DumbbellWeightMode {
  return raw === 'per_hand' || raw === 'total_pair' ? raw : null;
}

function resolveSessionDurationSec(
  startedAtMs: number,
  endedAtMs: number | null,
  manualDurationSec: number | null,
): number {
  if (manualDurationSec !== null && Number.isFinite(manualDurationSec)) {
    return Math.max(0, Math.round(manualDurationSec));
  }
  const effectiveEnd = endedAtMs ?? startedAtMs;
  return Math.max(0, Math.round((effectiveEnd - startedAtMs) / 1000));
}

function mapSetRow(row: SessionDetailSetRow): SessionSet {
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

/**
 * Returns completed sessions ordered newest-first, optionally filtered by local 'YYYY-MM'
 * and paginated with limit/offset. Always enforces ws.status = 'completed' and se.is_skipped = 0.
 */
export function getCompletedSessions(
  options?: GetCompletedSessionsOptions,
): CompletedSessionListItem[] {
  const db = getDatabase();
  const whereClauses: string[] = ["ws.status = 'completed'"];
  const params: SQLiteBindValue[] = [];

  if (options?.yearMonth) {
    const parsed = parseYearMonth(options.yearMonth);
    if (!parsed) {
      return [];
    }
    const { startMs, endExclusiveMs } = getLocalMonthBounds(
      parsed.year,
      parsed.month,
    );
    whereClauses.push('ws.started_at_ms >= ? AND ws.started_at_ms < ?');
    params.push(startMs, endExclusiveMs);
  }

  if (
    options?.startMs !== undefined &&
    Number.isFinite(options.startMs) &&
    options?.endExclusiveMs !== undefined &&
    Number.isFinite(options.endExclusiveMs)
  ) {
    whereClauses.push('ws.started_at_ms >= ? AND ws.started_at_ms < ?');
    params.push(options.startMs, options.endExclusiveMs);
  }

  let limitClause = '';
  if (options?.limit !== undefined && Number.isFinite(options.limit)) {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(options.limit)));
    const safeOffset =
      options.offset !== undefined && Number.isFinite(options.offset)
        ? Math.max(0, Math.floor(options.offset))
        : 0;
    limitClause = 'LIMIT ? OFFSET ?';
    params.push(safeLimit, safeOffset);
  }

  const rows = db.getAllSync<CompletedSessionQueryRow>(
    `SELECT
       ws.id,
       ws.template_id,
       ws.template_day_id,
       td.name AS routine_name,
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
     LEFT JOIN template_days td ON td.id = ws.template_day_id
     WHERE ${whereClauses.join(' AND ')}
     ORDER BY ws.started_at_ms DESC, COALESCE(ws.ended_at_ms, ws.started_at_ms) DESC
     ${limitClause};`,
    params,
  );

  if (rows.length === 0) {
    return [];
  }

  const sessionIds = rows.map((row) => row.id);
  const placeholders = sessionIds.map(() => '?').join(', ');
  const previewRows = db.getAllSync<SessionPreviewExerciseRow>(
    `SELECT
       se.session_id,
       e.name AS exercise_name
     FROM session_exercises se
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE se.session_id IN (${placeholders})
       AND se.is_skipped = 0
     ORDER BY se.sort_order ASC;`,
    sessionIds,
  );

  const previewsBySessionId = new Map<string, string[]>();
  const allExercisesBySessionId = new Map<string, string[]>();
  for (const preview of previewRows) {
    const existingPreview = previewsBySessionId.get(preview.session_id);
    if (!existingPreview) {
      previewsBySessionId.set(preview.session_id, [preview.exercise_name]);
    } else if (
      existingPreview.length < 4 &&
      !existingPreview.includes(preview.exercise_name)
    ) {
      existingPreview.push(preview.exercise_name);
    }

    const existingAll = allExercisesBySessionId.get(preview.session_id);
    if (!existingAll) {
      allExercisesBySessionId.set(preview.session_id, [preview.exercise_name]);
    } else if (!existingAll.includes(preview.exercise_name)) {
      existingAll.push(preview.exercise_name);
    }
  }

  return rows.map((row) => {
    const endedAtMs = row.ended_at_ms ?? row.started_at_ms;
    const durationSec = resolveSessionDurationSec(
      row.started_at_ms,
      row.ended_at_ms,
      row.manual_duration_sec,
    );

    return {
      id: row.id,
      templateId: row.template_id,
      templateDayId: row.template_day_id,
      routineName: row.routine_name ?? null,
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
      exercisePreviewNames: previewsBySessionId.get(row.id) ?? [],
      exerciseNames: allExercisesBySessionId.get(row.id) ?? [],
      localDateKey: toLocalDateKey(row.started_at_ms),
    };
  });
}

/**
 * Returns sorted unique local date keys ('YYYY-MM-DD') that have at least one
 * completed session during the specified year and 1-based month (1..12).
 */
export function getCompletedSessionDaysByMonth(
  year: number,
  month: number,
): string[] {
  const db = getDatabase();
  const { startMs, endExclusiveMs } = getLocalMonthBounds(year, month);

  const rows = db.getAllSync<{ started_at_ms: number }>(
    `SELECT started_at_ms
     FROM workout_sessions
     WHERE status = 'completed'
       AND started_at_ms >= ?
       AND started_at_ms < ?
     ORDER BY started_at_ms ASC;`,
    [startMs, endExclusiveMs],
  );

  const uniqueDates = new Set<string>();
  for (const row of rows) {
    uniqueDates.add(toLocalDateKey(row.started_at_ms));
  }

  return Array.from(uniqueDates).sort();
}

/**
 * Loads the full detail of a completed session including exercises (with superset, notes,
 * skipped state), completed sets ordered by set_order, and metrics computed via src/domain/volume.ts.
 */
export function getCompletedSessionDetail(
  sessionId: string,
): CompletedSessionDetail | null {
  const db = getDatabase();

  const sessionRow = db.getFirstSync<{
    id: string;
    template_id: string | null;
    template_day_id: string | null;
    routine_name: string | null;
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
  }>(
    `SELECT
       ws.id,
       ws.template_id,
       ws.template_day_id,
       td.name AS routine_name,
       ws.title,
       ws.started_at_ms,
       ws.ended_at_ms,
       ws.manual_duration_sec,
       ws.total_volume_kg,
       ws.working_sets_count,
       ws.notes,
       ws.photo_uri,
       ws.gym_name,
       ws.visibility
     FROM workout_sessions ws
     LEFT JOIN template_days td ON td.id = ws.template_day_id
     WHERE ws.id = ?
       AND ws.status = 'completed';`,
    [sessionId],
  );

  if (!sessionRow) {
    return null;
  }

  const exerciseRows = db.getAllSync<SessionDetailExerciseRow>(
    `SELECT *
     FROM session_exercises
     WHERE session_id = ?
     ORDER BY sort_order ASC;`,
    [sessionId],
  );

  const allCompletedSetRows = db.getAllSync<SessionDetailSetRow>(
    `SELECT ss.*
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     WHERE se.session_id = ?
       AND ss.is_completed = 1
     ORDER BY se.sort_order ASC, ss.set_order ASC;`,
    [sessionId],
  );

  const setsByExerciseRowId = new Map<string, SessionSet[]>();
  for (const row of allCompletedSetRows) {
    const mapped = mapSetRow(row);
    const bucket = setsByExerciseRowId.get(row.session_exercise_id);
    if (bucket) {
      bucket.push(mapped);
    } else {
      setsByExerciseRowId.set(row.session_exercise_id, [mapped]);
    }
  }

  const exercises: CompletedSessionExerciseDetail[] = [];
  for (const exRow of exerciseRows) {
    const exerciseMeta = getExerciseById(exRow.exercise_id);
    if (!exerciseMeta) {
      continue;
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
      isSkipped: exRow.is_skipped === 1,
      exercise: exerciseMeta,
      sets: setsByExerciseRowId.get(exRow.id) ?? [],
    });
  }

  const userBodyWeightKg = getLatestBodyWeightKg();
  const nonSkippedExercises = exercises.filter((item) => !item.isSkipped);

  const metrics = calculateSessionMetrics(
    nonSkippedExercises.map((item) => ({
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

  let prCount = 0;
  let exerciseCount = 0;
  const prDetails: SessionPrDetail[] = [];

  for (const ex of nonSkippedExercises) {
    if (ex.sets.length > 0) {
      exerciseCount += 1;
    }
    for (const s of ex.sets) {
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

  const endedAtMs = sessionRow.ended_at_ms ?? sessionRow.started_at_ms;
  const durationSec = resolveSessionDurationSec(
    sessionRow.started_at_ms,
    sessionRow.ended_at_ms,
    sessionRow.manual_duration_sec,
  );

  return {
    id: sessionRow.id,
    templateId: sessionRow.template_id,
    templateDayId: sessionRow.template_day_id,
    routineName: sessionRow.routine_name ?? null,
    title: sessionRow.title,
    startedAtMs: sessionRow.started_at_ms,
    endedAtMs,
    durationSec,
    totalVolumeKg: metrics.totalVolumeKg,
    workingSetsCount: metrics.workingSetsCount,
    completedSetsCount: metrics.completedSetsCount,
    exerciseCount,
    prCount,
    notes: sessionRow.notes,
    photoUri: normalizeSessionPhotoUri(sessionRow.photo_uri),
    gymName: normalizeGymName(sessionRow.gym_name),
    visibility: normalizeSessionVisibility(sessionRow.visibility),
    prDetails,
    exercises,
  };
}

/**
 * Updates metadata fields (`sessionDateIso`, `gymName`, `visibility`, `photoUri`)
 * on a completed session atomically in SQLite, cleaning up any replaced or removed
 * local workout photo file.
 */
export interface UpdateSessionMetadataPatch {
  readonly sessionDateIso?: string;
  readonly gymName?: string | null;
  readonly visibility?: SessionVisibility;
  readonly photoUri?: string | null;
}

export interface UpdatedSessionMetadataResult {
  readonly startedAtMs: number;
  readonly endedAtMs: number;
  readonly durationSec: number;
  readonly gymName: string | null;
  readonly visibility: SessionVisibility;
  readonly photoUri: string | null;
}

export function updateSessionMetadata(
  sessionId: string,
  patch: UpdateSessionMetadataPatch,
): UpdatedSessionMetadataResult | null {
  const db = getDatabase();
  const nowMs = Date.now();
  let previousPhotoToDelete: string | null = null;
  let result: UpdatedSessionMetadataResult | null = null;

  db.withTransactionSync(() => {
    const existing = db.getFirstSync<{
      template_day_id: string | null;
      started_at_ms: number;
      ended_at_ms: number | null;
      manual_duration_sec: number | null;
      gym_name: string | null;
      visibility: string | null;
      photo_uri: string | null;
    }>(
      `SELECT
         template_day_id,
         started_at_ms,
         ended_at_ms,
         manual_duration_sec,
         gym_name,
         visibility,
         photo_uri
       FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [sessionId],
    );

    if (!existing) {
      return;
    }

    const prevPhotoUri = normalizeSessionPhotoUri(existing.photo_uri);
    const nextPhotoUri =
      patch.photoUri !== undefined
        ? normalizeSessionPhotoUri(patch.photoUri)
        : prevPhotoUri;

    if (prevPhotoUri && prevPhotoUri !== nextPhotoUri) {
      previousPhotoToDelete = prevPhotoUri;
    }

    const nextGymName =
      patch.gymName !== undefined
        ? normalizeGymName(patch.gymName)
        : normalizeGymName(existing.gym_name);

    const nextVisibility =
      patch.visibility !== undefined
        ? normalizeSessionVisibility(patch.visibility)
        : normalizeSessionVisibility(existing.visibility);

    const origEndedAtMs = existing.ended_at_ms ?? existing.started_at_ms;
    const timestamps =
      patch.sessionDateIso !== undefined
        ? resolveSessionTimestampsForIsoDate({
            selectedIsoDate: patch.sessionDateIso,
            originalStartedAtMs: existing.started_at_ms,
            originalEndedAtMs: origEndedAtMs,
            manualDurationSec: existing.manual_duration_sec,
            todayIso: getLocalIsoDate(nowMs),
          })
        : {
            startedAtMs: existing.started_at_ms,
            endedAtMs: origEndedAtMs,
            durationSec: resolveSessionDurationSec(
              existing.started_at_ms,
              existing.ended_at_ms,
              existing.manual_duration_sec,
            ),
          };

    db.runSync(
      `UPDATE workout_sessions
       SET started_at_ms = ?,
           ended_at_ms = ?,
           gym_name = ?,
           visibility = ?,
           photo_uri = ?,
           updated_at_ms = ?
       WHERE id = ?
         AND status = 'completed';`,
      [
        timestamps.startedAtMs,
        timestamps.endedAtMs,
        nextGymName,
        nextVisibility,
        nextPhotoUri,
        nowMs,
        sessionId,
      ],
    );

    if (existing.template_day_id && patch.sessionDateIso !== undefined) {
      const latestRow = db.getFirstSync<{ latest_ms: number | null }>(
        `SELECT MAX(COALESCE(ended_at_ms, started_at_ms)) AS latest_ms
         FROM workout_sessions
         WHERE template_day_id = ?
           AND status = 'completed';`,
        [existing.template_day_id],
      );
      db.runSync(
        `UPDATE template_days
         SET last_completed_at_ms = ?,
             updated_at_ms = ?
         WHERE id = ?;`,
        [latestRow?.latest_ms ?? null, nowMs, existing.template_day_id],
      );
    }

    result = {
      startedAtMs: timestamps.startedAtMs,
      endedAtMs: timestamps.endedAtMs,
      durationSec: timestamps.durationSec,
      gymName: nextGymName,
      visibility: nextVisibility,
      photoUri: nextPhotoUri,
    };
  });

  if (previousPhotoToDelete) {
    deleteStoredWorkoutPhoto(previousPhotoToDelete);
  }

  return result;
}

/**
 * Updates notes for a completed session inside a transaction.
 */
export function updateCompletedSessionNotes(
  sessionId: string,
  notes: string | null,
): void {
  const db = getDatabase();
  const normalized = notes && notes.trim().length > 0 ? notes.trim() : null;
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE workout_sessions
       SET notes = ?,
           updated_at_ms = ?
       WHERE id = ?
         AND status = 'completed';`,
      [normalized, nowMs, sessionId],
    );
  });
}

/**
 * Updates the manual duration (and coherent ended_at_ms) for a completed session inside a transaction.
 */
export function updateCompletedSessionDuration(
  sessionId: string,
  durationSec: number,
): void {
  const db = getDatabase();
  const safeDurationSec = Math.max(60, Math.round(durationSec));
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const row = db.getFirstSync<{ started_at_ms: number }>(
      `SELECT started_at_ms
       FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [sessionId],
    );
    if (!row) {
      return;
    }
    const nextEndedAtMs = row.started_at_ms + safeDurationSec * 1000;
    db.runSync(
      `UPDATE workout_sessions
       SET manual_duration_sec = ?,
           ended_at_ms = ?,
           updated_at_ms = ?
       WHERE id = ?
         AND status = 'completed';`,
      [safeDurationSec, nextEndedAtMs, nowMs, sessionId],
    );
  });
}

interface PrReplaySetRow {
  session_id: string;
  is_skipped: number;
  set_id: string;
  parent_set_id: string | null;
  set_type: string;
  side: string;
  weight_kg: number | null;
  reps: number | null;
  is_completed: number;
  is_pr_weight: number;
  is_pr_e1rm: number;
  is_pr_set_volume: number;
}

function recalculateCompletedPRsForExerciseInTx(
  exerciseId: string,
  userBodyWeightKg: number | null,
  nowMs: number,
): void {
  const exerciseMeta = getExerciseById(exerciseId);
  if (!exerciseMeta) {
    return;
  }

  const db = getDatabase();
  const volumeExercise: VolumeExerciseInput = {
    trackingMode: exerciseMeta.trackingMode,
    dumbbellWeightMode: exerciseMeta.dumbbellWeightMode,
    primaryMuscle: exerciseMeta.primaryMuscle,
  };

  const rows = db.getAllSync<PrReplaySetRow>(
    `SELECT
       ws.id AS session_id,
       se.is_skipped,
       ss.id AS set_id,
       ss.parent_set_id,
       ss.set_type,
       ss.side,
       ss.weight_kg,
       ss.reps,
       ss.is_completed,
       ss.is_pr_weight,
       ss.is_pr_e1rm,
       ss.is_pr_set_volume
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND ws.status = 'completed'
     ORDER BY
       ws.started_at_ms ASC,
       COALESCE(ws.ended_at_ms, ws.started_at_ms) ASC,
       ws.id ASC,
       CASE WHEN ss.completed_at_ms IS NOT NULL THEN 0 ELSE 1 END ASC,
       ss.completed_at_ms ASC,
       se.sort_order ASC,
       ss.set_order ASC;`,
    [exerciseId],
  );

  if (rows.length === 0) {
    return;
  }

  const orderedSessionIds: string[] = [];
  const rowsBySession = new Map<string, PrReplaySetRow[]>();
  for (const row of rows) {
    let bucket = rowsBySession.get(row.session_id);
    if (!bucket) {
      bucket = [];
      rowsBySession.set(row.session_id, bucket);
      orderedSessionIds.push(row.session_id);
    }
    bucket.push(row);
  }

  let hasPriorHistory = false;
  let historicalMaxLoad: number | null = null;
  let historicalMaxE1rm: number | null = null;
  let historicalMaxSetVolume: number | null = null;
  const touchedSessionIds = new Set<string>();

  for (const sid of orderedSessionIds) {
    const sessionRows = rowsBySession.get(sid) ?? [];
    let runningMaxLoad: number | null = historicalMaxLoad;
    let runningMaxE1rm: number | null = historicalMaxE1rm;
    let runningMaxSetVolume: number | null = historicalMaxSetVolume;
    let sessionContributedValidHistory = false;

    for (const row of sessionRows) {
      let nextPrWeight = 0;
      let nextPrE1rm = 0;
      let nextPrSetVolume = 0;

      const isEligible =
        row.is_skipped === 0 &&
        row.is_completed === 1 &&
        row.set_type !== 'W';

      if (isEligible) {
        const prEval = evaluateSetPRs(
          {
            setType: row.set_type as SetType,
            weightKg: row.weight_kg,
            reps: row.reps,
            isCompleted: true,
            parentSetId: row.parent_set_id,
            side: row.side as Side,
          },
          volumeExercise,
          {
            hasHistory: hasPriorHistory,
            maxEffectiveLoadKg: runningMaxLoad,
            maxE1rmKg: runningMaxE1rm,
            maxSetVolumeKg: runningMaxSetVolume,
          },
          userBodyWeightKg,
        );

        nextPrWeight = prEval.isPrWeight ? 1 : 0;
        nextPrE1rm = prEval.isPrE1rm ? 1 : 0;
        nextPrSetVolume = prEval.isPrSetVolume ? 1 : 0;

        if (prEval.effectiveLoadKg > 0 || prEval.setVolumeKg > 0) {
          sessionContributedValidHistory = true;
        }

        if (
          prEval.effectiveLoadKg > 0 &&
          (runningMaxLoad === null || prEval.effectiveLoadKg > runningMaxLoad)
        ) {
          runningMaxLoad = prEval.effectiveLoadKg;
        }
        if (
          prEval.e1rmKg !== null &&
          (runningMaxE1rm === null || prEval.e1rmKg > runningMaxE1rm)
        ) {
          runningMaxE1rm = prEval.e1rmKg;
        }
        if (
          prEval.setVolumeKg > 0 &&
          (runningMaxSetVolume === null ||
            prEval.setVolumeKg > runningMaxSetVolume)
        ) {
          runningMaxSetVolume = prEval.setVolumeKg;
        }
      }

      if (
        row.is_pr_weight !== nextPrWeight ||
        row.is_pr_e1rm !== nextPrE1rm ||
        row.is_pr_set_volume !== nextPrSetVolume
      ) {
        db.runSync(
          `UPDATE session_sets
           SET is_pr_weight = ?,
               is_pr_e1rm = ?,
               is_pr_set_volume = ?
           WHERE id = ?;`,
          [nextPrWeight, nextPrE1rm, nextPrSetVolume, row.set_id],
        );
        touchedSessionIds.add(row.session_id);
      }
    }

    if (sessionContributedValidHistory) {
      hasPriorHistory = true;
      historicalMaxLoad = runningMaxLoad;
      historicalMaxE1rm = runningMaxE1rm;
      historicalMaxSetVolume = runningMaxSetVolume;
    }
  }

  for (const touchedSessionId of touchedSessionIds) {
    db.runSync(
      'UPDATE workout_sessions SET updated_at_ms = ? WHERE id = ?;',
      [nowMs, touchedSessionId],
    );
  }
}

/**
 * Atomically deletes a completed session (cascading to session_exercises & session_sets),
 * updates template_days.last_completed_at_ms when applicable, and recalculates PR flags
 * chronologically across remaining completed sessions for all affected exercises.
 */
export function deleteCompletedSession(sessionId: string): void {
  const db = getDatabase();
  const nowMs = Date.now();
  let photoToDelete: string | null = null;

  db.withTransactionSync(() => {
    const existing = db.getFirstSync<{
      id: string;
      template_day_id: string | null;
      photo_uri: string | null;
    }>(
      `SELECT id, template_day_id, photo_uri
       FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [sessionId],
    );

    if (!existing) {
      return;
    }

    photoToDelete = normalizeSessionPhotoUri(existing.photo_uri);

    const affectedExercises = db.getAllSync<{ exercise_id: string }>(
      `SELECT DISTINCT exercise_id
       FROM session_exercises
       WHERE session_id = ?;`,
      [sessionId],
    );

    db.runSync(
      `DELETE FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [sessionId],
    );

    if (existing.template_day_id) {
      const latestRow = db.getFirstSync<{ latest_ms: number | null }>(
        `SELECT MAX(COALESCE(ended_at_ms, started_at_ms)) AS latest_ms
         FROM workout_sessions
         WHERE template_day_id = ?
           AND status = 'completed';`,
        [existing.template_day_id],
      );

      db.runSync(
        `UPDATE template_days
         SET last_completed_at_ms = ?,
             updated_at_ms = ?
         WHERE id = ?;`,
        [latestRow?.latest_ms ?? null, nowMs, existing.template_day_id],
      );
    }

    if (affectedExercises.length > 0) {
      const userBodyWeightKg = getLatestBodyWeightKg();
      for (const item of affectedExercises) {
        recalculateCompletedPRsForExerciseInTx(
          item.exercise_id,
          userBodyWeightKg,
          nowMs,
        );
      }
    }
  });

  if (photoToDelete) {
    deleteStoredWorkoutPhoto(photoToDelete);
  }
}

/**
 * Computes weekly working sets per primary muscle for the current local week (Monday–Sunday),
 * delegating all domain rules exclusively to src/domain/volume.ts via aggregateWeeklyMuscleVolume.
 */
export function getWeeklyMuscleVolume(
  referenceDateMs = Date.now(),
): WeeklyMuscleVolumeItem[] {
  const db = getDatabase();
  const { startMs, endExclusiveMs } = getLocalWeekBounds(referenceDateMs);
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<WeeklyMuscleSetRow>(
    `SELECT
       se.id AS session_exercise_id,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       e.primary_muscle,
       ss.set_type,
       ss.side,
       ss.parent_set_id,
       ss.weight_kg,
       ss.reps,
       ss.is_completed
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND ws.started_at_ms >= ?
       AND ws.started_at_ms < ?
       AND se.is_skipped = 0
       AND ss.is_completed = 1;`,
    [startMs, endExclusiveMs],
  );

  if (rows.length === 0) {
    return [];
  }

  const groupedBySessionExercise = new Map<
    string,
    {
      exercise: ExerciseWithSetsInput['exercise'];
      sets: {
        setType: SetType;
        weightKg: number | null;
        reps: number | null;
        isCompleted: boolean;
        parentSetId: string | null;
        side: Side;
      }[];
    }
  >();

  for (const row of rows) {
    let bucket = groupedBySessionExercise.get(row.session_exercise_id);
    if (!bucket) {
      bucket = {
        exercise: {
          trackingMode: row.tracking_mode as TrackingMode,
          dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
          primaryMuscle: row.primary_muscle,
        },
        sets: [],
      };
      groupedBySessionExercise.set(row.session_exercise_id, bucket);
    }

    bucket.sets.push({
      setType: row.set_type as SetType,
      weightKg: row.weight_kg,
      reps: row.reps,
      isCompleted: row.is_completed === 1,
      parentSetId: row.parent_set_id,
      side: row.side as Side,
    });
  }

  return aggregateWeeklyMuscleVolume(
    Array.from(groupedBySessionExercise.values()),
    getMuscleLabel,
    userBodyWeightKg,
  );
}

/**
 * Returns all-time Personal Records, chronological trend points, and past completed sessions
 * for a given exercise, strictly filtering ws.status = 'completed' and se.is_skipped = 0.
 */
export function getExerciseHistoryAndProgress(
  exerciseId: string,
  limit = 20,
): ExerciseHistoryAndProgress | null {
  const exercise = getExerciseById(exerciseId);
  if (!exercise) {
    return null;
  }

  const db = getDatabase();
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<ExerciseHistorySetRow>(
    `SELECT
       ws.id AS session_id,
       ws.title AS session_title,
       ws.started_at_ms,
       ws.ended_at_ms,
       se.id AS session_exercise_id,
       se.sort_order AS ex_sort_order,
       se.notes AS exercise_notes,
       se.weight_unit_override,
       ss.id AS set_id,
       ss.parent_set_id,
       ss.set_order,
       ss.set_type,
       ss.side,
       ss.weight_kg,
       ss.reps,
       ss.rir,
       ss.duration_sec,
       ss.distance_m,
       ss.intensity_value,
       ss.is_completed,
       ss.completed_at_ms,
       ss.is_pr_weight,
       ss.is_pr_e1rm,
       ss.is_pr_set_volume
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND se.is_skipped = 0
       AND ws.status = 'completed'
       AND ss.is_completed = 1
     ORDER BY ws.started_at_ms ASC, se.sort_order ASC, ss.set_order ASC;`,
    [exerciseId],
  );

  const sessionsMap = new Map<
    string,
    {
      sessionId: string;
      sessionTitle: string;
      startedAtMs: number;
      endedAtMs: number;
      notes: string | null;
      weightUnitOverride: WeightUnit | null;
      sets: ExerciseProgressSetInput[];
    }
  >();

  for (const row of rows) {
    let bucket = sessionsMap.get(row.session_id);
    if (!bucket) {
      bucket = {
        sessionId: row.session_id,
        sessionTitle: row.session_title,
        startedAtMs: row.started_at_ms,
        endedAtMs: row.ended_at_ms ?? row.started_at_ms,
        notes: row.exercise_notes,
        weightUnitOverride: normalizeUnitOverride(row.weight_unit_override),
        sets: [],
      };
      sessionsMap.set(row.session_id, bucket);
    }

    bucket.sets.push({
      id: row.set_id,
      setOrder: bucket.sets.length,
      setType: row.set_type as SetType,
      side: row.side as Side,
      parentSetId: row.parent_set_id,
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
    });
  }

  const sessionsInput: ExerciseProgressSessionInput[] = Array.from(
    sessionsMap.values(),
  );

  const computed = computeExerciseProgress({
    exercise: {
      trackingMode: exercise.trackingMode,
      dumbbellWeightMode: exercise.dumbbellWeightMode,
      primaryMuscle: exercise.primaryMuscle,
    },
    sessions: sessionsInput,
    userBodyWeightKg,
    limit,
  });

  return {
    exercise,
    ...computed,
  };
}

/**
 * Returns lifetime workout stats for the Profile header card:
 * completed sessions count, lifetime total volume (kg), total PR count,
 * and consecutive local calendar-week streak.
 */
export function getLifetimeProfileStats(
  referenceDateMs = Date.now(),
): LifetimeProfileStats {
  const db = getDatabase();

  const summaryRow = db.getFirstSync<{
    sessions_count: number;
    total_volume_kg: number;
  }>(
    `SELECT
       COUNT(*) AS sessions_count,
       COALESCE(SUM(total_volume_kg), 0) AS total_volume_kg
     FROM workout_sessions
     WHERE status = 'completed';`,
  );

  const prRow = db.getFirstSync<{ pr_count: number }>(
    `SELECT COUNT(*) AS pr_count
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
       AND ss.is_completed = 1
       AND ss.set_type != 'W'
       AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1);`,
  );

  const sessionDates = db.getAllSync<{ started_at_ms: number }>(
    `SELECT started_at_ms
     FROM workout_sessions
     WHERE status = 'completed'
     ORDER BY started_at_ms DESC;`,
  );

  const weeklyStreakWeeks = calculateWeeklyStreak(
    sessionDates.map((row) => row.started_at_ms),
    referenceDateMs,
  );

  return {
    completedSessionsCount: summaryRow?.sessions_count ?? 0,
    totalVolumeKg: Math.round((summaryRow?.total_volume_kg ?? 0) * 100) / 100,
    totalPrCount: prRow?.pr_count ?? 0,
    weeklyStreakWeeks,
  };
}

interface CompletedSessionSnapshotRow {
  id: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  manual_duration_sec: number | null;
  total_volume_kg: number;
  working_sets_count: number;
  pr_count: number;
}

/**
 * Loads lightweight completed session snapshots for Profile Overview period filtering
 * and Mon-Sun weekly goal calculations (called inside focus effects, never in render).
 */
export function getCompletedSessionSnapshots(): ProfileSessionSnapshot[] {
  const db = getDatabase();
  const rows = db.getAllSync<CompletedSessionSnapshotRow>(
    `SELECT
       ws.id,
       ws.started_at_ms,
       ws.ended_at_ms,
       ws.manual_duration_sec,
       ws.total_volume_kg,
       ws.working_sets_count,
       (
         SELECT COUNT(*)
         FROM session_sets ss
         INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
         WHERE se.session_id = ws.id
           AND se.is_skipped = 0
           AND ss.is_completed = 1
           AND ss.set_type != 'W'
           AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1)
       ) AS pr_count
     FROM workout_sessions ws
     WHERE ws.status = 'completed'
     ORDER BY ws.started_at_ms DESC;`,
  );

  return rows.map((row) => ({
    id: row.id,
    startedAtMs: row.started_at_ms,
    durationSec: resolveSessionDurationSec(
      row.started_at_ms,
      row.ended_at_ms,
      row.manual_duration_sec,
    ),
    totalVolumeKg: row.total_volume_kg,
    workingSetsCount: row.working_sets_count,
    prCount: row.pr_count ?? 0,
  }));
}

interface RecentPrQueryRow {
  set_id: string;
  session_id: string;
  exercise_id: string;
  exercise_name: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  primary_muscle: string;
  weight_unit_override: string | null;
  started_at_ms: number;
  completed_at_ms: number | null;
  set_type: string;
  side: string;
  parent_set_id: string | null;
  weight_kg: number | null;
  reps: number | null;
  is_pr_weight: number;
  is_pr_e1rm: number;
  is_pr_set_volume: number;
}

/**
 * Loads the most recent Personal Records across completed sessions (excluding warmups).
 */
export function getRecentPersonalRecords(limit = 3): RecentPrItem[] {
  const db = getDatabase();
  const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<RecentPrQueryRow>(
    `SELECT
       ss.id AS set_id,
       ws.id AS session_id,
       e.id AS exercise_id,
       e.name AS exercise_name,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       e.primary_muscle,
       se.weight_unit_override,
       ws.started_at_ms,
       ss.completed_at_ms,
       ss.set_type,
       ss.side,
       ss.parent_set_id,
       ss.weight_kg,
       ss.reps,
       ss.is_pr_weight,
       ss.is_pr_e1rm,
       ss.is_pr_set_volume
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
       AND ss.is_completed = 1
       AND ss.set_type != 'W'
       AND (ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1)
     ORDER BY
       ws.started_at_ms DESC,
       COALESCE(ss.completed_at_ms, ws.started_at_ms) DESC,
       se.sort_order DESC,
       ss.set_order DESC
     LIMIT ?;`,
    [safeLimit],
  );

  const items: RecentPrItem[] = [];
  for (const row of rows) {
    const exerciseMeta: VolumeExerciseInput = {
      trackingMode: row.tracking_mode as TrackingMode,
      dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
      primaryMuscle: row.primary_muscle,
    };
    const reps = row.reps !== null && Number.isFinite(row.reps) ? row.reps : 0;
    const effectiveLoadKg = roundClean(
      getEffectiveLoadKg(
        { weightKg: row.weight_kg, side: row.side as Side },
        exerciseMeta,
        userBodyWeightKg,
      ),
      2,
    );
    const e1rmKg =
      reps > 0 ? estimateE1RM(effectiveLoadKg, reps) : null;
    const setVolumeKg = roundClean(
      calculateSetVolumeKg(
        {
          setType: row.set_type as SetType,
          weightKg: row.weight_kg,
          reps: row.reps,
          isCompleted: true,
          parentSetId: row.parent_set_id,
          side: row.side as Side,
        },
        exerciseMeta,
        userBodyWeightKg,
      ),
      2,
    );

    let prKind: RecentPrKind = 'weight';
    let valueKg = effectiveLoadKg;
    if (row.is_pr_e1rm === 1 && e1rmKg !== null && e1rmKg > 0) {
      prKind = 'e1rm';
      valueKg = e1rmKg;
    } else if (row.is_pr_weight === 1 && effectiveLoadKg > 0) {
      prKind = 'weight';
      valueKg = effectiveLoadKg;
    } else if (row.is_pr_set_volume === 1 && setVolumeKg > 0) {
      prKind = 'set_volume';
      valueKg = setVolumeKg;
    }

    items.push({
      setId: row.set_id,
      sessionId: row.session_id,
      exerciseId: row.exercise_id,
      exerciseName: row.exercise_name,
      achievedAtMs: row.started_at_ms,
      prKind,
      valueKg,
      weightUnitOverride: normalizeUnitOverride(row.weight_unit_override),
    });
  }

  return items;
}

interface PerformedExerciseQueryRow {
  exercise_id: string;
  exercise_name: string;
  primary_muscle: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  latest_unit_override: string | null;
  is_favorite: number | null;
  sessions_count: number;
  pr_count: number;
  last_performed_at_ms: number;
}

interface ExercisePrTrendQueryRow {
  session_id: string;
  session_title: string;
  started_at_ms: number;
  set_type: string;
  side: string;
  parent_set_id: string | null;
  weight_kg: number | null;
  reps: number | null;
  is_completed: number;
}

/**
 * Lists all exercises performed at least once in completed sessions with valid
 * non-warmup working sets (excluding timed and cardio exercises), ordered by
 * most recently performed first.
 */
export function getPerformedExercisesForPrTrend(): PerformedExerciseSummary[] {
  const db = getDatabase();
  const userBodyWeightKg = getLatestBodyWeightKg();
  const hasBodyWeight =
    userBodyWeightKg !== null &&
    Number.isFinite(userBodyWeightKg) &&
    userBodyWeightKg > 0;

  const loadCondition = hasBodyWeight
    ? `((ss.weight_kg IS NOT NULL AND ss.weight_kg > 0) OR (e.tracking_mode = 'bodyweight' AND (? + COALESCE(ss.weight_kg, 0)) > 0))`
    : `(ss.weight_kg IS NOT NULL AND ss.weight_kg > 0)`;
  const params: SQLiteBindValue[] = hasBodyWeight ? [userBodyWeightKg] : [];

  const rows = db.getAllSync<PerformedExerciseQueryRow>(
    `SELECT
       e.id AS exercise_id,
       e.name AS exercise_name,
       e.primary_muscle,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       e.is_favorite,
       (
         SELECT se2.weight_unit_override
         FROM session_exercises se2
         INNER JOIN workout_sessions ws2 ON ws2.id = se2.session_id
         WHERE se2.exercise_id = e.id
           AND se2.is_skipped = 0
           AND ws2.status = 'completed'
         ORDER BY ws2.started_at_ms DESC
         LIMIT 1
       ) AS latest_unit_override,
       COUNT(DISTINCT ws.id) AS sessions_count,
       SUM(
         CASE
           WHEN ss.is_pr_weight = 1 OR ss.is_pr_e1rm = 1 OR ss.is_pr_set_volume = 1
           THEN 1
           ELSE 0
         END
       ) AS pr_count,
       MAX(ws.started_at_ms) AS last_performed_at_ms
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
       AND ss.is_completed = 1
       AND ss.set_type != 'W'
       AND e.tracking_mode NOT IN ('timed', 'cardio')
       AND ss.reps IS NOT NULL
       AND ss.reps > 0
       AND ${loadCondition}
     GROUP BY e.id
     ORDER BY last_performed_at_ms DESC, e.name ASC;`,
    params,
  );

  return rows.map((row) => ({
    exerciseId: row.exercise_id,
    exerciseName: row.exercise_name,
    primaryMuscle: row.primary_muscle,
    trackingMode: row.tracking_mode as TrackingMode,
    dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
    weightUnitOverride: normalizeUnitOverride(row.latest_unit_override),
    sessionsCount: row.sessions_count,
    lastPerformedAtMs: row.last_performed_at_ms,
    isFavorite: row.is_favorite === 1,
    prCount: row.pr_count ?? 0,
  }));
}

/**
 * Returns the chronological PR trend series (maxWeightKg & Epley estimated1rmKg)
 * per completed session for a single exercise, strictly excluding warmup ('W') sets.
 * Omit `maxPoints` to return the full history for client-side time-range filtering.
 */
export function getExercisePrTrend(
  exerciseId: string,
  maxPoints?: number,
): ExercisePrTrendSeries {
  const exercise = getExerciseById(exerciseId);
  if (!exercise) {
    return EMPTY_PR_TREND_SERIES;
  }

  const db = getDatabase();
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<ExercisePrTrendQueryRow>(
    `SELECT
       ws.id AS session_id,
       ws.title AS session_title,
       ws.started_at_ms,
       ss.set_type,
       ss.side,
       ss.parent_set_id,
       ss.weight_kg,
       ss.reps,
       ss.is_completed
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE se.exercise_id = ?
       AND se.is_skipped = 0
       AND ws.status = 'completed'
       AND ss.is_completed = 1
       AND ss.set_type != 'W'
     ORDER BY ws.started_at_ms ASC, se.sort_order ASC, ss.set_order ASC;`,
    [exerciseId],
  );

  const sets: ExerciseTrendSetRow[] = rows.map((row) => ({
    sessionId: row.session_id,
    sessionTitle: row.session_title,
    startedAtMs: row.started_at_ms,
    setType: row.set_type as SetType,
    side: row.side as Side,
    parentSetId: row.parent_set_id,
    weightKg: row.weight_kg,
    reps: row.reps,
    isCompleted: row.is_completed === 1,
  }));

  return buildExercisePrTrendSeries({
    exercise: {
      trackingMode: exercise.trackingMode,
      dumbbellWeightMode: exercise.dumbbellWeightMode,
      primaryMuscle: exercise.primaryMuscle,
    },
    sets,
    userBodyWeightKg,
    maxPoints,
  });
}

interface MuscleVolumeActivityQueryRow {
  session_exercise_id: string;
  session_id: string;
  started_at_ms: number;
  exercise_id: string;
  exercise_name: string;
  primary_muscle: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  set_type: string;
  side: string;
  parent_set_id: string | null;
  weight_kg: number | null;
  reps: number | null;
  is_completed: number;
}

/**
 * Loads completed resistance session-exercise entries over the requested lookback window
 * (default 35 days, covering current week Mon–Sun, rolling 7d, and rolling 30d)
 * so Profile Analisi can switch periods and inspect exercise drill-downs purely in memory.
 */
export function getMuscleVolumeAnalysisSource(
  lookbackDays = 35,
  referenceDateMs = Date.now(),
): {
  readonly entries: MuscleVolumeSessionExerciseInput[];
  readonly userBodyWeightKg: number | null;
} {
  const db = getDatabase();
  const safeDays = Math.max(7, Math.min(365, Math.floor(lookbackDays)));
  const sinceMs = referenceDateMs - safeDays * 24 * 60 * 60 * 1000;
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<MuscleVolumeActivityQueryRow>(
    `SELECT
       se.id AS session_exercise_id,
       ws.id AS session_id,
       ws.started_at_ms,
       e.id AS exercise_id,
       e.name AS exercise_name,
       e.primary_muscle,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       ss.set_type,
       ss.side,
       ss.parent_set_id,
       ss.weight_kg,
       ss.reps,
       ss.is_completed
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND ws.started_at_ms >= ?
       AND se.is_skipped = 0
       AND ss.is_completed = 1
     ORDER BY ws.started_at_ms DESC, se.sort_order ASC, ss.set_order ASC;`,
    [sinceMs],
  );

  if (rows.length === 0) {
    return { entries: [], userBodyWeightKg };
  }

  const grouped = new Map<
    string,
    {
      sessionId: string;
      startedAtMs: number;
      exerciseId: string;
      exerciseName: string;
      primaryMuscle: string;
      trackingMode: TrackingMode;
      dumbbellWeightMode: DumbbellWeightMode;
      sets: {
        setType: SetType;
        weightKg: number | null;
        reps: number | null;
        isCompleted: boolean;
        parentSetId: string | null;
        side: Side;
      }[];
    }
  >();

  for (const row of rows) {
    let bucket = grouped.get(row.session_exercise_id);
    if (!bucket) {
      bucket = {
        sessionId: row.session_id,
        startedAtMs: row.started_at_ms,
        exerciseId: row.exercise_id,
        exerciseName: row.exercise_name,
        primaryMuscle: row.primary_muscle,
        trackingMode: row.tracking_mode as TrackingMode,
        dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
        sets: [],
      };
      grouped.set(row.session_exercise_id, bucket);
    }

    bucket.sets.push({
      setType: row.set_type as SetType,
      weightKg: row.weight_kg,
      reps: row.reps,
      isCompleted: row.is_completed === 1,
      parentSetId: row.parent_set_id,
      side: row.side as Side,
    });
  }

  return {
    entries: Array.from(grouped.values()),
    userBodyWeightKg,
  };
}

interface PrBoardSetQueryRow {
  session_id: string;
  started_at_ms: number;
  exercise_id: string;
  exercise_name: string;
  primary_muscle: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  is_favorite: number | null;
  weight_unit_override: string | null;
  side: string;
  weight_kg: number | null;
  reps: number | null;
  is_pr_weight: number;
  is_pr_e1rm: number;
  is_pr_set_volume: number;
}

/**
 * Loads per-exercise PR Board candidates across completed non-warmup sets,
 * computing effective loads and Epley 1RM via `src/domain/volume.ts` and `src/domain/prs.ts`.
 */
export function getPrBoardCandidates(): PrBoardCandidate[] {
  const db = getDatabase();
  const userBodyWeightKg = getLatestBodyWeightKg();

  const rows = db.getAllSync<PrBoardSetQueryRow>(
    `SELECT
       ws.id AS session_id,
       ws.started_at_ms,
       e.id AS exercise_id,
       e.name AS exercise_name,
       e.primary_muscle,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       e.is_favorite,
       se.weight_unit_override,
       ss.side,
       ss.weight_kg,
       ss.reps,
       ss.is_pr_weight,
       ss.is_pr_e1rm,
       ss.is_pr_set_volume
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
       AND ss.is_completed = 1
       AND ss.set_type != 'W'
       AND e.tracking_mode NOT IN ('timed', 'cardio')
       AND ss.reps IS NOT NULL
       AND ss.reps > 0
     ORDER BY ws.started_at_ms ASC, se.sort_order ASC, ss.set_order ASC;`,
  );

  if (rows.length === 0) {
    return [];
  }

  const byExercise = new Map<
    string,
    {
      exerciseId: string;
      exerciseName: string;
      primaryMuscle: string;
      isFavorite: boolean;
      sessionIds: Set<string>;
      prCount: number;
      bestEstimated1rmKg: number | null;
      bestEstimated1rmAtMs: number | null;
      bestWeightKg: number | null;
      bestWeightAtMs: number | null;
      latestUnitOverride: WeightUnit | null;
    }
  >();

  for (const row of rows) {
    const reps = row.reps !== null && Number.isFinite(row.reps) ? row.reps : 0;
    if (reps <= 0) {
      continue;
    }

    const exerciseMeta: VolumeExerciseInput = {
      trackingMode: row.tracking_mode as TrackingMode,
      dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
      primaryMuscle: row.primary_muscle,
    };

    const effectiveLoadKg = roundClean(
      getEffectiveLoadKg(
        { weightKg: row.weight_kg, side: row.side as Side },
        exerciseMeta,
        userBodyWeightKg,
      ),
      2,
    );

    if (!Number.isFinite(effectiveLoadKg) || effectiveLoadKg <= 0) {
      continue;
    }

    const e1rmKg = estimateE1RM(effectiveLoadKg, reps);
    const hasPrFlag =
      row.is_pr_weight === 1 ||
      row.is_pr_e1rm === 1 ||
      row.is_pr_set_volume === 1;

    let bucket = byExercise.get(row.exercise_id);
    if (!bucket) {
      bucket = {
        exerciseId: row.exercise_id,
        exerciseName: row.exercise_name,
        primaryMuscle: row.primary_muscle,
        isFavorite: row.is_favorite === 1,
        sessionIds: new Set<string>(),
        prCount: 0,
        bestEstimated1rmKg: null,
        bestEstimated1rmAtMs: null,
        bestWeightKg: null,
        bestWeightAtMs: null,
        latestUnitOverride: normalizeUnitOverride(row.weight_unit_override),
      };
      byExercise.set(row.exercise_id, bucket);
    }

    bucket.sessionIds.add(row.session_id);
    bucket.latestUnitOverride = normalizeUnitOverride(row.weight_unit_override);
    if (hasPrFlag) {
      bucket.prCount += 1;
    }

    if (
      bucket.bestWeightKg === null ||
      effectiveLoadKg > bucket.bestWeightKg ||
      (effectiveLoadKg === bucket.bestWeightKg &&
        (bucket.bestWeightAtMs === null ||
          row.started_at_ms >= bucket.bestWeightAtMs))
    ) {
      bucket.bestWeightKg = effectiveLoadKg;
      bucket.bestWeightAtMs = row.started_at_ms;
    }

    if (
      e1rmKg !== null &&
      e1rmKg > 0 &&
      (bucket.bestEstimated1rmKg === null ||
        e1rmKg > bucket.bestEstimated1rmKg ||
        (e1rmKg === bucket.bestEstimated1rmKg &&
          (bucket.bestEstimated1rmAtMs === null ||
            row.started_at_ms >= bucket.bestEstimated1rmAtMs)))
    ) {
      bucket.bestEstimated1rmKg = e1rmKg;
      bucket.bestEstimated1rmAtMs = row.started_at_ms;
    }
  }

  const candidates: PrBoardCandidate[] = [];
  for (const bucket of byExercise.values()) {
    const achievedAtMs =
      bucket.bestEstimated1rmKg !== null
        ? bucket.bestEstimated1rmAtMs
        : bucket.bestWeightAtMs;

    if (achievedAtMs === null) {
      continue;
    }

    candidates.push({
      exerciseId: bucket.exerciseId,
      exerciseName: bucket.exerciseName,
      primaryMuscle: bucket.primaryMuscle,
      isFavorite: bucket.isFavorite,
      sessionsCount: bucket.sessionIds.size,
      prCount: bucket.prCount,
      bestEstimated1rmKg: bucket.bestEstimated1rmKg,
      bestWeightKg: bucket.bestWeightKg,
      achievedAtMs,
      weightUnitOverride: bucket.latestUnitOverride,
    });
  }

  return candidates;
}

interface MesocycleSessionQueryRow {
  id: string;
  started_at_ms: number;
  ended_at_ms: number | null;
  manual_duration_sec: number | null;
  total_volume_kg: number;
  working_sets_count: number;
}

interface MesocycleSetQueryRow {
  session_id: string;
  started_at_ms: number;
  session_exercise_id: string;
  exercise_id: string;
  exercise_name: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  primary_muscle: string;
  weight_unit_override: string | null;
  set_id: string;
  parent_set_id: string | null;
  set_type: string;
  side: string;
  weight_kg: number | null;
  reps: number | null;
  is_pr_weight: number;
  is_pr_e1rm: number;
  is_pr_set_volume: number;
}

export interface MesocycleReportQueryResult {
  readonly sessions: readonly MesocycleReportSessionInput[];
  readonly prEvents: readonly MesocycleReportPrEvent[];
  readonly userBodyWeightKg: number | null;
}

/**
 * Loads completed sessions, non-skipped resistance sets, and PR events inside
 * the given mesocycle date window for `buildMesocycleReport`.
 * Invoke exclusively inside effects or user actions (never in component render).
 */
export function getMesocycleReportData(
  mesocycle: Mesocycle,
  referenceNowMs = Date.now(),
): MesocycleReportQueryResult {
  const db = getDatabase();
  const userBodyWeightKg = getLatestBodyWeightKg();

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(mesocycle.start_date.trim());
  const windowStartMs = match
    ? new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        0,
        0,
        0,
        0,
      ).getTime()
    : mesocycle.created_at;
  const windowEndMs =
    mesocycle.completed_at !== null && Number.isFinite(mesocycle.completed_at)
      ? Math.max(windowStartMs, mesocycle.completed_at)
      : Math.max(windowStartMs, referenceNowMs);

  const sessionRows = db.getAllSync<MesocycleSessionQueryRow>(
    `SELECT
       ws.id,
       ws.started_at_ms,
       ws.ended_at_ms,
       ws.manual_duration_sec,
       ws.total_volume_kg,
       ws.working_sets_count
     FROM workout_sessions ws
     WHERE ws.status = 'completed'
       AND ws.started_at_ms >= ?
       AND ws.started_at_ms <= ?
     ORDER BY ws.started_at_ms ASC;`,
    [windowStartMs, windowEndMs],
  );

  if (sessionRows.length === 0) {
    return {
      sessions: [],
      prEvents: [],
      userBodyWeightKg,
    };
  }

  const setRows = db.getAllSync<MesocycleSetQueryRow>(
    `SELECT
       ws.id AS session_id,
       ws.started_at_ms,
       se.id AS session_exercise_id,
       e.id AS exercise_id,
       e.name AS exercise_name,
       e.tracking_mode,
       e.dumbbell_weight_mode,
       e.primary_muscle,
       se.weight_unit_override,
       ss.id AS set_id,
       ss.parent_set_id,
       ss.set_type,
       ss.side,
       ss.weight_kg,
       ss.reps,
       ss.is_pr_weight,
       ss.is_pr_e1rm,
       ss.is_pr_set_volume
     FROM session_sets ss
     INNER JOIN session_exercises se ON se.id = ss.session_exercise_id
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     INNER JOIN exercises e ON e.id = se.exercise_id
     WHERE ws.status = 'completed'
       AND ws.started_at_ms >= ?
       AND ws.started_at_ms <= ?
       AND se.is_skipped = 0
       AND ss.is_completed = 1
     ORDER BY ws.started_at_ms ASC, se.sort_order ASC, ss.set_order ASC;`,
    [windowStartMs, windowEndMs],
  );

  const exercisesBySession = new Map<
    string,
    Map<
      string,
      {
        exerciseId: string;
        exerciseName: string;
        trackingMode: TrackingMode;
        dumbbellWeightMode: DumbbellWeightMode | undefined;
        primaryMuscle: string;
        weightUnitOverride: WeightUnit | null;
        sets: MesocycleReportSetInput[];
      }
    >
  >();
  const prEvents: MesocycleReportPrEvent[] = [];

  for (const row of setRows) {
    if (
      row.set_type !== 'W' &&
      (row.is_pr_weight === 1 ||
        row.is_pr_e1rm === 1 ||
        row.is_pr_set_volume === 1)
    ) {
      prEvents.push({
        id: row.set_id,
        sessionId: row.session_id,
        achievedAtMs: row.started_at_ms,
      });
    }

    let sessionExMap = exercisesBySession.get(row.session_id);
    if (!sessionExMap) {
      sessionExMap = new Map();
      exercisesBySession.set(row.session_id, sessionExMap);
    }

    let exBucket = sessionExMap.get(row.session_exercise_id);
    if (!exBucket) {
      exBucket = {
        exerciseId: row.exercise_id,
        exerciseName: row.exercise_name,
        trackingMode: row.tracking_mode as TrackingMode,
        dumbbellWeightMode: normalizeDumbbellMode(row.dumbbell_weight_mode),
        primaryMuscle: row.primary_muscle,
        weightUnitOverride: normalizeUnitOverride(row.weight_unit_override),
        sets: [],
      };
      sessionExMap.set(row.session_exercise_id, exBucket);
    }

    exBucket.sets.push({
      setType: row.set_type as SetType,
      weightKg: row.weight_kg,
      reps: row.reps,
      isCompleted: true,
      side: row.side as Side,
      parentSetId: row.parent_set_id,
    });
  }

  const sessions: MesocycleReportSessionInput[] = sessionRows.map((row) => {
    const exMap = exercisesBySession.get(row.id);
    const exercises: MesocycleReportSessionExercise[] = exMap
      ? Array.from(exMap.values())
      : [];
    return {
      id: row.id,
      status: 'completed',
      startedAtMs: row.started_at_ms,
      endedAtMs: row.ended_at_ms,
      durationSec: resolveSessionDurationSec(
        row.started_at_ms,
        row.ended_at_ms,
        row.manual_duration_sec,
      ),
      totalVolumeKg: row.total_volume_kg,
      workingSetsCount: row.working_sets_count,
      exercises,
    };
  });

  return {
    sessions,
    prEvents,
    userBodyWeightKg,
  };
}
