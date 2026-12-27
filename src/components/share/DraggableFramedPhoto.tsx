import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import {
  clampPhotoOffset,
  DEFAULT_PHOTO_FRAME_SCALE,
  type PhotoFrameOffset,
} from '@/domain/shareCardFormat';
import {
  lockSegmentedGesture,
  unlockSegmentedGesture,
} from '@/store/gestureLockStore';

export interface DraggableFramedPhotoProps {
  readonly uri: string;
  readonly offset: PhotoFrameOffset;
  readonly onOffsetChange: (nextOffset: PhotoFrameOffset) => void;
  readonly scale?: number;
  readonly previewScale?: number;
  readonly enabled?: boolean;
  readonly fallbackCompact?: boolean;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

/**
 * Renders a clipped, slightly zoomed photo inside a share card frame that the user
 * can pan smoothly in any direction (up/down/left/right) without ever exposing empty
 * bands.
 *
 * - Locks `gestureLockStore` for the duration of the drag so parent ScrollViews,
 *   `RootSheetPortal` drag-to-dismiss, and screen back gestures never interfere.
 * - Applies `transform: [{ translateX }, { translateY }, { scale }]` directly on
 *   the underlying `<Image>` inside the `captureRef` subtree so exported PNGs match
 *   the framed preview pixel-for-pixel.
 */
export function DraggableFramedPhoto({
  uri,
  offset,
  onOffsetChange,
  scale = DEFAULT_PHOTO_FRAME_SCALE,
  previewScale = 1,
  enabled = true,
  fallbackCompact = false,
  accessibilityLabel = 'Foto trascinabile per regolare l’inquadratura',
  style,
}: DraggableFramedPhotoProps) {
  const instanceId = useId();
  const [frameSize, setFrameSize] = useState<{
    readonly width: number;
    readonly height: number;
  }>({ width: 0, height: 0 });

  const effectiveScale =
    Number.isFinite(scale) && scale >= 1 ? scale : DEFAULT_PHOTO_FRAME_SCALE;
  const safePreviewScale =
    Number.isFinite(previewScale) && previewScale > 0.1 ? previewScale : 1;

  const clampedOffset = clampPhotoOffset({
    offsetX: offset.x,
    offsetY: offset.y,
    frameWidth: frameSize.width,
    frameHeight: frameSize.height,
    scale: effectiveScale,
  });

  // Refs updated strictly in effects/callbacks (React Compiler compliant)
  const latestOffsetRef = useRef<PhotoFrameOffset>(clampedOffset);
  const startOffsetRef = useRef<PhotoFrameOffset>(clampedOffset);
  const onOffsetChangeRef = useRef(onOffsetChange);

  useEffect(() => {
    latestOffsetRef.current = clampedOffset;
  }, [clampedOffset]);

  useEffect(() => {
    onOffsetChangeRef.current = onOffsetChange;
  }, [onOffsetChange]);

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
    const canDrag =
      enabled &&
      effectiveScale > 1 &&
      frameSize.width > 0 &&
      frameSize.height > 0;

    return PanResponder.create({
      onStartShouldSetPanResponder: () => canDrag,
      onStartShouldSetPanResponderCapture: () => canDrag,
      onMoveShouldSetPanResponder: () => canDrag,
      onMoveShouldSetPanResponderCapture: () => canDrag,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => canDrag,
      onPanResponderGrant: () => {
        if (!canDrag) {
          return;
        }
        lockSegmentedGesture(instanceId);
        startOffsetRef.current = latestOffsetRef.current;
      },
      onPanResponderMove: (_evt, gestureState) => {
        if (!canDrag) {
          return;
        }
        const deltaX = gestureState.dx / safePreviewScale;
        const deltaY = gestureState.dy / safePreviewScale;
        const next = clampPhotoOffset({
          offsetX: startOffsetRef.current.x + deltaX,
          offsetY: startOffsetRef.current.y + deltaY,
          frameWidth: frameSize.width,
          frameHeight: frameSize.height,
          scale: effectiveScale,
        });
        latestOffsetRef.current = next;
        onOffsetChangeRef.current(next);
      },
      onPanResponderRelease: () => {
        unlockSegmentedGesture(instanceId);
      },
      onPanResponderTerminate: () => {
        unlockSegmentedGesture(instanceId);
      },
    });
  }, [
    enabled,
    effectiveScale,
    frameSize.height,
    frameSize.width,
    instanceId,
    safePreviewScale,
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
        resizeMode="cover"
        fallbackCompact={fallbackCompact}
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [
              { translateX: clampedOffset.x },
              { translateY: clampedOffset.y },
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
