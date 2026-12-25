import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  clampScrollOffsetForViewport,
  resolveDragTargetIndex,
} from '@/domain/sessionReorder';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { Exercise } from '@/types/domain';

export const REORDER_ROW_HEIGHT = 56;
export const REORDER_ROW_GAP = 8;
export const REORDER_SLOT_HEIGHT = REORDER_ROW_HEIGHT + REORDER_ROW_GAP;

const LONG_PRESS_ACTIVATE_MS = 180;
const SIBLING_SHIFT_DURATION_MS = 140;
const DROP_SNAP_DURATION_MS = 150;
const LIFT_SCALE_DURATION_MS = 140;

export interface ReorderableExerciseItem {
  readonly id: string;
  readonly exercise: Exercise;
  readonly supersetGroupId?: string | null;
}

export interface ReorderExercisesListProps {
  readonly items: readonly ReorderableExerciseItem[];
  readonly bottomPadding: number;
  readonly onOrderChange: (orderedIds: readonly string[]) => void;
}

function buildInitialPositions(
  items: readonly ReorderableExerciseItem[],
): Record<string, number> {
  const map: Record<string, number> = {};
  for (let i = 0; i < items.length; i += 1) {
    map[items[i].id] = i;
  }
  return map;
}

function positionsToOrderedIds(
  positions: Record<string, number>,
  fallbackIds: readonly string[],
): string[] {
  const entries = Object.entries(positions);
  if (entries.length === 0) {
    return [...fallbackIds];
  }
  entries.sort((a, b) => a[1] - b[1]);
  return entries.map(([id]) => id);
}

function areIdOrdersEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function triggerGripHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

function triggerSwapHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

interface ReorderRowProps {
  readonly item: ReorderableExerciseItem;
  readonly initialSlot: number;
  readonly itemCount: number;
  readonly positions: SharedValue<Record<string, number>>;
  readonly activeId: SharedValue<string | null>;
  readonly reducedMotion: boolean;
  readonly onDragStart: () => void;
  readonly onSwap: () => void;
  readonly onDragEnd: (finalPositions: Record<string, number>) => void;
}

function ReorderExerciseRow({
  item,
  initialSlot,
  itemCount,
  positions,
  activeId,
  reducedMotion,
  onDragStart,
  onSwap,
  onDragEnd,
}: ReorderRowProps) {
  const { theme } = useAppTheme();
  const id = item.id;

  const translateY = useSharedValue(initialSlot * REORDER_SLOT_HEIGHT);
  const startSlot = useSharedValue(initialSlot);
  const startTop = useSharedValue(initialSlot * REORDER_SLOT_HEIGHT);

  useAnimatedReaction(
    () => positions.get()[id],
    (nextSlot, prevSlot) => {
      if (
        nextSlot !== undefined &&
        nextSlot !== prevSlot &&
        activeId.get() !== id
      ) {
        const targetY = nextSlot * REORDER_SLOT_HEIGHT;
        translateY.set(
          reducedMotion
            ? targetY
            : withTiming(targetY, {
                duration: SIBLING_SHIFT_DURATION_MS,
                easing: Easing.out(Easing.cubic),
              }),
        );
      }
    },
    [id, reducedMotion],
  );

  const handleDragStartWorklet = () => {
    'worklet';
    activeId.set(id);
    const currentSlot = positions.get()[id] ?? initialSlot;
    const currentTop = currentSlot * REORDER_SLOT_HEIGHT;
    startSlot.set(currentSlot);
    startTop.set(currentTop);
    translateY.set(currentTop);
    runOnJS(onDragStart)();
  };

  const handleDragUpdateWorklet = (translationY: number) => {
    'worklet';
    if (activeId.get() !== id) {
      return;
    }

    const maxTop = Math.max(0, (itemCount - 1) * REORDER_SLOT_HEIGHT);
    const clampedTop = Math.max(
      0,
      Math.min(maxTop, startTop.get() + translationY),
    );
    translateY.set(clampedTop);

    const currentPositions = positions.get();
    const currentSlot = currentPositions[id] ?? startSlot.get();
    const targetSlot = resolveDragTargetIndex({
      fromIndex: startSlot.get(),
      translationY,
      itemCount,
      slotHeight: REORDER_SLOT_HEIGHT,
    });

    if (targetSlot !== currentSlot) {
      const nextPositions: Record<string, number> = { ...currentPositions };
      const keys = Object.keys(nextPositions);
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        const pos = nextPositions[key];
        if (key === id) {
          nextPositions[key] = targetSlot;
        } else if (
          currentSlot < targetSlot &&
          pos > currentSlot &&
          pos <= targetSlot
        ) {
          nextPositions[key] = pos - 1;
        } else if (
          currentSlot > targetSlot &&
          pos >= targetSlot &&
          pos < currentSlot
        ) {
          nextPositions[key] = pos + 1;
        }
      }
      positions.set(nextPositions);
      runOnJS(onSwap)();
    }
  };

  const handleDragFinalizeWorklet = () => {
    'worklet';
    if (activeId.get() === id) {
      const finalPositions = positions.get();
      const finalSlot = finalPositions[id] ?? startSlot.get();
      const finalY = finalSlot * REORDER_SLOT_HEIGHT;
      activeId.set(null);
      translateY.set(
        reducedMotion
          ? finalY
          : withTiming(finalY, {
              duration: DROP_SNAP_DURATION_MS,
              easing: Easing.out(Easing.cubic),
            }),
      );
      runOnJS(onDragEnd)(finalPositions);
    }
  };

  // Long-press drag (~180ms) anywhere on the compact title row
  const bodyPanGesture = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_ACTIVATE_MS)
    .shouldCancelWhenOutside(false)
    .onStart(() => {
      handleDragStartWorklet();
    })
    .onUpdate((event) => {
      handleDragUpdateWorklet(event.translationY);
    })
    .onFinalize(() => {
      handleDragFinalizeWorklet();
    });

  // Immediate drag when grabbing the right grip icon (>= 48x56 pt)
  const handlePanGesture = Gesture.Pan()
    .minDistance(2)
    .shouldCancelWhenOutside(false)
    .onStart(() => {
      handleDragStartWorklet();
    })
    .onUpdate((event) => {
      handleDragUpdateWorklet(event.translationY);
    })
    .onFinalize(() => {
      handleDragFinalizeWorklet();
    });

  const activeBorderColor = theme.brand.primary;
  const idleBorderColor = theme.surface.border;
  const idleBorderWidth = theme.surface.borderWidth;
  const activeShadowOpacity = theme.isDark ? 0.46 : 0.2;

  const animatedStyle = useAnimatedStyle(() => {
    const isActive = activeId.get() === id;
    const targetScale = isActive ? 1.02 : 1;
    const scale = reducedMotion
      ? targetScale
      : withTiming(targetScale, {
          duration: LIFT_SCALE_DURATION_MS,
          easing: Easing.out(Easing.cubic),
        });

    return {
      transform: [{ translateY: translateY.get() }, { scale }],
      zIndex: isActive ? 100 : 1,
      elevation: isActive ? 10 : 0,
      borderColor: isActive ? activeBorderColor : idleBorderColor,
      borderWidth: isActive ? 1.5 : idleBorderWidth,
      shadowOpacity: isActive ? activeShadowOpacity : 0,
    };
  }, [
    id,
    reducedMotion,
    activeBorderColor,
    idleBorderColor,
    idleBorderWidth,
    activeShadowOpacity,
  ]);

  return (
    <Animated.View
      style={[
        styles.rowCard,
        {
          backgroundColor: theme.surface.card,
          shadowColor: '#000000',
        },
        animatedStyle,
      ]}
    >
      <GestureDetector gesture={bodyPanGesture}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Tieni premuto per spostare ${item.exercise.name}`}
          style={styles.rowTitleZone}
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              typography.body,
              styles.exerciseTitle,
              { color: theme.text.primary },
            ]}
          >
            {item.exercise.name}
          </Text>
        </View>
      </GestureDetector>

      <GestureDetector gesture={handlePanGesture}>
        <View
          collapsable={false}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Trascina per spostare ${item.exercise.name}`}
          style={styles.dragHandleZone}
        >
          <AppSymbol
            name="line.3.horizontal"
            size={17}
            color={theme.text.muted}
            weight="semibold"
          />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

export function ReorderExercisesList({
  items,
  bottomPadding,
  onOrderChange,
}: ReorderExercisesListProps) {
  const reducedMotion = useReducedMotion();

  const [isDragging, setIsDragging] = useState(false);

  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetYRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const lastCommittedIdsRef = useRef<readonly string[]>(
    items.map((item) => item.id),
  );

  const positions = useSharedValue<Record<string, number>>(
    buildInitialPositions(items),
  );
  const activeId = useSharedValue<string | null>(null);

  // Sorted ID membership key so store updates after a drop never reset active slot positions
  const itemsMembershipKey = [...items.map((item) => item.id)]
    .sort()
    .join('|');

  useEffect(() => {
    const nextIds = items.map((item) => item.id);
    positions.set(buildInitialPositions(items));
    lastCommittedIdsRef.current = nextIds;
  }, [itemsMembershipKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const clampScrollIfNeeded = () => {
    const clamped = clampScrollOffsetForViewport(
      scrollOffsetYRef.current,
      contentHeightRef.current,
      viewportHeightRef.current,
    );
    if (clamped < scrollOffsetYRef.current - 1) {
      scrollOffsetYRef.current = clamped;
      scrollViewRef.current?.scrollTo({
        y: clamped,
        animated: !reducedMotion,
      });
    }
  };

  const fallbackIds = items.map((item) => item.id);

  const handleDragStart = () => {
    triggerGripHaptic();
    setIsDragging(true);
  };

  const handleSwap = () => {
    triggerSwapHaptic();
  };

  const handleDragEnd = (finalPositions: Record<string, number>) => {
    setIsDragging(false);
    const orderedIds = positionsToOrderedIds(finalPositions, fallbackIds);
    if (!areIdOrdersEqual(lastCommittedIdsRef.current, orderedIds)) {
      lastCommittedIdsRef.current = orderedIds;
      onOrderChange(orderedIds);
    }
  };

  const totalHeight =
    items.length > 0
      ? items.length * REORDER_SLOT_HEIGHT - REORDER_ROW_GAP
      : 0;

  return (
    <View style={styles.root}>
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        scrollEnabled={!isDragging}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        automaticallyAdjustKeyboardInsets={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
        }}
        onLayout={(event) => {
          viewportHeightRef.current = event.nativeEvent.layout.height;
          clampScrollIfNeeded();
        }}
        onContentSizeChange={(_w, h) => {
          contentHeightRef.current = h;
          clampScrollIfNeeded();
        }}
      >
        <View style={[styles.listContainer, { height: totalHeight }]}>
          {items.map((item, idx) => (
            <ReorderExerciseRow
              key={item.id}
              item={item}
              initialSlot={idx}
              itemCount={items.length}
              positions={positions}
              activeId={activeId}
              reducedMotion={reducedMotion}
              onDragStart={handleDragStart}
              onSwap={handleSwap}
              onDragEnd={handleDragEnd}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingTop: spacing.md,
  },
  listContainer: {
    position: 'relative',
    width: '100%',
  },
  rowCard: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: REORDER_ROW_HEIGHT,
    borderRadius: radii.card - 6,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
  },
  rowTitleZone: {
    flex: 1,
    height: REORDER_ROW_HEIGHT,
    justifyContent: 'center',
    paddingLeft: spacing.md + 2,
    paddingRight: spacing.xs,
  },
  exerciseTitle: {
    fontWeight: '600',
  },
  dragHandleZone: {
    width: touchTargets.sessionControl,
    height: REORDER_ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
