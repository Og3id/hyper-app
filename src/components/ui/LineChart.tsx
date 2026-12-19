import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { computeLineChartGeometry } from '@/domain/lineChart';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface LineChartPoint {
  readonly id: string;
  readonly value: number;
  readonly xLabel: string;
  readonly valueLabel?: string;
  readonly accessibilityLabel?: string;
  readonly accentColor?: string;
  readonly isPeak?: boolean;
}

export interface LineChartProps {
  readonly points: readonly LineChartPoint[];
  readonly height?: number;
  readonly lineColor?: string;
  readonly formatYLabel?: (value: number) => string;
  readonly selectedPointId?: string | null;
  readonly onSelectPoint?: (point: LineChartPoint) => void;
  readonly emptyMessage?: string;
  readonly emptySymbol?: SFSymbol;
}

const DEFAULT_PLOT_HEIGHT = 132;
const PLOT_PAD_X = 12;
const PLOT_PAD_Y = 14;
const STROKE_WIDTH = 2.5;
const NODE_DIAMETER = 10;
const NODE_SELECTED_DIAMETER = 14;
const NODE_HIT_SIZE = touchTargets.min;
const Y_AXIS_WIDTH = 44;

function defaultFormatYLabel(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function LineChart({
  points,
  height = DEFAULT_PLOT_HEIGHT,
  lineColor,
  formatYLabel = defaultFormatYLabel,
  selectedPointId = null,
  onSelectPoint,
  emptyMessage = 'Nessun dato disponibile per questo grafico.',
  emptySymbol = 'chart.xyaxis.line',
}: LineChartProps) {
  const { theme } = useAppTheme();
  const [plotWidth, setPlotWidth] = useState(0);

  const resolvedLineColor = lineColor ?? theme.accent.positive;

  const handlePlotLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== plotWidth) {
      setPlotWidth(nextWidth);
    }
  };

  if (points.length === 0) {
    return (
      <View
        style={[
          styles.emptyBox,
          {
            backgroundColor: theme.surface.cardSubtle,
            borderColor: theme.surface.border,
            borderWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <AppSymbol
          name={emptySymbol}
          size={20}
          color={theme.text.muted}
          weight="semibold"
        />
        <Text
          style={[
            typography.caption,
            styles.emptyText,
            { color: theme.text.secondary },
          ]}
        >
          {emptyMessage}
        </Text>
      </View>
    );
  }

  const maxXTicks = plotWidth > 0 && plotWidth < 210 ? 3 : 4;
  const geometry = computeLineChartGeometry(points, {
    width: plotWidth,
    height,
    padX: PLOT_PAD_X,
    padY: PLOT_PAD_Y,
    strokeWidth: STROKE_WIDTH,
    maxXTicks,
  });

  const pointById = new Map<string, LineChartPoint>();
  for (const point of points) {
    pointById.set(point.id, point);
  }

  const isSinglePoint = points.length === 1;
  const singlePoint = isSinglePoint ? points[0] : null;

  return (
    <View style={styles.root}>
      <View style={styles.plotRow}>
        {/* Y-Axis Min / Mid / Max labels (tabular-nums) */}
        <View style={[styles.yAxisColumn, { height }]}>
          {geometry.isSingleValue ? (
            <View style={styles.yAxisCenterSlot}>
              <MonoText
                variant="micro"
                color={theme.text.secondary}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={styles.yAxisSingleLabel}
              >
                {formatYLabel(geometry.maxValue)}
              </MonoText>
            </View>
          ) : (
            <>
              <MonoText
                variant="micro"
                color={theme.text.secondary}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.yAxisLabel, { top: PLOT_PAD_Y - 7 }]}
              >
                {formatYLabel(geometry.maxValue)}
              </MonoText>
              <MonoText
                variant="micro"
                color={theme.text.muted}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.yAxisLabel, { top: height / 2 - 7 }]}
              >
                {formatYLabel(geometry.midValue)}
              </MonoText>
              <MonoText
                variant="micro"
                color={theme.text.secondary}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.yAxisLabel, { top: height - PLOT_PAD_Y - 7 }]}
              >
                {formatYLabel(geometry.minValue)}
              </MonoText>
            </>
          )}
        </View>

        {/* Plot Area */}
        <View
          onLayout={handlePlotLayout}
          style={[styles.plotArea, { height }]}
        >
          {/* Subtle Horizontal Grid Lines */}
          {geometry.guideLineYs.map((lineY, idx) => (
            <View
              key={`grid-${idx}`}
              pointerEvents="none"
              style={[
                styles.gridLine,
                {
                  top: lineY,
                  backgroundColor: theme.surface.divider,
                },
              ]}
            />
          ))}

          {/* Single-point horizontal guide line + centered value pill */}
          {isSinglePoint && singlePoint && plotWidth > 0 ? (
            <>
              <View
                pointerEvents="none"
                style={[
                  styles.singlePointGuideLine,
                  {
                    top: height / 2 - 1,
                    left: PLOT_PAD_X,
                    right: PLOT_PAD_X,
                    backgroundColor: resolvedLineColor,
                  },
                ]}
              />
              {singlePoint.valueLabel ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.singleValueBadgeWrap,
                    { top: Math.max(2, height / 2 - 34) },
                  ]}
                >
                  <View
                    style={[
                      styles.singleValueBadge,
                      {
                        backgroundColor: theme.surface.card,
                        borderColor: theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <MonoText variant="micro" color={theme.text.primary}>
                      {singlePoint.valueLabel}
                    </MonoText>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}

          {/* Polyline Segments (pure RN geometric atan2/hypot) */}
          {geometry.segments.map((segment) => (
            <View
              key={segment.key}
              pointerEvents="none"
              style={[
                styles.segment,
                {
                  left: segment.left,
                  top: segment.top,
                  width: segment.length,
                  height: STROKE_WIDTH,
                  borderRadius: STROKE_WIDTH / 2,
                  backgroundColor: resolvedLineColor,
                  transform: [{ rotate: `${segment.angleRad}rad` }],
                },
              ]}
            />
          ))}

          {/* Circular Nodes */}
          {geometry.nodes.map((node) => {
            const point = pointById.get(node.id);
            if (!point) {
              return null;
            }
            const isSelected = selectedPointId === point.id;
            const diameter = isSelected
              ? NODE_SELECTED_DIAMETER
              : NODE_DIAMETER;
            const nodeColor =
              point.accentColor ??
              (point.isPeak ? theme.accent.pr : resolvedLineColor);

            const dotElement = (
              <View
                pointerEvents="none"
                style={[
                  styles.nodeCircle,
                  {
                    width: diameter,
                    height: diameter,
                    borderRadius: diameter / 2,
                    backgroundColor: nodeColor,
                    borderColor: theme.surface.card,
                    borderWidth: 2,
                  },
                ]}
              />
            );

            if (onSelectPoint) {
              return (
                <Pressable
                  key={node.id}
                  onPress={() => onSelectPoint(point)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={
                    point.accessibilityLabel ??
                    `${point.xLabel}: ${point.valueLabel ?? formatYLabel(point.value)}`
                  }
                  style={[
                    styles.nodeTouchTarget,
                    {
                      left: node.x - NODE_HIT_SIZE / 2,
                      top: node.y - NODE_HIT_SIZE / 2,
                    },
                  ]}
                >
                  {dotElement}
                </Pressable>
              );
            }

            return (
              <View
                key={node.id}
                pointerEvents="none"
                style={[
                  styles.nodeStaticWrap,
                  {
                    left: node.x - diameter / 2,
                    top: node.y - diameter / 2,
                    width: diameter,
                    height: diameter,
                  },
                ]}
              >
                {dotElement}
              </View>
            );
          })}
        </View>
      </View>

      {/* X-Axis Dates */}
      <View style={styles.xAxisRow}>
        <View style={styles.xAxisSpacer} />
        <View style={styles.xAxisLabelsTrack}>
          {isSinglePoint && singlePoint ? (
            <View style={styles.xAxisSingleWrap}>
              <MonoText
                variant="micro"
                color={theme.text.muted}
                numberOfLines={1}
              >
                {singlePoint.xLabel}
              </MonoText>
            </View>
          ) : (
            <View style={styles.xAxisTicksRow}>
              {geometry.xTicks.map((tick) => {
                const isSelectedTick =
                  selectedPointId !== null &&
                  points[tick.index]?.id === selectedPointId;
                return (
                  <MonoText
                    key={`x-${tick.index}`}
                    variant="micro"
                    color={
                      isSelectedTick ? theme.text.primary : theme.text.muted
                    }
                    numberOfLines={1}
                    style={[
                      styles.xTickLabel,
                      tick.align === 'left'
                        ? styles.xTickLeft
                        : tick.align === 'right'
                          ? styles.xTickRight
                          : styles.xTickCenter,
                    ]}
                  >
                    {tick.label}
                  </MonoText>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: spacing.xs,
  },
  plotRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.xs,
  },
  yAxisColumn: {
    width: Y_AXIS_WIDTH,
    position: 'relative',
  },
  yAxisCenterSlot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  yAxisLabel: {
    position: 'absolute',
    right: 0,
    left: 0,
    textAlign: 'right',
  },
  yAxisSingleLabel: {
    width: '100%',
    textAlign: 'right',
  },
  plotArea: {
    flex: 1,
    position: 'relative',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  singlePointGuideLine: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
    opacity: 0.4,
  },
  singleValueBadgeWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  singleValueBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  segment: {
    position: 'absolute',
  },
  nodeTouchTarget: {
    position: 'absolute',
    width: NODE_HIT_SIZE,
    height: NODE_HIT_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeStaticWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeCircle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  xAxisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  xAxisSpacer: {
    width: Y_AXIS_WIDTH,
  },
  xAxisLabelsTrack: {
    flex: 1,
    paddingHorizontal: PLOT_PAD_X - 4,
  },
  xAxisSingleWrap: {
    alignItems: 'center',
  },
  xAxisTicksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  xTickLabel: {
    flexShrink: 1,
  },
  xTickLeft: {
    textAlign: 'left',
  },
  xTickCenter: {
    textAlign: 'center',
  },
  xTickRight: {
    textAlign: 'right',
  },
  emptyBox: {
    minHeight: touchTargets.sessionControl + 16,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    flex: 1,
  },
});
