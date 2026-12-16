import type { SQLiteBindValue } from 'expo-sqlite';

import { getDatabase } from '@/db/client';
import {
  TAXONOMY,
  type CustomExerciseInput,
  type DisciplineKey,
  type DumbbellWeightMode,
  type EquipmentKey,
  type Exercise,
  type ExerciseFilterParams,
  type MuscleKey,
  type TrackingMode,
} from '@/types/domain';
import { generateUuidV4 } from '@/utils/uuid';

interface ExerciseRow {
  id: string;
  name: string;
  discipline: string;
  tracking_mode: string;
  dumbbell_weight_mode: string | null;
  is_unilateral: number;
  primary_muscle: string;
  secondary_muscles_json: string;
  equipment: string;
  instructions_json: string;
  tips_json: string;
  default_rest_sec: number;
  default_warmup_rest_sec: number;
  media_poster_key: string | null;
  media_video_url: string | null;
  is_custom: number;
  created_at_ms: number;
  updated_at_ms: number;
}

interface CountRow {
  count: number;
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
  return {
    id: row.id,
    name: row.name,
    discipline: row.discipline as DisciplineKey,
    trackingMode: row.tracking_mode as TrackingMode,
    dumbbellWeightMode: (row.dumbbell_weight_mode ??
      null) as DumbbellWeightMode,
    isUnilateral: row.is_unilateral === 1,
    primaryMuscle: row.primary_muscle as MuscleKey,
    secondaryMuscles: parseStringArray(
      row.secondary_muscles_json,
    ) as MuscleKey[],
    equipment: row.equipment as EquipmentKey,
    instructions: parseStringArray(row.instructions_json),
    tips: parseStringArray(row.tips_json),
    defaultRestSec: row.default_rest_sec,
    defaultWarmupRestSec: row.default_warmup_rest_sec,
    mediaPosterKey: row.media_poster_key,
    mediaVideoUrl: row.media_video_url,
    isCustom: row.is_custom === 1,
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
  trackingMode: TrackingMode;
  dumbbellWeightMode: DumbbellWeightMode;
  isUnilateral: number;
  primaryMuscle: MuscleKey;
  secondaryMuscles: MuscleKey[];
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

  const uniqueSecondary = Array.from(
    new Set(
      input.secondaryMuscles.filter((muscle) => muscle !== input.primaryMuscle),
    ),
  );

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
    trackingMode: input.trackingMode,
    dumbbellWeightMode: normalizedDumbbellMode,
    isUnilateral: input.isUnilateral ? 1 : 0,
    primaryMuscle: input.primaryMuscle,
    secondaryMuscles: uniqueSecondary,
    equipment: input.equipment,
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
      tracking_mode,
      dumbbell_weight_mode,
      is_unilateral,
      primary_muscle,
      secondary_muscles_json,
      equipment,
      instructions_json,
      tips_json,
      default_rest_sec,
      default_warmup_rest_sec,
      media_poster_key,
      media_video_url,
      is_custom,
      created_at_ms,
      updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 1, ?, ?);`,
    [
      id,
      clean.name,
      clean.discipline,
      clean.trackingMode,
      clean.dumbbellWeightMode,
      clean.isUnilateral,
      clean.primaryMuscle,
      JSON.stringify(clean.secondaryMuscles),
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
      tracking_mode = ?,
      dumbbell_weight_mode = ?,
      is_unilateral = ?,
      primary_muscle = ?,
      secondary_muscles_json = ?,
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
      clean.trackingMode,
      clean.dumbbellWeightMode,
      clean.isUnilateral,
      clean.primaryMuscle,
      JSON.stringify(clean.secondaryMuscles),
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
