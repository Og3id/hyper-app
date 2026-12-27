import { beforeEach, describe, expect, it, vi } from 'vitest';

const settingsTable = new Map<string, string>();

const mockDb = {
  getFirstSync: vi.fn((sql: string, params?: unknown[]) => {
    if (sql.includes('FROM app_settings WHERE key = ?')) {
      const key = String(params?.[0] ?? '');
      const valueJson = settingsTable.get(key);
      return valueJson === undefined ? null : { value_json: valueJson };
    }
    return null;
  }),
  getAllSync: vi.fn((sql: string) => {
    if (sql.includes('FROM app_settings')) {
      return Array.from(settingsTable.entries()).map(([key, value_json]) => ({
        key,
        value_json,
      }));
    }
    return [];
  }),
  runSync: vi.fn((sql: string, params?: unknown[]) => {
    if (sql.includes('INSERT INTO app_settings')) {
      const key = String(params?.[0] ?? '');
      const valueJson = String(params?.[1] ?? '');
      settingsTable.set(key, valueJson);
    }
  }),
};

vi.mock('@/db/client', () => ({
  getDatabase: () => mockDb,
}));

vi.mock('@/services/timerFeedback', () => ({
  cancelRestTimerNotification: vi.fn(async () => {}),
}));

import {
  getAllSettings,
  getPersistedThemeMode,
  getSetting,
  persistThemeMode,
  setSetting,
} from '@/db/repositories/settingsRepository';
import { useSettingsStore } from '@/store/settingsStore';
import { useThemeStore } from '@/store/themeStore';
import type { ThemeMode } from '@/theme/tokens';

describe('Theme mode persistence & settings store (obsidian | cobalt | highContrast)', () => {
  beforeEach(() => {
    settingsTable.clear();
    vi.clearAllMocks();
    useSettingsStore.getState().hydrateSettings();
  });

  it('persists and reloads cobalt, obsidian, and highContrast in settingsRepository', () => {
    expect(getPersistedThemeMode()).toBe('obsidian');

    persistThemeMode('cobalt');
    expect(getSetting('theme_mode')).toBe('cobalt');
    expect(getPersistedThemeMode()).toBe('cobalt');
    expect(getAllSettings().theme_mode).toBe('cobalt');

    setSetting('theme_mode', 'highContrast');
    expect(getPersistedThemeMode()).toBe('highContrast');

    setSetting('theme_mode', 'obsidian');
    expect(getPersistedThemeMode()).toBe('obsidian');
  });

  it('safely falls back to obsidian for unknown or corrupted persisted theme_mode values', () => {
    settingsTable.set('theme_mode', JSON.stringify('neon_unknown'));
    expect(getSetting('theme_mode')).toBe('obsidian');
    expect(getPersistedThemeMode()).toBe('obsidian');
    expect(getAllSettings().theme_mode).toBe('obsidian');

    settingsTable.set('theme_mode', '{invalid-json');
    expect(getSetting('theme_mode')).toBe('obsidian');
    expect(getAllSettings().theme_mode).toBe('obsidian');
  });

  it('saves, hydrates, and mirrors theme_mode="cobalt" through settingsStore and themeStore', () => {
    useSettingsStore.getState().setThemeMode('cobalt');
    expect(useSettingsStore.getState().settings.theme_mode).toBe('cobalt');
    expect(useThemeStore.getState().mode).toBe('cobalt');
    expect(getPersistedThemeMode()).toBe('cobalt');

    // Simulate cold reload by resetting in-memory state to obsidian and re-hydrating from DB
    useSettingsStore.setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, theme_mode: 'obsidian' },
    }));
    expect(useSettingsStore.getState().settings.theme_mode).toBe('obsidian');

    const hydrated = useSettingsStore.getState().hydrateSettings();
    expect(hydrated.theme_mode).toBe('cobalt');
    expect(useSettingsStore.getState().settings.theme_mode).toBe('cobalt');
    expect(useThemeStore.getState().mode).toBe('cobalt');
  });

  it('normalizes invalid theme inputs in settingsStore and toggles cobalt -> highContrast -> obsidian', () => {
    useSettingsStore
      .getState()
      .setThemeMode('invalid_theme' as unknown as ThemeMode);
    expect(useSettingsStore.getState().settings.theme_mode).toBe('obsidian');

    useSettingsStore.getState().updateSetting('theme_mode', 'cobalt');
    expect(useSettingsStore.getState().settings.theme_mode).toBe('cobalt');

    // Dark (cobalt) -> Light (highContrast) -> Dark (obsidian)
    useSettingsStore.getState().toggleThemeMode();
    expect(useSettingsStore.getState().settings.theme_mode).toBe(
      'highContrast',
    );

    useSettingsStore.getState().toggleThemeMode();
    expect(useSettingsStore.getState().settings.theme_mode).toBe('obsidian');
  });
});
