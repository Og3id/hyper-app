import { getDatabase } from '@/db/client';
import type {
  BodyMeasurement,
  ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';

interface BodyMeasurementRow {
  id: string;
  recorded_at_ms: number;
  body_weight_kg: number | null;
  body_fat_pct: number | null;
  lean_mass_kg: number | null;
  neck_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  shoulders_cm: number | null;
  hips_cm: number | null;
  glutes_cm: number | null;
  arm_left_cm: number | null;
  arm_right_cm: number | null;
  thigh_left_cm: number | null;
  thigh_right_cm: number | null;
  arm_cm: number | null;
  forearm_cm: number | null;
  thigh_cm: number | null;
  calf_cm: number | null;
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

function toPositiveFiniteOrNull(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value;
}

function mapMeasurementRow(row: BodyMeasurementRow): BodyMeasurement | null {
  const weightKg = toPositiveFiniteOrNull(row.body_weight_kg);
  const bodyFatPct = toPositiveFiniteOrNull(row.body_fat_pct);
  const leanMassKg = toPositiveFiniteOrNull(row.lean_mass_kg);
  const neckCm = toPositiveFiniteOrNull(row.neck_cm);
  const shouldersCm = toPositiveFiniteOrNull(row.shoulders_cm);
  const chestCm = toPositiveFiniteOrNull(row.chest_cm);
  const armCm = toPositiveFiniteOrNull(
    row.arm_cm ?? row.arm_right_cm ?? row.arm_left_cm,
  );
  const forearmCm = toPositiveFiniteOrNull(row.forearm_cm);
  const waistCm = toPositiveFiniteOrNull(row.waist_cm);
  const hipsCm = toPositiveFiniteOrNull(row.hips_cm);
  const glutesCm = toPositiveFiniteOrNull(row.glutes_cm);
  const thighCm = toPositiveFiniteOrNull(
    row.thigh_cm ?? row.thigh_right_cm ?? row.thigh_left_cm,
  );
  const calfCm = toPositiveFiniteOrNull(row.calf_cm);

  const hasAnyMetric =
    weightKg !== null ||
    bodyFatPct !== null ||
    leanMassKg !== null ||
    neckCm !== null ||
    shouldersCm !== null ||
    chestCm !== null ||
    armCm !== null ||
    forearmCm !== null ||
    waistCm !== null ||
    hipsCm !== null ||
    glutesCm !== null ||
    thighCm !== null ||
    calfCm !== null;

  if (!hasAnyMetric) {
    return null;
  }

  return {
    id: row.id,
    recordedAtMs: row.recorded_at_ms,
    weightKg,
    bodyFatPct,
    leanMassKg,
    neckCm,
    shouldersCm,
    chestCm,
    armCm,
    forearmCm,
    waistCm,
    hipsCm,
    glutesCm,
    thighCm,
    calfCm,
    note: row.notes,
    createdAtMs: row.created_at_ms ?? row.recorded_at_ms,
  };
}

/**
 * Lists body measurements ordered newest-first (including weightless
 * circumference-only or body-fat-only measurements).
 */
export function listMeasurements(limit?: number): BodyMeasurement[] {
  const db = getDatabase();
  const hasLimit =
    limit !== undefined && Number.isFinite(limit) && Math.floor(limit) > 0;

  const baseSelect = `SELECT
           id,
           recorded_at_ms,
           body_weight_kg,
           body_fat_pct,
           lean_mass_kg,
           neck_cm,
           chest_cm,
           waist_cm,
           shoulders_cm,
           hips_cm,
           glutes_cm,
           arm_left_cm,
           arm_right_cm,
           thigh_left_cm,
           thigh_right_cm,
           arm_cm,
           forearm_cm,
           thigh_cm,
           calf_cm,
           notes,
           created_at_ms
         FROM body_measurements
         ORDER BY recorded_at_ms DESC, COALESCE(created_at_ms, recorded_at_ms) DESC`;

  const rows = hasLimit
    ? db.getAllSync<BodyMeasurementRow>(`${baseSelect} LIMIT ?;`, [
        Math.min(1000, Math.floor(limit)),
      ])
    : db.getAllSync<BodyMeasurementRow>(`${baseSelect};`);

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
         body_fat_pct,
         lean_mass_kg,
         neck_cm,
         chest_cm,
         waist_cm,
         shoulders_cm,
         hips_cm,
         glutes_cm,
         arm_cm,
         forearm_cm,
         thigh_cm,
         calf_cm,
         notes,
         created_at_ms
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         recorded_at_ms = excluded.recorded_at_ms,
         body_weight_kg = excluded.body_weight_kg,
         body_fat_pct = excluded.body_fat_pct,
         lean_mass_kg = excluded.lean_mass_kg,
         neck_cm = excluded.neck_cm,
         chest_cm = excluded.chest_cm,
         waist_cm = excluded.waist_cm,
         shoulders_cm = excluded.shoulders_cm,
         hips_cm = excluded.hips_cm,
         glutes_cm = excluded.glutes_cm,
         arm_cm = excluded.arm_cm,
         forearm_cm = excluded.forearm_cm,
         thigh_cm = excluded.thigh_cm,
         calf_cm = excluded.calf_cm,
         notes = excluded.notes;`,
      [
        id,
        recordedAtMs,
        params.weightKg,
        params.bodyFatPct,
        params.leanMassKg,
        params.neckCm,
        params.chestCm,
        params.waistCm,
        params.shouldersCm,
        params.hipsCm,
        params.glutesCm,
        params.armCm,
        params.forearmCm,
        params.thighCm,
        params.calfCm,
        note,
        nowMs,
      ],
    );
  });

  return {
    id,
    recordedAtMs,
    weightKg: params.weightKg,
    bodyFatPct: params.bodyFatPct,
    leanMassKg: params.leanMassKg,
    neckCm: params.neckCm,
    shouldersCm: params.shouldersCm,
    chestCm: params.chestCm,
    armCm: params.armCm,
    forearmCm: params.forearmCm,
    waistCm: params.waistCm,
    hipsCm: params.hipsCm,
    glutesCm: params.glutesCm,
    thighCm: params.thighCm,
    calfCm: params.calfCm,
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
