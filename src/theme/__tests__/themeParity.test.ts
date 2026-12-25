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

  it('anchors muscleVolume productive zone to brand cobalt primary across both themes', () => {
    for (const theme of [obsidianTheme, highContrastTheme]) {
      expect(theme.muscleVolume.none.fill).toBe('transparent');
      expect(theme.muscleVolume.productive.fill).toBe(theme.brand.primary);
      expect(theme.muscleVolume.productive.swatch).toBe(theme.brand.primary);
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
  });
});
