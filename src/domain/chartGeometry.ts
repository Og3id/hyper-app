export interface ChartPoint2D {
  readonly x: number;
  readonly y: number;
}

export interface CubicBezierSegment {
  readonly p0: ChartPoint2D;
  readonly cp1: ChartPoint2D;
  readonly cp2: ChartPoint2D;
  readonly p1: ChartPoint2D;
}

function formatCoord(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function sanitizePoints(points: readonly ChartPoint2D[]): ChartPoint2D[] {
  const valid: ChartPoint2D[] = [];
  for (const pt of points) {
    if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      valid.push({ x: pt.x, y: pt.y });
    }
  }
  return valid;
}

/**
 * Computes monotone cubic Hermite (Fritsch–Carlson) segments converted to SVG
 * cubic Bezier control points (`C cp1x cp1y cp2x cp2y x1 y1`).
 *
 * Guarantees:
 * - Zero overshoot above local maxima or below local minima.
 * - Strictly flat horizontal segments whenever consecutive Y values are equal.
 * - Safe handling of duplicate/zero X deltas without division by zero or `NaN`.
 */
export function computeMonotoneCubicSegments(
  points: readonly ChartPoint2D[],
): CubicBezierSegment[] {
  const pts = sanitizePoints(points);
  const n = pts.length;
  if (n < 2) {
    return [];
  }

  if (n === 2) {
    const p0 = pts[0];
    const p1 = pts[1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    return [
      {
        p0,
        cp1: { x: p0.x + dx / 3, y: p0.y + dy / 3 },
        cp2: { x: p1.x - dx / 3, y: p1.y - dy / 3 },
        p1,
      },
    ];
  }

  const h: number[] = new Array(n - 1);
  const delta: number[] = new Array(n - 1);

  for (let i = 0; i < n - 1; i += 1) {
    const dx = pts[i + 1].x - pts[i].x;
    h[i] = dx;
    delta[i] = Math.abs(dx) < 1e-9 ? 0 : (pts[i + 1].y - pts[i].y) / dx;
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = delta[0];
  m[n - 1] = delta[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    const dPrev = delta[i - 1];
    const dNext = delta[i];
    if (dPrev * dNext <= 0 || Math.abs(dPrev) < 1e-12 || Math.abs(dNext) < 1e-12) {
      // Local extremum or adjacent flat segment: zero tangent prevents any overshoot.
      m[i] = 0;
    } else {
      // Fritsch–Butland weighted harmonic mean for smooth non-uniform spacing.
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      const denom = w1 / dPrev + w2 / dNext;
      m[i] = Math.abs(denom) < 1e-12 ? 0 : (w1 + w2) / denom;
    }
  }

  // Fritsch–Carlson monotonicity clamp pass
  for (let i = 0; i < n - 1; i += 1) {
    const di = delta[i];
    if (Math.abs(di) < 1e-12 || Math.abs(h[i]) < 1e-9) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }

    let alpha = m[i] / di;
    let beta = m[i + 1] / di;

    if (alpha < 0) {
      m[i] = 0;
      alpha = 0;
    }
    if (beta < 0) {
      m[i + 1] = 0;
      beta = 0;
    }

    const hypotSq = alpha * alpha + beta * beta;
    if (hypotSq > 9) {
      const tau = 3 / Math.sqrt(hypotSq);
      m[i] = tau * alpha * di;
      m[i + 1] = tau * beta * di;
    }
  }

  const segments: CubicBezierSegment[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = h[i];
    const cp1x = p0.x + dx / 3;
    const cp1y = p0.y + (m[i] * dx) / 3;
    const cp2x = p1.x - dx / 3;
    const cp2y = p1.y - (m[i + 1] * dx) / 3;

    segments.push({
      p0,
      cp1: { x: cp1x, y: cp1y },
      cp2: { x: cp2x, y: cp2y },
      p1,
    });
  }

  return segments;
}

/**
 * Evaluates a cubic Bezier segment at parameter `t` in `[0, 1]`.
 */
export function evaluateCubicBezierAt(
  segment: CubicBezierSegment,
  t: number,
): ChartPoint2D {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x:
      u3 * segment.p0.x +
      3 * u2 * t * segment.cp1.x +
      3 * u * t2 * segment.cp2.x +
      t3 * segment.p1.x,
    y:
      u3 * segment.p0.y +
      3 * u2 * t * segment.cp1.y +
      3 * u * t2 * segment.cp2.y +
      t3 * segment.p1.y,
  };
}

/**
 * Builds a smooth, overshoot-free SVG path string using Fritsch–Carlson monotone
 * cubic Bezier interpolation (`M ... C ...`).
 *
 * - 0 valid points -> `""`
 * - 1 valid point  -> `"M x y"`
 * - 2+ valid points -> `"M x0 y0 C cp1x cp1y cp2x cp2y x1 y1 ..."`
 */
export function buildSmoothSvgPath(points: readonly ChartPoint2D[]): string {
  const pts = sanitizePoints(points);
  if (pts.length === 0) {
    return '';
  }

  const first = pts[0];
  if (pts.length === 1) {
    return `M ${formatCoord(first.x)} ${formatCoord(first.y)}`;
  }

  const segments = computeMonotoneCubicSegments(pts);
  const parts: string[] = [`M ${formatCoord(first.x)} ${formatCoord(first.y)}`];

  for (const seg of segments) {
    parts.push(
      `C ${formatCoord(seg.cp1.x)} ${formatCoord(seg.cp1.y)} ${formatCoord(seg.cp2.x)} ${formatCoord(seg.cp2.y)} ${formatCoord(seg.p1.x)} ${formatCoord(seg.p1.y)}`,
    );
  }

  return parts.join(' ');
}

/**
 * Builds a closed SVG area path underneath `buildSmoothSvgPath(points)` anchored
 * to `baselineY`, following the exact same cubic Bezier curve without seams or corners.
 */
export function buildSmoothAreaSvgPath(
  points: readonly ChartPoint2D[],
  baselineY: number,
): string {
  if (!Number.isFinite(baselineY)) {
    return '';
  }
  const pts = sanitizePoints(points);
  if (pts.length < 2) {
    return '';
  }

  const linePath = buildSmoothSvgPath(pts);
  if (linePath.length === 0) {
    return '';
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  const base = formatCoord(baselineY);

  return `${linePath} L ${formatCoord(last.x)} ${base} L ${formatCoord(first.x)} ${base} Z`;
}
