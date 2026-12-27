import * as Haptics from 'expo-haptics';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { MonoText } from '@/components/ui/MonoText';
import { computeSegmentGeometry } from '@/domain/segmentedControl';
import {
  lockSegmentedGesture,
  unlockSegmentedGesture,
} from '@/store/gestureLockStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { spacing, touchTargets } from '@/theme/tokens';

export interface SlidingSegmentedOption<T extends string | number> {
  readonly value: T;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly badge?: string | number;
  readonly badgeStyle?: 'pill' | 'plain';
}

export type SlidingSegmentedSize = 'sm' | 'md';
export type SlidingSegmentedSurface = 'card' | 'subtle';

export interface SlidingSegmentedControlProps<T extends string | number> {
  readonly options: readonly SlidingSegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly size?: SlidingSegmentedSize;
  readonly surface?: SlidingSegmentedSurface;
  readonly compact?: boolean;
  readonly disabled?: boolean;
  readonly hapticsEnabled?: boolean;
  readonly accessibilityRole?: 'tablist' | 'radiogroup';
  readonly itemAccessibilityRole?: 'tab' | 'radio';
  readonly style?: StyleProp<ViewStyle>;
}

const DRAG_ACTIVATION_THRESHOLD_PX = 6;
const TAP_VERTICAL_CANCEL_THRESHOLD_PX = 36;
const TAP_TIMING_MS = 180;
const RELEASE_SNAP_TIMING_MS = 150;
const DRAG_SCALE_TIMING_MS = 140;
const DRAG_PILL_SCALE_X = 1.05;
const DRAG_PILL_SCALE_Y = 1.06;
const SMOOTH_OUT_EASING = Easing.out(Easing.cubic);

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

export function SlidingSegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  size = 'md',
  surface = 'subtle',
  compact = false,
  disabled = false,
  hapticsEnabled,
  accessibilityRole = 'tablist',
  itemAccessibilityRole = 'tab',
  style,
}: SlidingSegmentedControlProps<T>) {
  const { theme } = useAppTheme();
  const instanceId = useId();
  const storeHapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const resolvedHapticsEnabled = hapticsEnabled ?? storeHapticsEnabled;
  const reduceMotion = useReducedMotion();

  const trackPadding = size === 'sm' ? 3 : 4;
  const slotMinHeight =
    size === 'sm' ? (compact ? 32 : 38) : touchTargets.min;

  const rawSelectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedIndex = rawSelectedIndex >= 0 ? rawSelectedIndex : 0;

  const [trackWidth, setTrackWidth] = useState(0);
  const [dragPreviewIndex, setDragPreviewIndex] = useState<number | null>(null);

  const geometry = computeSegmentGeometry(
    trackWidth,
    options.length,
    trackPadding,
  );
  const isMeasured = geometry.segmentWidth > 0;
  const targetX = geometry.offsets[selectedIndex] ?? 0;

  // Shared values accessed via .get()/.set() in JS callbacks and effects to stay
  // 100% compliant with React Compiler (zero ref reads during render, zero direct mutations).
  const translateX = useSharedValue(0);
  const dragScaleProgress = useSharedValue(0);
  const hasMeasuredSv = useSharedValue(false);
  const prevTrackWidthSv = useSharedValue(0);
  const prevCountSv = useSharedValue(options.length);
  const snapTargetIndexSv = useSharedValue(-1);

  const isGestureActiveSv = useSharedValue(false);
  const hasDraggedSv = useSharedValue(false);
  const isDraggingSv = useSharedValue(false);
  const startOffsetXSv = useSharedValue(0);
  const currentXSv = useSharedValue(0);
  const previewIndexSv = useSharedValue(selectedIndex);
  const touchStartIndexSv = useSharedValue(-1);
  const lastTranslationYSv = useSharedValue(0);

  // Guaranteed lock release on unmount or when control becomes disabled.
  useEffect(() => {
    return () => {
      unlockSegmentedGesture(instanceId);
    };
  }, [instanceId]);

  useEffect(() => {
    if (disabled) {
      isGestureActiveSv.set(false);
      hasDraggedSv.set(false);
      isDraggingSv.set(false);
      dragScaleProgress.set(0);
      unlockSegmentedGesture(instanceId);
    }
  }, [
    disabled,
    instanceId,
    isGestureActiveSv,
    hasDraggedSv,
    isDraggingSv,
    dragScaleProgress,
  ]);

  // Native UI-thread Pan gesture with immediate manual activation on touchesBegan:
  // claims the touch at t=0 on UIKit's gesture recognizer layer so parent ScrollViews,
  // sheet swipe-to-dismiss gestures, and iOS edge swipe-back cannot start while a
  // finger is resting on or scrubbing across the segmented control.
  const panGesture = useMemo(() => {
    const geo = computeSegmentGeometry(trackWidth, options.length, trackPadding);
    const segWidth = geo.segmentWidth;
    const count = options.length;
    const canInteract = !disabled && count > 1 && segWidth > 0;
    const currSelectedIndex = selectedIndex;
    const isReduceMotion = Boolean(reduceMotion);

    const handleLockOnRN = () => {
      lockSegmentedGesture(instanceId);
    };

    const handleUnlockOnRN = () => {
      unlockSegmentedGesture(instanceId);
    };

    const handlePreviewOnRN = (nextIndex: number | null) => {
      setDragPreviewIndex(nextIndex);
    };

    const handleHapticOnRN = () => {
      triggerSelectionHaptic(resolvedHapticsEnabled);
    };

    const handleCommitDragOnRN = (finalIndex: number) => {
      if (finalIndex !== currSelectedIndex && options[finalIndex] !== undefined) {
        onChange(options[finalIndex].value);
      }
    };

    const handleCommitTapOnRN = (tappedIndex: number) => {
      if (
        !disabled &&
        tappedIndex >= 0 &&
        tappedIndex !== currSelectedIndex &&
        options[tappedIndex] !== undefined
      ) {
        triggerSelectionHaptic(resolvedHapticsEnabled);
        onChange(options[tappedIndex].value);
      }
    };

    const clampXWorklet = (x: number): number => {
      'worklet';
      if (count <= 1 || segWidth <= 0) {
        return 0;
      }
      const maxX = (count - 1) * segWidth;
      if (x <= 0) {
        return 0;
      }
      if (x >= maxX) {
        return maxX;
      }
      return x;
    };

    const indexFromOffsetWorklet = (offsetX: number): number => {
      'worklet';
      if (count <= 1 || segWidth <= 0) {
        return 0;
      }
      const clamped = clampXWorklet(offsetX);
      const rounded = Math.round(clamped / segWidth);
      if (rounded <= 0) {
        return 0;
      }
      if (rounded >= count - 1) {
        return count - 1;
      }
      return rounded;
    };

    const indexFromTouchXWorklet = (touchX: number): number => {
      'worklet';
      if (count <= 1 || segWidth <= 0) {
        return 0;
      }
      const relativeX = touchX - trackPadding;
      if (relativeX <= 0) {
        return 0;
      }
      const idx = Math.floor(relativeX / segWidth);
      if (idx >= count - 1) {
        return count - 1;
      }
      return idx;
    };

    const expandPillScaleWorklet = () => {
      'worklet';
      if (isReduceMotion) {
        return;
      }
      dragScaleProgress.set(
        withTiming(1, {
          duration: DRAG_SCALE_TIMING_MS,
          easing: SMOOTH_OUT_EASING,
        }),
      );
    };

    const collapsePillScaleWorklet = () => {
      'worklet';
      if (isReduceMotion) {
        dragScaleProgress.set(0);
        return;
      }
      dragScaleProgress.set(
        withTiming(0, {
          duration: DRAG_SCALE_TIMING_MS,
          easing: SMOOTH_OUT_EASING,
        }),
      );
    };

    return Gesture.Pan()
      .enabled(canInteract)
      .manualActivation(true)
      .shouldCancelWhenOutside(false)
      .cancelsTouchesInView(true)
      .maxPointers(1)
      .onTouchesDown((event, stateManager) => {
        'worklet';
        if (!canInteract || isGestureActiveSv.get()) {
          return;
        }

        const primaryTouch = event.changedTouches[0] ?? event.allTouches[0];
        const rawX = primaryTouch
          ? primaryTouch.x
          : currSelectedIndex * segWidth + trackPadding;
        const touchedIndex = indexFromTouchXWorklet(rawX);

        const anchorOffsetX = touchedIndex * segWidth;
        const selectedOffsetX = currSelectedIndex * segWidth;

        isGestureActiveSv.set(true);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        touchStartIndexSv.set(touchedIndex);
        startOffsetXSv.set(anchorOffsetX);
        currentXSv.set(selectedOffsetX);
        previewIndexSv.set(currSelectedIndex);
        lastTranslationYSv.set(0);

        if (touchedIndex === currSelectedIndex) {
          expandPillScaleWorklet();
        }

        scheduleOnRN(handleLockOnRN);
        stateManager.activate();
      })
      .onUpdate((event) => {
        'worklet';
        if (!isGestureActiveSv.get()) {
          return;
        }

        lastTranslationYSv.set(event.translationY);

        if (!hasDraggedSv.get()) {
          if (Math.abs(event.translationX) <= DRAG_ACTIVATION_THRESHOLD_PX) {
            return;
          }
          hasDraggedSv.set(true);
          isDraggingSv.set(true);
          expandPillScaleWorklet();
        }

        const clampedX = clampXWorklet(
          startOffsetXSv.get() + event.translationX,
        );
        currentXSv.set(clampedX);
        translateX.set(clampedX);

        const nextIndex = indexFromOffsetWorklet(clampedX);
        if (nextIndex !== previewIndexSv.get()) {
          previewIndexSv.set(nextIndex);
          scheduleOnRN(handleHapticOnRN);
          scheduleOnRN(handlePreviewOnRN, nextIndex);
        }
      })
      .onTouchesUp((event, stateManager) => {
        'worklet';
        if (event.numberOfTouches === 0 && isGestureActiveSv.get()) {
          stateManager.end();
        }
      })
      .onTouchesCancelled((_event, stateManager) => {
        'worklet';
        if (isGestureActiveSv.get()) {
          stateManager.fail();
        }
      })
      .onFinalize((event, success) => {
        'worklet';
        const wasActive = isGestureActiveSv.get();
        const wasDragging = hasDraggedSv.get();
        const tappedIndex = touchStartIndexSv.get();
        const verticalDrift = Math.abs(
          typeof event.translationY === 'number'
            ? event.translationY
            : lastTranslationYSv.get(),
        );

        isGestureActiveSv.set(false);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        touchStartIndexSv.set(-1);

        scheduleOnRN(handleUnlockOnRN);

        if (!wasActive) {
          collapsePillScaleWorklet();
          scheduleOnRN(handlePreviewOnRN, null);
          return;
        }

        if (wasDragging) {
          const finalIndex = indexFromOffsetWorklet(currentXSv.get());
          const snapX = finalIndex * segWidth;
          previewIndexSv.set(finalIndex);

          if (isReduceMotion) {
            translateX.set(snapX);
            dragScaleProgress.set(0);
          } else {
            translateX.set(
              withTiming(snapX, {
                duration: RELEASE_SNAP_TIMING_MS,
                easing: SMOOTH_OUT_EASING,
              }),
            );
            collapsePillScaleWorklet();
          }

          scheduleOnRN(handlePreviewOnRN, null);

          if (finalIndex !== currSelectedIndex) {
            snapTargetIndexSv.set(finalIndex);
            scheduleOnRN(handleCommitDragOnRN, finalIndex);
          }
          return;
        }

        collapsePillScaleWorklet();
        scheduleOnRN(handlePreviewOnRN, null);

        if (
          success &&
          verticalDrift < TAP_VERTICAL_CANCEL_THRESHOLD_PX &&
          tappedIndex >= 0 &&
          tappedIndex !== currSelectedIndex
        ) {
          scheduleOnRN(handleCommitTapOnRN, tappedIndex);
        }
      });
  }, [
    instanceId,
    disabled,
    options,
    selectedIndex,
    trackWidth,
    trackPadding,
    resolvedHapticsEnabled,
    reduceMotion,
    onChange,
    translateX,
    dragScaleProgress,
    isGestureActiveSv,
    hasDraggedSv,
    isDraggingSv,
    startOffsetXSv,
    currentXSv,
    previewIndexSv,
    touchStartIndexSv,
    lastTranslationYSv,
    snapTargetIndexSv,
  ]);

  // Synchronize thumb position on initial layout, resize, or controlled value change.
  useEffect(() => {
    if (!isMeasured) {
      return;
    }

    // Initial layout or geometry resize: snap immediately with zero empty animation from 0.
    const geometryChanged =
      !hasMeasuredSv.get() ||
      prevTrackWidthSv.get() !== trackWidth ||
      prevCountSv.get() !== options.length;

    if (geometryChanged) {
      hasMeasuredSv.set(true);
      prevTrackWidthSv.set(trackWidth);
      prevCountSv.set(options.length);
      snapTargetIndexSv.set(-1);
      if (!isDraggingSv.get()) {
        translateX.set(targetX);
      }
      return;
    }

    if (isDraggingSv.get()) {
      return;
    }

    // If a drag release just started the 150ms snap to this exact index, don't override it.
    if (snapTargetIndexSv.get() === selectedIndex) {
      snapTargetIndexSv.set(-1);
      return;
    }
    snapTargetIndexSv.set(-1);

    if (reduceMotion) {
      translateX.set(targetX);
    } else {
      translateX.set(
        withTiming(targetX, {
          duration: TAP_TIMING_MS,
          easing: SMOOTH_OUT_EASING,
        }),
      );
    }
  }, [
    isMeasured,
    trackWidth,
    options.length,
    selectedIndex,
    targetX,
    reduceMotion,
    translateX,
    hasMeasuredSv,
    prevTrackWidthSv,
    prevCountSv,
    snapTargetIndexSv,
    isDraggingSv,
  ]);

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - trackWidth) > 0.25) {
      setTrackWidth(nextWidth);
    }
  };

  const handleTouchStartSafety = () => {
    if (!disabled && options.length > 1) {
      lockSegmentedGesture(instanceId);
    }
  };

  const handleTouchEndSafety = () => {
    if (!isGestureActiveSv.get()) {
      unlockSegmentedGesture(instanceId);
    }
  };

  const animatedThumbStyle = useAnimatedStyle(() => {
    const progress = dragScaleProgress.get();
    const scaleX = 1 + (DRAG_PILL_SCALE_X - 1) * progress;
    const scaleY = 1 + (DRAG_PILL_SCALE_Y - 1) * progress;
    return {
      transform: [{ translateX: translateX.get() }, { scaleX }, { scaleY }],
    };
  });

  const highlightedIndex = dragPreviewIndex ?? selectedIndex;
  const trackBg =
    surface === 'card' ? theme.surface.card : theme.surface.cardSubtle;

  const labelFontStyle =
    size === 'sm'
      ? compact
        ? styles.labelCompact
        : styles.labelSmall
      : styles.labelMedium;

  return (
    <View
      accessibilityRole={accessibilityRole}
      style={[
        styles.outerTrack,
        {
          backgroundColor: trackBg,
          borderColor: theme.surface.border,
          borderWidth: theme.surface.borderWidth,
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      <GestureDetector gesture={panGesture}>
        <View
          onLayout={handleTrackLayout}
          onTouchStart={handleTouchStartSafety}
          onTouchEnd={handleTouchEndSafety}
          onTouchCancel={handleTouchEndSafety}
          style={[styles.innerTrack, { padding: trackPadding }]}
        >
          {/* Solid Brand Sliding Pill (opaque, subtle scale expansion on press/drag) */}
        {isMeasured ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                top: trackPadding,
                bottom: trackPadding,
                left: trackPadding,
                width: geometry.segmentWidth,
                backgroundColor: theme.brand.primary,
              },
              animatedThumbStyle,
            ]}
          />
        ) : null}

        {/* Option Labels Layer (pointerEvents="none" so evt.nativeEvent.locationX is always exact relative to innerTrack) */}
        {options.map((option, index) => {
          const isHighlighted = index === highlightedIndex;
          const isSelected = index === selectedIndex;
          const showPreLayoutFill = !isMeasured && isSelected;
          const hasBadge = option.badge !== undefined;
          const badgeKind = option.badgeStyle ?? 'pill';

          return (
            <View
              key={String(option.value)}
              pointerEvents="none"
              accessible
              accessibilityRole={itemAccessibilityRole}
              accessibilityState={{ selected: isSelected, disabled }}
              accessibilityLabel={option.accessibilityLabel ?? option.label}
              style={[
                styles.optionSlot,
                {
                  minHeight: slotMinHeight,
                  paddingHorizontal: size === 'sm' ? 6 : spacing.sm,
                },
                showPreLayoutFill && {
                  backgroundColor: theme.brand.primary,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.labelBase,
                  labelFontStyle,
                  {
                    color: isHighlighted
                      ? theme.brand.onPrimary
                      : theme.text.secondary,
                  },
                ]}
              >
                {option.label}
              </Text>

              {hasBadge ? (
                badgeKind === 'pill' ? (
                  <View
                    style={[
                      styles.badgePill,
                      {
                        backgroundColor: isHighlighted
                          ? 'rgba(255, 255, 255, 0.22)'
                          : surface === 'card'
                            ? theme.surface.cardSubtle
                            : theme.surface.card,
                      },
                    ]}
                  >
                    <MonoText
                      variant="micro"
                      color={
                        isHighlighted
                          ? theme.brand.onPrimary
                          : theme.text.secondary
                      }
                    >
                      {String(option.badge)}
                    </MonoText>
                  </View>
                ) : (
                  <MonoText
                    variant="micro"
                    color={
                      isHighlighted ? theme.brand.onPrimary : theme.text.muted
                    }
                  >
                    {String(option.badge)}
                  </MonoText>
                )
              ) : null}
            </View>
          );
        })}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  outerTrack: {
    borderRadius: 9999,
    borderCurve: 'continuous',
    overflow: 'visible',
  },
  innerTrack: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'visible',
  },
  thumb: {
    position: 'absolute',
    borderRadius: 9999,
    borderCurve: 'continuous',
  },
  optionSlot: {
    flex: 1,
    zIndex: 1,
    borderRadius: 9999,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  labelBase: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
    flexShrink: 1,
  },
  labelMedium: {
    fontSize: 13,
    lineHeight: 17,
  },
  labelSmall: {
    fontSize: 12,
    lineHeight: 16,
  },
  labelCompact: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.25,
  },
  badgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 9999,
    borderCurve: 'continuous',
  },
});
