import { describe, expect, it } from 'vitest';

import {
  computeSheetKeyboardOffset,
  resolveRootSheetSurfaceSpec,
  ROOT_SHEET_ANIMATION_BY_VARIANT,
  ROOT_SHEET_DEFAULTS,
} from '@/domain/rootSheetPresentation';
import {
  borderWidths,
  highContrastTheme,
  obsidianTheme,
  radii,
} from '@/theme/tokens';

describe('rootSheetPresentation', () => {
  it('configures smooth iOS open (240-280ms) and close (200-220ms) animation specs', () => {
    const sheet = ROOT_SHEET_ANIMATION_BY_VARIANT.sheet;
    const center = ROOT_SHEET_ANIMATION_BY_VARIANT.center;

    expect(sheet.openDurationMs).toBeGreaterThanOrEqual(240);
    expect(sheet.openDurationMs).toBeLessThanOrEqual(280);
    expect(sheet.closeDurationMs).toBeGreaterThanOrEqual(200);
    expect(sheet.closeDurationMs).toBeLessThanOrEqual(220);

    expect(center.openDurationMs).toBeGreaterThanOrEqual(240);
    expect(center.openDurationMs).toBeLessThanOrEqual(280);
    expect(center.closeDurationMs).toBeGreaterThanOrEqual(200);
    expect(center.closeDurationMs).toBeLessThanOrEqual(220);

    expect(center.centerOpenStartScale).toBe(0.94);
    expect(center.centerCloseEndScale).toBe(0.95);
    expect(center.centerOffsetY).toBe(12);
  });

  it('resolves 3-sided anchored border + top continuous radii for variant="sheet"', () => {
    const darkSpec = resolveRootSheetSurfaceSpec('sheet', obsidianTheme);
    const lightSpec = resolveRootSheetSurfaceSpec('sheet', highContrastTheme);

    for (const [spec, theme] of [
      [darkSpec, obsidianTheme],
      [lightSpec, highContrastTheme],
    ] as const) {
      expect(spec.backgroundColor).toBe(theme.overlay.sheetSurface);
      expect(spec.borderColor).toBe(theme.overlay.sheetBorder);
      expect(spec.borderCurve).toBe('continuous');
      expect(spec.borderTopWidth).toBe(borderWidths.sheet);
      expect(spec.borderLeftWidth).toBe(borderWidths.sheet);
      expect(spec.borderRightWidth).toBe(borderWidths.sheet);
      expect(spec.borderBottomWidth).toBe(0);
      expect(spec.borderTopLeftRadius).toBe(radii.cardLarge);
      expect(spec.borderTopRightRadius).toBe(radii.cardLarge);
      expect(spec.borderBottomLeftRadius).toBe(0);
      expect(spec.borderBottomRightRadius).toBe(0);
    }
  });

  it('resolves 4-sided full border + uniform continuous radii for variant="center"', () => {
    const darkSpec = resolveRootSheetSurfaceSpec('center', obsidianTheme);
    const lightSpec = resolveRootSheetSurfaceSpec('center', highContrastTheme);

    for (const [spec, theme] of [
      [darkSpec, obsidianTheme],
      [lightSpec, highContrastTheme],
    ] as const) {
      expect(spec.backgroundColor).toBe(theme.overlay.sheetSurface);
      expect(spec.borderColor).toBe(theme.overlay.sheetBorder);
      expect(spec.borderCurve).toBe('continuous');
      expect(spec.borderTopWidth).toBe(borderWidths.sheet);
      expect(spec.borderLeftWidth).toBe(borderWidths.sheet);
      expect(spec.borderRightWidth).toBe(borderWidths.sheet);
      expect(spec.borderBottomWidth).toBe(borderWidths.sheet);
      expect(spec.borderTopLeftRadius).toBe(ROOT_SHEET_DEFAULTS.centerRadius);
      expect(spec.borderTopRightRadius).toBe(ROOT_SHEET_DEFAULTS.centerRadius);
      expect(spec.borderBottomLeftRadius).toBe(
        ROOT_SHEET_DEFAULTS.centerRadius,
      );
      expect(spec.borderBottomRightRadius).toBe(
        ROOT_SHEET_DEFAULTS.centerRadius,
      );
    }
  });

  it('maintains strict geometric parity between obsidian and highContrast for both variants', () => {
    for (const variant of ['sheet', 'center'] as const) {
      const darkSpec = resolveRootSheetSurfaceSpec(variant, obsidianTheme);
      const lightSpec = resolveRootSheetSurfaceSpec(variant, highContrastTheme);

      expect({
        borderCurve: darkSpec.borderCurve,
        borderTopWidth: darkSpec.borderTopWidth,
        borderLeftWidth: darkSpec.borderLeftWidth,
        borderRightWidth: darkSpec.borderRightWidth,
        borderBottomWidth: darkSpec.borderBottomWidth,
        borderTopLeftRadius: darkSpec.borderTopLeftRadius,
        borderTopRightRadius: darkSpec.borderTopRightRadius,
        borderBottomLeftRadius: darkSpec.borderBottomLeftRadius,
        borderBottomRightRadius: darkSpec.borderBottomRightRadius,
      }).toEqual({
        borderCurve: lightSpec.borderCurve,
        borderTopWidth: lightSpec.borderTopWidth,
        borderLeftWidth: lightSpec.borderLeftWidth,
        borderRightWidth: lightSpec.borderRightWidth,
        borderBottomWidth: lightSpec.borderBottomWidth,
        borderTopLeftRadius: lightSpec.borderTopLeftRadius,
        borderTopRightRadius: lightSpec.borderTopRightRadius,
        borderBottomLeftRadius: lightSpec.borderBottomLeftRadius,
        borderBottomRightRadius: lightSpec.borderBottomRightRadius,
      });
    }
  });

  it('computes negative keyboard offset cleanly for safe-area bottom insets', () => {
    expect(computeSheetKeyboardOffset(34, 12)).toBe(-22);
    expect(computeSheetKeyboardOffset(12, 12)).toBe(0);
    expect(computeSheetKeyboardOffset(0, 12)).toBe(0);
    expect(computeSheetKeyboardOffset(20, 12)).toBe(-8);
  });
});
