import { getDatabase } from '@/db/client';
import {
  computeEarlyDeloadUpdate,
  validateMesocycleInput,
  type Mesocycle,
  type MesocycleInput,
  type MesocycleStatus,
} from '@/domain/mesocycle';
import { generateUuidV4 } from '@/utils/uuid';

interface MesocycleDbRow {
  id: string;
  name: string;
  start_date: string;
  planned_weeks: number;
  include_deload: number;
  starting_rir: number;
  ending_rir: number;
  status: string;
  notes: string | null;
  created_at: number;
  completed_at: number | null;
}

export type UpdateMesocyclePatch = Partial<MesocycleInput>;

function normalizeStatus(raw: string): MesocycleStatus {
  if (raw === 'active' || raw === 'completed' || raw === 'archived') {
    return raw;
  }
  return 'completed';
}

function mapMesocycleRow(row: MesocycleDbRow): Mesocycle {
  return {
    id: row.id,
    name: row.name,
    start_date: row.start_date,
    planned_weeks: row.planned_weeks,
    include_deload: row.include_deload === 1,
    starting_rir: row.starting_rir,
    ending_rir: row.ending_rir,
    status: normalizeStatus(row.status),
    notes: row.notes,
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
}

/**
 * Lists all mesocycles with the active block first, followed by completed/archived newest-first.
 */
export function listMesocycles(): Mesocycle[] {
  const db = getDatabase();
  const rows = db.getAllSync<MesocycleDbRow>(
    `SELECT
       id,
       name,
       start_date,
       planned_weeks,
       include_deload,
       starting_rir,
       ending_rir,
       status,
       notes,
       created_at,
       completed_at
     FROM mesocycles
     ORDER BY
       CASE status
         WHEN 'active' THEN 0
         WHEN 'completed' THEN 1
         ELSE 2
       END ASC,
       COALESCE(completed_at, created_at) DESC,
       created_at DESC;`,
  );
  return rows.map(mapMesocycleRow);
}

export function getMesocycleById(id: string): Mesocycle | null {
  const db = getDatabase();
  const row = db.getFirstSync<MesocycleDbRow>(
    `SELECT
       id,
       name,
       start_date,
       planned_weeks,
       include_deload,
       starting_rir,
       ending_rir,
       status,
       notes,
       created_at,
       completed_at
     FROM mesocycles
     WHERE id = ?
     LIMIT 1;`,
    [id],
  );
  return row ? mapMesocycleRow(row) : null;
}

export function getActiveMesocycle(): Mesocycle | null {
  const db = getDatabase();
  const row = db.getFirstSync<MesocycleDbRow>(
    `SELECT
       id,
       name,
       start_date,
       planned_weeks,
       include_deload,
       starting_rir,
       ending_rir,
       status,
       notes,
       created_at,
       completed_at
     FROM mesocycles
     WHERE status = 'active'
     ORDER BY created_at DESC
     LIMIT 1;`,
  );
  return row ? mapMesocycleRow(row) : null;
}

/**
 * Creates a new active mesocycle. Enforces the single-active invariant by
 * automatically marking any previous active mesocycle as `'completed'`.
 */
export function createMesocycle(input: MesocycleInput): Mesocycle {
  const validation = validateMesocycleInput(input);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const db = getDatabase();
  const nowMs = Date.now();
  const id = generateUuidV4();
  const v = validation.value;

  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE mesocycles
       SET status = 'completed',
           completed_at = COALESCE(completed_at, ?)
       WHERE status = 'active';`,
      [nowMs],
    );

    db.runSync(
      `INSERT INTO mesocycles (
         id,
         name,
         start_date,
         planned_weeks,
         include_deload,
         starting_rir,
         ending_rir,
         status,
         notes,
         created_at,
         completed_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, NULL);`,
      [
        id,
        v.name,
        v.start_date,
        v.planned_weeks,
        v.include_deload ? 1 : 0,
        v.starting_rir,
        v.ending_rir,
        v.notes,
        nowMs,
      ],
    );
  });

  return {
    id,
    name: v.name,
    start_date: v.start_date,
    planned_weeks: v.planned_weeks,
    include_deload: v.include_deload,
    starting_rir: v.starting_rir,
    ending_rir: v.ending_rir,
    status: 'active',
    notes: v.notes,
    created_at: nowMs,
    completed_at: null,
  };
}

/**
 * Updates an existing mesocycle after validating merged fields.
 */
export function updateMesocycle(
  id: string,
  patch: UpdateMesocyclePatch,
): Mesocycle {
  const existing = getMesocycleById(id);
  if (!existing) {
    throw new Error('Mesociclo non trovato.');
  }

  const merged: MesocycleInput = {
    name: patch.name ?? existing.name,
    start_date: patch.start_date ?? existing.start_date,
    planned_weeks: patch.planned_weeks ?? existing.planned_weeks,
    include_deload: patch.include_deload ?? existing.include_deload,
    starting_rir: patch.starting_rir ?? existing.starting_rir,
    ending_rir: patch.ending_rir ?? existing.ending_rir,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
  };

  const validation = validateMesocycleInput(merged);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const v = validation.value;
  const db = getDatabase();
  db.runSync(
    `UPDATE mesocycles
     SET name = ?,
         start_date = ?,
         planned_weeks = ?,
         include_deload = ?,
         starting_rir = ?,
         ending_rir = ?,
         notes = ?
     WHERE id = ?;`,
    [
      v.name,
      v.start_date,
      v.planned_weeks,
      v.include_deload ? 1 : 0,
      v.starting_rir,
      v.ending_rir,
      v.notes,
      id,
    ],
  );

  return {
    ...existing,
    name: v.name,
    start_date: v.start_date,
    planned_weeks: v.planned_weeks,
    include_deload: v.include_deload,
    starting_rir: v.starting_rir,
    ending_rir: v.ending_rir,
    notes: v.notes,
  };
}

/**
 * Transitions the active mesocycle into its deload week immediately (or extends
 * an elapsed non-deload block with a final deload week).
 */
export function startDeloadEarly(
  referenceDate: Date = new Date(),
): Mesocycle | null {
  const active = getActiveMesocycle();
  if (!active) {
    return null;
  }

  const patch = computeEarlyDeloadUpdate(active, referenceDate);
  const db = getDatabase();
  db.runSync(
    `UPDATE mesocycles
     SET start_date = ?,
         planned_weeks = ?,
         include_deload = ?
     WHERE id = ?;`,
    [
      patch.start_date,
      patch.planned_weeks,
      patch.include_deload ? 1 : 0,
      active.id,
    ],
  );

  return {
    ...active,
    start_date: patch.start_date,
    planned_weeks: patch.planned_weeks,
    include_deload: patch.include_deload,
  };
}

/**
 * Completes the currently active mesocycle with a UTC timestamp.
 */
export function completeActiveMesocycle(): Mesocycle | null {
  const active = getActiveMesocycle();
  if (!active) {
    return null;
  }

  const nowMs = Date.now();
  const db = getDatabase();
  db.runSync(
    `UPDATE mesocycles
     SET status = 'completed',
         completed_at = COALESCE(completed_at, ?)
     WHERE status = 'active';`,
    [nowMs],
  );

  return {
    ...active,
    status: 'completed',
    completed_at: active.completed_at ?? nowMs,
  };
}

/**
 * Permanently deletes a mesocycle by ID.
 */
export function deleteMesocycle(id: string): void {
  const db = getDatabase();
  db.runSync('DELETE FROM mesocycles WHERE id = ?;', [id]);
}
