import { create } from 'zustand';

import { useSettingsStore } from '@/store/settingsStore';
import {
  normalizeColorBlindMode,
  resolveThemeWithColorBlindMode,
  type ColorBlindMode,
} from '@/theme/colorBlind';
import {
  normalizeThemeMode,
  themes,
  type ThemeMode,
  type ThemeTokens,
} from '@/theme/tokens';

interface ThemeState {
  mode: ThemeMode;
  hydrateTheme: () => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

export const useThemeStore = create<ThemeState>(() => ({
  mode: useSettingsStore.getState().settings.theme_mode,

  hydrateTheme: () => {
    const loaded = useSettingsStore.getState().hydrateSettings();
    useThemeStore.setState({ mode: loaded.theme_mode });
  },

  setMode: (mode) => {
    useSettingsStore.getState().setThemeMode(mode);
  },

  toggleMode: () => {
    useSettingsStore.getState().toggleThemeMode();
  },
}));

// Keep legacy useThemeStore mirrored with the centralized settingsStore.
useSettingsStore.subscribe((state) => {
  const nextMode = state.settings.theme_mode;
  if (useThemeStore.getState().mode !== nextMode) {
    useThemeStore.setState({ mode: nextMode });
  }
});

export function useAppTheme(): {
  mode: ThemeMode;
  colorBlindMode: ColorBlindMode;
  theme: ThemeTokens;
  isDark: boolean;
  isHighContrast: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setColorBlindMode: (mode: ColorBlindMode) => void;
} {
  const rawMode = useSettingsStore((state) => state.settings.theme_mode);
  const rawColorBlindMode = useSettingsStore(
    (state) => state.settings.color_blind_mode,
  );
  const mode = normalizeThemeMode(rawMode);
  const colorBlindMode = normalizeColorBlindMode(rawColorBlindMode);
  const theme = resolveThemeWithColorBlindMode(themes[mode], colorBlindMode);
  const setMode = useSettingsStore((state) => state.setThemeMode);
  const toggleMode = useSettingsStore((state) => state.toggleThemeMode);
  const setColorBlindMode = useSettingsStore(
    (state) => state.setColorBlindMode,
  );

  return {
    mode,
    colorBlindMode,
    theme,
    isDark: theme.isDark,
    isHighContrast: mode === 'highContrast',
    setMode,
    toggleMode,
    setColorBlindMode,
  };
}
