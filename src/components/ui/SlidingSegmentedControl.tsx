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
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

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
const TAP_VERTICAL_CANCEL_THRESHOLD_PX = 28;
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

interface SegmentedInstanceCallbacks {
  readonly options: readonly SlidingSegmentedOption<string | number>[];
  readonly selectedIndex: number;
  readonly onChange: (value: string | number) => void;
  readonly disabled: boolean;
  readonly hapticsEnabled: boolean;
}

// Per-instance callback registry updated in `useEffect` and cleared on unmount so
// UI-thread gesture worklets invoke fresh JS handlers without recreating `Gesture.Pan()`
// mid-touch or capturing React refs during render.
const segmentedCallbacksRegistry = new Map<string, SegmentedInstanceCallbacks>();

function triggerSegmentedHapticById(instanceId: string): void {
  const entry = segmentedCallbacksRegistry.get(instanceId);
  if (entry) {
    triggerSelectionHaptic(entry.hapticsEnabled);
  }
}

function commitSegmentedSelectionById(
  instanceId: string,
  targetIndex: number,
  withHaptic: boolean,
): void {
  const entry = segmentedCallbacksRegistry.get(instanceId);
  if (!entry || entry.disabled) {
    return;
  }
  if (
    targetIndex < 0 ||
    targetIndex >= entry.options.length ||
    targetIndex === entry.selectedIndex
  ) {
    return;
  }
  if (withHaptic) {
    triggerSelectionHaptic(entry.hapticsEnabled);
  }
  const nextOption = entry.options[targetIndex];
  if (nextOption !== undefined) {
    entry.onChange(nextOption.value);
  }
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
  const didHandleEndSv = useSharedValue(false);
  const startOffsetXSv = useSharedValue(0);
  const currentXSv = useSharedValue(0);
  const previewIndexSv = useSharedValue(selectedIndex);
  const touchStartIndexSv = useSharedValue(-1);
  const lastTranslationYSv = useSharedValue(0);

  // Synced worklet geometry/state SharedValues so `panGesture` NEVER recreates
  // mid-tap when parent screens re-render (e.g. from `lockSegmentedGesture`).
  const segWidthSv = useSharedValue(geometry.segmentWidth);
  const countSv = useSharedValue(options.length);
  const trackPaddingSv = useSharedValue(trackPadding);
  const selectedIndexSv = useSharedValue(selectedIndex);
  const canInteractSv = useSharedValue(
    !disabled && options.length > 1 && geometry.segmentWidth > 0,
  );
  const reduceMotionSv = useSharedValue(Boolean(reduceMotion));

  // Sync latest JS callbacks into registry inside `useEffect` so gesture handlers
  // always read fresh `options`, `selectedIndex`, and `onChange` without stale closures.
  useEffect(() => {
    segmentedCallbacksRegistry.set(instanceId, {
      options,
      selectedIndex,
      onChange: onChange as (value: string | number) => void,
      disabled,
      hapticsEnabled: resolvedHapticsEnabled,
    });
  }, [instanceId, options, selectedIndex, onChange, disabled, resolvedHapticsEnabled]);

  useEffect(() => {
    segWidthSv.set(geometry.segmentWidth);
    countSv.set(options.length);
    trackPaddingSv.set(trackPadding);
    selectedIndexSv.set(selectedIndex);
    canInteractSv.set(
      !disabled && options.length > 1 && geometry.segmentWidth > 0,
    );
    reduceMotionSv.set(Boolean(reduceMotion));
  }, [
    geometry.segmentWidth,
    options.length,
    trackPadding,
    selectedIndex,
    disabled,
    reduceMotion,
    segWidthSv,
    countSv,
    trackPaddingSv,
    selectedIndexSv,
    canInteractSv,
    reduceMotionSv,
  ]);

  // Guaranteed lock & callback registry cleanup on unmount or when control becomes disabled.
  useEffect(() => {
    return () => {
      segmentedCallbacksRegistry.delete(instanceId);
      unlockSegmentedGesture(instanceId);
    };
  }, [instanceId]);

  useEffect(() => {
    if (disabled) {
      isGestureActiveSv.set(false);
      hasDraggedSv.set(false);
      isDraggingSv.set(false);
      didHandleEndSv.set(false);
      touchStartIndexSv.set(-1);
      dragScaleProgress.set(0);
      unlockSegmentedGesture(instanceId);
    }
  }, [
    disabled,
    instanceId,
    isGestureActiveSv,
    hasDraggedSv,
    isDraggingSv,
    didHandleEndSv,
    touchStartIndexSv,
    dragScaleProgress,
  ]);

  const isGestureEnabled = !disabled && options.length > 1 && isMeasured;

  // Native UI-thread Pan gesture with immediate manual activation on touchesBegan:
  // claims the touch at t=0 on UIKit's gesture recognizer layer so parent ScrollViews,
  // sheet swipe-to-dismiss gestures, and iOS edge swipe-back cannot start while a
  // finger is resting on, tapping, or scrubbing across the segmented control.
  // Because dynamic props live in SharedValues/refs, this gesture instance stays
  // stable across mid-touch re-renders and never cancels an active tap.
  const panGesture = useMemo(() => {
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
      triggerSegmentedHapticById(instanceId);
    };

    const commitSelection = (targetIndex: number, withHaptic: boolean) => {
      commitSegmentedSelectionById(instanceId, targetIndex, withHaptic);
    };

    const clampXWorklet = (x: number, segWidth: number, count: number): number => {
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

    const indexFromOffsetWorklet = (
      offsetX: number,
      segWidth: number,
      count: number,
    ): number => {
      'worklet';
      if (count <= 1 || segWidth <= 0) {
        return 0;
      }
      const clamped = clampXWorklet(offsetX, segWidth, count);
      const rounded = Math.round(clamped / segWidth);
      if (rounded <= 0) {
        return 0;
      }
      if (rounded >= count - 1) {
        return count - 1;
      }
      return rounded;
    };

    const indexFromTouchXWorklet = (
      touchX: number,
      padding: number,
      segWidth: number,
      count: number,
    ): number => {
      'worklet';
      if (count <= 1 || segWidth <= 0) {
        return 0;
      }
      const relativeX = touchX - padding;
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
      if (reduceMotionSv.get()) {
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
      if (reduceMotionSv.get()) {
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
      .enabled(isGestureEnabled)
      .manualActivation(true)
      .shouldCancelWhenOutside(false)
      .cancelsTouchesInView(true)
      .maxPointers(1)
      .onTouchesDown((evt, stateManager) => {
        'worklet';
        if (!canInteractSv.get() || isGestureActiveSv.get()) {
          return;
        }

        const segWidth = segWidthSv.get();
        const count = countSv.get();
        const padding = trackPaddingSv.get();
        const currSelectedIndex = selectedIndexSv.get();
        if (segWidth <= 0 || count <= 1) {
          return;
        }

        const primaryTouch = evt.changedTouches[0] ?? evt.allTouches[0];
        const touchX =
          primaryTouch && typeof primaryTouch.x === 'number'
            ? primaryTouch.x
            : currSelectedIndex * segWidth + padding;
        const touchedIndex = indexFromTouchXWorklet(
          touchX,
          padding,
          segWidth,
          count,
        );

        const anchorOffsetX = touchedIndex * segWidth;
        const selectedOffsetX = currSelectedIndex * segWidth;

        isGestureActiveSv.set(true);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        didHandleEndSv.set(false);
        touchStartIndexSv.set(touchedIndex);
        startOffsetXSv.set(anchorOffsetX);
        currentXSv.set(selectedOffsetX);
        previewIndexSv.set(currSelectedIndex);
        lastTranslationYSv.set(0);

        if (touchedIndex === currSelectedIndex) {
          expandPillScaleWorklet();
        }

        runOnJS(handleLockOnRN)();
        stateManager.activate();
      })
      .onUpdate((evt) => {
        'worklet';
        if (!isGestureActiveSv.get()) {
          return;
        }

        const segWidth = segWidthSv.get();
        const count = countSv.get();
        if (segWidth <= 0 || count <= 1) {
          return;
        }

        lastTranslationYSv.set(evt.translationY);

        if (!hasDraggedSv.get()) {
          if (Math.abs(evt.translationX) <= DRAG_ACTIVATION_THRESHOLD_PX) {
            return;
          }
          hasDraggedSv.set(true);
          isDraggingSv.set(true);
          expandPillScaleWorklet();
        }

        const clampedX = clampXWorklet(
          startOffsetXSv.get() + evt.translationX,
          segWidth,
          count,
        );
        currentXSv.set(clampedX);
        translateX.set(clampedX);

        const nextIndex = indexFromOffsetWorklet(clampedX, segWidth, count);
        if (nextIndex !== previewIndexSv.get()) {
          previewIndexSv.set(nextIndex);
          runOnJS(handleHapticOnRN)();
          runOnJS(handlePreviewOnRN)(nextIndex);
        }
      })
      .onTouchesUp((evt, stateManager) => {
        'worklet';
        if (evt.numberOfTouches === 0 && isGestureActiveSv.get()) {
          stateManager.end();
        }
      })
      .onTouchesCancelled((_evt, stateManager) => {
        'worklet';
        if (isGestureActiveSv.get()) {
          stateManager.fail();
        }
      })
      .onEnd((evt, success) => {
        'worklet';
        if (!isGestureActiveSv.get() || didHandleEndSv.get()) {
          return;
        }
        didHandleEndSv.set(true);

        const segWidth = segWidthSv.get();
        const count = countSv.get();
        const padding = trackPaddingSv.get();
        const currSelectedIndex = selectedIndexSv.get();
        const wasDragging = hasDraggedSv.get();
        const tappedIndex = touchStartIndexSv.get();

        if (wasDragging) {
          const finalIndex = indexFromOffsetWorklet(
            currentXSv.get(),
            segWidth,
            count,
          );
          const snapX = finalIndex * segWidth;
          previewIndexSv.set(finalIndex);

          if (reduceMotionSv.get()) {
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

          runOnJS(handlePreviewOnRN)(null);

          if (finalIndex !== currSelectedIndex) {
            snapTargetIndexSv.set(finalIndex);
            runOnJS(commitSelection)(finalIndex, false);
          }
          return;
        }

        runOnJS(handlePreviewOnRN)(null);

        const verticalDrift = Math.abs(
          typeof evt.translationY === 'number'
            ? evt.translationY
            : lastTranslationYSv.get(),
        );

        if (success && verticalDrift < TAP_VERTICAL_CANCEL_THRESHOLD_PX) {
          const fallbackX =
            typeof evt.x === 'number'
              ? evt.x
              : currSelectedIndex * segWidth + padding;
          const targetIndex =
            tappedIndex >= 0
              ? tappedIndex
              : indexFromTouchXWorklet(fallbackX, padding, segWidth, count);

          if (targetIndex >= 0 && targetIndex !== currSelectedIndex) {
            runOnJS(commitSelection)(targetIndex, true);
          }
        }
      })
      .onFinalize(() => {
        'worklet';
        const wasActive = isGestureActiveSv.get();
        const wasDragging = hasDraggedSv.get();
        const wasHandledInEnd = didHandleEndSv.get();

        if (wasActive && wasDragging && !wasHandledInEnd) {
          const fallbackX = selectedIndexSv.get() * segWidthSv.get();
          if (reduceMotionSv.get()) {
            translateX.set(fallbackX);
          } else {
            translateX.set(
              withTiming(fallbackX, {
                duration: RELEASE_SNAP_TIMING_MS,
                easing: SMOOTH_OUT_EASING,
              }),
            );
          }
        }

        isGestureActiveSv.set(false);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        didHandleEndSv.set(false);
        touchStartIndexSv.set(-1);

        collapsePillScaleWorklet();
        runOnJS(handlePreviewOnRN)(null);
        runOnJS(handleUnlockOnRN)();
      });
  }, [
    instanceId,
    isGestureEnabled,
    translateX,
    dragScaleProgress,
    isGestureActiveSv,
    hasDraggedSv,
    isDraggingSv,
    didHandleEndSv,
    startOffsetXSv,
    currentXSv,
    previewIndexSv,
    touchStartIndexSv,
    lastTranslationYSv,
    snapTargetIndexSv,
    segWidthSv,
    countSv,
    trackPaddingSv,
    selectedIndexSv,
    canInteractSv,
    reduceMotionSv,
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
