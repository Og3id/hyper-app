import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import {
  clampPhotoOffset,
  clampPhotoOffsetRatio,
  clampPhotoScale,
  DEFAULT_PHOTO_FRAME_SCALE,
  MAX_PHOTO_FRAME_SCALE,
  MIN_PHOTO_FRAME_SCALE,
  photoOffsetRatioToPixels,
  ZERO_PHOTO_OFFSET,
  type PhotoFrameOffset,
} from '@/domain/shareCardFormat';
import {
  lockSegmentedGesture,
  unlockSegmentedGesture,
} from '@/store/gestureLockStore';

export interface DraggableFramedPhotoProps {
  readonly uri: string;
  /** Resolution-independent normalized offset (`offsetX / frameWidth`, `offsetY / frameHeight`). */
  readonly offsetRatio?: PhotoFrameOffset;
  readonly onOffsetRatioChange?: (nextRatio: PhotoFrameOffset) => void;
  /** Legacy pixel offset fallback when `offsetRatio` is omitted. */
  readonly offset?: PhotoFrameOffset;
  readonly onOffsetChange?: (nextOffset: PhotoFrameOffset) => void;
  readonly scale?: number;
  readonly maxScale?: number;
  readonly onScaleChange?: (nextScale: number) => void;
  readonly onInteractStart?: () => void;
  readonly previewScale?: number;
  readonly enabled?: boolean;
  readonly disableFade?: boolean;
  readonly allowDownscaling?: boolean;
  readonly resizeMode?: 'cover' | 'contain';
  readonly fallbackCompact?: boolean;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

function getTouchDistance(evt: GestureResponderEvent): number | null {
  const touches = evt.nativeEvent.touches;
  if (!touches || touches.length < 2) {
    return null;
  }
  const dx = touches[1].pageX - touches[0].pageX;
  const dy = touches[1].pageY - touches[0].pageY;
  const dist = Math.hypot(dx, dy);
  return Number.isFinite(dist) && dist > 1 ? dist : null;
}

/**
 * Renders a clipped, zoomable & draggable photo inside a share card frame.
 *
 * - Supports smooth single-finger panning AND two-finger pinch-to-zoom (`1.0x`–`2.6x`)
 *   purely via React Native `PanResponder` (100% Expo Go compatible).
 * - Uses normalized `offsetRatio` (`offsetX / frameWidth`, `offsetY / frameHeight`) so
 *   the exact same framing renders identically in both scaled previews and full-density
 *   offscreen HD export nodes.
 * - Dynamically re-clamps offsets whenever `scale` changes so empty bands can never appear.
 * - Locks `gestureLockStore` for the duration of the gesture so parent ScrollViews and
 *   `RootSheetPortal` drag-to-dismiss never interfere.
 */
export function DraggableFramedPhoto({
  uri,
  offsetRatio,
  onOffsetRatioChange,
  offset = ZERO_PHOTO_OFFSET,
  onOffsetChange,
  scale = DEFAULT_PHOTO_FRAME_SCALE,
  maxScale = MAX_PHOTO_FRAME_SCALE,
  onScaleChange,
  onInteractStart,
  previewScale = 1,
  enabled = true,
  disableFade = false,
  allowDownscaling = false,
  resizeMode = 'cover',
  fallbackCompact = false,
  accessibilityLabel = 'Foto trascinabile e ingrandibile per regolare l’inquadratura',
  style,
}: DraggableFramedPhotoProps) {
  const instanceId = useId();
  const [frameSize, setFrameSize] = useState<{
    readonly width: number;
    readonly height: number;
  }>({ width: 0, height: 0 });

  const safeMaxScale =
    Number.isFinite(maxScale) && maxScale >= MIN_PHOTO_FRAME_SCALE
      ? maxScale
      : MAX_PHOTO_FRAME_SCALE;
  const effectiveScale = clampPhotoScale(scale, safeMaxScale);
  const safePreviewScale =
    Number.isFinite(previewScale) && previewScale > 0.1 ? previewScale : 1;

  const usesNormalizedRatio = offsetRatio !== undefined;

  const clampedRatio = usesNormalizedRatio
    ? clampPhotoOffsetRatio({
        offsetXRatio: offsetRatio.x,
        offsetYRatio: offsetRatio.y,
        scale: effectiveScale,
        maxScale: safeMaxScale,
      })
    : ZERO_PHOTO_OFFSET;

  const clampedPixelOffset = usesNormalizedRatio
    ? photoOffsetRatioToPixels(
        clampedRatio,
        frameSize.width,
        frameSize.height,
        effectiveScale,
        safeMaxScale,
      )
    : clampPhotoOffset({
        offsetX: offset.x,
        offsetY: offset.y,
        frameWidth: frameSize.width,
        frameHeight: frameSize.height,
        scale: effectiveScale,
        maxScale: safeMaxScale,
      });

  // Refs updated strictly in effects/callbacks (React Compiler compliant)
  const latestRatioRef = useRef<PhotoFrameOffset>(clampedRatio);
  const latestPixelRef = useRef<PhotoFrameOffset>(clampedPixelOffset);
  const latestScaleRef = useRef<number>(effectiveScale);

  const startRatioRef = useRef<PhotoFrameOffset>(clampedRatio);
  const startPixelRef = useRef<PhotoFrameOffset>(clampedPixelOffset);
  const panAnchorDxRef = useRef(0);
  const panAnchorDyRef = useRef(0);

  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(effectiveScale);

  const onOffsetRatioChangeRef = useRef(onOffsetRatioChange);
  const onOffsetChangeRef = useRef(onOffsetChange);
  const onScaleChangeRef = useRef(onScaleChange);
  const onInteractStartRef = useRef(onInteractStart);

  useEffect(() => {
    latestRatioRef.current = clampedRatio;
  }, [clampedRatio]);

  useEffect(() => {
    latestPixelRef.current = clampedPixelOffset;
  }, [clampedPixelOffset]);

  useEffect(() => {
    latestScaleRef.current = effectiveScale;
  }, [effectiveScale]);

  useEffect(() => {
    onOffsetRatioChangeRef.current = onOffsetRatioChange;
    onOffsetChangeRef.current = onOffsetChange;
    onScaleChangeRef.current = onScaleChange;
    onInteractStartRef.current = onInteractStart;
  }, [
    onOffsetRatioChange,
    onOffsetChange,
    onScaleChange,
    onInteractStart,
  ]);

  // Guaranteed lock release on unmount or disable
  useEffect(() => {
    return () => {
      unlockSegmentedGesture(instanceId);
    };
  }, [instanceId]);

  useEffect(() => {
    if (!enabled) {
      unlockSegmentedGesture(instanceId);
    }
  }, [enabled, instanceId]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (
      Math.abs(width - frameSize.width) > 0.5 ||
      Math.abs(height - frameSize.height) > 0.5
    ) {
      setFrameSize({ width, height });
    }
  };

  const panResponder = useMemo(() => {
    const hasFrame = frameSize.width > 0 && frameSize.height > 0;
    const canInteractNow = (): boolean =>
      enabled &&
      hasFrame &&
      (latestScaleRef.current > 1 || Boolean(onScaleChangeRef.current));

    return PanResponder.create({
      onStartShouldSetPanResponder: () => canInteractNow(),
      onStartShouldSetPanResponderCapture: () => canInteractNow(),
      onMoveShouldSetPanResponder: () => canInteractNow(),
      onMoveShouldSetPanResponderCapture: () => canInteractNow(),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => canInteractNow(),
      onPanResponderGrant: (evt) => {
        if (!canInteractNow()) {
          return;
        }
        onInteractStartRef.current?.();
        lockSegmentedGesture(instanceId);
        startRatioRef.current = latestRatioRef.current;
        startPixelRef.current = latestPixelRef.current;
        panAnchorDxRef.current = 0;
        panAnchorDyRef.current = 0;

        const dist = getTouchDistance(evt);
        if (dist !== null && Boolean(onScaleChangeRef.current)) {
          pinchStartDistanceRef.current = dist;
          pinchStartScaleRef.current = latestScaleRef.current;
        } else {
          pinchStartDistanceRef.current = null;
        }
      },
      onPanResponderMove: (evt, gestureState) => {
        if (!canInteractNow()) {
          return;
        }

        const touchDistance = getTouchDistance(evt);
        if (touchDistance !== null && Boolean(onScaleChangeRef.current)) {
          if (pinchStartDistanceRef.current === null) {
            pinchStartDistanceRef.current = touchDistance;
            pinchStartScaleRef.current = latestScaleRef.current;
          }
          const scaleFactor = touchDistance / pinchStartDistanceRef.current;
          const nextScale = clampPhotoScale(
            pinchStartScaleRef.current * scaleFactor,
            safeMaxScale,
          );
          latestScaleRef.current = nextScale;
          onScaleChangeRef.current?.(nextScale);

          if (usesNormalizedRatio) {
            const reclampedRatio = clampPhotoOffsetRatio({
              offsetXRatio: latestRatioRef.current.x,
              offsetYRatio: latestRatioRef.current.y,
              scale: nextScale,
              maxScale: safeMaxScale,
            });
            latestRatioRef.current = reclampedRatio;
            onOffsetRatioChangeRef.current?.(reclampedRatio);
          } else {
            const reclampedPx = clampPhotoOffset({
              offsetX: latestPixelRef.current.x,
              offsetY: latestPixelRef.current.y,
              frameWidth: frameSize.width,
              frameHeight: frameSize.height,
              scale: nextScale,
              maxScale: safeMaxScale,
            });
            latestPixelRef.current = reclampedPx;
            onOffsetChangeRef.current?.(reclampedPx);
          }
          return;
        }

        // Transitioning back from 2-finger pinch to 1-finger drag: reset anchor cleanly
        if (pinchStartDistanceRef.current !== null) {
          pinchStartDistanceRef.current = null;
          startRatioRef.current = latestRatioRef.current;
          startPixelRef.current = latestPixelRef.current;
          panAnchorDxRef.current = gestureState.dx;
          panAnchorDyRef.current = gestureState.dy;
          return;
        }

        const activeScale = latestScaleRef.current;
        if (activeScale <= 1) {
          return;
        }

        const deltaX =
          (gestureState.dx - panAnchorDxRef.current) / safePreviewScale;
        const deltaY =
          (gestureState.dy - panAnchorDyRef.current) / safePreviewScale;

        if (usesNormalizedRatio) {
          const nextRatio = clampPhotoOffsetRatio({
            offsetXRatio: startRatioRef.current.x + deltaX / frameSize.width,
            offsetYRatio: startRatioRef.current.y + deltaY / frameSize.height,
            scale: activeScale,
            maxScale: safeMaxScale,
          });
          latestRatioRef.current = nextRatio;
          onOffsetRatioChangeRef.current?.(nextRatio);
        } else {
          const nextPx = clampPhotoOffset({
            offsetX: startPixelRef.current.x + deltaX,
            offsetY: startPixelRef.current.y + deltaY,
            frameWidth: frameSize.width,
            frameHeight: frameSize.height,
            scale: activeScale,
            maxScale: safeMaxScale,
          });
          latestPixelRef.current = nextPx;
          onOffsetChangeRef.current?.(nextPx);
        }
      },
      onPanResponderRelease: () => {
        pinchStartDistanceRef.current = null;
        unlockSegmentedGesture(instanceId);
      },
      onPanResponderTerminate: () => {
        pinchStartDistanceRef.current = null;
        unlockSegmentedGesture(instanceId);
      },
    });
  }, [
    enabled,
    frameSize.height,
    frameSize.width,
    instanceId,
    safeMaxScale,
    safePreviewScale,
    usesNormalizedRatio,
  ]);

  return (
    <View
      onLayout={handleLayout}
      accessible={enabled}
      accessibilityLabel={accessibilityLabel}
      style={[styles.frame, style]}
      {...panResponder.panHandlers}
    >
      <ProgressPhotoImage
        uri={uri}
        resizeMode={resizeMode}
        allowDownscaling={allowDownscaling}
        fadeDuration={disableFade ? 0 : undefined}
        fallbackCompact={fallbackCompact}
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: clampedPixelOffset.x },
              { translateY: clampedPixelOffset.y },
              { scale: effectiveScale },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
});
