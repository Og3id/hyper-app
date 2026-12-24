import { getDatabase } from '@/db/client';
import {
  isValidProgressPhotoPose,
  type ProgressPhoto,
  type ValidatedProgressPhotoInput,
} from '@/domain/progressPhotos';

interface ProgressPhotoRow {
  id: string;
  taken_date: string;
  pose: string;
  file_uri: string;
  weight_kg: number | null;
  notes: string | null;
  created_at: number;
}

export interface InsertProgressPhotoParams extends ValidatedProgressPhotoInput {
  readonly id?: string;
  readonly created_at?: number;
}

export function generateProgressPhotoId(nowMs: number = Date.now()): string {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `pp_${nowMs}_${randomSuffix}`;
}

function mapProgressPhotoRow(row: ProgressPhotoRow): ProgressPhoto | null {
  if (
    !row.id ||
    !row.taken_date ||
    !row.file_uri ||
    !isValidProgressPhotoPose(row.pose)
  ) {
    return null;
  }

  const weightKg =
    row.weight_kg !== null &&
    Number.isFinite(row.weight_kg) &&
    row.weight_kg > 0
      ? row.weight_kg
      : null;

  return {
    id: row.id,
    taken_date: row.taken_date,
    pose: row.pose,
    file_uri: row.file_uri,
    weight_kg: weightKg,
    notes: row.notes,
    created_at: Number.isFinite(row.created_at) ? row.created_at : 0,
  };
}

/**
 * Lists all local progress photos ordered by `taken_date` DESC, `created_at` DESC.
 */
export function listProgressPhotos(): ProgressPhoto[] {
  const db = getDatabase();
  const rows = db.getAllSync<ProgressPhotoRow>(
    `SELECT
       id,
       taken_date,
       pose,
       file_uri,
       weight_kg,
       notes,
       created_at
     FROM progress_photos
     ORDER BY taken_date DESC, created_at DESC;`,
  );

  const result: ProgressPhoto[] = [];
  for (const row of rows) {
    const mapped = mapProgressPhotoRow(row);
    if (mapped) {
      result.push(mapped);
    }
  }
  return result;
}

/**
 * Atomically inserts a progress photo record inside a SQLite transaction.
 */
export function insertProgressPhoto(
  params: InsertProgressPhotoParams,
): ProgressPhoto {
  const db = getDatabase();
  const nowMs = params.created_at ?? Date.now();
  const id = params.id ?? generateProgressPhotoId(nowMs);

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO progress_photos (
         id,
         taken_date,
         pose,
         file_uri,
         weight_kg,
         notes,
         created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        params.taken_date,
        params.pose,
        params.file_uri,
        params.weight_kg,
        params.notes,
        nowMs,
      ],
    );
  });

  return {
    id,
    taken_date: params.taken_date,
    pose: params.pose,
    file_uri: params.file_uri,
    weight_kg: params.weight_kg,
    notes: params.notes,
    created_at: nowMs,
  };
}

/**
 * Atomically deletes a progress photo record by ID and returns the removed row
 * (so the caller can clean up the corresponding file on disk).
 */
export function deleteProgressPhotoRecord(id: string): ProgressPhoto | null {
  const db = getDatabase();
  let deletedRow: ProgressPhoto | null = null;

  db.withTransactionSync(() => {
    const existing = db.getFirstSync<ProgressPhotoRow>(
      `SELECT
         id,
         taken_date,
         pose,
         file_uri,
         weight_kg,
         notes,
         created_at
       FROM progress_photos
       WHERE id = ?;`,
      [id],
    );
    if (!existing) {
      return;
    }
    const result = db.runSync('DELETE FROM progress_photos WHERE id = ?;', [
      id,
    ]);
    if (result.changes > 0) {
      deletedRow = mapProgressPhotoRow(existing);
    }
  });

  return deletedRow;
}
