import { create } from 'zustand';

import { themes, type ThemeMode, type ThemeTokens } from '@/theme/tokens';

interface ThemeState {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'obsidian',
  setMode: (mode) => set({ mode }),
  toggleMode: () =>
    set((state) => ({
      mode: state.mode === 'obsidian' ? 'highContrast' : 'obsidian',
    })),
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
