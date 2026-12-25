import { memo, useEffect, useRef, useState } from 'react';

import { MonoText } from '@/components/ui/MonoText';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import {
  computeAnimationProgress,
  interpolateMetricValue,
  VOLUME_COUNTER_DURATION_MS,
} from '@/domain/metricAnimation';
import { formatWeight, type WeightUnit } from '@/domain/units';
import type { TypographyVariant } from '@/theme/tokens';

export interface AnimatedVolumeCounterProps {
  readonly valueKg: number;
  readonly unit: WeightUnit;
  readonly color: string;
  readonly variant?: TypographyVariant;
  readonly durationMs?: number;
}

function getTimestampMs(): number {
  if (
    typeof globalThis.performance !== 'undefined' &&
    typeof globalThis.performance.now === 'function'
  ) {
    return globalThis.performance.now();
  }
  return Date.now();
}

/**
 * Isolated memoized counter for the active session top bar volume metric.
 * Animates smoothly via `requestAnimationFrame` with cubic ease-out whenever
 * `valueKg` increases or decreases, restarting seamlessly from the current
 * intermediate value on rapid set toggles without ever re-rendering parent
 * session lists.
 */
export const AnimatedVolumeCounter = memo(function AnimatedVolumeCounter({
  valueKg,
  unit,
  color,
  variant = 'caption',
  durationMs = VOLUME_COUNTER_DURATION_MS,
}: AnimatedVolumeCounterProps) {
  const reduceMotion = useReduceMotion();
  const safeTargetKg = Number.isFinite(valueKg) ? Math.max(0, valueKg) : 0;

  const [displayedKg, setDisplayedKg] = useState<number>(safeTargetKg);

  const hasMountedRef = useRef<boolean>(false);
  const currentKgRef = useRef<number>(safeTargetKg);
  const lastLabelRef = useRef<string>(formatWeight(safeTargetKg, unit, 0));
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    const cancelPendingFrame = () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };

    cancelPendingFrame();

    // First mount: display initial volume immediately without animating from 0.
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      currentKgRef.current = safeTargetKg;
      lastLabelRef.current = formatWeight(safeTargetKg, unit, 0);
      setDisplayedKg(safeTargetKg);
      return cancelPendingFrame;
    }

    const fromKg = currentKgRef.current;
    const toKg = safeTargetKg;

    if (reduceMotion || Math.abs(toKg - fromKg) < 1e-6 || durationMs <= 0) {
      currentKgRef.current = toKg;
      lastLabelRef.current = formatWeight(toKg, unit, 0);
      setDisplayedKg(toKg);
      return cancelPendingFrame;
    }

    const startTimeMs = getTimestampMs();

    const step = () => {
      const elapsedMs = getTimestampMs() - startTimeMs;
      const progress = computeAnimationProgress(elapsedMs, durationMs);
      const nextKg = interpolateMetricValue(fromKg, toKg, progress);
      currentKgRef.current = nextKg;

      const settledKg = progress >= 1 ? toKg : nextKg;
      const nextLabel = formatWeight(settledKg, unit, 0);

      if (nextLabel !== lastLabelRef.current || progress >= 1) {
        lastLabelRef.current = nextLabel;
        setDisplayedKg(settledKg);
      }

      if (progress < 1) {
        rafIdRef.current = requestAnimationFrame(step);
      } else {
        rafIdRef.current = null;
        currentKgRef.current = toKg;
      }
    };

    rafIdRef.current = requestAnimationFrame(step);

    return cancelPendingFrame;
  }, [safeTargetKg, unit, reduceMotion, durationMs]);

  return (
    <MonoText variant={variant} color={color}>
      {formatWeight(displayedKg, unit, 0)}
    </MonoText>
  );
});
