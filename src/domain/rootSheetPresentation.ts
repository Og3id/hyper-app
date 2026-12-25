import { borderWidths, radii, spacing, type ThemeTokens } from '@/theme/tokens';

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

export const ROOT_SHEET_KEYBOARD_METRICS = {
  doneBarHeight: 44,
  donePillHeight: 36,
  doneBarBottomGap: 8,
  sheetMinBottomPadding: 12,
  centerKeyboardClearance: 12,
  topSafeMinPadding: 16,
} as const;

export const ROOT_SHEET_TAP_DISMISS_SLOP_PT = 10;

export type RootSheetBackdropAction =
  | 'dismiss_keyboard'
  | 'close_sheet'
  | 'noop';

/**
 * Pure decision rule for tapping the dark backdrop of any `RootSheetPortal` window:
 * - While the soft keyboard is visible, the FIRST tap strictly dismisses the keyboard
 *   without closing the window.
 * - Once the keyboard is closed, tapping the backdrop closes the window if dismissible.
 */
export function resolveRootSheetBackdropAction(params: {
  readonly isKeyboardVisible: boolean;
  readonly backdropDismissible: boolean;
}): RootSheetBackdropAction {
  if (params.isKeyboardVisible) {
    return 'dismiss_keyboard';
  }
  return params.backdropDismissible ? 'close_sheet' : 'noop';
}

/**
 * Checks whether a touch start->release pair stayed within tap slop (i.e. a clean tap
 * rather than a scroll or drag gesture).
 */
export function isTapWithinMoveSlop(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  slopPt: number = ROOT_SHEET_TAP_DISMISS_SLOP_PT,
): boolean {
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(endX) ||
    !Number.isFinite(endY) ||
    !Number.isFinite(slopPt) ||
    slopPt < 0
  ) {
    return false;
  }
  return Math.hypot(endX - startX, endY - startY) <= slopPt;
}

export interface RootSheetSurfaceStyleSpec {
  readonly backgroundColor: string;
  readonly borderCurve: 'continuous';
  /**
   * - `sheet` (bottom-anchored): strictly `0` (borderless, preserving R21.1).
   * - `center` (floating modal): subtle `1pt` perimeter border (`borderWidths.sheet`)
   *   colored with `theme.overlay.sheetBorder` (R24.5).
   */
  readonly borderWidth: 0 | 1;
  readonly borderColor?: string;
  readonly borderTopLeftRadius: number;
  readonly borderTopRightRadius: number;
  readonly borderBottomLeftRadius: number;
  readonly borderBottomRightRadius: number;
}

/**
 * Pure geometric + color specification for secondary window containers.
 * Guarantees 100% pixel parity between `obsidian` and `highContrast` themes:
 * - `sheet`: borderless opaque surface (`borderWidth: 0`, no `borderColor`), 28pt continuous
 *   top corners and 0 bottom corners (anchored flush to `bottom: 0`).
 * - `center`: opaque floating card with subtle 1pt perimeter border (`theme.overlay.sheetBorder`)
 *   and uniform 24pt continuous radius.
 */
export function resolveRootSheetSurfaceSpec(
  variant: RootSheetVariant,
  theme: ThemeTokens,
): RootSheetSurfaceStyleSpec {
  if (variant === 'center') {
    const r = ROOT_SHEET_DEFAULTS.centerRadius;
    return {
      backgroundColor: theme.overlay.sheetSurface,
      borderCurve: 'continuous',
      borderWidth: borderWidths.sheet,
      borderColor: theme.overlay.sheetBorder,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomLeftRadius: r,
      borderBottomRightRadius: r,
    };
  }

  const topR = ROOT_SHEET_DEFAULTS.sheetTopRadius;
  return {
    backgroundColor: theme.overlay.sheetSurface,
    borderCurve: 'continuous',
    borderWidth: 0,
    borderTopLeftRadius: topR,
    borderTopRightRadius: topR,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  };
}

export interface SheetKeyboardOffsetInput {
  readonly keyboardHeight: number;
  readonly insetsBottom: number;
  readonly minBottomPadding?: number;
  readonly keyboardOpenBottomPadding?: number;
}

export interface SheetKeyboardOffsetResult {
  /** Outer bottom anchor offset of the opaque sheet container (strictly 0: sheet never detaches from bottom: 0). */
  readonly surfaceBottomAnchor: 0;
  /** Total animated `paddingBottom` applied INSIDE the opaque sheet surface (`kb + contentBottomPadding`, covering behind the keyboard with 0 seam). */
  readonly surfacePaddingBottom: number;
  /** Home-indicator safe area inset that smoothly collapses from `insetsBottom` to `0` as the keyboard rises. */
  readonly effectiveSafeAreaBottom: number;
  /** Internal bottom breathing padding directly above keyboard / screen bottom (`Math.max(insetsBottom, minBottomPadding)` closed -> `keyboardOpenBottomPadding` open). */
  readonly contentBottomPadding: number;
  /** Gap between the sheet surface and the keyboard (strictly 0). */
  readonly keyboardGap: 0;
}

/**
 * Pure keyboard layout calculator for `variant="sheet"` bottom sheets and formSheet footers.
 * - Keeps the opaque borderless sheet surface (`sheetSurface`) permanently anchored at
 *   `bottom: 0` behind the keyboard so zero gap or corner seam can ever appear in any frame.
 * - Keyboard closed (`keyboardHeight = 0`, `insetsBottom = 34`): `surfaceBottomAnchor = 0`,
 *   `effectiveSafeAreaBottom = 34`, `contentBottomPadding = 34`, `surfacePaddingBottom = 34`.
 * - Keyboard open (`keyboardHeight = 336`, `insetsBottom = 34`): `surfaceBottomAnchor = 0`,
 *   `effectiveSafeAreaBottom = 0` (home indicator safe area completely removed),
 *   `contentBottomPadding = keyboardOpenBottomPadding`, `surfacePaddingBottom = 336 + keyboardOpenBottomPadding`.
 */
export function computeSheetKeyboardOffset(
  input: SheetKeyboardOffsetInput,
): SheetKeyboardOffsetResult {
  const kb =
    Number.isFinite(input.keyboardHeight) && input.keyboardHeight > 0
      ? input.keyboardHeight
      : 0;
  const safeBottom =
    Number.isFinite(input.insetsBottom) && input.insetsBottom > 0
      ? input.insetsBottom
      : 0;
  const minPad =
    input.minBottomPadding !== undefined &&
    Number.isFinite(input.minBottomPadding) &&
    input.minBottomPadding >= 0
      ? input.minBottomPadding
      : ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding;
  const openPad =
    input.keyboardOpenBottomPadding !== undefined &&
    Number.isFinite(input.keyboardOpenBottomPadding) &&
    input.keyboardOpenBottomPadding >= 0
      ? input.keyboardOpenBottomPadding
      : ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding;

  const closedPad = Math.max(safeBottom, minPad);
  const extraPad = Math.max(0, closedPad - openPad);
  const contentBottomPadding = openPad + Math.max(0, extraPad - kb);

  return {
    surfaceBottomAnchor: 0,
    surfacePaddingBottom: kb + contentBottomPadding,
    effectiveSafeAreaBottom: Math.max(0, safeBottom - kb),
    contentBottomPadding,
    keyboardGap: 0,
  };
}

export interface SheetPositionerMaxHeightInput {
  readonly windowHeight: number;
  readonly insetsTop: number;
  readonly keyboardHeight: number;
  readonly closedMaxHeightPx: number;
}

/**
 * Computes the `maxHeight` of the bottom-anchored sheet positioner (which houses both the
 * top-right "Fine" bar and the opaque sheet surface extending behind the keyboard to `bottom: 0`).
 * Expands smoothly by `keyboardHeight` while strictly respecting `insetsTop` so the dismiss pill
 * never overlaps the iOS status bar or Dynamic Island.
 */
export function computeSheetPositionerMaxHeight(
  input: SheetPositionerMaxHeightInput,
): number {
  const winH =
    Number.isFinite(input.windowHeight) && input.windowHeight > 0
      ? input.windowHeight
      : 0;
  const safeTop =
    Number.isFinite(input.insetsTop) && input.insetsTop > 0
      ? input.insetsTop
      : 0;
  const topPad = Math.max(
    safeTop,
    ROOT_SHEET_KEYBOARD_METRICS.topSafeMinPadding,
  );
  const kb =
    Number.isFinite(input.keyboardHeight) && input.keyboardHeight > 0
      ? input.keyboardHeight
      : 0;
  const closedMax =
    Number.isFinite(input.closedMaxHeightPx) && input.closedMaxHeightPx > 0
      ? input.closedMaxHeightPx
      : winH;

  const viewportAvailable = Math.max(160, winH - topPad);
  return Math.min(closedMax + kb, viewportAvailable);
}

export interface CenterKeyboardLayoutInput {
  readonly keyboardHeight: number;
  readonly insetsTop: number;
  readonly insetsBottom: number;
  readonly minEdgePadding?: number;
  readonly keyboardClearance?: number;
}

export interface CenterKeyboardLayoutResult {
  readonly paddingTop: number;
  readonly paddingBottom: number;
  readonly effectiveSafeAreaBottom: number;
  readonly keyboardActive: boolean;
}

/**
 * Pure keyboard layout calculator for `variant="center"` dialogs containing inputs.
 * Continuously repositions the centered card inside the visible viewport above the keyboard
 * while zeroing out `insetsBottom` once the keyboard is open.
 */
export function computeCenterKeyboardLayout(
  input: CenterKeyboardLayoutInput,
): CenterKeyboardLayoutResult {
  const kb =
    Number.isFinite(input.keyboardHeight) && input.keyboardHeight > 0
      ? input.keyboardHeight
      : 0;
  const safeTop =
    Number.isFinite(input.insetsTop) && input.insetsTop > 0
      ? input.insetsTop
      : 0;
  const safeBottom =
    Number.isFinite(input.insetsBottom) && input.insetsBottom > 0
      ? input.insetsBottom
      : 0;
  const minEdge =
    input.minEdgePadding !== undefined &&
    Number.isFinite(input.minEdgePadding) &&
    input.minEdgePadding >= 0
      ? input.minEdgePadding
      : 20;
  const clearance =
    input.keyboardClearance !== undefined &&
    Number.isFinite(input.keyboardClearance) &&
    input.keyboardClearance >= 0
      ? input.keyboardClearance
      : ROOT_SHEET_KEYBOARD_METRICS.centerKeyboardClearance;

  const closedBottom = Math.max(safeBottom, minEdge);
  const keyboardBottom = kb + Math.min(kb, clearance);

  return {
    paddingTop: Math.max(safeTop, minEdge),
    paddingBottom: Math.max(closedBottom, keyboardBottom),
    effectiveSafeAreaBottom: Math.max(0, safeBottom - kb),
    keyboardActive: kb > 0,
  };
}
