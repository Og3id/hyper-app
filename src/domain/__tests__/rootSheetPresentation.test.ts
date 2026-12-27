import { describe, expect, it } from 'vitest';

import {
  computeCenterKeyboardLayout,
  computeSheetKeyboardOffset,
  computeSheetPositionerMaxHeight,
  isTapWithinMoveSlop,
  resolveRootSheetBackdropAction,
  resolveRootSheetSurfaceSpec,
  ROOT_SHEET_ANIMATION_BY_VARIANT,
  ROOT_SHEET_DEFAULTS,
  ROOT_SHEET_KEYBOARD_METRICS,
} from '@/domain/rootSheetPresentation';
import {
  borderWidths,
  cobaltTheme,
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

  it('resolves a borderless surface + top continuous radii for variant="sheet"', () => {
    const obsidianSpec = resolveRootSheetSurfaceSpec('sheet', obsidianTheme);
    const cobaltSpec = resolveRootSheetSurfaceSpec('sheet', cobaltTheme);
    const lightSpec = resolveRootSheetSurfaceSpec('sheet', highContrastTheme);

    for (const [spec, theme] of [
      [obsidianSpec, obsidianTheme],
      [cobaltSpec, cobaltTheme],
      [lightSpec, highContrastTheme],
    ] as const) {
      expect(spec.backgroundColor).toBe(theme.overlay.sheetSurface);
      expect(spec.borderCurve).toBe('continuous');
      expect(spec.borderWidth).toBe(0);
      expect(spec).not.toHaveProperty('borderColor');
      expect(spec).not.toHaveProperty('borderTopWidth');
      expect(spec).not.toHaveProperty('borderLeftWidth');
      expect(spec).not.toHaveProperty('borderRightWidth');
      expect(spec).not.toHaveProperty('borderBottomWidth');
      expect(spec.borderTopLeftRadius).toBe(radii.cardLarge);
      expect(spec.borderTopRightRadius).toBe(radii.cardLarge);
      expect(spec.borderBottomLeftRadius).toBe(0);
      expect(spec.borderBottomRightRadius).toBe(0);
    }
  });

  it('resolves a thin 1pt perimeter border + uniform continuous radii exclusively for variant="center"', () => {
    const obsidianSpec = resolveRootSheetSurfaceSpec('center', obsidianTheme);
    const cobaltSpec = resolveRootSheetSurfaceSpec('center', cobaltTheme);
    const lightSpec = resolveRootSheetSurfaceSpec('center', highContrastTheme);

    for (const [spec, theme] of [
      [obsidianSpec, obsidianTheme],
      [cobaltSpec, cobaltTheme],
      [lightSpec, highContrastTheme],
    ] as const) {
      expect(spec.backgroundColor).toBe(theme.overlay.sheetSurface);
      expect(spec.borderCurve).toBe('continuous');
      expect(spec.borderWidth).toBe(borderWidths.sheet);
      expect(spec.borderWidth).toBe(1);
      expect(spec.borderColor).toBe(theme.overlay.sheetBorder);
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

  it('dismisses the keyboard on first backdrop tap before closing the sheet on subsequent tap', () => {
    expect(
      resolveRootSheetBackdropAction({
        isKeyboardVisible: true,
        backdropDismissible: true,
      }),
    ).toBe('dismiss_keyboard');

    expect(
      resolveRootSheetBackdropAction({
        isKeyboardVisible: true,
        backdropDismissible: false,
      }),
    ).toBe('dismiss_keyboard');

    expect(
      resolveRootSheetBackdropAction({
        isKeyboardVisible: false,
        backdropDismissible: true,
      }),
    ).toBe('close_sheet');

    expect(
      resolveRootSheetBackdropAction({
        isKeyboardVisible: false,
        backdropDismissible: false,
      }),
    ).toBe('noop');
  });

  it('distinguishes clean surface taps from drags for in-sheet keyboard dismissal', () => {
    expect(isTapWithinMoveSlop(100, 200, 104, 205)).toBe(true);
    expect(isTapWithinMoveSlop(100, 200, 100, 210)).toBe(true);
    expect(isTapWithinMoveSlop(100, 200, 100, 218)).toBe(false);
    expect(isTapWithinMoveSlop(Number.NaN, 200, 100, 200)).toBe(false);
  });

  it('maintains strict geometric parity across obsidian, cobalt, and highContrast for both variants', () => {
    for (const variant of ['sheet', 'center'] as const) {
      const obsidianSpec = resolveRootSheetSurfaceSpec(variant, obsidianTheme);
      const cobaltSpec = resolveRootSheetSurfaceSpec(variant, cobaltTheme);
      const lightSpec = resolveRootSheetSurfaceSpec(variant, highContrastTheme);

      const pickGeometry = (
        spec: ReturnType<typeof resolveRootSheetSurfaceSpec>,
      ) => ({
        borderCurve: spec.borderCurve,
        borderWidth: spec.borderWidth,
        borderTopLeftRadius: spec.borderTopLeftRadius,
        borderTopRightRadius: spec.borderTopRightRadius,
        borderBottomLeftRadius: spec.borderBottomLeftRadius,
        borderBottomRightRadius: spec.borderBottomRightRadius,
      });

      expect(pickGeometry(cobaltSpec)).toEqual(pickGeometry(obsidianSpec));
      expect(pickGeometry(lightSpec)).toEqual(pickGeometry(obsidianSpec));
      expect(cobaltSpec.backgroundColor).toBe(obsidianSpec.backgroundColor);
    }
  });

  it('keeps home-indicator safe area intact and surface anchored at bottom: 0 when keyboard is closed (insets.bottom = 34)', () => {
    const result = computeSheetKeyboardOffset({
      keyboardHeight: 0,
      insetsBottom: 34,
    });

    expect(result).toEqual({
      surfaceBottomAnchor: 0,
      surfacePaddingBottom: 34,
      effectiveSafeAreaBottom: 34,
      contentBottomPadding: 34,
      keyboardGap: 0,
    });
  });

  it('keeps opaque surface anchored to bottom: 0 behind keyboard, collapses safe area to 0, and applies keyboardHeight as internal paddingBottom (keyboardHeight = 336, insets.bottom = 34)', () => {
    const result = computeSheetKeyboardOffset({
      keyboardHeight: 336,
      insetsBottom: 34,
    });

    expect(result).toEqual({
      surfaceBottomAnchor: 0,
      surfacePaddingBottom:
        336 + ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding,
      effectiveSafeAreaBottom: 0,
      contentBottomPadding: ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding,
      keyboardGap: 0,
    });

    const exactZeroOpenPad = computeSheetKeyboardOffset({
      keyboardHeight: 336,
      insetsBottom: 34,
      keyboardOpenBottomPadding: 0,
    });

    expect(exactZeroOpenPad).toEqual({
      surfaceBottomAnchor: 0,
      surfacePaddingBottom: 336,
      effectiveSafeAreaBottom: 0,
      contentBottomPadding: 0,
      keyboardGap: 0,
    });
  });

  it('collapses safe area smoothly 1:1 during keyboard rise without jumping and handles non-notch / invalid inputs safely', () => {
    const midRise = computeSheetKeyboardOffset({
      keyboardHeight: 16,
      insetsBottom: 34,
      minBottomPadding: 12,
      keyboardOpenBottomPadding: 12,
    });

    expect(midRise.surfaceBottomAnchor).toBe(0);
    expect(midRise.effectiveSafeAreaBottom).toBe(18);
    expect(midRise.contentBottomPadding).toBe(18);
    expect(midRise.surfacePaddingBottom).toBe(34);
    expect(midRise.keyboardGap).toBe(0);

    const nonNotchClosed = computeSheetKeyboardOffset({
      keyboardHeight: 0,
      insetsBottom: 0,
    });
    expect(nonNotchClosed).toEqual({
      surfaceBottomAnchor: 0,
      surfacePaddingBottom: 12,
      effectiveSafeAreaBottom: 0,
      contentBottomPadding: 12,
      keyboardGap: 0,
    });

    const defensive = computeSheetKeyboardOffset({
      keyboardHeight: -20,
      insetsBottom: Number.NaN,
    });
    expect(defensive).toEqual({
      surfaceBottomAnchor: 0,
      surfacePaddingBottom: 12,
      effectiveSafeAreaBottom: 0,
      contentBottomPadding: 12,
      keyboardGap: 0,
    });
  });

  it('expands sheet positioner maxHeight with keyboardHeight while strictly respecting insets.top / Dynamic Island', () => {
    // iPhone Dynamic Island viewport (852pt tall, insets.top = 59pt, 90% closed maxHeight = 767pt)
    const closedMax = computeSheetPositionerMaxHeight({
      windowHeight: 852,
      insetsTop: 59,
      keyboardHeight: 0,
      closedMaxHeightPx: 767,
    });
    expect(closedMax).toBe(767);

    const openMax = computeSheetPositionerMaxHeight({
      windowHeight: 852,
      insetsTop: 59,
      keyboardHeight: 336,
      closedMaxHeightPx: 767,
    });
    // Capped at windowHeight - insetsTop so the "Fine" pill never overlaps Dynamic Island
    expect(openMax).toBe(852 - 59);

    // Compact maxHeight (e.g. 420pt) expands by kb up to viewport - topSafePadding
    const compactOpenMax = computeSheetPositionerMaxHeight({
      windowHeight: 852,
      insetsTop: 59,
      keyboardHeight: 336,
      closedMaxHeightPx: 420,
    });
    expect(compactOpenMax).toBe(420 + 336);
    expect(compactOpenMax).toBeLessThanOrEqual(852 - 59);

    // Non-notch device (insets.top = 0) enforces topSafeMinPadding
    const nonNotchOpen = computeSheetPositionerMaxHeight({
      windowHeight: 667,
      insetsTop: 0,
      keyboardHeight: 260,
      closedMaxHeightPx: 600,
    });
    expect(nonNotchOpen).toBe(
      667 - ROOT_SHEET_KEYBOARD_METRICS.topSafeMinPadding,
    );
  });

  it('computes clean centered dialog keyboard layout with safe area zeroed above keyboard', () => {
    const closed = computeCenterKeyboardLayout({
      keyboardHeight: 0,
      insetsTop: 59,
      insetsBottom: 34,
    });
    expect(closed).toEqual({
      paddingTop: 59,
      paddingBottom: 34,
      effectiveSafeAreaBottom: 34,
      keyboardActive: false,
    });

    const open = computeCenterKeyboardLayout({
      keyboardHeight: 336,
      insetsTop: 59,
      insetsBottom: 34,
    });
    expect(open).toEqual({
      paddingTop: 59,
      paddingBottom: 336 + ROOT_SHEET_KEYBOARD_METRICS.centerKeyboardClearance,
      effectiveSafeAreaBottom: 0,
      keyboardActive: true,
    });
  });
});
