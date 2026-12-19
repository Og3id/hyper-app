import { describe, expect, it } from 'vitest';

import { computeLineChartGeometry } from '@/domain/lineChart';

describe('computeLineChartGeometry', () => {
  it('handles 0 points cleanly', () => {
    const geo = computeLineChartGeometry([], { width: 240, height: 120 });
    expect(geo.nodes).toHaveLength(0);
    expect(geo.segments).toHaveLength(0);
    expect(geo.xTicks).toHaveLength(0);
    expect(geo.isSingleValue).toBe(true);
  });

  it('centers a single point inside the plot with zero segments', () => {
    const geo = computeLineChartGeometry(
      [{ id: 'p1', value: 100, xLabel: '12/04' }],
      { width: 240, height: 120, padX: 12, padY: 14 },
    );

    expect(geo.isSingleValue).toBe(true);
    expect(geo.nodes).toHaveLength(1);
    expect(geo.segments).toHaveLength(0);
    expect(geo.nodes[0].x).toBeCloseTo(120, 5);
    expect(geo.nodes[0].y).toBeCloseTo(60, 5);
    expect(geo.xTicks).toEqual([
      { index: 0, x: 120, label: '12/04', align: 'center' },
    ]);
  });

  it('connects 2+ points with exact atan2/hypot segments meeting node centers within padding', () => {
    const geo = computeLineChartGeometry(
      [
        { id: 's1', value: 80, xLabel: '01/04' },
        { id: 's2', value: 100, xLabel: '08/04' },
        { id: 's3', value: 90, xLabel: '15/04' },
      ],
      { width: 224, height: 128, padX: 12, padY: 14, strokeWidth: 2 },
    );

    expect(geo.isSingleValue).toBe(false);
    expect(geo.minValue).toBe(80);
    expect(geo.maxValue).toBe(100);
    expect(geo.midValue).toBe(90);
    expect(geo.nodes).toHaveLength(3);
    expect(geo.segments).toHaveLength(2);

    // Every node must stay strictly inside [padX, width - padX] and [padY, height - padY]
    for (const node of geo.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(12);
      expect(node.x).toBeLessThanOrEqual(212);
      expect(node.y).toBeGreaterThanOrEqual(14);
      expect(node.y).toBeLessThanOrEqual(114);
    }

    // Verify endpoints of rotated segment 0 match node[0] and node[1]
    const seg0 = geo.segments[0];
    const centerX = seg0.left + seg0.length / 2;
    const centerY = seg0.top + 1; // strokeWidth / 2
    const halfCos = (seg0.length / 2) * Math.cos(seg0.angleRad);
    const halfSin = (seg0.length / 2) * Math.sin(seg0.angleRad);

    expect(centerX - halfCos).toBeCloseTo(geo.nodes[0].x, 5);
    expect(centerY - halfSin).toBeCloseTo(geo.nodes[0].y, 5);
    expect(centerX + halfCos).toBeCloseTo(geo.nodes[1].x, 5);
    expect(centerY + halfSin).toBeCloseTo(geo.nodes[1].y, 5);
  });

  it('draws a flat centered polyline when all 2+ values are equal', () => {
    const geo = computeLineChartGeometry(
      [
        { id: 'a', value: 75, xLabel: '01/04' },
        { id: 'b', value: 75, xLabel: '02/04' },
        { id: 'c', value: 75, xLabel: '03/04' },
      ],
      { width: 200, height: 100, padX: 10, padY: 10 },
    );

    expect(geo.isSingleValue).toBe(true);
    expect(geo.nodes.every((n) => Math.abs(n.y - 50) < 1e-6)).toBe(true);
    expect(geo.segments).toHaveLength(2);
    expect(geo.segments[0].angleRad).toBeCloseTo(0, 5);
  });

  it('caps X ticks cleanly while always keeping first and last labels', () => {
    const data = Array.from({ length: 10 }, (_, idx) => ({
      id: `p${idx}`,
      value: 70 + idx,
      xLabel: `${String(idx + 1).padStart(2, '0')}/04`,
    }));

    const geo = computeLineChartGeometry(data, {
      width: 260,
      height: 120,
      maxXTicks: 4,
    });

    expect(geo.xTicks).toHaveLength(4);
    expect(geo.xTicks[0].index).toBe(0);
    expect(geo.xTicks[0].align).toBe('left');
    expect(geo.xTicks[geo.xTicks.length - 1].index).toBe(9);
    expect(geo.xTicks[geo.xTicks.length - 1].align).toBe('right');
  });
});
