import { create } from 'zustand';

import {
  getPersistedThemeMode,
  persistThemeMode,
} from '@/db/repositories/settingsRepository';
import { themes, type ThemeMode, type ThemeTokens } from '@/theme/tokens';

interface ThemeState {
  mode: ThemeMode;
  hydrateTheme: () => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: 'obsidian',

  hydrateTheme: () => {
    try {
      const persisted = getPersistedThemeMode();
      set({ mode: persisted });
    } catch {
      set({ mode: 'obsidian' });
    }
  },

  setMode: (mode) => {
    set({ mode });
    try {
      persistThemeMode(mode);
    } catch {
      // Ignore write failures prior to DB initialization
    }
  },

  toggleMode: () => {
    const nextMode: ThemeMode =
      get().mode === 'obsidian' ? 'highContrast' : 'obsidian';
    set({ mode: nextMode });
    try {
      persistThemeMode(nextMode);
    } catch {
      // Ignore write failures prior to DB initialization
    }
  },
}));

export function useAppTheme(): {
  mode: ThemeMode;
  theme: ThemeTokens;
  isHighContrast: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
} {
  const mode = useThemeStore((state) => state.mode);
  const setMode = useThemeStore((state) => state.setMode);
  const toggleMode = useThemeStore((state) => state.toggleMode);

  return {
    mode,
    theme: themes[mode],
    isHighContrast: mode === 'highContrast',
    setMode,
    toggleMode,
  };
}
