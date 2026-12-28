import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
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
  resolveSegmentIndexFromTouchX,
} from '@/domain/segmentedControl';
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
const TAP_VERTICAL_CANCEL_THRESHOLD_PX = 24;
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

  const hasDraggedSv = useSharedValue(false);
  const isDraggingSv = useSharedValue(false);
  const touchedIndexSv = useSharedValue(-1);
  const startOffsetXSv = useSharedValue(0);
  const currentXSv = useSharedValue(0);
  const previewIndexSv = useSharedValue(selectedIndex);

  useEffect(() => {
    if (disabled) {
      hasDraggedSv.set(false);
      isDraggingSv.set(false);
      touchedIndexSv.set(-1);
      dragScaleProgress.set(0);
    }
  }, [disabled, hasDraggedSv, isDraggingSv, touchedIndexSv, dragScaleProgress]);

  const handleFallbackTapOption = (targetIndex: number) => {
    if (
      disabled ||
      targetIndex < 0 ||
      targetIndex >= options.length ||
      targetIndex === selectedIndex
    ) {
      return;
    }
    const nextOption = options[targetIndex];
    if (nextOption === undefined) {
      return;
    }
    triggerSelectionHaptic(resolvedHapticsEnabled);
    onChange(nextOption.value);
  };

  // Standard React Native PanResponder: instant 1st-tap response and smooth
  // linear scrubbing without capture hooks or global scroll/swipe-back locks.
  const panResponder = useMemo(() => {
    const geo = computeSegmentGeometry(trackWidth, options.length, trackPadding);
    const canInteract = !disabled && options.length > 1 && geo.segmentWidth > 0;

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

    const commitTapSelection = (targetIndex: number) => {
      if (
        disabled ||
        targetIndex < 0 ||
        targetIndex >= options.length ||
        targetIndex === selectedIndex
      ) {
        return;
      }
      const nextOption = options[targetIndex];
      if (nextOption === undefined) {
        return;
      }

      const snapX = geo.offsets[targetIndex] ?? 0;
      triggerSelectionHaptic(resolvedHapticsEnabled);
      if (reduceMotion) {
        translateX.set(snapX);
      } else {
        translateX.set(
          withTiming(snapX, {
            duration: TAP_TIMING_MS,
            easing: SMOOTH_OUT_EASING,
          }),
        );
      }
      snapTargetIndexSv.set(targetIndex);
      onChange(nextOption.value);
    };

    const snapBackToSelected = () => {
      const fallbackX = geo.offsets[selectedIndex] ?? 0;
      if (reduceMotion) {
        translateX.set(fallbackX);
      } else {
        translateX.set(
          withTiming(fallbackX, {
            duration: RELEASE_SNAP_TIMING_MS,
            easing: SMOOTH_OUT_EASING,
          }),
        );
      }
    };

    const resetGestureState = () => {
      hasDraggedSv.set(false);
      isDraggingSv.set(false);
      touchedIndexSv.set(-1);
      collapsePillScale();
      setDragPreviewIndex(null);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => canInteract,
      onMoveShouldSetPanResponder: (
        _evt: GestureResponderEvent,
        gs: PanResponderGestureState,
      ) =>
        canInteract &&
        Math.abs(gs.dx) > DRAG_ACTIVATION_THRESHOLD_PX &&
        Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderGrant: (evt: GestureResponderEvent) => {
        if (!canInteract) {
          return;
        }
        const touchedIndex = resolveSegmentIndexFromTouchX(
          evt.nativeEvent.locationX,
          trackPadding,
          geo.segmentWidth,
          options.length,
        );
        const anchorOffsetX = geo.offsets[touchedIndex] ?? 0;
        const selectedOffsetX = geo.offsets[selectedIndex] ?? 0;

        touchedIndexSv.set(touchedIndex);
        hasDraggedSv.set(false);
        isDraggingSv.set(false);
        startOffsetXSv.set(anchorOffsetX);
        currentXSv.set(selectedOffsetX);
        previewIndexSv.set(selectedIndex);

        if (touchedIndex === selectedIndex) {
          expandPillScale();
        }
      },
      onPanResponderMove: (
        _evt: GestureResponderEvent,
        gestureState: PanResponderGestureState,
      ) => {
        if (!canInteract) {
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
      onPanResponderRelease: (
        _evt: GestureResponderEvent,
        gestureState: PanResponderGestureState,
      ) => {
        if (!hasDraggedSv.get()) {
          const targetIndex = touchedIndexSv.get();
          resetGestureState();
          if (
            Math.abs(gestureState.dy) < TAP_VERTICAL_CANCEL_THRESHOLD_PX &&
            targetIndex >= 0 &&
            targetIndex < options.length
          ) {
            commitTapSelection(targetIndex);
          }
          return;
        }

        const finalIndex = resolveSegmentIndexFromOffset(
          currentXSv.get(),
          geo.segmentWidth,
          options.length,
        );
        const snapX = geo.offsets[finalIndex] ?? 0;

        previewIndexSv.set(finalIndex);
        resetGestureState();

        if (reduceMotion) {
          translateX.set(snapX);
        } else {
          translateX.set(
            withTiming(snapX, {
              duration: RELEASE_SNAP_TIMING_MS,
              easing: SMOOTH_OUT_EASING,
            }),
          );
        }

        if (finalIndex !== selectedIndex && options[finalIndex] !== undefined) {
          snapTargetIndexSv.set(finalIndex);
          onChange(options[finalIndex].value);
        }
      },
      onPanResponderTerminate: () => {
        const wasDragging = hasDraggedSv.get();
        resetGestureState();
        if (wasDragging) {
          snapBackToSelected();
        }
      },
      onPanResponderTerminationRequest: () => !hasDraggedSv.get(),
    });
  }, [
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
    hasDraggedSv,
    isDraggingSv,
    touchedIndexSv,
    startOffsetXSv,
    currentXSv,
    previewIndexSv,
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

    const nextGeometry = computeSegmentGeometry(
      nextWidth,
      options.length,
      trackPadding,
    );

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

  const highlightedIndex =
    !disabled && dragPreviewIndex !== null ? dragPreviewIndex : selectedIndex;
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
        {...panResponder.panHandlers}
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

        {/* Option Labels Layer: Pressable fallback before first onLayout, then pointerEvents="none" so evt.nativeEvent.locationX is exact relative to innerTrack */}
        {options.map((option, index) => {
          const isHighlighted = index === highlightedIndex;
          const isSelected = index === selectedIndex;
          const showPreLayoutFill = !isMeasured && isSelected;
          const hasBadge = option.badge !== undefined;
          const badgeKind = option.badgeStyle ?? 'pill';

          return (
            <Pressable
              key={String(option.value)}
              disabled={disabled || isMeasured}
              pointerEvents={isMeasured ? 'none' : 'auto'}
              onPress={
                isMeasured ? undefined : () => handleFallbackTapOption(index)
              }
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
            </Pressable>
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
