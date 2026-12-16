import { getDatabase } from '@/db/client';
import type { ThemeMode } from '@/theme/tokens';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingKey,
  type AppSettingsMap,
} from '@/types/domain';

interface SettingRow {
  value_json: string;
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
    return JSON.parse(row.value_json) as AppSettingsMap[K];
  } catch {
    return DEFAULT_APP_SETTINGS[key];
  }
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
  const value = getSetting('theme_mode');
  return value === 'highContrast' ? 'highContrast' : 'obsidian';
}

export function persistThemeMode(mode: ThemeMode): void {
  setSetting('theme_mode', mode);
}
