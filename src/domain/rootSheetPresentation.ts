import {
  borderWidths,
  radii,
  spacing,
  type ThemeTokens,
} from '@/theme/tokens';

export type RootSheetVariant = 'sheet' | 'center';

export type RootSheetBackdropStrength = 'normal' | 'strong';

export interface RootSheetAnimationSpec {
  readonly openDurationMs: number;
  readonly closeDurationMs: number;
  readonly reduceMotionDurationMs: number;
  readonly centerOpenStartScale: number;
  readonly centerCloseEndScale: number;
  readonly centerOffsetY: number;
}

export const ROOT_SHEET_ANIMATION_BY_VARIANT: Record<
  RootSheetVariant,
  RootSheetAnimationSpec
> = {
  sheet: {
    openDurationMs: 260,
    closeDurationMs: 210,
    reduceMotionDurationMs: 110,
    centerOpenStartScale: 1,
    centerCloseEndScale: 1,
    centerOffsetY: 0,
  },
  center: {
    openDurationMs: 250,
    closeDurationMs: 205,
    reduceMotionDurationMs: 110,
    centerOpenStartScale: 0.94,
    centerCloseEndScale: 0.95,
    centerOffsetY: 12,
  },
} as const;

export const ROOT_SHEET_DEFAULTS = {
  centerMaxWidth: 420,
  centerHorizontalMargin: spacing.lg,
  sheetTopRadius: radii.cardLarge,
  centerRadius: radii.card,
  sheetMaxHeightPercent: '90%' as const,
  centerMaxHeightPercent: '84%' as const,
  baseZIndex: 75,
} as const;

export interface RootSheetSurfaceStyleSpec {
  readonly backgroundColor: string;
  readonly borderColor: string;
  readonly borderCurve: 'continuous';
  readonly borderTopWidth: number;
  readonly borderLeftWidth: number;
  readonly borderRightWidth: number;
  readonly borderBottomWidth: number;
  readonly borderTopLeftRadius: number;
  readonly borderTopRightRadius: number;
  readonly borderBottomLeftRadius: number;
  readonly borderBottomRightRadius: number;
}

/**
 * Pure geometric + color specification for the bordered secondary window container.
 * Guarantees 100% pixel parity between `obsidian` and `highContrast` themes:
 * - `sheet`: 1pt crisp border on top + left + right, 0 on bottom (anchored flush),
 *   28pt continuous top corners and 0 bottom corners.
 * - `center`: 1pt crisp border on all 4 sides, uniform 24pt continuous radius.
 */
export function resolveRootSheetSurfaceSpec(
  variant: RootSheetVariant,
  theme: ThemeTokens,
): RootSheetSurfaceStyleSpec {
  const bw = borderWidths.sheet;

  if (variant === 'center') {
    const r = ROOT_SHEET_DEFAULTS.centerRadius;
    return {
      backgroundColor: theme.overlay.sheetSurface,
      borderColor: theme.overlay.sheetBorder,
      borderCurve: 'continuous',
      borderTopWidth: bw,
      borderLeftWidth: bw,
      borderRightWidth: bw,
      borderBottomWidth: bw,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomLeftRadius: r,
      borderBottomRightRadius: r,
    };
  }

  const topR = ROOT_SHEET_DEFAULTS.sheetTopRadius;
  return {
    backgroundColor: theme.overlay.sheetSurface,
    borderColor: theme.overlay.sheetBorder,
    borderCurve: 'continuous',
    borderTopWidth: bw,
    borderLeftWidth: bw,
    borderRightWidth: bw,
    borderBottomWidth: 0,
    borderTopLeftRadius: topR,
    borderTopRightRadius: topR,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  };
}

/**
 * Computes the iOS KeyboardAvoidingView negative offset so a bottom sheet with
 * constant safe-area `paddingBottom = Math.max(insetsBottom, minPadding)` glides
 * smoothly above the keyboard without React state jumps or double bottom padding.
 */
export function computeSheetKeyboardOffset(
  insetsBottom: number,
  minBottomPadding = 12,
): number {
  const extraInset = Math.max(0, insetsBottom - minBottomPadding);
  return extraInset === 0 ? 0 : -extraInset;
}
