import { describe, expect, it } from 'vitest';

import {
  borderWidths,
  highContrastTheme,
  layoutMetrics,
  obsidianTheme,
  radii,
  spacing,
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

describe('Theme mathematical dimension parity (obsidian vs highContrast)', () => {
  it('exposes identical token schema between obsidian and highContrast', () => {
    expect(collectKeys(themes.obsidian)).toEqual(
      collectKeys(themes.highContrast),
    );
    expect(themes.obsidian).toBe(obsidianTheme);
    expect(themes.highContrast).toBe(highContrastTheme);
  });

  it('keeps surface borderWidth strictly identical across both themes', () => {
    expect(obsidianTheme.surface.borderWidth).toBe(
      highContrastTheme.surface.borderWidth,
    );
    expect(obsidianTheme.surface.borderWidth).toBe(borderWidths.surface);
    expect(obsidianTheme.surface.borderWidth).toBeGreaterThan(0);
    expect(borderWidths.glass).toBe(borderWidths.surface);
    expect(borderWidths.sheet).toBe(borderWidths.surface);
  });

  it('guarantees no geometric numeric token diverges between obsidian and highContrast', () => {
    // Only non-geometric visual effect numbers (blur intensity, ambient opacity) may vary
    const allowedVisualOnlyNumericPaths = new Set([
      'glass.blurIntensity',
      'ambient.opacityByState.idle',
      'ambient.opacityByState.resting',
      'ambient.opacityByState.prUnlocked',
    ]);

    const obsidianNums = collectNumericLeafPaths(obsidianTheme);
    const highContrastNums = collectNumericLeafPaths(highContrastTheme);

    expect(Object.keys(obsidianNums).sort()).toEqual(
      Object.keys(highContrastNums).sort(),
    );

    for (const key of Object.keys(obsidianNums)) {
      if (allowedVisualOnlyNumericPaths.has(key)) {
        continue;
      }
      expect(obsidianNums[key], `Numeric token "${key}" must match`).toBe(
        highContrastNums[key],
      );
    }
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
    for (const theme of [obsidianTheme, highContrastTheme]) {
      expect(theme.sideBadges.text).toBe(theme.text.secondary);
      expect(theme.sideBadges.border).toBe(theme.surface.border);
      expect(theme.sideBadges.bgRight).not.toBe(theme.sideBadges.bgLeft);
    }
  });

  it('maintains calibrated translucent Liquid Glass parity across obsidian and highContrast', () => {
    expect(highContrastTheme.glass.blurIntensity).toBe(
      obsidianTheme.glass.blurIntensity,
    );
    expect(Object.keys(highContrastTheme.glass.semanticTints).sort()).toEqual(
      Object.keys(obsidianTheme.glass.semanticTints).sort(),
    );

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

  it('defines Electric Indigo brand, 3-tone indigo muscleVolume, and Cyan chart tokens across both themes', () => {
    // Obsidian Electric Indigo brand palette
    expect(obsidianTheme.brand.primary).toBe('#7C5CFF');
    expect(obsidianTheme.brand.onPrimary).toBe('#FFFFFF');
    expect(obsidianTheme.brand.pressed).toBe('#6A48F5');
    expect(obsidianTheme.brand.accentText).toBe('#9B84FF');
    expect(obsidianTheme.brand.soft).toBe('rgba(124, 92, 255, 0.16)');
    expect(obsidianTheme.brand.border).toBe('rgba(124, 92, 255, 0.48)');
    expect(obsidianTheme.button.primaryBg).toBe('#7C5CFF');
    expect(obsidianTheme.button.primaryPressedBg).toBe('#6A48F5');
    expect(obsidianTheme.button.primaryText).toBe('#FFFFFF');

    // HighContrast Electric Indigo brand palette
    expect(highContrastTheme.brand.primary).toBe('#5B3DF5');
    expect(highContrastTheme.brand.onPrimary).toBe('#FFFFFF');
    expect(highContrastTheme.brand.pressed).toBe('#4A2CE0');
    expect(highContrastTheme.brand.accentText).toBe('#5B3DF5');
    expect(highContrastTheme.brand.soft).toBe('rgba(91, 61, 245, 0.10)');
    expect(highContrastTheme.brand.border).toBe('rgba(91, 61, 245, 0.42)');
    expect(highContrastTheme.button.primaryBg).toBe('#5B3DF5');
    expect(highContrastTheme.button.primaryPressedBg).toBe('#4A2CE0');
    expect(highContrastTheme.button.primaryText).toBe('#FFFFFF');

    // 3-tone monochrome indigo heatmap & volume scale
    expect(obsidianTheme.muscleVolume.belowMev.fill).toBe('#B8A6FF');
    expect(obsidianTheme.muscleVolume.productive.fill).toBe('#7C5CFF');
    expect(obsidianTheme.muscleVolume.aboveMav.fill).toBe('#4328C8');
    expect(highContrastTheme.muscleVolume.belowMev.fill).toBe('#A594FF');
    expect(highContrastTheme.muscleVolume.productive.fill).toBe('#5B3DF5');
    expect(highContrastTheme.muscleVolume.aboveMav.fill).toBe('#3720A8');

    // Dedicated Cyan data-viz tokens (distinct from Electric Indigo UI)
    expect(obsidianTheme.chart.primary).toBe('#22D3EE');
    expect(obsidianTheme.chart.areaStart).toBe('rgba(34, 211, 238, 0.24)');
    expect(obsidianTheme.chart.areaEnd).toBe('rgba(34, 211, 238, 0.0)');
    expect(highContrastTheme.chart.primary).toBe('#0284C7');
    expect(highContrastTheme.chart.areaStart).toBe('rgba(2, 132, 199, 0.18)');
    expect(highContrastTheme.chart.areaEnd).toBe('rgba(2, 132, 199, 0.0)');

    // Functional semantic colors remain preserved
    expect(obsidianTheme.accent.positive).toBe('#30D158');
    expect(obsidianTheme.accent.warning).toBe('#FF9F0A');
    expect(obsidianTheme.accent.pr).toBe('#FFD60A');
    expect(obsidianTheme.accent.danger).toBe('#FF453A');
    expect(highContrastTheme.accent.positive).toBe('#15803D');
    expect(highContrastTheme.accent.warning).toBe('#EA580C');
    expect(highContrastTheme.accent.pr).toBe('#B45309');
    expect(highContrastTheme.accent.danger).toBe('#DC2626');

    for (const theme of [obsidianTheme, highContrastTheme]) {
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

    // Verify high-contrast dark accent text (#9B84FF) achieves > 6:1 on obsidian card (#111113)
    const luminance = (hex: string) => {
      const n = Number.parseInt(hex.slice(1), 16);
      const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const darkCardContrast =
      (luminance(obsidianTheme.brand.accentText) + 0.05) /
      (luminance(obsidianTheme.surface.card) + 0.05);
    expect(darkCardContrast).toBeGreaterThan(6);
  });
});
