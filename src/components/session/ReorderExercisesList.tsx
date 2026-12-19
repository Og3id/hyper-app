import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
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
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { normalizeReorderedExercises } from '@/domain/sessionReorder';
import { computeSupersetBadgeMap } from '@/domain/sessionTools';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { SessionExerciseItem } from '@/types/domain';

export const REORDER_ROW_HEIGHT = 64;
const REORDER_ROW_GAP = 10;
const REORDER_SLOT_HEIGHT = REORDER_ROW_HEIGHT + REORDER_ROW_GAP;

export interface ReorderExercisesListProps {
  readonly items: readonly SessionExerciseItem[];
  readonly bottomPadding: number;
  readonly onOrderChange: (orderedIds: readonly string[]) => void;
}

function buildInitialPositions(
  items: readonly SessionExerciseItem[],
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
  readonly item: SessionExerciseItem;
  readonly initialIndex: number;
  readonly itemCount: number;
  readonly supersetLabel: string | null;
  readonly positions: SharedValue<Record<string, number>>;
  readonly activeId: SharedValue<string | null>;
  readonly jigglePhase: SharedValue<number>;
  readonly reducedMotion: boolean;
  readonly onDragStart: () => void;
  readonly onPositionsChanged: (nextPositions: Record<string, number>) => void;
  readonly onDragEnd: (finalPositions: Record<string, number>) => void;
}

function ReorderExerciseRow({
  item,
  initialIndex,
  itemCount,
  supersetLabel,
  positions,
  activeId,
  jigglePhase,
  reducedMotion,
  onDragStart,
  onPositionsChanged,
  onDragEnd,
}: ReorderRowProps) {
  const { theme } = useAppTheme();
  const id = item.id;

  const translateY = useSharedValue(initialIndex * REORDER_SLOT_HEIGHT);
  const startTop = useSharedValue(initialIndex * REORDER_SLOT_HEIGHT);

  useEffect(() => {
    const slot = positions.value[id] ?? initialIndex;
    translateY.value = slot * REORDER_SLOT_HEIGHT;
  }, [id, initialIndex, positions, translateY]);

  useAnimatedReaction(
    () => positions.value[id],
    (nextSlot, prevSlot) => {
      if (
        nextSlot !== undefined &&
        nextSlot !== prevSlot &&
        activeId.value !== id
      ) {
        translateY.value = withTiming(nextSlot * REORDER_SLOT_HEIGHT, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
      }
    },
    [id],
  );

  const handleDragStartWorklet = () => {
    'worklet';
    activeId.value = id;
    const currentSlot = positions.value[id] ?? initialIndex;
    const currentTop = currentSlot * REORDER_SLOT_HEIGHT;
    startTop.value = currentTop;
    translateY.value = currentTop;
    runOnJS(onDragStart)();
  };

  const handleDragUpdateWorklet = (translationY: number) => {
    'worklet';
    if (activeId.value !== id) {
      return;
    }

    const maxTop = Math.max(0, (itemCount - 1) * REORDER_SLOT_HEIGHT);
    const clampedTop = Math.max(
      0,
      Math.min(maxTop, startTop.value + translationY),
    );
    translateY.value = clampedTop;

    const currentSlot = positions.value[id] ?? initialIndex;
    const targetSlot = Math.max(
      0,
      Math.min(itemCount - 1, Math.round(clampedTop / REORDER_SLOT_HEIGHT)),
    );

    if (targetSlot !== currentSlot) {
      const nextPositions: Record<string, number> = { ...positions.value };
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
      positions.value = nextPositions;
      runOnJS(onPositionsChanged)(nextPositions);
    }
  };

  const handleDragFinalizeWorklet = () => {
    'worklet';
    if (activeId.value === id) {
      const finalSlot = positions.value[id] ?? initialIndex;
      activeId.value = null;
      translateY.value = withTiming(finalSlot * REORDER_SLOT_HEIGHT, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      });
      runOnJS(onDragEnd)(positions.value);
    }
  };

  // Instant drag when grabbing the left handle (>= 48x64 pt)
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

  // Short-press drag on the rest of the row (quick vertical swipe still scrolls long lists)
  const bodyPanGesture = Gesture.Pan()
    .activateAfterLongPress(130)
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

  const jiggleDirection = initialIndex % 2 === 0 ? 1 : -1;
  const jiggleAmplitude = initialIndex % 3 === 0 ? 0.72 : 0.56;
  const activeBorderColor = theme.accent.positive;
  const idleBorderColor = theme.surface.border;

  const animatedStyle = useAnimatedStyle(() => {
    const isActive = activeId.value === id;
    const scale = withTiming(isActive ? 1.025 : 1, { duration: 140 });
    const rotateDeg =
      isActive || reducedMotion
        ? 0
        : jigglePhase.value * jiggleDirection * jiggleAmplitude;

    return {
      transform: [
        { translateY: translateY.value },
        { scale },
        { rotate: `${rotateDeg}deg` },
      ],
      zIndex: isActive ? 100 : 1,
      elevation: isActive ? 12 : 0,
      borderColor: isActive ? activeBorderColor : idleBorderColor,
      borderWidth: isActive ? 1.25 : 0.75,
      shadowOpacity: isActive ? 0.42 : 0,
    };
  }, [
    id,
    reducedMotion,
    jiggleDirection,
    jiggleAmplitude,
    activeBorderColor,
    idleBorderColor,
  ]);

  return (
    <Animated.View
      style={[
        styles.rowCard,
        {
          backgroundColor: theme.isDark ? '#121214' : theme.surface.card,
          shadowColor: '#000000',
        },
        animatedStyle,
      ]}
    >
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
            size={18}
            color={theme.text.secondary}
            weight="semibold"
          />
        </View>
      </GestureDetector>

      <GestureDetector gesture={bodyPanGesture}>
        <View collapsable={false} style={styles.rowBody}>
          <ExerciseThumbnail exercise={item.exercise} size={38} />
          <Text
            numberOfLines={1}
            style={[
              typography.body,
              styles.exerciseTitle,
              { color: theme.text.primary },
            ]}
          >
            {item.exercise.name}
          </Text>

          {supersetLabel ? (
            <View
              style={[
                styles.supersetBadge,
                {
                  backgroundColor: theme.accent.restSoft,
                  borderColor: theme.accent.rest,
                },
              ]}
            >
              <MonoText variant="micro" color={theme.accent.rest}>
                {supersetLabel}
              </MonoText>
            </View>
          ) : null}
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
  const { theme } = useAppTheme();
  const reducedMotion = useReducedMotion();

  const [isDragging, setIsDragging] = useState(false);
  const [liveOrderedIds, setLiveOrderedIds] = useState<readonly string[]>(() =>
    items.map((item) => item.id),
  );

  const positions = useSharedValue<Record<string, number>>(
    buildInitialPositions(items),
  );
  const activeId = useSharedValue<string | null>(null);
  const jigglePhase = useSharedValue(0);

  const itemsKey = items.map((item) => item.id).join('|');

  useEffect(() => {
    const nextPositions = buildInitialPositions(items);
    positions.value = nextPositions;
    setLiveOrderedIds(items.map((item) => item.id));
  }, [itemsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(jigglePhase);
      jigglePhase.value = 0;
      return;
    }

    jigglePhase.value = -1;
    jigglePhase.value = withRepeat(
      withTiming(1, {
        duration: 145,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );

    return () => {
      cancelAnimation(jigglePhase);
    };
  }, [reducedMotion, jigglePhase]);

  const fallbackIds = items.map((item) => item.id);

  const handleDragStart = () => {
    triggerGripHaptic();
    setIsDragging(true);
  };

  const handlePositionsChanged = (nextPositions: Record<string, number>) => {
    triggerSwapHaptic();
    const orderedIds = positionsToOrderedIds(nextPositions, fallbackIds);
    setLiveOrderedIds(orderedIds);
    onOrderChange(orderedIds);
  };

  const handleDragEnd = (finalPositions: Record<string, number>) => {
    setIsDragging(false);
    const orderedIds = positionsToOrderedIds(finalPositions, fallbackIds);
    setLiveOrderedIds(orderedIds);
    onOrderChange(orderedIds);
  };

  // Compute live superset preview badges using pure adjacency normalization
  const normalizedPreview = normalizeReorderedExercises(
    items.map((item) => ({
      id: item.id,
      supersetGroupId: item.supersetGroupId,
    })),
    liveOrderedIds,
  );
  const supersetBadges = computeSupersetBadgeMap(normalizedPreview.entries);

  const totalHeight =
    items.length > 0
      ? items.length * REORDER_SLOT_HEIGHT - REORDER_ROW_GAP
      : 0;

  return (
    <View style={styles.root}>
      {/* Synchronous fixed instruction header mounted on frame 1 (zero layout shift) */}
      <View
        collapsable={false}
        style={[
          styles.instructionsHeader,
          {
            borderBottomColor: theme.surface.border,
            borderBottomWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <Text style={[typography.caption, { color: theme.text.secondary }]}>
          Trascina dalla maniglia a sinistra o tieni premuta una riga per
          riordinare. Separando due esercizi in superserie il collegamento verrà
          scollegato.
        </Text>
      </View>

      <ScrollView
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
      >
        <View style={[styles.listContainer, { height: totalHeight }]}>
          {items.map((item, idx) => (
            <ReorderExerciseRow
              key={item.id}
              item={item}
              initialIndex={idx}
              itemCount={items.length}
              supersetLabel={supersetBadges[item.id]?.label ?? null}
              positions={positions}
              activeId={activeId}
              jigglePhase={jigglePhase}
              reducedMotion={reducedMotion}
              onDragStart={handleDragStart}
              onPositionsChanged={handlePositionsChanged}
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
  instructionsHeader: {
    flexShrink: 0,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingVertical: spacing.sm + 2,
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
    borderRadius: radii.card - 4,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 18,
  },
  dragHandleZone: {
    width: touchTargets.sessionControl + 4,
    height: REORDER_ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    height: REORDER_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingRight: spacing.md,
  },
  exerciseTitle: {
    flex: 1,
    fontWeight: '600',
  },
  supersetBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
