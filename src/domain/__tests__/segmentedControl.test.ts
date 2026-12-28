import { describe, expect, it } from 'vitest';

import {
  clampThumbTranslateX,
  computeSegmentGeometry,
  resolveSegmentIndexFromOffset,
  resolveSegmentIndexFromTouchX,
} from '@/domain/segmentedControl';

describe('segmentedControl pure geometry helpers', () => {
  describe('computeSegmentGeometry', () => {
    it('computes exact slot widths and offsets for 2, 3 and 5 options', () => {
      const two = computeSegmentGeometry(308, 2, 4);
      expect(two.innerWidth).toBe(300);
      expect(two.segmentWidth).toBe(150);
      expect(two.maxTranslateX).toBe(150);
      expect(two.offsets).toEqual([0, 150]);

      const three = computeSegmentGeometry(308, 3, 4);
      expect(three.innerWidth).toBe(300);
      expect(three.segmentWidth).toBe(100);
      expect(three.maxTranslateX).toBe(200);
      expect(three.offsets).toEqual([0, 100, 200]);

      const five = computeSegmentGeometry(306, 5, 3);
      expect(five.innerWidth).toBe(300);
      expect(five.segmentWidth).toBe(60);
      expect(five.maxTranslateX).toBe(240);
      expect(five.offsets).toEqual([0, 60, 120, 180, 240]);
    });

    it('returns safe non-negative values before first onLayout (trackWidth = 0 or negative)', () => {
      const zero = computeSegmentGeometry(0, 3, 4);
      expect(zero.trackWidth).toBe(0);
      expect(zero.innerWidth).toBe(0);
      expect(zero.segmentWidth).toBe(0);
      expect(zero.maxTranslateX).toBe(0);
      expect(zero.offsets).toEqual([0, 0, 0]);

      const negative = computeSegmentGeometry(-120, 2, 4);
      expect(negative.trackWidth).toBe(0);
      expect(negative.innerWidth).toBe(0);
      expect(negative.segmentWidth).toBe(0);
      expect(negative.offsets).toEqual([0, 0]);
    });

    it('handles padding wider than trackWidth, single option, zero count and NaN safely', () => {
      const tiny = computeSegmentGeometry(6, 3, 4);
      expect(tiny.innerWidth).toBe(0);
      expect(tiny.segmentWidth).toBe(0);
      expect(tiny.offsets).toEqual([0, 0, 0]);

      const single = computeSegmentGeometry(200, 1, 4);
      expect(single.innerWidth).toBe(192);
      expect(single.segmentWidth).toBe(192);
      expect(single.maxTranslateX).toBe(0);
      expect(single.offsets).toEqual([0]);

      const empty = computeSegmentGeometry(200, 0, 4);
      expect(empty.count).toBe(0);
      expect(empty.segmentWidth).toBe(0);
      expect(empty.offsets).toEqual([]);

      const nanInput = computeSegmentGeometry(Number.NaN, 3, Number.NaN);
      expect(nanInput.trackWidth).toBe(0);
      expect(nanInput.padding).toBe(0);
      expect(nanInput.segmentWidth).toBe(0);
      expect(nanInput.offsets).toEqual([0, 0, 0]);
    });
  });

  describe('clampThumbTranslateX', () => {
    it('clamps strictly within [0, (count - 1) * segmentWidth]', () => {
      expect(clampThumbTranslateX(-50, 100, 3)).toBe(0);
      expect(clampThumbTranslateX(0, 100, 3)).toBe(0);
      expect(clampThumbTranslateX(87.5, 100, 3)).toBe(87.5);
      expect(clampThumbTranslateX(200, 100, 3)).toBe(200);
      expect(clampThumbTranslateX(260, 100, 3)).toBe(200);
    });

    it('returns 0 for degenerate inputs (count <= 1, segmentWidth <= 0, NaN)', () => {
      expect(clampThumbTranslateX(50, 100, 1)).toBe(0);
      expect(clampThumbTranslateX(50, 100, 0)).toBe(0);
      expect(clampThumbTranslateX(50, 0, 3)).toBe(0);
      expect(clampThumbTranslateX(Number.NaN, 100, 3)).toBe(0);
      expect(clampThumbTranslateX(50, Number.NaN, 3)).toBe(0);
    });
  });

  describe('resolveSegmentIndexFromOffset', () => {
    it('resolves left edge, right edge, midpoints, and out-of-bounds cleanly', () => {
      // 3 slots of 100px: offsets 0, 100, 200
      expect(resolveSegmentIndexFromOffset(-40, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(0, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(49.9, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(50, 100, 3)).toBe(1);
      expect(resolveSegmentIndexFromOffset(100, 100, 3)).toBe(1);
      expect(resolveSegmentIndexFromOffset(149.9, 100, 3)).toBe(1);
      expect(resolveSegmentIndexFromOffset(150, 100, 3)).toBe(2);
      expect(resolveSegmentIndexFromOffset(200, 100, 3)).toBe(2);
      expect(resolveSegmentIndexFromOffset(999, 100, 3)).toBe(2);
    });

    it('resolves 5-slot segments accurately across all midpoints', () => {
      // 5 slots of 60px: 0, 60, 120, 180, 240
      expect(resolveSegmentIndexFromOffset(29, 60, 5)).toBe(0);
      expect(resolveSegmentIndexFromOffset(30, 60, 5)).toBe(1);
      expect(resolveSegmentIndexFromOffset(90, 60, 5)).toBe(2);
      expect(resolveSegmentIndexFromOffset(150, 60, 5)).toBe(3);
      expect(resolveSegmentIndexFromOffset(210, 60, 5)).toBe(4);
      expect(resolveSegmentIndexFromOffset(300, 60, 5)).toBe(4);
    });

    it('never returns NaN or out-of-range indices on invalid inputs', () => {
      expect(resolveSegmentIndexFromOffset(Number.NaN, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(Number.POSITIVE_INFINITY, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(100, 0, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(100, -10, 3)).toBe(0);
      expect(resolveSegmentIndexFromOffset(100, 100, 0)).toBe(0);
      expect(resolveSegmentIndexFromOffset(100, 100, 1)).toBe(0);
    });
  });

  describe('resolveSegmentIndexFromTouchX', () => {
    it('maps local X coordinates inside padded track to exact slots (3 options)', () => {
      // padding 4, 3 slots of 100px => [4..104) => 0, [104..204) => 1, [204..304] => 2
      expect(resolveSegmentIndexFromTouchX(0, 4, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(4, 4, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(103.9, 4, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(104, 4, 100, 3)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(203.9, 4, 100, 3)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(204, 4, 100, 3)).toBe(2);
      expect(resolveSegmentIndexFromTouchX(350, 4, 100, 3)).toBe(2);
    });

    it('resolves direct 0px-movement taps accurately for 2 options (left & right edges)', () => {
      const geo = computeSegmentGeometry(246, 2, 3);
      // innerWidth = 240, segmentWidth = 120 => slot 0: [3..123), slot 1: [123..243]
      expect(resolveSegmentIndexFromTouchX(-10, geo.padding, geo.segmentWidth, 2)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(3, geo.padding, geo.segmentWidth, 2)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(63, geo.padding, geo.segmentWidth, 2)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(122.99, geo.padding, geo.segmentWidth, 2)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(123, geo.padding, geo.segmentWidth, 2)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(243, geo.padding, geo.segmentWidth, 2)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(300, geo.padding, geo.segmentWidth, 2)).toBe(1);
    });

    it('resolves direct 0px-movement taps accurately for 4 options across all slots and boundaries', () => {
      const geo = computeSegmentGeometry(328, 4, 4);
      // innerWidth = 320, segmentWidth = 80 => [4..84), [84..164), [164..244), [244..324]
      expect(resolveSegmentIndexFromTouchX(0, geo.padding, geo.segmentWidth, 4)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(44, geo.padding, geo.segmentWidth, 4)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(83.9, geo.padding, geo.segmentWidth, 4)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(84, geo.padding, geo.segmentWidth, 4)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(163.9, geo.padding, geo.segmentWidth, 4)).toBe(1);
      expect(resolveSegmentIndexFromTouchX(164, geo.padding, geo.segmentWidth, 4)).toBe(2);
      expect(resolveSegmentIndexFromTouchX(243.9, geo.padding, geo.segmentWidth, 4)).toBe(2);
      expect(resolveSegmentIndexFromTouchX(244, geo.padding, geo.segmentWidth, 4)).toBe(3);
      expect(resolveSegmentIndexFromTouchX(324, geo.padding, geo.segmentWidth, 4)).toBe(3);
      expect(resolveSegmentIndexFromTouchX(500, geo.padding, geo.segmentWidth, 4)).toBe(3);
    });

    it('clamps degenerate and non-finite touchX values safely to 0', () => {
      expect(resolveSegmentIndexFromTouchX(Number.NaN, 4, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(Number.POSITIVE_INFINITY, 4, 100, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(150, 4, 0, 3)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(150, 4, 100, 1)).toBe(0);
      expect(resolveSegmentIndexFromTouchX(150, 4, 100, 0)).toBe(0);
    });

    it('round-trips every slot center between first-tap touchX and drag offset snap for 2, 3, and 4 options', () => {
      for (const count of [2, 3, 4]) {
        const geo = computeSegmentGeometry(328, count, 4);
        for (let idx = 0; idx < count; idx += 1) {
          const slotCenterTouchX =
            geo.padding + geo.offsets[idx] + geo.segmentWidth / 2;
          expect(
            resolveSegmentIndexFromTouchX(
              slotCenterTouchX,
              geo.padding,
              geo.segmentWidth,
              count,
            ),
          ).toBe(idx);
          expect(
            resolveSegmentIndexFromOffset(
              geo.offsets[idx],
              geo.segmentWidth,
              count,
            ),
          ).toBe(idx);
        }
      }
    });
  });
});
