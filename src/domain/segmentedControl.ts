export interface SegmentGeometry {
  readonly trackWidth: number;
  readonly innerWidth: number;
  readonly padding: number;
  readonly count: number;
  readonly segmentWidth: number;
  readonly maxTranslateX: number;
  readonly offsets: readonly number[];
}

function toNonNegativeFinite(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

function toSafeCount(count: number): number {
  if (!Number.isFinite(count) || count <= 0) {
    return 0;
  }
  return Math.floor(count);
}

/**
 * Computes deterministic slot geometry and translateX offsets (`0..count-1`) for
 * a segmented control track. Always returns safe values (`>= 0`), including
 * before the first `onLayout` measurement (`trackWidth <= 0`).
 */
export function computeSegmentGeometry(
  trackWidth: number,
  count: number,
  padding: number,
): SegmentGeometry {
  const safeTrackWidth = toNonNegativeFinite(trackWidth);
  const safeCount = toSafeCount(count);
  const safePadding = toNonNegativeFinite(padding);

  const innerWidth = Math.max(0, safeTrackWidth - safePadding * 2);
  const segmentWidth = safeCount > 0 ? innerWidth / safeCount : 0;
  const maxTranslateX = safeCount > 1 ? (safeCount - 1) * segmentWidth : 0;

  const offsets: number[] = [];
  for (let index = 0; index < safeCount; index += 1) {
    offsets.push(index * segmentWidth);
  }

  return {
    trackWidth: safeTrackWidth,
    innerWidth,
    padding: safePadding,
    count: safeCount,
    segmentWidth,
    maxTranslateX,
    offsets,
  };
}

/**
 * Strictly clamps the active pill's `translateX` within `[0, (count - 1) * segmentWidth]`.
 */
export function clampThumbTranslateX(
  x: number,
  segmentWidth: number,
  count: number,
): number {
  const safeCount = toSafeCount(count);
  const safeSegmentWidth = toNonNegativeFinite(segmentWidth);

  if (safeCount <= 1 || safeSegmentWidth === 0 || !Number.isFinite(x)) {
    return 0;
  }

  const maxTranslateX = (safeCount - 1) * safeSegmentWidth;
  if (x <= 0) {
    return 0;
  }
  if (x >= maxTranslateX) {
    return maxTranslateX;
  }
  return x;
}

/**
 * Converts a dragged pill X offset (clamped within `[0, (count - 1) * segmentWidth]`)
 * into the nearest integer segment index (`0..count-1`). Never returns `NaN` or
 * out-of-range indices.
 */
export function resolveSegmentIndexFromOffset(
  offsetX: number,
  segmentWidth: number,
  count: number,
): number {
  const safeCount = toSafeCount(count);
  const safeSegmentWidth = toNonNegativeFinite(segmentWidth);

  if (safeCount <= 1 || safeSegmentWidth === 0 || !Number.isFinite(offsetX)) {
    return 0;
  }

  const clampedX = clampThumbTranslateX(offsetX, safeSegmentWidth, safeCount);
  const rounded = Math.round(clampedX / safeSegmentWidth);
  if (rounded <= 0) {
    return 0;
  }
  if (rounded >= safeCount - 1) {
    return safeCount - 1;
  }
  return rounded;
}

/**
 * Resolves a local X touch coordinate inside the track (including padding) into
 * the tapped segment index (`0..count-1`).
 */
export function resolveSegmentIndexFromTouchX(
  touchX: number,
  padding: number,
  segmentWidth: number,
  count: number,
): number {
  const safeCount = toSafeCount(count);
  const safeSegmentWidth = toNonNegativeFinite(segmentWidth);
  const safePadding = toNonNegativeFinite(padding);

  if (safeCount <= 1 || safeSegmentWidth === 0 || !Number.isFinite(touchX)) {
    return 0;
  }

  const relativeX = touchX - safePadding;
  if (relativeX <= 0) {
    return 0;
  }
  const index = Math.floor(relativeX / safeSegmentWidth);
  if (index >= safeCount - 1) {
    return safeCount - 1;
  }
  return index;
}
