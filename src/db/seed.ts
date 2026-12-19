import type { SQLiteDatabase } from 'expo-sqlite';

import exercisesSeedRaw from '@/data/exercises.seed.json';
import { getDatabase } from '@/db/client';
import { runMigrations } from '@/db/schema';
import { DEFAULT_APP_SETTINGS, type AppSettingKey } from '@/types/domain';

interface SeedExerciseRecord {
  readonly id: string;
  readonly slug?: string;
  readonly name: string;
  readonly discipline: string;
  readonly training_type: string;
  readonly tracking_mode: string;
  readonly dumbbell_weight_mode: string | null;
  readonly is_unilateral: boolean;
  readonly primary_muscle: string;
  readonly secondary_muscles: readonly string[];
  readonly sub_muscles?: readonly string[];
  readonly equipment: string;
  readonly instructions: readonly string[];
  readonly tips: readonly string[];
  readonly default_rest_sec: number;
  readonly default_warmup_rest_sec: number;
  readonly media_poster_key: string | null;
  readonly media_video_url: string | null;
  readonly is_custom: boolean;
}

const SEED_EXERCISES = exercisesSeedRaw as readonly SeedExerciseRecord[];

let initialized = false;

export function seedDatabase(db: SQLiteDatabase): void {
  const nowMs = Date.now();

  db.withTransactionSync(() => {
    const insertExercise = db.prepareSync(`
      INSERT OR IGNORE INTO exercises (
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
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);
    `);

    try {
      for (const item of SEED_EXERCISES) {
        insertExercise.executeSync([
          item.id,
          item.name,
          item.discipline,
          item.training_type ?? 'strength_hypertrophy',
          item.tracking_mode,
          item.dumbbell_weight_mode,
          item.is_unilateral ? 1 : 0,
          item.primary_muscle,
          JSON.stringify(item.secondary_muscles ?? []),
          JSON.stringify(item.sub_muscles ?? []),
          item.equipment,
          JSON.stringify(item.instructions ?? []),
          JSON.stringify(item.tips ?? []),
          item.default_rest_sec,
          item.default_warmup_rest_sec,
          item.media_poster_key ?? null,
          item.media_video_url ?? null,
          item.is_custom ? 1 : 0,
          nowMs,
          nowMs,
        ]);
      }
    } finally {
      insertExercise.finalizeSync();
    }

    const insertSetting = db.prepareSync(`
      INSERT OR IGNORE INTO app_settings (key, value_json, updated_at_ms)
      VALUES (?, ?, ?);
    `);

    try {
      const settingKeys = Object.keys(DEFAULT_APP_SETTINGS) as AppSettingKey[];
      for (const key of settingKeys) {
        insertSetting.executeSync([
          key,
          JSON.stringify(DEFAULT_APP_SETTINGS[key]),
          nowMs,
        ]);
      }
    } finally {
      insertSetting.finalizeSync();
    }
  });
}

export function initializeDatabase(): void {
  if (initialized) {
    return;
  }

  const db = getDatabase();
  runMigrations(db);
  seedDatabase(db);
  initialized = true;
}
