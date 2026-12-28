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

const DRAG_ACTIVATION_THRESHOLD_PX = 4;
const TAP_VERTICAL_CANCEL_THRESHOLD_PX = 32;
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
// mid-touch or capturing React refs inside `useMemo` (100% React Compiler compliant).
const segmentedCallbacksRegistry = new Map<string, SegmentedInstanceCallbacks>();

function triggerSegmentedHapticById(instanceId: string): void {
  const entry = segmentedCallbacksRegistry.get(instanceId);
  if (entry) {
    triggerSelectionHaptic(entry.hapticsEnabled);
  }
}

function commitTapIndexById(instanceId: string, targetIndex: number): void {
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
  triggerSelectionHaptic(entry.hapticsEnabled);
  const nextOption = entry.options[targetIndex];
  if (nextOption !== undefined) {
    entry.onChange(nextOption.value);
  }
}

function commitDragIndexById(instanceId: string, finalIndex: number): void {
  const entry = segmentedCallbacksRegistry.get(instanceId);
  if (!entry || entry.disabled) {
    return;
  }
  if (
    finalIndex < 0 ||
    finalIndex >= entry.options.length ||
    finalIndex === entry.selectedIndex
  ) {
    return;
  }
  const nextOption = entry.options[finalIndex];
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

  // Sync latest JS callbacks into per-instance registry inside `useEffect` so
  // worklets always read fresh `options`, `selectedIndex`, `onChange`, and `hapticsEnabled`.
  useEffect(() => {
    segmentedCallbacksRegistry.set(instanceId, {
      options,
      selectedIndex,
      onChange: onChange as (value: string | number) => void,
      disabled,
      hapticsEnabled: resolvedHapticsEnabled,
    });
  }, [
    instanceId,
    options,
    selectedIndex,
    onChange,
    disabled,
    resolvedHapticsEnabled,
  ]);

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
  const didCommitGestureSv = useSharedValue(false);
  const didLockJsSv = useSharedValue(false);
  const startOffsetXSv = useSharedValue(0);
  const currentXSv = useSharedValue(0);
  const previewIndexSv = useSharedValue(selectedIndex);
  const touchStartIndexSv = useSharedValue(-1);
  const touchStartYSv = useSharedValue(0);

  // Synced worklet geometry/state SharedValues so `panGesture` is 100% immutable
  // for the lifetime of the component and never cancels an in-flight first tap.
  const segmentWidthSv = useSharedValue(geometry.segmentWidth);
  const optionsCountSv = useSharedValue(options.length);
  const trackPaddingSv = useSharedValue(trackPadding);
  const selectedIndexSv = useSharedValue(selectedIndex);
  const disabledSv = useSharedValue(disabled);
  const offsetsSv = useSharedValue<number[]>([...geometry.offsets]);
  const reduceMotionSv = useSharedValue(Boolean(reduceMotion));

  useEffect(() => {
    segmentWidthSv.set(geometry.segmentWidth);
    optionsCountSv.set(options.length);
    trackPaddingSv.set(trackPadding);
    selectedIndexSv.set(selectedIndex);
    disabledSv.set(disabled);
    offsetsSv.set([...geometry.offsets]);
    reduceMotionSv.set(Boolean(reduceMotion));
  }, [
    geometry.segmentWidth,
    geometry.offsets,
    options.length,
    trackPadding,
    selectedIndex,
    disabled,
    reduceMotion,
    segmentWidthSv,
    optionsCountSv,
    trackPaddingSv,
    selectedIndexSv,
    disabledSv,
    offsetsSv,
    reduceMotionSv,
  ]);

  // Guaranteed lock & registry cleanup on unmount or when control becomes disabled.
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
      didCommitGestureSv.set(false);
      didLockJsSv.set(false);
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
    didCommitGestureSv,
    didLockJsSv,
    touchStartIndexSv,
    dragScaleProgress,
  ]);

  // Immutable UI-thread Pan gesture with manual activation on touchesDown:
  // - stateManager.activate() natively claims the touch on UIKit (blocking
  //   iOS swipe-back and parent ScrollView) without mutating Zustand on tap;
  // - lockSegmentedGesture() is only invoked once an actual horizontal drag
  //   starts (|translationX| > 4), so a clean first tap never toggles
  //   UIScrollView.scrollEnabled mid-touch;
  // - tap and drag commits happen directly in onTouchesUp (with onEnd as a
  //   guarded single-shot safety net).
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

    const commitTapIndex = (targetIndex: number) => {
      commitTapIndexById(instanceId, targetIndex);
    };

    const commitDragIndex = (finalIndex: number) => {
      commitDragIndexById(instanceId, finalIndex);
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

    const resolveOffsetForIndexWorklet = (
      index: number,
      segWidth: number,
    ): number => {
      'worklet';
      const offsets = offsetsSv.get();
      const stored = offsets[index];
      if (typeof stored === 'number') {
        return stored;
      }
      return index * segWidth;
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

    const commitTapWorklet = (targetIndex: number, segWidth: number) => {
      'worklet';
      didCommitGestureSv.set(true);
      const snapX = resolveOffsetForIndexWorklet(targetIndex, segWidth);
      if (reduceMotionSv.get()) {
        translateX.set(snapX);
      } else {
        translateX.set(
          withTiming(snapX, {
            duration: TAP_TIMING_MS,
            easing: SMOOTH_OUT_EASING,
          }),
        );
      }
      if (targetIndex !== selectedIndexSv.get()) {
        snapTargetIndexSv.set(targetIndex);
      }
      runOnJS(handlePreviewOnRN)(null);
      runOnJS(commitTapIndex)(targetIndex);
    };

    const commitDragWorklet = (segWidth: number, count: number) => {
      'worklet';
      didCommitGestureSv.set(true);
      const finalIndex = indexFromOffsetWorklet(
        currentXSv.get(),
        segWidth,
        count,
      );
      const snapX = resolveOffsetForIndexWorklet(finalIndex, segWidth);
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
      if (finalIndex !== selectedIndexSv.get()) {
        snapTargetIndexSv.set(finalIndex);
      }
      runOnJS(commitDragIndex)(finalIndex);
    };

    return Gesture.Pan()
      .manualActivation(true)
      .shouldCancelWhenOutside(false)
      .cancelsTouchesInView(true)
      .maxPointers(1)
      .onTouchesDown((evt, stateManager) => {
        'worklet';
        const segWidth = segmentWidthSv.get();
        const count = optionsCountSv.get();
        if (
          disabledSv.get() ||
          count <= 1 ||
          segWidth <= 0 ||
          isGestureActiveSv.get()
        ) {
          return;
        }

        const padding = trackPaddingSv.get();
        const currSelectedIndex = selectedIndexSv.get();
        const primaryTouch = evt.changedTouches[0] ?? evt.allTouches[0];
        const touchX =
          primaryTouch && typeof primaryTouch.x === 'number'
            ? primaryTouch.x
            : currSelectedIndex * segWidth + padding;
        const touchY =
          primaryTouch && typeof primaryTouch.y === 'number'
            ? primaryTouch.y
            : 0;

        const touchedIdx = Math.max(
          0,
          Math.min(count - 1, Math.floor((touchX - padding) / segWidth)),
        );
        const anchorOffsetX = resolveOffsetForIndexWorklet(
          touchedIdx,
          segWidth,
        );
        const selectedOffsetX = resolveOffsetForIndexWorklet(
          currSelectedIndex,
          segWidth,
        );

        touchStartIndexSv.set(touchedIdx);
        touchStartYSv.set(touchY);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        didCommitGestureSv.set(false);
        didLockJsSv.set(false);
        isGestureActiveSv.set(true);
        startOffsetXSv.set(anchorOffsetX);
        currentXSv.set(selectedOffsetX);
        previewIndexSv.set(currSelectedIndex);

        if (touchedIdx === currSelectedIndex) {
          expandPillScaleWorklet();
        }

        stateManager.activate();
      })
      .onUpdate((evt) => {
        'worklet';
        if (!isGestureActiveSv.get() || didCommitGestureSv.get()) {
          return;
        }

        const segWidth = segmentWidthSv.get();
        const count = optionsCountSv.get();
        if (disabledSv.get() || segWidth <= 0 || count <= 1) {
          return;
        }

        if (!hasDraggedSv.get()) {
          if (Math.abs(evt.translationX) <= DRAG_ACTIVATION_THRESHOLD_PX) {
            return;
          }
          hasDraggedSv.set(true);
          isDraggingSv.set(true);
          if (!didLockJsSv.get()) {
            didLockJsSv.set(true);
            runOnJS(handleLockOnRN)();
          }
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
        if (evt.numberOfTouches !== 0 || !isGestureActiveSv.get()) {
          return;
        }

        if (!didCommitGestureSv.get()) {
          const segWidth = segmentWidthSv.get();
          const count = optionsCountSv.get();

          if (!hasDraggedSv.get()) {
            const upTouch = evt.changedTouches[0];
            const upY =
              upTouch && typeof upTouch.y === 'number'
                ? upTouch.y
                : touchStartYSv.get();
            const targetIdx = touchStartIndexSv.get();

            if (
              Math.abs(upY - touchStartYSv.get()) <
                TAP_VERTICAL_CANCEL_THRESHOLD_PX &&
              targetIdx >= 0 &&
              targetIdx < count
            ) {
              commitTapWorklet(targetIdx, segWidth);
            } else {
              runOnJS(handlePreviewOnRN)(null);
            }
          } else {
            commitDragWorklet(segWidth, count);
          }
        }

        stateManager.end();
      })
      .onTouchesCancelled((_evt, stateManager) => {
        'worklet';
        if (isGestureActiveSv.get()) {
          stateManager.fail();
        }
      })
      .onEnd((evt, success) => {
        'worklet';
        if (!isGestureActiveSv.get() || didCommitGestureSv.get()) {
          return;
        }

        const segWidth = segmentWidthSv.get();
        const count = optionsCountSv.get();
        if (segWidth <= 0 || count <= 1) {
          return;
        }

        if (hasDraggedSv.get()) {
          commitDragWorklet(segWidth, count);
          return;
        }

        const verticalDrift = Math.abs(
          typeof evt.translationY === 'number' ? evt.translationY : 0,
        );
        const targetIdx = touchStartIndexSv.get();
        if (
          success &&
          verticalDrift < TAP_VERTICAL_CANCEL_THRESHOLD_PX &&
          targetIdx >= 0 &&
          targetIdx < count
        ) {
          commitTapWorklet(targetIdx, segWidth);
        } else {
          runOnJS(handlePreviewOnRN)(null);
        }
      })
      .onFinalize(() => {
        'worklet';
        const wasActive = isGestureActiveSv.get();
        const wasDragging = hasDraggedSv.get();
        const wasCommitted = didCommitGestureSv.get();
        const hadJsLock = didLockJsSv.get();

        if (wasActive && wasDragging && !wasCommitted) {
          const fallbackX = resolveOffsetForIndexWorklet(
            selectedIndexSv.get(),
            segmentWidthSv.get(),
          );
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

        collapsePillScaleWorklet();
        isGestureActiveSv.set(false);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        didCommitGestureSv.set(false);
        didLockJsSv.set(false);
        touchStartIndexSv.set(-1);

        runOnJS(handlePreviewOnRN)(null);
        if (hadJsLock) {
          runOnJS(handleUnlockOnRN)();
        }
      });
  }, [
    instanceId,
    translateX,
    dragScaleProgress,
    isGestureActiveSv,
    hasDraggedSv,
    isDraggingSv,
    didCommitGestureSv,
    didLockJsSv,
    startOffsetXSv,
    currentXSv,
    previewIndexSv,
    touchStartIndexSv,
    touchStartYSv,
    snapTargetIndexSv,
    segmentWidthSv,
    optionsCountSv,
    trackPaddingSv,
    selectedIndexSv,
    disabledSv,
    offsetsSv,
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

    // If a tap/drag release just started animating to this exact index, don't override it.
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
    if (nextWidth <= 0) {
      return;
    }

    // Synchronously update worklet geometry on the very first layout pass so
    // an immediate first tap already has exact segment widths and offsets.
    const nextGeometry = computeSegmentGeometry(
      nextWidth,
      options.length,
      trackPadding,
    );
    segmentWidthSv.set(nextGeometry.segmentWidth);
    offsetsSv.set([...nextGeometry.offsets]);

    if (!hasMeasuredSv.get() && nextGeometry.segmentWidth > 0) {
      hasMeasuredSv.set(true);
      prevTrackWidthSv.set(nextWidth);
      prevCountSv.set(options.length);
      if (!isDraggingSv.get()) {
        translateX.set(nextGeometry.offsets[selectedIndex] ?? 0);
      }
    }

    if (Math.abs(nextWidth - trackWidth) > 0.25) {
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
