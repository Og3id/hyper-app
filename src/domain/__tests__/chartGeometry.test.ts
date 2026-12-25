import { describe, expect, it } from 'vitest';

import {
  buildSmoothAreaSvgPath,
  buildSmoothSvgPath,
  computeMonotoneCubicSegments,
  evaluateCubicBezierAt,
  type ChartPoint2D,
} from '@/domain/chartGeometry';

describe('chartGeometry (Fritsch–Carlson monotone cubic Bezier SVG paths)', () => {
  it('handles 0 points cleanly', () => {
    expect(buildSmoothSvgPath([])).toBe('');
    expect(buildSmoothAreaSvgPath([], 120)).toBe('');
    expect(computeMonotoneCubicSegments([])).toEqual([]);
  });

  it('handles 1 point cleanly without NaN or cubic segments', () => {
    const path = buildSmoothSvgPath([{ x: 120, y: 60 }]);
    expect(path).toBe('M 120 60');
    expect(path).not.toContain('NaN');
    expect(path).not.toContain('C');
    expect(buildSmoothAreaSvgPath([{ x: 120, y: 60 }], 120)).toBe('');
  });

  it('handles 2 points with a clean cubic Bezier segment and zero overshoot', () => {
    const pts: ChartPoint2D[] = [
      { x: 12, y: 100 },
      { x: 212, y: 20 },
    ];
    const path = buildSmoothSvgPath(pts);
    expect(path.startsWith('M 12 100 C ')).toBe(true);
    expect(path).not.toContain('NaN');
    expect(path).not.toContain('Infinity');

    const segments = computeMonotoneCubicSegments(pts);
    expect(segments).toHaveLength(1);
    for (let step = 0; step <= 20; step += 1) {
      const t = step / 20;
      const sample = evaluateCubicBezierAt(segments[0], t);
      expect(sample.y).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(sample.y).toBeLessThanOrEqual(100 + 1e-6);
    }
  });

  it('builds smooth multi-point cubic Bezier paths with no NaN and strict zero overshoot on peaks, valleys, and plateaus', () => {
    // Includes flat plateau (100 -> 100), sharp climb (100 -> 20), flat top (20 -> 20),
    // sharp drop (20 -> 90), and monotone descent (90 -> 110).
    const pts: ChartPoint2D[] = [
      { x: 10, y: 100 },
      { x: 50, y: 100 },
      { x: 90, y: 20 },
      { x: 130, y: 20 },
      { x: 170, y: 90 },
      { x: 210, y: 110 },
    ];

    const path = buildSmoothSvgPath(pts);
    expect(path.startsWith('M 10 100 ')).toBe(true);
    expect(path).toContain(' C ');
    expect(path).not.toContain('NaN');
    expect(path).not.toContain('Infinity');

    const segments = computeMonotoneCubicSegments(pts);
    expect(segments).toHaveLength(pts.length - 1);

    for (const seg of segments) {
      const segMinY = Math.min(seg.p0.y, seg.p1.y);
      const segMaxY = Math.max(seg.p0.y, seg.p1.y);
      const isIncreasing = seg.p1.y >= seg.p0.y;
      let prevY = seg.p0.y;

      for (let step = 0; step <= 40; step += 1) {
        const t = step / 40;
        const sample = evaluateCubicBezierAt(seg, t);
        expect(Number.isFinite(sample.x)).toBe(true);
        expect(Number.isFinite(sample.y)).toBe(true);
        // Zero overshoot outside the segment's exact endpoint bounds
        expect(sample.y).toBeGreaterThanOrEqual(segMinY - 1e-6);
        expect(sample.y).toBeLessThanOrEqual(segMaxY + 1e-6);
        // Monotonicity along the segment
        if (isIncreasing) {
          expect(sample.y).toBeGreaterThanOrEqual(prevY - 1e-6);
        } else {
          expect(sample.y).toBeLessThanOrEqual(prevY + 1e-6);
        }
        prevY = sample.y;
      }
    }

    // Flat segments (0->1 at y=100 and 2->3 at y=20) must remain strictly flat
    expect(segments[0].cp1.y).toBe(100);
    expect(segments[0].cp2.y).toBe(100);
    expect(segments[2].cp1.y).toBe(20);
    expect(segments[2].cp2.y).toBe(20);
  });

  it('builds a closed area path matching the exact smooth cubic curve', () => {
    const pts: ChartPoint2D[] = [
      { x: 12, y: 90 },
      { x: 112, y: 40 },
      { x: 212, y: 65 },
    ];
    const linePath = buildSmoothSvgPath(pts);
    const areaPath = buildSmoothAreaSvgPath(pts, 122);

    expect(areaPath.startsWith(linePath)).toBe(true);
    expect(areaPath.endsWith(' L 212 122 L 12 122 Z')).toBe(true);
    expect(areaPath).not.toContain('NaN');
    expect(buildSmoothAreaSvgPath(pts, Number.NaN)).toBe('');
  });

  it('filters invalid coordinates and handles duplicate X values safely without NaN', () => {
    const pts: ChartPoint2D[] = [
      { x: Number.NaN, y: 50 },
      { x: 10, y: 80 },
      { x: 10, y: 40 },
      { x: 90, y: 30 },
      { x: 170, y: Number.POSITIVE_INFINITY },
    ];

    const path = buildSmoothSvgPath(pts);
    expect(path.startsWith('M 10 80 C ')).toBe(true);
    expect(path).not.toContain('NaN');
    expect(path).not.toContain('Infinity');
  });
});
