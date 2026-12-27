import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSettingsState: Record<string, unknown> = {};
const mockSetSetting = vi.fn((key: string, value: unknown) => {
  mockSettingsState[key] = value;
});
const mockGetAllSettings = vi.fn();

vi.mock('@/db/repositories/settingsRepository', () => ({
  getAllSettings: () => mockGetAllSettings(),
  setSetting: (key: string, value: unknown) => mockSetSetting(key, value),
}));

vi.mock('@/services/timerFeedback', () => ({
  cancelRestTimerNotification: vi.fn(),
}));

import {
  lockSegmentedGesture,
  unlockSegmentedGesture,
  useGestureLockStore,
} from '@/store/gestureLockStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  COLOR_BLIND_MODES,
  getColorBlindModeDescription,
  normalizeColorBlindMode,
  resolveThemeWithColorBlindMode,
} from '@/theme/colorBlind';
import {
  borderWidths,
  cobaltTheme,
  highContrastTheme,
  obsidianTheme,
  THEME_MODES,
  themes,
} from '@/theme/tokens';
import { DEFAULT_APP_SETTINGS } from '@/types/domain';

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return [prefix];
  }
  return Object.entries(obj as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([key, value]) =>
      collectKeys(value, prefix ? `${prefix}.${key}` : key),
    );
}

function collectNumericLeafPaths(
  obj: unknown,
  prefix = '',
): Record<string, number> {
  if (typeof obj === 'number') {
    return { [prefix]: obj };
  }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    Object.assign(result, collectNumericLeafPaths(value, path));
  }
  return result;
}

describe('ColorBlind Mode theme resolver (12 combinations = 3 themes x 4 modes)', () => {
  it('normalizes valid and invalid colorblind mode values safely to none', () => {
    expect(COLOR_BLIND_MODES).toEqual([
      'none',
      'protanopia',
      'deuteranopia',
      'tritanopia',
    ]);
    expect(normalizeColorBlindMode('none')).toBe('none');
    expect(normalizeColorBlindMode('protanopia')).toBe('protanopia');
    expect(normalizeColorBlindMode('deuteranopia')).toBe('deuteranopia');
    expect(normalizeColorBlindMode('tritanopia')).toBe('tritanopia');
    expect(normalizeColorBlindMode('invalid')).toBe('none');
    expect(normalizeColorBlindMode(null)).toBe('none');
    expect(normalizeColorBlindMode(undefined)).toBe('none');
    expect(normalizeColorBlindMode(123)).toBe('none');

    for (const mode of COLOR_BLIND_MODES) {
      expect(getColorBlindModeDescription(mode).length).toBeGreaterThan(0);
    }
  });

  it('returns the exact baseTheme reference when mode is none', () => {
    for (const themeMode of THEME_MODES) {
      const base = themes[themeMode];
      expect(resolveThemeWithColorBlindMode(base, 'none')).toBe(base);
    }
  });

  it('guarantees identical key schema and pixel-invariant numeric tokens across all 12 combinations', () => {
    const referenceKeys = collectKeys(obsidianTheme);

    for (const themeMode of THEME_MODES) {
      const base = themes[themeMode];
      const baseNums = collectNumericLeafPaths(base);

      for (const cbMode of COLOR_BLIND_MODES) {
        const resolved = resolveThemeWithColorBlindMode(base, cbMode);

        // Exact same schema & key paths
        expect(
          collectKeys(resolved),
          `Keys mismatch for ${themeMode} + ${cbMode}`,
        ).toEqual(referenceKeys);

        // Zero geometric or numeric divergence from base theme
        expect(
          collectNumericLeafPaths(resolved),
          `Numeric tokens diverged for ${themeMode} + ${cbMode}`,
        ).toEqual(baseNums);

        expect(resolved.surface.borderWidth).toBe(borderWidths.surface);
        expect(resolved.mode).toBe(base.mode);
        expect(resolved.isDark).toBe(base.isDark);
        expect(resolved.bg).toEqual(base.bg);
        expect(resolved.surface).toEqual(base.surface);
        expect(resolved.overlay).toEqual(base.overlay);
        expect(resolved.text).toEqual(base.text);
        expect(resolved.sideBadges).toEqual(base.sideBadges);
        expect(resolved.glass.blurIntensity).toBe(base.glass.blurIntensity);
        expect(resolved.ambient.opacityByState).toEqual(
          base.ambient.opacityByState,
        );
      }
    }
  });

  it('produces distinct high-contrast Blue-Cyan / Amber / Magenta accents and calibrated 3-level heatmaps for protanopia & deuteranopia', () => {
    for (const themeMode of THEME_MODES) {
      const base = themes[themeMode];

      for (const cbMode of ['protanopia', 'deuteranopia'] as const) {
        const resolved = resolveThemeWithColorBlindMode(base, cbMode);

        // Semantic accents must be mutually distinct
        const semanticSet = new Set([
          resolved.accent.positive,
          resolved.accent.warning,
          resolved.accent.danger,
          resolved.accent.pr,
        ]);
        expect(semanticSet.size).toBe(4);

        if (base.isDark) {
          expect(resolved.accent.positive).toBe('#38BDF8');
          expect(resolved.accent.warning).toBe('#FBBF24');
          expect(resolved.accent.danger).toBe('#E879F9');
          expect(resolved.accent.pr).toBe('#FDE047');
        } else {
          expect(resolved.accent.positive).toBe('#0284C7');
          expect(resolved.accent.warning).toBe('#D97706');
          expect(resolved.accent.danger).toBe('#C026D3');
          expect(resolved.accent.pr).toBe('#CA8A04');
        }

        // Rest & M/W/F set badges stay aligned with remapped semantics
        expect(resolved.accent.rest).toBe(resolved.accent.positive);
        expect(resolved.setBadges.M.text).toBe(resolved.accent.positive);
        expect(resolved.setBadges.W.text).toBe(resolved.accent.warning);
        expect(resolved.setBadges.F.text).toBe(resolved.accent.danger);

        // 3 active heatmap levels must all be distinct and none stays transparent
        expect(resolved.muscleVolume.none.fill).toBe('transparent');
        const heatmapFills = new Set([
          resolved.muscleVolume.belowMev.fill,
          resolved.muscleVolume.productive.fill,
          resolved.muscleVolume.aboveMav.fill,
        ]);
        expect(heatmapFills.size).toBe(3);
      }

      // Dedicated calibration between protanopia and deuteranopia heatmap scales
      const prot = resolveThemeWithColorBlindMode(base, 'protanopia');
      const deut = resolveThemeWithColorBlindMode(base, 'deuteranopia');
      expect(prot.muscleVolume.belowMev.fill).not.toBe(
        deut.muscleVolume.belowMev.fill,
      );
      expect(prot.muscleVolume.productive.fill).not.toBe(
        deut.muscleVolume.productive.fill,
      );
    }
  });

  it('produces Turquoise / Coral-Crimson accents and Coral->Crimson->Bordeaux heatmap for tritanopia', () => {
    for (const base of [obsidianTheme, cobaltTheme, highContrastTheme]) {
      const resolved = resolveThemeWithColorBlindMode(base, 'tritanopia');

      // Semantic accents must be mutually distinct
      const semanticSet = new Set([
        resolved.accent.positive,
        resolved.accent.warning,
        resolved.accent.danger,
        resolved.accent.pr,
      ]);
      expect(semanticSet.size).toBe(4);

      // Brand primary shifts to Crimson/Coral with white CTA text
      expect(resolved.brand.onPrimary).toBe('#FFFFFF');
      expect(resolved.button.primaryText).toBe('#FFFFFF');
      expect(resolved.button.primaryBg).toBe(resolved.brand.primary);
      expect(resolved.chart.primary).not.toBe(resolved.brand.primary);

      if (base.isDark) {
        expect(resolved.brand.primary).toBe('#F43F5E');
        expect(resolved.accent.positive).toBe('#2DD4BF');
        expect(resolved.accent.warning).toBe('#F9A8D4');
        expect(resolved.accent.danger).toBe('#EF4444');
        expect(resolved.chart.primary).toBe('#22D3EE');
      } else {
        expect(resolved.brand.primary).toBe('#E11D48');
        expect(resolved.accent.positive).toBe('#0D9488');
        expect(resolved.accent.warning).toBe('#BE185D');
        expect(resolved.accent.danger).toBe('#B91C1C');
        expect(resolved.chart.primary).toBe('#0F766E');
      }

      // 3-level Coral -> Crimson -> Bordeaux heatmap
      expect(resolved.muscleVolume.none.fill).toBe('transparent');
      expect(resolved.muscleVolume.belowMev.fill).toBe('#FDA4AF');
      expect(resolved.muscleVolume.productive.fill).toBe('#E11D48');
      expect(resolved.muscleVolume.aboveMav.fill).toBe('#881337');
      expect(resolved.muscleVolume.belowMev.swatch).toBe('#FDA4AF');
      expect(resolved.muscleVolume.productive.swatch).toBe('#E11D48');
      expect(resolved.muscleVolume.aboveMav.swatch).toBe('#881337');
    }
  });
});

describe('SettingsStore colorBlindMode persistence & fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(mockSettingsState)) {
      delete mockSettingsState[key];
    }
    useSettingsStore.setState({
      settings: {
        ...DEFAULT_APP_SETTINGS,
        available_plates_kg: [...DEFAULT_APP_SETTINGS.available_plates_kg],
        available_plates_lb: [...DEFAULT_APP_SETTINGS.available_plates_lb],
        routine_folder_order: [...DEFAULT_APP_SETTINGS.routine_folder_order],
        routine_day_notes: { ...DEFAULT_APP_SETTINGS.routine_day_notes },
      },
      colorBlindMode: 'none',
      isHydrated: false,
    });
  });

  it('persists valid colorBlindMode values and normalizes invalid inputs to none', () => {
    expect(useSettingsStore.getState().colorBlindMode).toBe('none');
    expect(useSettingsStore.getState().settings.color_blind_mode).toBe('none');

    useSettingsStore.getState().setColorBlindMode('protanopia');
    expect(useSettingsStore.getState().colorBlindMode).toBe('protanopia');
    expect(useSettingsStore.getState().settings.color_blind_mode).toBe(
      'protanopia',
    );
    expect(mockSetSetting).toHaveBeenCalledWith(
      'color_blind_mode',
      'protanopia',
    );

    useSettingsStore.getState().setColorBlindMode('tritanopia');
    expect(useSettingsStore.getState().colorBlindMode).toBe('tritanopia');
    expect(mockSetSetting).toHaveBeenLastCalledWith(
      'color_blind_mode',
      'tritanopia',
    );

    // Invalid value passed through updateSetting safely falls back to 'none'
    useSettingsStore
      .getState()
      .updateSetting(
        'color_blind_mode',
        'achromatopsia' as unknown as 'none',
      );
    expect(useSettingsStore.getState().colorBlindMode).toBe('none');
    expect(useSettingsStore.getState().settings.color_blind_mode).toBe('none');
    expect(mockSetSetting).toHaveBeenLastCalledWith('color_blind_mode', 'none');
  });

  it('hydrates persisted color_blind_mode and falls back to none when corrupted', () => {
    mockGetAllSettings.mockReturnValueOnce({
      ...DEFAULT_APP_SETTINGS,
      color_blind_mode: 'deuteranopia',
    });

    const loaded = useSettingsStore.getState().hydrateSettings();
    expect(loaded.color_blind_mode).toBe('deuteranopia');
    expect(useSettingsStore.getState().colorBlindMode).toBe('deuteranopia');

    mockGetAllSettings.mockReturnValueOnce({
      ...DEFAULT_APP_SETTINGS,
      color_blind_mode: 'corrupted_value' as unknown as 'none',
    });

    const recovered = useSettingsStore.getState().hydrateSettings();
    expect(recovered.color_blind_mode).toBe('none');
    expect(useSettingsStore.getState().colorBlindMode).toBe('none');
  });
});

describe('GestureLockStore segmented control interaction lock', () => {
  beforeEach(() => {
    useGestureLockStore.getState().resetSegmentedGestureLock();
  });

  it('locks idempotently per owner and never remains stuck after release/unmount', () => {
    expect(useGestureLockStore.getState().isSegmentedInteracting).toBe(false);

    // Double lock from same instance (e.g. onTouchStart + onPanResponderGrant)
    lockSegmentedGesture('seg-1');
    lockSegmentedGesture('seg-1');
    expect(useGestureLockStore.getState().isSegmentedInteracting).toBe(true);

    // Single unlock releases immediately
    unlockSegmentedGesture('seg-1');
    expect(useGestureLockStore.getState().isSegmentedInteracting).toBe(false);

    // Concurrent owners only unlock once all release
    lockSegmentedGesture('seg-1');
    lockSegmentedGesture('seg-2');
    unlockSegmentedGesture('seg-1');
    expect(useGestureLockStore.getState().isSegmentedInteracting).toBe(true);
    unlockSegmentedGesture('seg-2');
    expect(useGestureLockStore.getState().isSegmentedInteracting).toBe(false);
  });
});
