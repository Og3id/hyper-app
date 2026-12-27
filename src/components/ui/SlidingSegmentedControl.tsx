import * as Haptics from 'expo-haptics';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { MonoText } from '@/components/ui/MonoText';
import {
  clampThumbTranslateX,
  computeSegmentGeometry,
  resolveSegmentIndexFromOffset,
} from '@/domain/segmentedControl';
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

  // Guaranteed lock release on unmount or when control becomes disabled.
  useEffect(() => {
    return () => {
      unlockSegmentedGesture(instanceId);
    };
  }, [instanceId]);

  useEffect(() => {
    if (disabled) {
      unlockSegmentedGesture(instanceId);
    }
  }, [disabled, instanceId]);

  // PanResponder captures immediately on touch-down so neither parent ScrollViews,
  // sheet swipe-to-dismiss handlers, nor iOS edge swipe-back can steal the gesture.
  const panResponder = useMemo(() => {
    const geo = computeSegmentGeometry(trackWidth, options.length, trackPadding);
    const canInteract =
      !disabled && options.length > 1 && geo.segmentWidth > 0;

    const collapsePillScale = () => {
      if (reduceMotion) {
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

    const expandPillScale = () => {
      if (reduceMotion) {
        return;
      }
      dragScaleProgress.set(
        withTiming(1, {
          duration: DRAG_SCALE_TIMING_MS,
          easing: SMOOTH_OUT_EASING,
        }),
      );
    };

    const finishGesture = (
      isRelease: boolean,
      gestureState?: PanResponderGestureState,
    ) => {
      unlockSegmentedGesture(instanceId);

      const wasDragging = hasDraggedSv.get();
      const tappedIndex = touchStartIndexSv.get();

      isGestureActiveSv.set(false);
      hasDraggedSv.set(false);
      isDraggingSv.set(false);
      touchStartIndexSv.set(-1);

      if (wasDragging) {
        const finalIndex = resolveSegmentIndexFromOffset(
          currentXSv.get(),
          geo.segmentWidth,
          options.length,
        );
        const snapX = geo.offsets[finalIndex] ?? 0;

        previewIndexSv.set(finalIndex);

        if (reduceMotion) {
          translateX.set(snapX);
          dragScaleProgress.set(0);
        } else {
          translateX.set(
            withTiming(snapX, {
              duration: RELEASE_SNAP_TIMING_MS,
              easing: SMOOTH_OUT_EASING,
            }),
          );
          collapsePillScale();
        }

        setDragPreviewIndex(null);

        if (finalIndex !== selectedIndex && options[finalIndex] !== undefined) {
          snapTargetIndexSv.set(finalIndex);
          onChange(options[finalIndex].value);
        }
        return;
      }

      collapsePillScale();
      setDragPreviewIndex(null);

      const verticalDrift = Math.abs(gestureState?.dy ?? 0);
      if (
        isRelease &&
        !disabled &&
        verticalDrift < TAP_VERTICAL_CANCEL_THRESHOLD_PX &&
        tappedIndex >= 0 &&
        tappedIndex !== selectedIndex &&
        options[tappedIndex] !== undefined
      ) {
        triggerSelectionHaptic(resolvedHapticsEnabled);
        onChange(options[tappedIndex].value);
      }
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => canInteract,
      onStartShouldSetPanResponderCapture: () => canInteract,
      onMoveShouldSetPanResponder: () => canInteract,
      onMoveShouldSetPanResponderCapture: () => canInteract,
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        lockSegmentedGesture(instanceId);

        const rawLocationX = evt.nativeEvent.locationX;
        const touchedIndex =
          Number.isFinite(rawLocationX) && geo.segmentWidth > 0
            ? Math.max(
                0,
                Math.min(
                  options.length - 1,
                  Math.floor((rawLocationX - trackPadding) / geo.segmentWidth),
                ),
              )
            : selectedIndex;

        const anchorOffsetX = geo.offsets[touchedIndex] ?? 0;
        const selectedOffsetX = geo.offsets[selectedIndex] ?? 0;

        isGestureActiveSv.set(true);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        touchStartIndexSv.set(touchedIndex);
        startOffsetXSv.set(anchorOffsetX);
        currentXSv.set(selectedOffsetX);
        previewIndexSv.set(selectedIndex);

        if (touchedIndex === selectedIndex) {
          expandPillScale();
        }
      },
      onPanResponderMove: (_evt, gestureState) => {
        if (!isGestureActiveSv.get()) {
          return;
        }

        if (!hasDraggedSv.get()) {
          if (Math.abs(gestureState.dx) <= DRAG_ACTIVATION_THRESHOLD_PX) {
            return;
          }
          hasDraggedSv.set(true);
          isDraggingSv.set(true);
          expandPillScale();
        }

        const clampedX = clampThumbTranslateX(
          startOffsetXSv.get() + gestureState.dx,
          geo.segmentWidth,
          options.length,
        );
        currentXSv.set(clampedX);
        translateX.set(clampedX);

        const nextIndex = resolveSegmentIndexFromOffset(
          clampedX,
          geo.segmentWidth,
          options.length,
        );
        if (nextIndex !== previewIndexSv.get()) {
          previewIndexSv.set(nextIndex);
          triggerSelectionHaptic(resolvedHapticsEnabled);
          setDragPreviewIndex(nextIndex);
        }
      },
      onPanResponderRelease: (_evt, gestureState) =>
        finishGesture(true, gestureState),
      onPanResponderTerminate: (_evt, gestureState) =>
        finishGesture(false, gestureState),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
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
    const progress = dragScaleProgress.value;
    const scaleX = 1 + (DRAG_PILL_SCALE_X - 1) * progress;
    const scaleY = 1 + (DRAG_PILL_SCALE_Y - 1) * progress;
    return {
      transform: [{ translateX: translateX.value }, { scaleX }, { scaleY }],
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
      <View
        onLayout={handleTrackLayout}
        onTouchStart={handleTouchStartSafety}
        onTouchEnd={handleTouchEndSafety}
        onTouchCancel={handleTouchEndSafety}
        style={[styles.innerTrack, { padding: trackPadding }]}
        {...panResponder.panHandlers}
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
