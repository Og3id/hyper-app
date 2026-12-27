import { getDatabase } from '@/db/client';
import { normalizeGymName } from '@/domain/sessionMetadata';
import { normalizeColorBlindMode } from '@/theme/colorBlind';
import { normalizeThemeMode, type ThemeMode } from '@/theme/tokens';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingKey,
  type AppSettingsMap,
} from '@/types/domain';

interface SettingRow {
  value_json: string;
}

interface SettingKeyValueRow {
  key: string;
  value_json: string;
}

function sanitizeSettingValue<K extends AppSettingKey>(
  key: K,
  raw: unknown,
): AppSettingsMap[K] {
  switch (key) {
    case 'theme_mode':
      return normalizeThemeMode(raw) as AppSettingsMap[K];
    case 'color_blind_mode':
      return normalizeColorBlindMode(raw) as AppSettingsMap[K];
    case 'weight_unit':
      return (raw === 'lb' ? 'lb' : 'kg') as AppSettingsMap[K];
    case 'distance_unit':
      return (raw === 'mi' ? 'mi' : 'km') as AppSettingsMap[K];
    case 'user_bodyweight_kg':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw > 0
          ? Math.round(raw * 100) / 100
          : null
      ) as AppSettingsMap[K];
    case 'weekly_workout_goal':
      return (
        typeof raw === 'number' &&
        Number.isFinite(raw) &&
        raw >= 1 &&
        raw <= 7
          ? Math.round(raw)
          : DEFAULT_APP_SETTINGS.weekly_workout_goal
      ) as AppSettingsMap[K];
    case 'training_focus':
      return (
        raw === 'hypertrophy' ||
        raw === 'strength' ||
        raw === 'conditioning' ||
        raw === 'general'
          ? raw
          : DEFAULT_APP_SETTINGS.training_focus
      ) as AppSettingsMap[K];
    case 'default_rest_sec':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw >= 5
          ? Math.round(raw)
          : DEFAULT_APP_SETTINGS.default_rest_sec
      ) as AppSettingsMap[K];
    case 'default_warmup_rest_sec':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
          ? Math.round(raw)
          : DEFAULT_APP_SETTINGS.default_warmup_rest_sec
      ) as AppSettingsMap[K];
    case 'myo_rep_rest_sec':
      return (
        typeof raw === 'number' &&
        Number.isFinite(raw) &&
        raw >= 5 &&
        raw <= 60
          ? Math.round(raw)
          : DEFAULT_APP_SETTINGS.myo_rep_rest_sec
      ) as AppSettingsMap[K];
    case 'rest_countdown_warning_sec':
      return (
        raw === 0 || raw === 3 || raw === 5
          ? raw
          : typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
            ? Math.round(raw)
            : DEFAULT_APP_SETTINGS.rest_countdown_warning_sec
      ) as AppSettingsMap[K];
    case 'barbell_tare_kg':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
          ? Math.round(raw * 100) / 100
          : DEFAULT_APP_SETTINGS.barbell_tare_kg
      ) as AppSettingsMap[K];
    case 'barbell_tare_lb':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
          ? Math.round(raw * 100) / 100
          : DEFAULT_APP_SETTINGS.barbell_tare_lb
      ) as AppSettingsMap[K];
    case 'quick_weight_increment_kg':
      return (
        typeof raw === 'number' && Number.isFinite(raw) && raw > 0
          ? raw
          : DEFAULT_APP_SETTINGS.quick_weight_increment_kg
      ) as AppSettingsMap[K];
    case 'available_plates_kg':
      if (Array.isArray(raw)) {
        const cleaned = Array.from(
          new Set(
            raw.filter(
              (item): item is number =>
                typeof item === 'number' && Number.isFinite(item) && item > 0,
            ),
          ),
        ).sort((a, b) => b - a);
        return cleaned as AppSettingsMap[K];
      }
      return [...DEFAULT_APP_SETTINGS.available_plates_kg] as AppSettingsMap[K];
    case 'available_plates_lb':
      if (Array.isArray(raw)) {
        const cleaned = Array.from(
          new Set(
            raw.filter(
              (item): item is number =>
                typeof item === 'number' && Number.isFinite(item) && item > 0,
            ),
          ),
        ).sort((a, b) => b - a);
        return cleaned as AppSettingsMap[K];
      }
      return [...DEFAULT_APP_SETTINGS.available_plates_lb] as AppSettingsMap[K];
    case 'prefill_mode':
      return (
        raw === 'last_session' || raw === 'previous_set' || raw === 'empty'
          ? raw
          : DEFAULT_APP_SETTINGS.prefill_mode
      ) as AppSettingsMap[K];
    case 'beginner_guide_enabled':
    case 'show_rir_column':
    case 'auto_start_rest':
    case 'sound_enabled':
    case 'audio_ducking_enabled':
    case 'notifications_enabled':
    case 'haptics_enabled':
    case 'keep_awake_enabled':
    case 'onboarding_completed':
    case 'sample_feed_dismissed':
      return (
        typeof raw === 'boolean' ? raw : DEFAULT_APP_SETTINGS[key]
      ) as AppSettingsMap[K];
    case 'routine_folder_order':
      return (
        Array.isArray(raw)
          ? raw.filter((item): item is string => typeof item === 'string')
          : [...DEFAULT_APP_SETTINGS.routine_folder_order]
      ) as AppSettingsMap[K];
    case 'routine_day_notes':
      if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
        const cleaned: Record<string, string> = {};
        for (const [entryKey, entryVal] of Object.entries(raw)) {
          if (typeof entryVal === 'string') {
            cleaned[entryKey] = entryVal;
          }
        }
        return cleaned as AppSettingsMap[K];
      }
      return { ...DEFAULT_APP_SETTINGS.routine_day_notes } as AppSettingsMap[K];
    case 'last_gym_name':
      return normalizeGymName(
        typeof raw === 'string' ? raw : null,
      ) as AppSettingsMap[K];
    default:
      return DEFAULT_APP_SETTINGS[key];
  }
}

export function getSetting<K extends AppSettingKey>(key: K): AppSettingsMap[K] {
  const db = getDatabase();
  const row = db.getFirstSync<SettingRow>(
    'SELECT value_json FROM app_settings WHERE key = ?;',
    [key],
  );

  if (!row) {
    return DEFAULT_APP_SETTINGS[key];
  }

  try {
    return sanitizeSettingValue(key, JSON.parse(row.value_json));
  } catch {
    return DEFAULT_APP_SETTINGS[key];
  }
}

export function getAllSettings(): AppSettingsMap {
  const db = getDatabase();
  const rows = db.getAllSync<SettingKeyValueRow>(
    'SELECT key, value_json FROM app_settings;',
  );

  const merged: AppSettingsMap = {
    ...DEFAULT_APP_SETTINGS,
    available_plates_kg: [...DEFAULT_APP_SETTINGS.available_plates_kg],
    available_plates_lb: [...DEFAULT_APP_SETTINGS.available_plates_lb],
    routine_folder_order: [...DEFAULT_APP_SETTINGS.routine_folder_order],
    routine_day_notes: { ...DEFAULT_APP_SETTINGS.routine_day_notes },
  };

  const validKeys = new Set<string>(Object.keys(DEFAULT_APP_SETTINGS));

  for (const row of rows) {
    if (!validKeys.has(row.key)) {
      continue;
    }
    const typedKey = row.key as AppSettingKey;
    try {
      const parsed = JSON.parse(row.value_json);
      (merged as unknown as Record<string, unknown>)[typedKey] =
        sanitizeSettingValue(typedKey, parsed);
    } catch {
      // Keep default on corrupted JSON
    }
  }

  return merged;
}

export function setSetting<K extends AppSettingKey>(
  key: K,
  value: AppSettingsMap[K],
): void {
  const db = getDatabase();
  const nowMs = Date.now();

  db.runSync(
    `INSERT INTO app_settings (key, value_json, updated_at_ms)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at_ms = excluded.updated_at_ms;`,
    [key, JSON.stringify(value), nowMs],
  );
}

export function getPersistedThemeMode(): ThemeMode {
  return normalizeThemeMode(getSetting('theme_mode'));
}

export function persistThemeMode(mode: ThemeMode): void {
  setSetting('theme_mode', normalizeThemeMode(mode));
}
