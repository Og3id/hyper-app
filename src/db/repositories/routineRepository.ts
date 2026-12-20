import type { SQLiteDatabase } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import { getExerciseById } from '@/db/repositories/exerciseRepository';
import {
  parseRawNotesList,
  serializeNotesList,
} from '@/domain/exerciseNotes';
import {
  countRoutineSetsSummary,
  extractTopRoutineMuscles,
  parseTargetSetsJson,
  serializeTargetSetsJson,
} from '@/domain/routines';
import type { WeightUnit } from '@/domain/units';
import type {
  MuscleKey,
  RoutineDetail,
  RoutineExerciseItem,
  RoutineFolder,
  RoutineSummary,
  RoutineTargetSet,
  SaveRoutineInput,
  SetType,
  Side,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

export const UNASSIGNED_FOLDER_ID = '__unassigned_routines__';

const FOLDER_ORDER_SETTING_KEY = 'routine_folder_order';
const ROUTINE_NOTES_SETTING_KEY = 'routine_day_notes';

interface WorkoutTemplateRow {
  id: string;
  name: string;
  description: string | null;
  category: string;
  is_active: number;
  is_preset: number;
  archived_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
  routine_count?: number;
}

interface TemplateDayRow {
  id: string;
  template_id: string;
  template_name: string;
  name: string;
  sort_order: number;
  last_completed_at_ms: number | null;
  derived_last_completed_at_ms?: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

interface TemplateExerciseRow {
  id: string;
  template_day_id: string;
  exercise_id: string;
  sort_order: number;
  superset_group_id: string | null;
  rest_sec: number;
  warmup_rest_sec: number;
  myo_rest_sec: number;
  weight_unit_override: string | null;
  recurring_notes: string | null;
  template_notes?: string | null;
  target_sets_json: string;
}

interface SessionExerciseCopyRow {
  id: string;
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

interface SessionSetCopyRow {
  id: string;
  parent_set_id: string | null;
  set_order: number;
  set_type: string;
  side: string;
  weight_kg: number | null;
  reps: number | null;
  rir: number | null;
  duration_sec: number | null;
  distance_m: number | null;
  is_completed: number;
}

interface SettingValueRow {
  value_json: string;
}

interface MaxOrderRow {
  max_order: number | null;
}

function normalizeUnitOverride(raw: string | null): WeightUnit | null {
  return raw === 'kg' || raw === 'lb' ? raw : null;
}

function ensureUnassignedFolder(db: SQLiteDatabase, nowMs: number): void {
  db.runSync(
    `INSERT OR IGNORE INTO workout_templates (
      id,
      name,
      description,
      category,
      is_active,
      is_preset,
      archived_at_ms,
      created_at_ms,
      updated_at_ms
    ) VALUES (?, 'Senza scheda', NULL, 'unassigned', 0, 0, NULL, ?, ?);`,
    [UNASSIGNED_FOLDER_ID, nowMs, nowMs],
  );
}

function readFolderOrder(db: SQLiteDatabase): string[] {
  const row = db.getFirstSync<SettingValueRow>(
    'SELECT value_json FROM app_settings WHERE key = ?;',
    [FOLDER_ORDER_SETTING_KEY],
  );
  if (!row) {
    return [];
  }
  try {
    const parsed = JSON.parse(row.value_json);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (item): item is string =>
        typeof item === 'string' &&
        item.trim().length > 0 &&
        item !== UNASSIGNED_FOLDER_ID,
    );
  } catch {
    return [];
  }
}

function writeFolderOrder(
  db: SQLiteDatabase,
  order: readonly string[],
  nowMs: number,
): void {
  const unique = Array.from(
    new Set(
      order.filter(
        (id) => id.trim().length > 0 && id !== UNASSIGNED_FOLDER_ID,
      ),
    ),
  );
  db.runSync(
    `INSERT INTO app_settings (key, value_json, updated_at_ms)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at_ms = excluded.updated_at_ms;`,
    [FOLDER_ORDER_SETTING_KEY, JSON.stringify(unique), nowMs],
  );
}

function readRoutineNotesMap(db: SQLiteDatabase): Record<string, string> {
  const row = db.getFirstSync<SettingValueRow>(
    'SELECT value_json FROM app_settings WHERE key = ?;',
    [ROUTINE_NOTES_SETTING_KEY],
  );
  if (!row) {
    return {};
  }
  try {
    const parsed = JSON.parse(row.value_json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.trim().length > 0) {
        result[key] = value.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeRoutineNote(
  db: SQLiteDatabase,
  routineId: string,
  note: string | null | undefined,
  nowMs: number,
): void {
  const currentMap = readRoutineNotesMap(db);
  const trimmed = note?.trim() ?? '';
  if (trimmed.length > 0) {
    currentMap[routineId] = trimmed;
  } else {
    delete currentMap[routineId];
  }

  db.runSync(
    `INSERT INTO app_settings (key, value_json, updated_at_ms)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at_ms = excluded.updated_at_ms;`,
    [ROUTINE_NOTES_SETTING_KEY, JSON.stringify(currentMap), nowMs],
  );
}

function resolveTargetTemplateId(
  db: SQLiteDatabase,
  folderId: string | null | undefined,
  nowMs: number,
): string {
  ensureUnassignedFolder(db, nowMs);

  if (!folderId || folderId === UNASSIGNED_FOLDER_ID) {
    return UNASSIGNED_FOLDER_ID;
  }

  const existing = db.getFirstSync<{ id: string }>(
    'SELECT id FROM workout_templates WHERE id = ? AND archived_at_ms IS NULL;',
    [folderId],
  );

  return existing ? existing.id : UNASSIGNED_FOLDER_ID;
}

function reindexRoutinesInTemplate(db: SQLiteDatabase, templateId: string): void {
  const rows = db.getAllSync<{ id: string }>(
    `SELECT id
     FROM template_days
     WHERE template_id = ?
     ORDER BY sort_order ASC, created_at_ms ASC;`,
    [templateId],
  );

  rows.forEach((row, index) => {
    db.runSync('UPDATE template_days SET sort_order = ? WHERE id = ?;', [
      index,
      row.id,
    ]);
  });
}

function normalizeSupersetGroupsForSave(
  exercises: SaveRoutineInput['exercises'],
): (string | null)[] {
  const counts = new Map<string, number>();
  for (const ex of exercises) {
    if (ex.supersetGroupId) {
      counts.set(ex.supersetGroupId, (counts.get(ex.supersetGroupId) ?? 0) + 1);
    }
  }
  return exercises.map((ex) => {
    if (!ex.supersetGroupId) {
      return null;
    }
    return (counts.get(ex.supersetGroupId) ?? 0) >= 2
      ? ex.supersetGroupId
      : null;
  });
}

export function getAllFolders(): RoutineFolder[] {
  const db = getDatabase();
  const rows = db.getAllSync<WorkoutTemplateRow>(
    `SELECT
       wt.*,
       (
         SELECT COUNT(*)
         FROM template_days td
         WHERE td.template_id = wt.id
       ) AS routine_count
     FROM workout_templates wt
     WHERE wt.id != ?
       AND wt.archived_at_ms IS NULL
     ORDER BY wt.created_at_ms ASC;`,
    [UNASSIGNED_FOLDER_ID],
  );

  const savedOrder = readFolderOrder(db);
  const orderIndexMap = new Map<string, number>();
  savedOrder.forEach((id, idx) => {
    orderIndexMap.set(id, idx);
  });

  const sortedRows = [...rows].sort((a, b) => {
    const idxA = orderIndexMap.get(a.id);
    const idxB = orderIndexMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) {
      return idxA - idxB;
    }
    if (idxA !== undefined) {
      return -1;
    }
    if (idxB !== undefined) {
      return 1;
    }
    return a.created_at_ms - b.created_at_ms;
  });

  return sortedRows.map((row, index) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    isActive: row.is_active === 1,
    isPreset: row.is_preset === 1,
    sortOrder: index,
    routineCount: row.routine_count ?? 0,
    createdAtMs: row.created_at_ms,
    updatedAtMs: row.updated_at_ms,
  }));
}

export function createFolder(
  name: string,
  description?: string | null,
  category = 'strength',
): RoutineFolder {
  const trimmedName = name.trim();
  if (trimmedName.length === 0) {
    throw new Error('Inserisci un nome valido per la scheda.');
  }

  const db = getDatabase();
  const id = generateUuidV4();
  const nowMs = Date.now();
  const normalizedDescription =
    description && description.trim().length > 0 ? description.trim() : null;

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO workout_templates (
        id,
        name,
        description,
        category,
        is_active,
        is_preset,
        archived_at_ms,
        created_at_ms,
        updated_at_ms
      ) VALUES (?, ?, ?, ?, 0, 0, NULL, ?, ?);`,
      [id, trimmedName, normalizedDescription, category, nowMs, nowMs],
    );

    const existingOrder = readFolderOrder(db);
    writeFolderOrder(db, [...existingOrder, id], nowMs);
  });

  const created = getAllFolders().find((folder) => folder.id === id);
  if (!created) {
    throw new Error('Impossibile creare la scheda.');
  }
  return created;
}

export function renameFolder(
  folderId: string,
  name: string,
  description?: string | null,
): RoutineFolder {
  if (folderId === UNASSIGNED_FOLDER_ID) {
    throw new Error('La sezione predefinita non può essere rinominata.');
  }

  const trimmedName = name.trim();
  if (trimmedName.length === 0) {
    throw new Error('Inserisci un nome valido per la scheda.');
  }

  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    if (description !== undefined) {
      const normalizedDescription =
        description && description.trim().length > 0 ? description.trim() : null;
      db.runSync(
        `UPDATE workout_templates
         SET name = ?,
             description = ?,
             updated_at_ms = ?
         WHERE id = ? AND id != ?;`,
        [trimmedName, normalizedDescription, nowMs, folderId, UNASSIGNED_FOLDER_ID],
      );
    } else {
      db.runSync(
        `UPDATE workout_templates
         SET name = ?,
             updated_at_ms = ?
         WHERE id = ? AND id != ?;`,
        [trimmedName, nowMs, folderId, UNASSIGNED_FOLDER_ID],
      );
    }
  });

  const updated = getAllFolders().find((folder) => folder.id === folderId);
  if (!updated) {
    throw new Error('Scheda non trovata.');
  }
  return updated;
}

export function reorderFolders(orderedFolderIds: readonly string[]): RoutineFolder[] {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const existingRows = db.getAllSync<{ id: string }>(
      `SELECT id
       FROM workout_templates
       WHERE id != ? AND archived_at_ms IS NULL;`,
      [UNASSIGNED_FOLDER_ID],
    );
    const validIds = new Set(existingRows.map((row) => row.id));
    const nextOrder = orderedFolderIds.filter((id) => validIds.has(id));
    for (const row of existingRows) {
      if (!nextOrder.includes(row.id)) {
        nextOrder.push(row.id);
      }
    }
    writeFolderOrder(db, nextOrder, nowMs);
  });

  return getAllFolders();
}

export function moveFolderOrder(
  folderId: string,
  direction: 'up' | 'down',
): RoutineFolder[] {
  const folders = getAllFolders();
  const currentIndex = folders.findIndex((item) => item.id === folderId);
  if (currentIndex < 0) {
    return folders;
  }
  const targetIndex =
    direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= folders.length) {
    return folders;
  }

  const nextIds = folders.map((item) => item.id);
  const [moved] = nextIds.splice(currentIndex, 1);
  nextIds.splice(targetIndex, 0, moved);
  return reorderFolders(nextIds);
}

/**
 * Deletes a Program/Folder safely without FK crashes or accidental cascade deletion:
 * detaches any routines in that folder by moving them to the reserved unassigned bucket first.
 */
export function deleteFolder(folderId: string): void {
  if (folderId === UNASSIGNED_FOLDER_ID) {
    return;
  }

  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    ensureUnassignedFolder(db, nowMs);

    const routinesToMove = db.getAllSync<{ id: string }>(
      `SELECT id
       FROM template_days
       WHERE template_id = ?
       ORDER BY sort_order ASC, created_at_ms ASC;`,
      [folderId],
    );

    if (routinesToMove.length > 0) {
      const orderRow = db.getFirstSync<MaxOrderRow>(
        'SELECT MAX(sort_order) AS max_order FROM template_days WHERE template_id = ?;',
        [UNASSIGNED_FOLDER_ID],
      );
      let nextOrder = (orderRow?.max_order ?? -1) + 1;

      for (const routine of routinesToMove) {
        db.runSync(
          `UPDATE template_days
           SET template_id = ?,
               sort_order = ?,
               updated_at_ms = ?
           WHERE id = ?;`,
          [UNASSIGNED_FOLDER_ID, nextOrder, nowMs, routine.id],
        );
        nextOrder += 1;
      }
    }

    db.runSync(
      'DELETE FROM workout_templates WHERE id = ? AND id != ?;',
      [folderId, UNASSIGNED_FOLDER_ID],
    );

    const existingOrder = readFolderOrder(db);
    writeFolderOrder(
      db,
      existingOrder.filter((id) => id !== folderId),
      nowMs,
    );
  });
}

export function getAllRoutinesWithSummary(): RoutineSummary[] {
  const db = getDatabase();
  const folders = getAllFolders();
  const folderOrderMap = new Map<string, number>();
  folders.forEach((folder, idx) => {
    folderOrderMap.set(folder.id, idx);
  });

  const notesMap = readRoutineNotesMap(db);

  const dayRows = db.getAllSync<TemplateDayRow>(
    `SELECT
       td.id,
       td.template_id,
       wt.name AS template_name,
       td.name,
       td.sort_order,
       td.last_completed_at_ms,
       (
         SELECT MAX(COALESCE(ws.ended_at_ms, ws.started_at_ms))
         FROM workout_sessions ws
         WHERE ws.template_day_id = td.id
           AND ws.status = 'completed'
       ) AS derived_last_completed_at_ms,
       td.created_at_ms,
       td.updated_at_ms
     FROM template_days td
     INNER JOIN workout_templates wt ON wt.id = td.template_id
     WHERE wt.archived_at_ms IS NULL
     ORDER BY td.sort_order ASC, td.created_at_ms ASC;`,
  );

  if (dayRows.length === 0) {
    return [];
  }

  const allExerciseRows = db.getAllSync<TemplateExerciseRow>(
    `SELECT *
     FROM template_exercises
     ORDER BY sort_order ASC;`,
  );

  const exercisesByDayId = new Map<string, TemplateExerciseRow[]>();
  for (const exRow of allExerciseRows) {
    const bucket = exercisesByDayId.get(exRow.template_day_id);
    if (bucket) {
      bucket.push(exRow);
    } else {
      exercisesByDayId.set(exRow.template_day_id, [exRow]);
    }
  }

  const summaries: RoutineSummary[] = dayRows.map((day) => {
    const exRows = exercisesByDayId.get(day.id) ?? [];
    const previewNames: string[] = [];
    const muscles: MuscleKey[] = [];
    const setsInputs: {
      trackingMode: ReturnType<typeof getExerciseById> extends infer T
        ? T extends { trackingMode: infer M }
          ? M
          : never
        : never;
      targetSets: RoutineTargetSet[];
    }[] = [];

    for (const exRow of exRows) {
      const exerciseMeta = getExerciseById(exRow.exercise_id);
      if (!exerciseMeta) {
        continue;
      }
      previewNames.push(exerciseMeta.name);
      muscles.push(exerciseMeta.primaryMuscle);
      setsInputs.push({
        trackingMode: exerciseMeta.trackingMode,
        targetSets: parseTargetSetsJson(exRow.target_sets_json, exRow.id),
      });
    }

    const { totalSetsCount, workingSetsCount } =
      countRoutineSetsSummary(setsInputs);
    const isUnassigned = day.template_id === UNASSIGNED_FOLDER_ID;

    const storedLast = day.last_completed_at_ms ?? null;
    const derivedLast = day.derived_last_completed_at_ms ?? null;
    const lastPerformedAtMs =
      storedLast !== null && derivedLast !== null
        ? Math.max(storedLast, derivedLast)
        : (derivedLast ?? storedLast);

    return {
      id: day.id,
      folderId: isUnassigned ? null : day.template_id,
      folderName: isUnassigned ? null : day.template_name,
      name: day.name,
      notes: notesMap[day.id] ?? null,
      sortOrder: day.sort_order,
      exerciseCount: previewNames.length,
      totalSetsCount,
      workingSetsCount,
      exercisePreviewNames: previewNames.slice(0, 4),
      primaryMuscles: extractTopRoutineMuscles(muscles, 3),
      lastPerformedAtMs,
      createdAtMs: day.created_at_ms,
      updatedAtMs: day.updated_at_ms,
    };
  });

  summaries.sort((a, b) => {
    const rankA =
      a.folderId !== null
        ? (folderOrderMap.get(a.folderId) ?? Number.MAX_SAFE_INTEGER - 1)
        : Number.MAX_SAFE_INTEGER;
    const rankB =
      b.folderId !== null
        ? (folderOrderMap.get(b.folderId) ?? Number.MAX_SAFE_INTEGER - 1)
        : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) {
      return rankA - rankB;
    }
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.createdAtMs - b.createdAtMs;
  });

  return summaries;
}

export function getRoutineById(routineId: string): RoutineDetail | null {
  const db = getDatabase();
  const dayRow = db.getFirstSync<TemplateDayRow>(
    `SELECT
       td.id,
       td.template_id,
       wt.name AS template_name,
       td.name,
       td.sort_order,
       td.last_completed_at_ms,
       (
         SELECT MAX(COALESCE(ws.ended_at_ms, ws.started_at_ms))
         FROM workout_sessions ws
         WHERE ws.template_day_id = td.id
           AND ws.status = 'completed'
       ) AS derived_last_completed_at_ms,
       td.created_at_ms,
       td.updated_at_ms
     FROM template_days td
     INNER JOIN workout_templates wt ON wt.id = td.template_id
     WHERE td.id = ?
       AND wt.archived_at_ms IS NULL;`,
    [routineId],
  );

  if (!dayRow) {
    return null;
  }

  const notesMap = readRoutineNotesMap(db);
  const exerciseRows = db.getAllSync<TemplateExerciseRow>(
    `SELECT *
     FROM template_exercises
     WHERE template_day_id = ?
     ORDER BY sort_order ASC;`,
    [routineId],
  );

  const exercises: RoutineExerciseItem[] = [];
  for (const row of exerciseRows) {
    const exerciseMeta = getExerciseById(row.exercise_id);
    if (!exerciseMeta) {
      continue;
    }

    const resolvedTemplateNotes =
      row.template_notes ?? row.recurring_notes ?? null;

    exercises.push({
      id: row.id,
      routineId: row.template_day_id,
      exerciseId: row.exercise_id,
      sortOrder: row.sort_order,
      supersetGroupId: row.superset_group_id,
      restSec: row.rest_sec,
      warmupRestSec: row.warmup_rest_sec,
      myoRestSec: row.myo_rest_sec,
      weightUnitOverride: normalizeUnitOverride(row.weight_unit_override),
      recurringNotes: resolvedTemplateNotes,
      templateNotes: resolvedTemplateNotes,
      targetSets: parseTargetSetsJson(row.target_sets_json, row.id),
      exercise: exerciseMeta,
    });
  }

  const isUnassigned = dayRow.template_id === UNASSIGNED_FOLDER_ID;
  const storedLast = dayRow.last_completed_at_ms ?? null;
  const derivedLast = dayRow.derived_last_completed_at_ms ?? null;
  const lastPerformedAtMs =
    storedLast !== null && derivedLast !== null
      ? Math.max(storedLast, derivedLast)
      : (derivedLast ?? storedLast);

  return {
    id: dayRow.id,
    folderId: isUnassigned ? null : dayRow.template_id,
    folderName: isUnassigned ? null : dayRow.template_name,
    name: dayRow.name,
    notes: notesMap[dayRow.id] ?? null,
    sortOrder: dayRow.sort_order,
    lastPerformedAtMs,
    createdAtMs: dayRow.created_at_ms,
    updatedAtMs: dayRow.updated_at_ms,
    exercises,
  };
}

export function saveRoutine(payload: SaveRoutineInput): RoutineDetail {
  const trimmedName = payload.name.trim();
  if (trimmedName.length === 0) {
    throw new Error('Inserisci un nome per la seduta.');
  }

  const db = getDatabase();
  const nowMs = Date.now();
  let savedId = payload.id?.trim() || generateUuidV4();

  db.withTransactionSync(() => {
    const targetTemplateId = resolveTargetTemplateId(
      db,
      payload.folderId,
      nowMs,
    );

    const existingDay = payload.id
      ? db.getFirstSync<{
          id: string;
          template_id: string;
          sort_order: number;
        }>(
          'SELECT id, template_id, sort_order FROM template_days WHERE id = ?;',
          [payload.id],
        )
      : null;

    if (existingDay) {
      savedId = existingDay.id;
      const folderChanged = existingDay.template_id !== targetTemplateId;
      let nextSortOrder = existingDay.sort_order;

      if (folderChanged) {
        const orderRow = db.getFirstSync<MaxOrderRow>(
          'SELECT MAX(sort_order) AS max_order FROM template_days WHERE template_id = ?;',
          [targetTemplateId],
        );
        nextSortOrder = (orderRow?.max_order ?? -1) + 1;
      }

      db.runSync(
        `UPDATE template_days
         SET template_id = ?,
             name = ?,
             sort_order = ?,
             updated_at_ms = ?
         WHERE id = ?;`,
        [targetTemplateId, trimmedName, nextSortOrder, nowMs, savedId],
      );

      if (folderChanged) {
        reindexRoutinesInTemplate(db, existingDay.template_id);
      }

      db.runSync('DELETE FROM template_exercises WHERE template_day_id = ?;', [
        savedId,
      ]);
    } else {
      const orderRow = db.getFirstSync<MaxOrderRow>(
        'SELECT MAX(sort_order) AS max_order FROM template_days WHERE template_id = ?;',
        [targetTemplateId],
      );
      const nextSortOrder = (orderRow?.max_order ?? -1) + 1;

      db.runSync(
        `INSERT INTO template_days (
          id,
          template_id,
          name,
          sort_order,
          last_completed_at_ms,
          created_at_ms,
          updated_at_ms
        ) VALUES (?, ?, ?, ?, NULL, ?, ?);`,
        [savedId, targetTemplateId, trimmedName, nextSortOrder, nowMs, nowMs],
      );
    }

    const normalizedSupersets = normalizeSupersetGroupsForSave(
      payload.exercises,
    );
    let insertOrder = 0;

    payload.exercises.forEach((item, idx) => {
      const exerciseMeta = getExerciseById(item.exerciseId);
      if (!exerciseMeta) {
        return;
      }

      const templateExerciseId = item.id?.trim() || generateUuidV4();
      const restSec = Math.max(0, Math.round(item.restSec));
      const warmupRestSec = Math.max(0, Math.round(item.warmupRestSec));
      const myoRestSec = Math.max(0, Math.round(item.myoRestSec));
      const rawTemplateNotes =
        item.templateNotes !== undefined
          ? item.templateNotes
          : item.recurringNotes;
      const notes =
        rawTemplateNotes && rawTemplateNotes.trim().length > 0
          ? rawTemplateNotes.trim()
          : null;

      db.runSync(
        `INSERT INTO template_exercises (
          id,
          template_day_id,
          exercise_id,
          sort_order,
          superset_group_id,
          rest_sec,
          warmup_rest_sec,
          myo_rest_sec,
          weight_unit_override,
          recurring_notes,
          template_notes,
          target_sets_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          templateExerciseId,
          savedId,
          exerciseMeta.id,
          insertOrder,
          normalizedSupersets[idx] ?? null,
          restSec,
          warmupRestSec,
          myoRestSec,
          item.weightUnitOverride,
          notes,
          notes,
          serializeTargetSetsJson(item.targetSets),
        ],
      );

      insertOrder += 1;
    });

    writeRoutineNote(db, savedId, payload.notes, nowMs);
  });

  const saved = getRoutineById(savedId);
  if (!saved) {
    throw new Error('Impossibile salvare la seduta.');
  }
  return saved;
}

export function moveRoutineToFolder(
  routineId: string,
  targetFolderId: string | null,
): RoutineDetail {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const existing = db.getFirstSync<{ id: string; template_id: string }>(
      'SELECT id, template_id FROM template_days WHERE id = ?;',
      [routineId],
    );
    if (!existing) {
      throw new Error('Seduta non trovata.');
    }

    const nextTemplateId = resolveTargetTemplateId(db, targetFolderId, nowMs);
    if (existing.template_id === nextTemplateId) {
      return;
    }

    const orderRow = db.getFirstSync<MaxOrderRow>(
      'SELECT MAX(sort_order) AS max_order FROM template_days WHERE template_id = ?;',
      [nextTemplateId],
    );
    const nextSortOrder = (orderRow?.max_order ?? -1) + 1;

    db.runSync(
      `UPDATE template_days
       SET template_id = ?,
           sort_order = ?,
           updated_at_ms = ?
       WHERE id = ?;`,
      [nextTemplateId, nextSortOrder, nowMs, routineId],
    );

    reindexRoutinesInTemplate(db, existing.template_id);
  });

  const moved = getRoutineById(routineId);
  if (!moved) {
    throw new Error('Seduta non trovata.');
  }
  return moved;
}

export function duplicateRoutine(routineId: string): RoutineDetail {
  const source = getRoutineById(routineId);
  if (!source) {
    throw new Error('Seduta da duplicare non trovata.');
  }

  const supersetMap = new Map<string, string>();
  const clonedExercises = source.exercises.map((ex) => {
    let nextSupersetId: string | null = null;
    if (ex.supersetGroupId) {
      const existing = supersetMap.get(ex.supersetGroupId);
      if (existing) {
        nextSupersetId = existing;
      } else {
        const fresh = generateUuidV4();
        supersetMap.set(ex.supersetGroupId, fresh);
        nextSupersetId = fresh;
      }
    }

    const setIdMap = new Map<string, string>();
    const clonedSets: RoutineTargetSet[] = ex.targetSets.map((s) => {
      const newId = generateUuidV4();
      setIdMap.set(s.id, newId);
      return {
        ...s,
        id: newId,
        parentSetId: s.parentSetId ? (setIdMap.get(s.parentSetId) ?? null) : null,
      };
    });

    return {
      exerciseId: ex.exerciseId,
      supersetGroupId: nextSupersetId,
      restSec: ex.restSec,
      warmupRestSec: ex.warmupRestSec,
      myoRestSec: ex.myoRestSec,
      weightUnitOverride: ex.weightUnitOverride,
      recurringNotes: ex.templateNotes ?? ex.recurringNotes,
      templateNotes: ex.templateNotes ?? ex.recurringNotes,
      targetSets: clonedSets,
    };
  });

  return saveRoutine({
    folderId: source.folderId,
    name: `${source.name} (Copia)`,
    notes: source.notes,
    exercises: clonedExercises,
  });
}

export function deleteRoutine(routineId: string): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const existing = db.getFirstSync<{ id: string; template_id: string }>(
      'SELECT id, template_id FROM template_days WHERE id = ?;',
      [routineId],
    );
    if (!existing) {
      return;
    }

    db.runSync('DELETE FROM template_days WHERE id = ?;', [routineId]);
    writeRoutineNote(db, routineId, null, nowMs);
    reindexRoutinesInTemplate(db, existing.template_id);
  });
}

/**
 * Creates a reusable routine from a completed workout session, excluding skipped exercises.
 */
export function createRoutineFromSession(
  sessionId: string,
  name: string,
  folderId?: string | null,
): RoutineDetail {
  const db = getDatabase();
  const sessionRow = db.getFirstSync<{
    id: string;
    title: string;
    notes: string | null;
  }>(
    `SELECT id, title, notes
     FROM workout_sessions
     WHERE id = ?
       AND status = 'completed';`,
    [sessionId],
  );

  if (!sessionRow) {
    throw new Error('Sessione completata non trovata.');
  }

  const resolvedName = name.trim() || sessionRow.title.trim() || 'Nuova Seduta';

  const exerciseRows = db.getAllSync<SessionExerciseCopyRow>(
    `SELECT
       id,
       exercise_id,
       sort_order,
       superset_group_id,
       rest_sec,
       warmup_rest_sec,
       myo_rest_sec,
       weight_unit_override,
       notes,
       is_skipped
     FROM session_exercises
     WHERE session_id = ?
       AND is_skipped = 0
     ORDER BY sort_order ASC;`,
    [sessionId],
  );

  const supersetMap = new Map<string, string>();
  const exercisesPayload: SaveRoutineInput['exercises'][number][] = [];

  for (const exRow of exerciseRows) {
    const exerciseMeta = getExerciseById(exRow.exercise_id);
    if (!exerciseMeta) {
      continue;
    }

    const allSets = db.getAllSync<SessionSetCopyRow>(
      `SELECT
         id,
         parent_set_id,
         set_order,
         set_type,
         side,
         weight_kg,
         reps,
         rir,
         duration_sec,
         distance_m,
         is_completed
       FROM session_sets
       WHERE session_exercise_id = ?
       ORDER BY set_order ASC;`,
      [exRow.id],
    );

    const completedSets = allSets.filter((s) => s.is_completed === 1);
    const sourceSets = completedSets.length > 0 ? completedSets : allSets;

    const setIdMap = new Map<string, string>();
    const targetSets: RoutineTargetSet[] = sourceSets.map((s) => {
      const freshId = generateUuidV4();
      setIdMap.set(s.id, freshId);
      return {
        id: freshId,
        setType: s.set_type as SetType,
        side: s.side as Side,
        parentSetId: s.parent_set_id
          ? (setIdMap.get(s.parent_set_id) ?? null)
          : null,
        weightKg: s.weight_kg,
        reps: s.reps,
        repsMax: null,
        rir: s.rir,
        durationSec: s.duration_sec,
        distanceM: s.distance_m,
      };
    });

    if (targetSets.length === 0) {
      targetSets.push({
        id: generateUuidV4(),
        setType: 'N',
        side: exerciseMeta.isUnilateral ? 'left' : 'both',
        parentSetId: null,
        weightKg: null,
        reps:
          exerciseMeta.trackingMode === 'timed' ||
          exerciseMeta.trackingMode === 'cardio'
            ? null
            : 10,
        repsMax: null,
        rir: null,
        durationSec: exerciseMeta.trackingMode === 'timed' ? 45 : null,
        distanceM: null,
      });
    }

    let mappedSuperset: string | null = null;
    if (exRow.superset_group_id) {
      const existing = supersetMap.get(exRow.superset_group_id);
      if (existing) {
        mappedSuperset = existing;
      } else {
        const fresh = generateUuidV4();
        supersetMap.set(exRow.superset_group_id, fresh);
        mappedSuperset = fresh;
      }
    }

    exercisesPayload.push({
      exerciseId: exRow.exercise_id,
      supersetGroupId: mappedSuperset,
      restSec: exRow.rest_sec,
      warmupRestSec: exRow.warmup_rest_sec,
      myoRestSec: exRow.myo_rest_sec,
      weightUnitOverride: normalizeUnitOverride(exRow.weight_unit_override),
      recurringNotes: exRow.notes,
      targetSets,
    });
  }

  return saveRoutine({
    folderId: folderId ?? null,
    name: resolvedName,
    notes: sessionRow.notes,
    exercises: exercisesPayload,
  });
}

function mapSessionSetsToTargetSets(
  sourceSets: readonly SessionSetCopyRow[],
): RoutineTargetSet[] {
  const setIdMap = new Map<string, string>();
  return sourceSets.map((s) => {
    const freshId = generateUuidV4();
    setIdMap.set(s.id, freshId);
    return {
      id: freshId,
      setType: s.set_type as SetType,
      side: s.side as Side,
      parentSetId: s.parent_set_id
        ? (setIdMap.get(s.parent_set_id) ?? null)
        : null,
      weightKg: s.weight_kg,
      reps: s.reps,
      repsMax: null,
      rir: s.rir,
      durationSec: s.duration_sec,
      distanceM: s.distance_m,
    };
  });
}

/**
 * Atomically updates an existing routine template from a completed session:
 * - `targets_only`: updates target sets (weights, reps, duration, distance, working set count)
 *   only on exercises already present in the routine, preserving exercise list, order, and warm-ups.
 * - `full`: replaces exercises, order, supersets, and target sets to match the completed session.
 */
export function updateRoutineFromSession(
  routineId: string,
  sessionId: string,
  mode: 'targets_only' | 'full',
): RoutineDetail {
  const db = getDatabase();
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const existingDay = db.getFirstSync<{ id: string }>(
      'SELECT id FROM template_days WHERE id = ?;',
      [routineId],
    );
    if (!existingDay) {
      throw new Error('Seduta originale non trovata.');
    }

    const sessionRow = db.getFirstSync<{ id: string }>(
      `SELECT id
       FROM workout_sessions
       WHERE id = ?
         AND status = 'completed';`,
      [sessionId],
    );
    if (!sessionRow) {
      throw new Error('Sessione completata non trovata.');
    }

    const existingTemplateExercises = db.getAllSync<TemplateExerciseRow>(
      `SELECT *
       FROM template_exercises
       WHERE template_day_id = ?
       ORDER BY sort_order ASC;`,
      [routineId],
    );

    const sessionExerciseRows = db.getAllSync<SessionExerciseCopyRow>(
      `SELECT
         id,
         exercise_id,
         sort_order,
         superset_group_id,
         rest_sec,
         warmup_rest_sec,
         myo_rest_sec,
         weight_unit_override,
         notes,
         is_skipped
       FROM session_exercises
       WHERE session_id = ?
         AND is_skipped = 0
       ORDER BY sort_order ASC;`,
      [sessionId],
    );

    const setsBySessionExId = new Map<string, SessionSetCopyRow[]>();
    for (const sEx of sessionExerciseRows) {
      const sets = db.getAllSync<SessionSetCopyRow>(
        `SELECT
           id,
           parent_set_id,
           set_order,
           set_type,
           side,
           weight_kg,
           reps,
           rir,
           duration_sec,
           distance_m,
           is_completed
         FROM session_sets
         WHERE session_exercise_id = ?
         ORDER BY set_order ASC;`,
        [sEx.id],
      );
      setsBySessionExId.set(sEx.id, sets);
    }

    if (mode === 'targets_only') {
      const sessionBuckets = new Map<string, SessionExerciseCopyRow[]>();
      for (const sEx of sessionExerciseRows) {
        const bucket = sessionBuckets.get(sEx.exercise_id);
        if (bucket) {
          bucket.push(sEx);
        } else {
          sessionBuckets.set(sEx.exercise_id, [sEx]);
        }
      }

      const consumedIndex = new Map<string, number>();

      for (const tEx of existingTemplateExercises) {
        const bucket = sessionBuckets.get(tEx.exercise_id);
        const idx = consumedIndex.get(tEx.exercise_id) ?? 0;
        if (!bucket || idx >= bucket.length) {
          continue;
        }
        consumedIndex.set(tEx.exercise_id, idx + 1);
        const matchedSessionEx = bucket[idx];

        const allSessionSets = setsBySessionExId.get(matchedSessionEx.id) ?? [];
        const completedWorkingSets = allSessionSets.filter(
          (s) => s.is_completed === 1 && s.set_type !== 'W',
        );
        const fallbackWorkingSets =
          completedWorkingSets.length > 0
            ? completedWorkingSets
            : allSessionSets.filter((s) => s.set_type !== 'W');

        if (fallbackWorkingSets.length === 0) {
          continue;
        }

        const existingTargetSets = parseTargetSetsJson(
          tEx.target_sets_json,
          tEx.id,
        );
        const preservedWarmups = existingTargetSets.filter(
          (s) => s.setType === 'W',
        );
        const updatedWorkingTargets =
          mapSessionSetsToTargetSets(fallbackWorkingSets);
        const mergedTargetSets = [
          ...preservedWarmups,
          ...updatedWorkingTargets,
        ];

        db.runSync(
          `UPDATE template_exercises
           SET target_sets_json = ?
           WHERE id = ?;`,
          [serializeTargetSetsJson(mergedTargetSets), tEx.id],
        );
      }

      db.runSync(
        `UPDATE template_days
         SET updated_at_ms = ?
         WHERE id = ?;`,
        [nowMs, routineId],
      );
      return;
    }

    // mode === 'full'
    const existingNotesByExerciseId = new Map<string, string | null>();
    for (const tEx of existingTemplateExercises) {
      const preserved = tEx.template_notes ?? tEx.recurring_notes ?? null;
      if (!existingNotesByExerciseId.has(tEx.exercise_id) && preserved) {
        existingNotesByExerciseId.set(tEx.exercise_id, preserved);
      }
    }

    db.runSync('DELETE FROM template_exercises WHERE template_day_id = ?;', [
      routineId,
    ]);

    const supersetCounts = new Map<string, number>();
    for (const sEx of sessionExerciseRows) {
      if (sEx.superset_group_id) {
        supersetCounts.set(
          sEx.superset_group_id,
          (supersetCounts.get(sEx.superset_group_id) ?? 0) + 1,
        );
      }
    }

    const supersetMap = new Map<string, string>();
    let insertOrder = 0;

    for (const sEx of sessionExerciseRows) {
      const exerciseMeta = getExerciseById(sEx.exercise_id);
      if (!exerciseMeta) {
        continue;
      }

      const allSets = setsBySessionExId.get(sEx.id) ?? [];
      const completedSets = allSets.filter((s) => s.is_completed === 1);
      const sourceSets = completedSets.length > 0 ? completedSets : allSets;
      const targetSets = mapSessionSetsToTargetSets(sourceSets);

      if (targetSets.length === 0) {
        targetSets.push({
          id: generateUuidV4(),
          setType: 'N',
          side: exerciseMeta.isUnilateral ? 'left' : 'both',
          parentSetId: null,
          weightKg: null,
          reps:
            exerciseMeta.trackingMode === 'timed' ||
            exerciseMeta.trackingMode === 'cardio'
              ? null
              : 10,
          repsMax: null,
          rir: null,
          durationSec: exerciseMeta.trackingMode === 'timed' ? 45 : null,
          distanceM: null,
        });
      }

      let mappedSuperset: string | null = null;
      if (
        sEx.superset_group_id &&
        (supersetCounts.get(sEx.superset_group_id) ?? 0) >= 2
      ) {
        const existingMapped = supersetMap.get(sEx.superset_group_id);
        if (existingMapped) {
          mappedSuperset = existingMapped;
        } else {
          const fresh = generateUuidV4();
          supersetMap.set(sEx.superset_group_id, fresh);
          mappedSuperset = fresh;
        }
      }

      const notes = existingNotesByExerciseId.get(sEx.exercise_id) ?? null;

      db.runSync(
        `INSERT INTO template_exercises (
          id,
          template_day_id,
          exercise_id,
          sort_order,
          superset_group_id,
          rest_sec,
          warmup_rest_sec,
          myo_rest_sec,
          weight_unit_override,
          recurring_notes,
          template_notes,
          target_sets_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          generateUuidV4(),
          routineId,
          exerciseMeta.id,
          insertOrder,
          mappedSuperset,
          Math.max(0, Math.round(sEx.rest_sec)),
          Math.max(0, Math.round(sEx.warmup_rest_sec)),
          Math.max(0, Math.round(sEx.myo_rest_sec)),
          normalizeUnitOverride(sEx.weight_unit_override),
          notes,
          notes,
          serializeTargetSetsJson(targetSets),
        ],
      );

      insertOrder += 1;
    }

    db.runSync(
      `UPDATE template_days
       SET updated_at_ms = ?
       WHERE id = ?;`,
      [nowMs, routineId],
    );
  });

  const updated = getRoutineById(routineId);
  if (!updated) {
    throw new Error('Impossibile aggiornare la seduta.');
  }
  return updated;
}

export function updateTemplateExerciseNotes(
  templateExerciseId: string,
  templateNotes: string | readonly string[] | null,
): string | null {
  const db = getDatabase();
  const normalized = serializeNotesList(parseRawNotesList(templateNotes));

  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE template_exercises
       SET template_notes = ?,
           recurring_notes = ?
       WHERE id = ?;`,
      [normalized, normalized, templateExerciseId],
    );
  });

  return normalized;
}
