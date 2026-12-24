export interface LineChartDatum {
  readonly id: string;
  readonly value: number;
  readonly xLabel: string;
}

export interface LineChartNodeGeometry {
  readonly id: string;
  readonly index: number;
  readonly value: number;
  readonly x: number;
  readonly y: number;
  readonly xLabel: string;
}

export interface LineChartSegmentGeometry {
  readonly key: string;
  readonly left: number;
  readonly top: number;
  readonly length: number;
  readonly angleRad: number;
}

export interface LineChartXTick {
  readonly index: number;
  readonly x: number;
  readonly label: string;
  readonly align: 'left' | 'center' | 'right';
}

export interface LineChartGeometry {
  readonly width: number;
  readonly height: number;
  readonly padX: number;
  readonly padY: number;
  readonly minValue: number;
  readonly maxValue: number;
  readonly midValue: number;
  readonly isSingleValue: boolean;
  readonly nodes: readonly LineChartNodeGeometry[];
  readonly segments: readonly LineChartSegmentGeometry[];
  readonly xTicks: readonly LineChartXTick[];
  readonly guideLineYs: readonly number[];
}

export interface ComputeLineChartGeometryOptions {
  readonly width: number;
  readonly height: number;
  readonly padX?: number;
  readonly padY?: number;
  readonly strokeWidth?: number;
  readonly maxXTicks?: number;
  readonly minValueOverride?: number;
  readonly maxValueOverride?: number;
}

const DEFAULT_PAD_X = 12;
const DEFAULT_PAD_Y = 14;
const DEFAULT_STROKE_WIDTH = 2.5;
const DEFAULT_MAX_X_TICKS = 4;

/**
 * Pure geometric layout for a React Native polyline chart using center-rotated
 * segment views (atan2 / hypot) so consecutive segments meet exactly at node
 * centers with zero external SVG dependency.
 */
export function computeLineChartGeometry(
  data: readonly LineChartDatum[],
  options: ComputeLineChartGeometryOptions,
): LineChartGeometry {
  const width = Math.max(0, options.width);
  const height = Math.max(0, options.height);
  const padX = options.padX ?? DEFAULT_PAD_X;
  const padY = options.padY ?? DEFAULT_PAD_Y;
  const strokeWidth = options.strokeWidth ?? DEFAULT_STROKE_WIDTH;
  const maxXTicks = Math.max(2, options.maxXTicks ?? DEFAULT_MAX_X_TICKS);

  const innerWidth = Math.max(0, width - padX * 2);
  const innerHeight = Math.max(0, height - padY * 2);
  const midY = padY + innerHeight / 2;

  if (data.length === 0 || width <= 0 || height <= 0) {
    return {
      width,
      height,
      padX,
      padY,
      minValue: 0,
      maxValue: 0,
      midValue: 0,
      isSingleValue: true,
      nodes: [],
      segments: [],
      xTicks: [],
      guideLineYs: [padY, midY, padY + innerHeight],
    };
  }

  let minValue = data[0].value;
  let maxValue = data[0].value;
  for (let i = 1; i < data.length; i += 1) {
    const val = data[i].value;
    if (val < minValue) {
      minValue = val;
    }
    if (val > maxValue) {
      maxValue = val;
    }
  }

  if (
    options.minValueOverride !== undefined &&
    Number.isFinite(options.minValueOverride)
  ) {
    minValue = Math.min(minValue, options.minValueOverride);
  }
  if (
    options.maxValueOverride !== undefined &&
    Number.isFinite(options.maxValueOverride)
  ) {
    maxValue = Math.max(maxValue, options.maxValueOverride);
  }

  const span = maxValue - minValue;
  const isSingleValue = data.length === 1 || span < 1e-6;
  const midValue = (minValue + maxValue) / 2;

  const nodes: LineChartNodeGeometry[] = data.map((item, index) => {
    const x =
      data.length === 1
        ? padX + innerWidth / 2
        : padX + (index / (data.length - 1)) * innerWidth;
    const y = isSingleValue
      ? midY
      : padY + (1 - (item.value - minValue) / span) * innerHeight;

    return {
      id: item.id,
      index,
      value: item.value,
      x,
      y,
      xLabel: item.xLabel,
    };
  });

  const segments: LineChartSegmentGeometry[] = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length <= 0.01) {
      continue;
    }
    const angleRad = Math.atan2(dy, dx);
    const midSegX = (a.x + b.x) / 2;
    const midSegY = (a.y + b.y) / 2;

    segments.push({
      key: `${a.id}->${b.id}`,
      left: midSegX - length / 2,
      top: midSegY - strokeWidth / 2,
      length,
      angleRad,
    });
  }

  const xTicks = selectXTicks(nodes, maxXTicks);

  return {
    width,
    height,
    padX,
    padY,
    minValue,
    maxValue,
    midValue,
    isSingleValue,
    nodes,
    segments,
    xTicks,
    guideLineYs: [padY, midY, padY + innerHeight],
  };
}

function selectXTicks(
  nodes: readonly LineChartNodeGeometry[],
  maxTicks: number,
): LineChartXTick[] {
  if (nodes.length === 0) {
    return [];
  }

  if (nodes.length === 1) {
    return [
      {
        index: 0,
        x: nodes[0].x,
        label: nodes[0].xLabel,
        align: 'center',
      },
    ];
  }

  const chosenIndices = new Set<number>();
  if (nodes.length <= maxTicks) {
    for (let i = 0; i < nodes.length; i += 1) {
      chosenIndices.add(i);
    }
  } else {
    chosenIndices.add(0);
    chosenIndices.add(nodes.length - 1);
    const interiorCount = maxTicks - 2;
    for (let step = 1; step <= interiorCount; step += 1) {
      const idx = Math.round((step * (nodes.length - 1)) / (maxTicks - 1));
      chosenIndices.add(idx);
    }
  }

  const sorted = Array.from(chosenIndices).sort((a, b) => a - b);
  return sorted.map((index) => {
    const node = nodes[index];
    const align: LineChartXTick['align'] =
      index === 0 ? 'left' : index === nodes.length - 1 ? 'right' : 'center';
    return {
      index,
      x: node.x,
      label: node.xLabel,
      align,
    };
  });
}
