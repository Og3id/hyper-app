import { getDatabase } from '@/db/client';
import type {
  BodyMeasurement,
  ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';

interface BodyMeasurementRow {
  id: string;
  recorded_at_ms: number;
  body_weight_kg: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  arm_left_cm: number | null;
  arm_right_cm: number | null;
  thigh_left_cm: number | null;
  thigh_right_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  notes: string | null;
  created_at_ms: number | null;
}

export interface SaveBodyMeasurementParams extends ValidatedBodyMeasurementInput {
  readonly id?: string;
}

function generateMeasurementId(nowMs: number): string {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `bm_${nowMs}_${randomSuffix}`;
}

function mapMeasurementRow(row: BodyMeasurementRow): BodyMeasurement | null {
  if (
    row.body_weight_kg === null ||
    !Number.isFinite(row.body_weight_kg) ||
    row.body_weight_kg <= 0
  ) {
    return null;
  }

  return {
    id: row.id,
    recordedAtMs: row.recorded_at_ms,
    weightKg: row.body_weight_kg,
    waistCm: row.waist_cm,
    chestCm: row.chest_cm,
    armCm: row.arm_cm ?? row.arm_right_cm ?? row.arm_left_cm ?? null,
    thighCm: row.thigh_cm ?? row.thigh_right_cm ?? row.thigh_left_cm ?? null,
    note: row.notes,
    createdAtMs: row.created_at_ms ?? row.recorded_at_ms,
  };
}

/**
 * Lists body measurements ordered newest-first.
 */
export function listMeasurements(limit?: number): BodyMeasurement[] {
  const db = getDatabase();
  const hasLimit =
    limit !== undefined && Number.isFinite(limit) && Math.floor(limit) > 0;

  const rows = hasLimit
    ? db.getAllSync<BodyMeasurementRow>(
        `SELECT
           id,
           recorded_at_ms,
           body_weight_kg,
           chest_cm,
           waist_cm,
           arm_left_cm,
           arm_right_cm,
           thigh_left_cm,
           thigh_right_cm,
           arm_cm,
           thigh_cm,
           notes,
           created_at_ms
         FROM body_measurements
         WHERE body_weight_kg IS NOT NULL AND body_weight_kg > 0
         ORDER BY recorded_at_ms DESC, COALESCE(created_at_ms, recorded_at_ms) DESC
         LIMIT ?;`,
        [Math.min(500, Math.floor(limit))],
      )
    : db.getAllSync<BodyMeasurementRow>(
        `SELECT
           id,
           recorded_at_ms,
           body_weight_kg,
           chest_cm,
           waist_cm,
           arm_left_cm,
           arm_right_cm,
           thigh_left_cm,
           thigh_right_cm,
           arm_cm,
           thigh_cm,
           notes,
           created_at_ms
         FROM body_measurements
         WHERE body_weight_kg IS NOT NULL AND body_weight_kg > 0
         ORDER BY recorded_at_ms DESC, COALESCE(created_at_ms, recorded_at_ms) DESC;`,
      );

  const result: BodyMeasurement[] = [];
  for (const row of rows) {
    const mapped = mapMeasurementRow(row);
    if (mapped) {
      result.push(mapped);
    }
  }
  return result;
}

/**
 * Atomically inserts or updates a body measurement row inside a SQLite transaction.
 */
export function saveMeasurement(
  params: SaveBodyMeasurementParams,
): BodyMeasurement {
  const db = getDatabase();
  const nowMs = Date.now();
  const id = params.id ?? generateMeasurementId(nowMs);
  const recordedAtMs = params.recordedAtMs;
  const note =
    params.note !== null && params.note.trim().length > 0
      ? params.note.trim()
      : null;

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO body_measurements (
         id,
         recorded_at_ms,
         body_weight_kg,
         chest_cm,
         waist_cm,
         arm_cm,
         thigh_cm,
         notes,
         created_at_ms
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         recorded_at_ms = excluded.recorded_at_ms,
         body_weight_kg = excluded.body_weight_kg,
         chest_cm = excluded.chest_cm,
         waist_cm = excluded.waist_cm,
         arm_cm = excluded.arm_cm,
         thigh_cm = excluded.thigh_cm,
         notes = excluded.notes;`,
      [
        id,
        recordedAtMs,
        params.weightKg,
        params.chestCm,
        params.waistCm,
        params.armCm,
        params.thighCm,
        note,
        nowMs,
      ],
    );
  });

  return {
    id,
    recordedAtMs,
    weightKg: params.weightKg,
    waistCm: params.waistCm,
    chestCm: params.chestCm,
    armCm: params.armCm,
    thighCm: params.thighCm,
    note,
    createdAtMs: nowMs,
  };
}

/**
 * Atomically deletes a body measurement by ID inside a SQLite transaction.
 */
export function deleteMeasurement(id: string): boolean {
  const db = getDatabase();
  let deleted = false;

  db.withTransactionSync(() => {
    const result = db.runSync(
      'DELETE FROM body_measurements WHERE id = ?;',
      [id],
    );
    deleted = result.changes > 0;
  });

  return deleted;
}
