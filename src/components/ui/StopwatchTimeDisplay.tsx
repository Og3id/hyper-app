import { useEffect, useState } from 'react';
import type { StyleProp, TextStyle } from 'react-native';

import { MonoText } from '@/components/ui/MonoText';
import {
  formatStopwatchCentiseconds,
  type StopwatchStatus,
} from '@/domain/clock';

const STOPWATCH_TICK_MS = 50;

export interface StopwatchTimeDisplayProps {
  readonly status: StopwatchStatus;
  readonly startedAtMs: number | null;
  readonly accumulatedMs: number;
  /** When false (e.g. session minimized offscreen), freezes the 50ms display tick. */
  readonly isActive?: boolean;
  readonly color: string;
  readonly style?: StyleProp<TextStyle>;
}

/**
 * Isolated high-frequency stopwatch text leaf component.
 * Computes elapsed time purely from UTC timestamp difference (`Date.now() - startedAtMs + accumulatedMs`)
 * on a local ~50 ms interval without touching Zustand or re-rendering parent containers.
 */
export function StopwatchTimeDisplay({
  status,
  startedAtMs,
  accumulatedMs,
  isActive = true,
  color,
  style,
}: StopwatchTimeDisplayProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isRunning =
    status === 'running' &&
    startedAtMs !== null &&
    Number.isFinite(startedAtMs);

  useEffect(() => {
    if (!isActive || !isRunning) {
      return;
    }

    const rafId = requestAnimationFrame(() => {
      setNowMs(Date.now());
    });
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, STOPWATCH_TICK_MS);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(interval);
    };
  }, [isActive, isRunning, startedAtMs]);

  const safeAccumulated =
    Number.isFinite(accumulatedMs) && accumulatedMs > 0 ? accumulatedMs : 0;
  const elapsedMs =
    isRunning && startedAtMs !== null
      ? safeAccumulated + Math.max(0, nowMs - startedAtMs)
      : safeAccumulated;

  return (
    <MonoText
      variant="displayTimer"
      color={color}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      style={style}
    >
      {formatStopwatchCentiseconds(elapsedMs)}
    </MonoText>
  );
}
