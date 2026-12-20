import type { SQLiteBindValue } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import {
  parseRawNotesList,
  serializeNotesList,
} from '@/domain/exerciseNotes';
import {
  TAXONOMY,
  normalizeEquipmentKey,
  normalizeMuscleKey,
  normalizeSecondaryMuscles,
  normalizeTrainingTypeKey,
  type CustomExerciseInput,
  type DisciplineKey,
  type DumbbellWeightMode,
  type EquipmentKey,
  type Exercise,
  type ExerciseFilterParams,
  type MuscleKey,
  type TrackingMode,
  type TrainingTypeKey,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

interface ExerciseRow {
  id: string;
  name: string;
  discipline: string;
  training_type?: string | null;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  is_unilateral: number;
  primary_muscle: string;
  secondary_muscles_json: string;
  sub_muscles_json?: string | null;
  equipment: string;
  instructions_json: string;
  tips_json: string;
  default_rest_sec: number;
  default_warmup_rest_sec: number;
  media_poster_key: string | null;
  media_video_url: string | null;
  is_custom: number;
  is_favorite?: number | null;
  pinned_notes?: string | null;
  created_at_ms: number;
  updated_at_ms: number;
}

interface CountRow {
  count: number;
}

interface IdRow {
  id: string;
}

interface FavoriteRow {
  is_favorite: number;
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function mapRowToExercise(row: ExerciseRow): Exercise {
  const primaryMuscle = normalizeMuscleKey(row.primary_muscle);
  const secondaryMuscles = normalizeSecondaryMuscles(
    parseStringArray(row.secondary_muscles_json),
    primaryMuscle,
  );
  const subMuscles = row.sub_muscles_json
    ? parseStringArray(row.sub_muscles_json)
    : [];
  const equipment = normalizeEquipmentKey(row.equipment, { name: row.name });
  const trainingType = normalizeTrainingTypeKey(row.training_type, {
    discipline: row.discipline,
    trackingMode: row.tracking_mode,
    name: row.name,
  });

  return {
    id: row.id,
    name: row.name,
    discipline: row.discipline as DisciplineKey,
    trainingType,
    trackingMode: row.tracking_mode as TrackingMode,
    dumbbellWeightMode: (row.dumbbell_weight_mode ??
      null) as DumbbellWeightMode,
    isUnilateral: row.is_unilateral === 1,
    primaryMuscle,
    secondaryMuscles,
    subMuscles,
    equipment,
    instructions: parseStringArray(row.instructions_json),
    tips: parseStringArray(row.tips_json),
    defaultRestSec: row.default_rest_sec,
    defaultWarmupRestSec: row.default_warmup_rest_sec,
    mediaPosterKey: row.media_poster_key,
    mediaVideoUrl: row.media_video_url,
    isCustom: row.is_custom === 1,
    isFavorite: row.is_favorite === 1,
    pinnedNotes: row.pinned_notes ?? null,
    createdAtMs: row.created_at_ms,
    updatedAtMs: row.updated_at_ms,
  };
}

function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function sanitizeCustomInput(
  input: CustomExerciseInput,
  fallbackWarmupRestSec = 60,
): {
  name: string;
  discipline: DisciplineKey;
  trainingType: TrainingTypeKey;
  trackingMode: TrackingMode;
  dumbbellWeightMode: DumbbellWeightMode;
  isUnilateral: number;
  primaryMuscle: MuscleKey;
  secondaryMuscles: MuscleKey[];
  subMuscles: string[];
  equipment: EquipmentKey;
  defaultRestSec: number;
  defaultWarmupRestSec: number;
  instructions: string[];
  tips: string[];
} {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error("Il nome dell'esercizio è obbligatorio.");
  }

  const normalizedDumbbellMode: DumbbellWeightMode =
    input.trackingMode === 'dumbbell'
      ? (input.dumbbellWeightMode ?? 'per_hand')
      : null;

  const primaryMuscle = normalizeMuscleKey(input.primaryMuscle);
  const uniqueSecondary = normalizeSecondaryMuscles(
    input.secondaryMuscles,
    primaryMuscle,
  );
  const cleanSubMuscles = Array.from(
    new Set(
      (input.subMuscles ?? [])
        .map((tag) => tag.trim().toLowerCase())
        .filter((tag) => tag.length > 0),
    ),
  );
  const equipment = normalizeEquipmentKey(input.equipment, {
    name: trimmedName,
  });
  const trainingType = normalizeTrainingTypeKey(input.trainingType, {
    discipline: input.discipline,
    trackingMode: input.trackingMode,
    name: trimmedName,
  });

  const restSec = Math.max(0, Math.min(600, Math.round(input.defaultRestSec)));
  const warmupRestSec = Math.max(
    0,
    Math.min(300, Math.round(input.defaultWarmupRestSec ?? fallbackWarmupRestSec)),
  );

  const cleanInstructions = input.instructions
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const cleanTips = input.tips
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return {
    name: trimmedName,
    discipline: input.discipline,
    trainingType,
    trackingMode: input.trackingMode,
    dumbbellWeightMode: normalizedDumbbellMode,
    isUnilateral: input.isUnilateral ? 1 : 0,
    primaryMuscle,
    secondaryMuscles: uniqueSecondary,
    subMuscles: cleanSubMuscles,
    equipment,
    defaultRestSec: restSec,
    defaultWarmupRestSec: warmupRestSec,
    instructions: cleanInstructions,
    tips: cleanTips,
  };
}

export function listExercises(filters: ExerciseFilterParams): Exercise[] {
  const db = getDatabase();
  const whereClauses: string[] = [];
  const params: SQLiteBindValue[] = [];

  if (filters.discipline) {
    whereClauses.push('discipline = ?');
    params.push(filters.discipline);
  }

  if (filters.trainingType) {
    whereClauses.push('training_type = ?');
    params.push(filters.trainingType);
  }

  if (filters.primaryMuscle) {
    whereClauses.push('primary_muscle = ?');
    params.push(filters.primaryMuscle);
  }

  if (filters.equipment) {
    whereClauses.push('equipment = ?');
    params.push(filters.equipment);
  }

  if (filters.onlyCustom) {
    whereClauses.push('is_custom = 1');
  }

  if (filters.onlyFavorite) {
    whereClauses.push('is_favorite = 1');
  }

  const trimmedQuery = filters.query.trim().toLowerCase();
  if (trimmedQuery.length > 0) {
    const escapedQuery = escapeSqlLikePattern(trimmedQuery);
    const likePattern = `%${escapedQuery}%`;
    const searchBranches: string[] = ["LOWER(name) LIKE ? ESCAPE '\\'"];
    params.push(likePattern);

    const matchedMuscleKeys = TAXONOMY.muscles
      .filter((muscle) => muscle.label.toLowerCase().includes(trimmedQuery))
      .map((muscle) => muscle.key);

    if (matchedMuscleKeys.length > 0) {
      const placeholders = matchedMuscleKeys.map(() => '?').join(', ');
      searchBranches.push(`primary_muscle IN (${placeholders})`);
      params.push(...matchedMuscleKeys);

      for (const muscleKey of matchedMuscleKeys) {
        searchBranches.push("secondary_muscles_json LIKE ? ESCAPE '\\'");
        params.push(`%"${escapeSqlLikePattern(muscleKey)}"%`);
      }
    }

    whereClauses.push(`(${searchBranches.join(' OR ')})`);
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const rows = db.getAllSync<ExerciseRow>(
    `SELECT * FROM exercises ${whereSql} ORDER BY name COLLATE NOCASE ASC;`,
    params,
  );

  return rows.map(mapRowToExercise);
}

export function getExerciseById(id: string): Exercise | null {
  const db = getDatabase();
  const row = db.getFirstSync<ExerciseRow>(
    'SELECT * FROM exercises WHERE id = ?;',
    [id],
  );
  return row ? mapRowToExercise(row) : null;
}

export function getExerciseCounts(): { total: number; custom: number } {
  const db = getDatabase();
  const totalRow = db.getFirstSync<CountRow>(
    'SELECT COUNT(*) as count FROM exercises;',
  );
  const customRow = db.getFirstSync<CountRow>(
    'SELECT COUNT(*) as count FROM exercises WHERE is_custom = 1;',
  );
  return {
    total: totalRow?.count ?? 0,
    custom: customRow?.count ?? 0,
  };
}

export function createCustomExercise(input: CustomExerciseInput): Exercise {
  const db = getDatabase();
  const clean = sanitizeCustomInput(input);
  const id = generateUuidV4();
  const nowMs = Date.now();

  db.runSync(
    `INSERT INTO exercises (
      id,
      name,
      discipline,
      training_type,
      tracking_mode,
      dumbbell_weight_mode,
      is_unilateral,
      primary_muscle,
      secondary_muscles_json,
      sub_muscles_json,
      equipment,
      instructions_json,
      tips_json,
      default_rest_sec,
      default_warmup_rest_sec,
      media_poster_key,
      media_video_url,
      is_custom,
      is_favorite,
      created_at_ms,
      updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, 0, ?, ?);`,
    [
      id,
      clean.name,
      clean.discipline,
      clean.trainingType,
      clean.trackingMode,
      clean.dumbbellWeightMode,
      clean.isUnilateral,
      clean.primaryMuscle,
      JSON.stringify(clean.secondaryMuscles),
      JSON.stringify(clean.subMuscles),
      clean.equipment,
      JSON.stringify(clean.instructions),
      JSON.stringify(clean.tips),
      clean.defaultRestSec,
      clean.defaultWarmupRestSec,
      nowMs,
      nowMs,
    ],
  );

  const created = getExerciseById(id);
  if (!created) {
    throw new Error('Errore nel salvataggio del nuovo esercizio.');
  }
  return created;
}

export function updateCustomExercise(
  id: string,
  input: CustomExerciseInput,
): Exercise {
  const db = getDatabase();
  const existing = getExerciseById(id);

  if (!existing) {
    throw new Error('Esercizio non trovato.');
  }
  if (!existing.isCustom) {
    throw new Error('Gli esercizi predefiniti del catalogo non sono modificabili.');
  }

  const clean = sanitizeCustomInput(input, existing.defaultWarmupRestSec);
  const nowMs = Date.now();

  db.runSync(
    `UPDATE exercises SET
      name = ?,
      discipline = ?,
      training_type = ?,
      tracking_mode = ?,
      dumbbell_weight_mode = ?,
      is_unilateral = ?,
      primary_muscle = ?,
      secondary_muscles_json = ?,
      sub_muscles_json = ?,
      equipment = ?,
      instructions_json = ?,
      tips_json = ?,
      default_rest_sec = ?,
      default_warmup_rest_sec = ?,
      updated_at_ms = ?
    WHERE id = ? AND is_custom = 1;`,
    [
      clean.name,
      clean.discipline,
      clean.trainingType,
      clean.trackingMode,
      clean.dumbbellWeightMode,
      clean.isUnilateral,
      clean.primaryMuscle,
      JSON.stringify(clean.secondaryMuscles),
      JSON.stringify(clean.subMuscles),
      clean.equipment,
      JSON.stringify(clean.instructions),
      JSON.stringify(clean.tips),
      clean.defaultRestSec,
      clean.defaultWarmupRestSec,
      nowMs,
      id,
    ],
  );

  const updated = getExerciseById(id);
  if (!updated) {
    throw new Error("Errore durante l'aggiornamento dell'esercizio.");
  }
  return updated;
}

export function deleteCustomExercise(id: string): boolean {
  const db = getDatabase();
  const result = db.runSync(
    'DELETE FROM exercises WHERE id = ? AND is_custom = 1;',
    [id],
  );
  return result.changes > 0;
}

/**
 * Inverte atomicamente il flag preferito di un esercizio (seed o custom)
 * e restituisce il nuovo stato booleano.
 */
export function toggleExerciseFavorite(exerciseId: string): boolean {
  const db = getDatabase();
  const nowMs = Date.now();
  let nextFavorite = false;

  db.withTransactionSync(() => {
    const result = db.runSync(
      `UPDATE exercises
       SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END,
           updated_at_ms = ?
       WHERE id = ?;`,
      [nowMs, exerciseId],
    );

    if (result.changes === 0) {
      throw new Error('Esercizio non trovato.');
    }

    const updated = db.getFirstSync<FavoriteRow>(
      'SELECT is_favorite FROM exercises WHERE id = ?;',
      [exerciseId],
    );
    nextFavorite = updated?.is_favorite === 1;
  });

  return nextFavorite;
}

/**
 * Restituisce gli ID degli esercizi usati nelle ultime sessioni completate,
 * ordinati dal più recente al meno recente (query leggera solo ID).
 */
export function getRecentExerciseIds(limit = 30): string[] {
  const db = getDatabase();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = db.getAllSync<IdRow>(
    `SELECT se.exercise_id AS id
     FROM session_exercises se
     INNER JOIN workout_sessions ws ON ws.id = se.session_id
     WHERE ws.status = 'completed'
       AND se.is_skipped = 0
     GROUP BY se.exercise_id
     ORDER BY MAX(COALESCE(ws.ended_at_ms, ws.started_at_ms)) DESC
     LIMIT ?;`,
    [safeLimit],
  );
  return rows.map((row) => row.id);
}

/**
 * Restituisce gli ID degli esercizi contrassegnati come preferiti (query leggera solo ID).
 */
export function getFavoriteExerciseIds(): string[] {
  const db = getDatabase();
  const rows = db.getAllSync<IdRow>(
    'SELECT id FROM exercises WHERE is_favorite = 1 ORDER BY name COLLATE NOCASE ASC;',
  );
  return rows.map((row) => row.id);
}

/**
 * Restituisce in un solo helper gli ID recenti e preferiti per le scorciatoie filtro.
 */
export function updateExercisePinnedNotes(
  exerciseId: string,
  pinnedNotes: string | readonly string[] | null,
): string | null {
  const db = getDatabase();
  const nowMs = Date.now();
  const normalized = serializeNotesList(parseRawNotesList(pinnedNotes));

  db.withTransactionSync(() => {
    db.runSync(
      'UPDATE exercises SET pinned_notes = ?, updated_at_ms = ? WHERE id = ?;',
      [normalized, nowMs, exerciseId],
    );
  });

  return normalized;
}

export function getRecentAndFavoriteExerciseIds(recentLimit = 30): {
  readonly recentExerciseIds: string[];
  readonly favoriteExerciseIds: string[];
} {
  return {
    recentExerciseIds: getRecentExerciseIds(recentLimit),
    favoriteExerciseIds: getFavoriteExerciseIds(),
  };
}
