import { describe, expect, it } from 'vitest';

import {
  borderWidths,
  cobaltTheme,
  highContrastTheme,
  isDarkThemeMode,
  layoutMetrics,
  normalizeThemeMode,
  obsidianTheme,
  radii,
  spacing,
  THEME_MODES,
  themes,
  touchTargets,
  typography,
} from '@/theme/tokens';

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

function relativeLuminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ALL_THEMES = [obsidianTheme, cobaltTheme, highContrastTheme] as const;

describe('Theme mathematical dimension parity (obsidian vs cobalt vs highContrast)', () => {
  it('exposes identical token schema across all 3 themes', () => {
    expect(THEME_MODES).toEqual(['obsidian', 'cobalt', 'highContrast']);
    expect(Object.keys(themes).sort()).toEqual([...THEME_MODES].sort());

    const obsidianKeys = collectKeys(themes.obsidian);
    expect(collectKeys(themes.cobalt)).toEqual(obsidianKeys);
    expect(collectKeys(themes.highContrast)).toEqual(obsidianKeys);

    expect(themes.obsidian).toBe(obsidianTheme);
    expect(themes.cobalt).toBe(cobaltTheme);
    expect(themes.highContrast).toBe(highContrastTheme);

    expect(obsidianTheme.mode).toBe('obsidian');
    expect(cobaltTheme.mode).toBe('cobalt');
    expect(highContrastTheme.mode).toBe('highContrast');

    expect(obsidianTheme.isDark).toBe(true);
    expect(cobaltTheme.isDark).toBe(true);
    expect(highContrastTheme.isDark).toBe(false);

    expect(isDarkThemeMode('obsidian')).toBe(true);
    expect(isDarkThemeMode('cobalt')).toBe(true);
    expect(isDarkThemeMode('highContrast')).toBe(false);

    expect(normalizeThemeMode('obsidian')).toBe('obsidian');
    expect(normalizeThemeMode('cobalt')).toBe('cobalt');
    expect(normalizeThemeMode('highContrast')).toBe('highContrast');
    expect(normalizeThemeMode('unknown')).toBe('obsidian');
    expect(normalizeThemeMode(null)).toBe('obsidian');
  });

  it('keeps surface borderWidth strictly identical across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      expect(theme.surface.borderWidth).toBe(borderWidths.surface);
      expect(theme.surface.borderWidth).toBeGreaterThan(0);
    }
    expect(borderWidths.glass).toBe(borderWidths.surface);
    expect(borderWidths.sheet).toBe(borderWidths.surface);
  });

  it('guarantees no geometric numeric token diverges across obsidian, cobalt, and highContrast', () => {
    // Only non-geometric visual effect numbers (blur intensity, ambient opacity) may vary
    const allowedVisualOnlyNumericPaths = new Set([
      'glass.blurIntensity',
      'ambient.opacityByState.idle',
      'ambient.opacityByState.resting',
      'ambient.opacityByState.prUnlocked',
    ]);

    const obsidianNums = collectNumericLeafPaths(obsidianTheme);
    const cobaltNums = collectNumericLeafPaths(cobaltTheme);
    const highContrastNums = collectNumericLeafPaths(highContrastTheme);

    expect(Object.keys(cobaltNums).sort()).toEqual(
      Object.keys(obsidianNums).sort(),
    );
    expect(Object.keys(highContrastNums).sort()).toEqual(
      Object.keys(obsidianNums).sort(),
    );

    // Cobalt inherits every single numeric token from obsidian verbatim
    expect(cobaltNums).toEqual(obsidianNums);

    for (const key of Object.keys(obsidianNums)) {
      if (allowedVisualOnlyNumericPaths.has(key)) {
        continue;
      }
      expect(cobaltNums[key], `Numeric token "${key}" (cobalt) must match`).toBe(
        obsidianNums[key],
      );
      expect(
        highContrastNums[key],
        `Numeric token "${key}" (highContrast) must match`,
      ).toBe(obsidianNums[key]);
    }
  });

  it('inherits dark OLED surfaces, cards, text, overlays, ambient, and fixed semantic tokens from obsidian in cobalt', () => {
    expect(cobaltTheme.bg).toEqual(obsidianTheme.bg);
    expect(cobaltTheme.surface).toEqual(obsidianTheme.surface);
    expect(cobaltTheme.overlay).toEqual(obsidianTheme.overlay);
    expect(cobaltTheme.text).toEqual(obsidianTheme.text);
    expect(cobaltTheme.accent).toEqual(obsidianTheme.accent);
    expect(cobaltTheme.ambient).toEqual(obsidianTheme.ambient);
    expect(cobaltTheme.sideBadges).toEqual(obsidianTheme.sideBadges);
    expect(cobaltTheme.muscleVolume.none).toEqual(
      obsidianTheme.muscleVolume.none,
    );
    expect(cobaltTheme.button.secondaryBg).toBe(
      obsidianTheme.button.secondaryBg,
    );
    expect(cobaltTheme.button.secondaryText).toBe(
      obsidianTheme.button.secondaryText,
    );
    expect(cobaltTheme.button.secondaryBorder).toBe(
      obsidianTheme.button.secondaryBorder,
    );
    expect(cobaltTheme.glass.fallbackSurface).toBe(
      obsidianTheme.glass.fallbackSurface,
    );
    expect(cobaltTheme.glass.border).toBe(obsidianTheme.glass.border);
    expect(cobaltTheme.glass.blurIntensity).toBe(
      obsidianTheme.glass.blurIntensity,
    );
    expect(cobaltTheme.glass.tintColor).toBe(obsidianTheme.glass.tintColor);
    expect(cobaltTheme.glass.semanticTints.neutral).toBe(
      obsidianTheme.glass.semanticTints.neutral,
    );
    expect(cobaltTheme.glass.semanticTints.rest).toBe(
      obsidianTheme.glass.semanticTints.rest,
    );
    expect(cobaltTheme.glass.semanticTints.success).toBe(
      obsidianTheme.glass.semanticTints.success,
    );
    expect(cobaltTheme.glass.semanticTints.warning).toBe(
      obsidianTheme.glass.semanticTints.warning,
    );
    expect(cobaltTheme.glass.semanticTints.pr).toBe(
      obsidianTheme.glass.semanticTints.pr,
    );
    expect(cobaltTheme.glass.semanticTints.danger).toBe(
      obsidianTheme.glass.semanticTints.danger,
    );
    expect(cobaltTheme.setBadges.N).toEqual(obsidianTheme.setBadges.N);
    expect(cobaltTheme.setBadges.W).toEqual(obsidianTheme.setBadges.W);
    expect(cobaltTheme.setBadges.F).toEqual(obsidianTheme.setBadges.F);
    expect(cobaltTheme.setBadges.M).toEqual(obsidianTheme.setBadges.M);
  });

  it('uses shared invariant typography metrics (fontSize, lineHeight, fontWeight, letterSpacing)', () => {
    for (const [, variant] of Object.entries(typography)) {
      expect(typeof variant.fontSize).toBe('number');
      expect(variant.fontSize).toBeGreaterThan(0);
      expect(typeof variant.lineHeight).toBe('number');
      expect(variant.lineHeight).toBeGreaterThanOrEqual(variant.fontSize);
      expect(typeof variant.fontWeight).toBe('string');
      if ('letterSpacing' in variant) {
        expect(typeof variant.letterSpacing).toBe('number');
      }
    }
  });

  it('uses shared invariant spacing, radii, touchTargets and layoutMetrics', () => {
    for (const value of Object.values(spacing)) {
      expect(typeof value).toBe('number');
      expect(value).toBeGreaterThan(0);
    }
    for (const value of Object.values(radii)) {
      expect(typeof value).toBe('number');
      expect(value).toBeGreaterThan(0);
    }
    expect(touchTargets.min).toBeGreaterThanOrEqual(44);
    expect(touchTargets.sessionControl).toBeGreaterThanOrEqual(48);
    for (const value of Object.values(layoutMetrics)) {
      expect(typeof value).toBe('number');
      expect(value).toBeGreaterThan(0);
    }
  });

  it('keeps SX and DX side badges on the exact same text/border color with a distinct darker background for DX', () => {
    for (const theme of ALL_THEMES) {
      expect(theme.sideBadges.text).toBe(theme.text.secondary);
      expect(theme.sideBadges.border).toBe(theme.surface.border);
      expect(theme.sideBadges.bgRight).not.toBe(theme.sideBadges.bgLeft);
    }
  });

  it('maintains calibrated translucent Liquid Glass parity across all 3 themes', () => {
    for (const theme of ALL_THEMES) {
      expect(theme.glass.blurIntensity).toBe(obsidianTheme.glass.blurIntensity);
      expect(Object.keys(theme.glass.semanticTints).sort()).toEqual(
        Object.keys(obsidianTheme.glass.semanticTints).sort(),
      );
    }

    // Ensure highContrast glass neutral tint stays subtly translucent (<= 0.30 alpha)
    // so iOS 26 UIGlassEffect refraction is never washed out by opaque white.
    const alphaMatch = highContrastTheme.glass.tintColor?.match(
      /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/,
    );
    expect(alphaMatch).not.toBeNull();
    expect(Number(alphaMatch?.[1])).toBeLessThanOrEqual(0.3);
    expect(highContrastTheme.glass.semanticTints.neutral).toBe(
      highContrastTheme.glass.tintColor,
    );
  });

  it('preserves Electric Indigo tokens on obsidian/highContrast and defines classic Cobalt Blue tokens on cobalt', () => {
    // Obsidian Electric Indigo brand palette (untouched)
    expect(obsidianTheme.brand.primary).toBe('#7C5CFF');
    expect(obsidianTheme.brand.onPrimary).toBe('#FFFFFF');
    expect(obsidianTheme.brand.pressed).toBe('#6A48F5');
    expect(obsidianTheme.brand.accentText).toBe('#9B84FF');
    expect(obsidianTheme.brand.soft).toBe('rgba(124, 92, 255, 0.16)');
    expect(obsidianTheme.brand.border).toBe('rgba(124, 92, 255, 0.48)');
    expect(obsidianTheme.button.primaryBg).toBe('#7C5CFF');
    expect(obsidianTheme.button.primaryPressedBg).toBe('#6A48F5');
    expect(obsidianTheme.button.primaryText).toBe('#FFFFFF');

    // Cobalt Blue brand palette on OLED dark base
    expect(cobaltTheme.brand.primary).toBe('#2563EB');
    expect(cobaltTheme.brand.onPrimary).toBe('#FFFFFF');
    expect(cobaltTheme.brand.pressed).toBe('#1D4ED8');
    expect(cobaltTheme.brand.accentText).toBe('#60A5FA');
    expect(cobaltTheme.brand.soft).toBe('rgba(59, 130, 246, 0.16)');
    expect(cobaltTheme.brand.border).toBe('rgba(59, 130, 246, 0.48)');
    expect(cobaltTheme.button.primaryBg).toBe('#2563EB');
    expect(cobaltTheme.button.primaryPressedBg).toBe('#1D4ED8');
    expect(cobaltTheme.button.primaryText).toBe('#FFFFFF');
    expect(cobaltTheme.glass.semanticTints.primary).toBe(
      'rgba(59, 130, 246, 0.16)',
    );
    expect(cobaltTheme.setBadges.D).toEqual({
      text: '#60A5FA',
      bg: 'rgba(59, 130, 246, 0.16)',
    });

    // HighContrast Electric Indigo brand palette (untouched)
    expect(highContrastTheme.brand.primary).toBe('#5B3DF5');
    expect(highContrastTheme.brand.onPrimary).toBe('#FFFFFF');
    expect(highContrastTheme.brand.pressed).toBe('#4A2CE0');
    expect(highContrastTheme.brand.accentText).toBe('#5B3DF5');
    expect(highContrastTheme.brand.soft).toBe('rgba(91, 61, 245, 0.10)');
    expect(highContrastTheme.brand.border).toBe('rgba(91, 61, 245, 0.42)');
    expect(highContrastTheme.button.primaryBg).toBe('#5B3DF5');
    expect(highContrastTheme.button.primaryPressedBg).toBe('#4A2CE0');
    expect(highContrastTheme.button.primaryText).toBe('#FFFFFF');

    // 3-tone heatmap & volume scales
    expect(obsidianTheme.muscleVolume.belowMev.fill).toBe('#B8A6FF');
    expect(obsidianTheme.muscleVolume.productive.fill).toBe('#7C5CFF');
    expect(obsidianTheme.muscleVolume.aboveMav.fill).toBe('#4328C8');

    expect(cobaltTheme.muscleVolume.belowMev.fill).toBe('#7DD3FC');
    expect(cobaltTheme.muscleVolume.productive.fill).toBe('#2563EB');
    expect(cobaltTheme.muscleVolume.aboveMav.fill).toBe('#1E3A8A');
    expect(cobaltTheme.muscleVolume.aboveMav.border).toBe(
      'rgba(125, 211, 252, 0.62)',
    );

    expect(highContrastTheme.muscleVolume.belowMev.fill).toBe('#A594FF');
    expect(highContrastTheme.muscleVolume.productive.fill).toBe('#5B3DF5');
    expect(highContrastTheme.muscleVolume.aboveMav.fill).toBe('#3720A8');

    // Data-viz chart tokens
    expect(obsidianTheme.chart.primary).toBe('#22D3EE');
    expect(obsidianTheme.chart.areaStart).toBe('rgba(34, 211, 238, 0.24)');
    expect(obsidianTheme.chart.areaEnd).toBe('rgba(34, 211, 238, 0.0)');

    expect(cobaltTheme.chart.primary).toBe('#3B82F6');
    expect(cobaltTheme.chart.areaStart).toBe('rgba(59, 130, 246, 0.24)');
    expect(cobaltTheme.chart.areaEnd).toBe('rgba(59, 130, 246, 0.0)');

    expect(highContrastTheme.chart.primary).toBe('#0284C7');
    expect(highContrastTheme.chart.areaStart).toBe('rgba(2, 132, 199, 0.18)');
    expect(highContrastTheme.chart.areaEnd).toBe('rgba(2, 132, 199, 0.0)');

    // Functional semantic colors remain preserved across all 3 themes
    for (const darkTheme of [obsidianTheme, cobaltTheme]) {
      expect(darkTheme.accent.positive).toBe('#30D158');
      expect(darkTheme.accent.warning).toBe('#FF9F0A');
      expect(darkTheme.accent.pr).toBe('#FFD60A');
      expect(darkTheme.accent.danger).toBe('#FF453A');
    }
    expect(highContrastTheme.accent.positive).toBe('#15803D');
    expect(highContrastTheme.accent.warning).toBe('#EA580C');
    expect(highContrastTheme.accent.pr).toBe('#B45309');
    expect(highContrastTheme.accent.danger).toBe('#DC2626');

    for (const theme of ALL_THEMES) {
      expect(theme.muscleVolume.none.fill).toBe('transparent');
      expect(theme.muscleVolume.productive.fill).toBe(theme.brand.primary);
      expect(theme.muscleVolume.productive.swatch).toBe(theme.brand.primary);
      expect(theme.chart.primary).not.toBe(theme.brand.primary);
      expect(theme.muscleVolume.belowMev.fill).not.toBe(
        theme.muscleVolume.productive.fill,
      );
      expect(theme.muscleVolume.aboveMav.fill).not.toBe(
        theme.muscleVolume.productive.fill,
      );
      expect(theme.muscleVolume.belowMev.fill).not.toBe(
        theme.muscleVolume.aboveMav.fill,
      );
    }

    // Verify high-contrast dark accent text achieves > 6:1 on dark OLED card (#111113) for both obsidian and cobalt
    for (const darkTheme of [obsidianTheme, cobaltTheme]) {
      const darkCardContrast =
        (relativeLuminance(darkTheme.brand.accentText) + 0.05) /
        (relativeLuminance(darkTheme.surface.card) + 0.05);
      expect(darkCardContrast).toBeGreaterThan(6);
    }
  });
});
