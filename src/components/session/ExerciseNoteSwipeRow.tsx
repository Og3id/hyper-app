import * as Haptics from 'expo-haptics';
import { memo, useEffect, type ComponentRef } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  SWIPE_ACTION_WIDTH,
  SWIPE_OPEN_THRESHOLD,
  closeAllOpenSwipeRows,
  registerOpenSwipeRow,
  unregisterOpenSwipeRow,
} from '@/components/session/SetRowItem';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { NoteTypeIcon } from '@/components/ui/NoteTypeIcon';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import {
  MAX_EXERCISE_NOTE_LENGTH,
  type ExerciseNoteScope,
  type ScopedExerciseNote,
} from '@/domain/exerciseNotes';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve } from '@/theme/tokens';

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerMediumHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

function getNoteScopePlaceholderLabel(scope: ExerciseNoteScope): string {
  switch (scope) {
    case 'pinned':
      return 'Nota fissa';
    case 'template':
      return 'Nota di scheda';
    case 'session':
    default:
      return 'Nota di sessione';
  }
}

export interface ExerciseNoteSwipeRowProps {
  readonly swipeKey: string;
  readonly slot: ScopedExerciseNote;
  readonly noteIndex: number;
  readonly disabled: boolean;
  readonly inputRef: (ref: ComponentRef<typeof TextInput> | null) => void;
  readonly onFocusNote?: (target?: unknown) => void;
  readonly onNoteContentSizeChange?: (target?: unknown) => void;
  readonly onPressTypeIcon: () => void;
  readonly onChangeText: (text: string) => void;
  readonly onRequestDelete: () => void;
}

export const ExerciseNoteSwipeRow = memo(function ExerciseNoteSwipeRow({
  swipeKey,
  slot,
  noteIndex,
  disabled,
  inputRef,
  onFocusNote,
  onNoteContentSizeChange,
  onPressTypeIcon,
  onChangeText,
  onRequestDelete,
}: ExerciseNoteSwipeRowProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReduceMotion();

  const translateX = useSharedValue(0);
  const swipeStartX = useSharedValue(0);

  const closeSwipeRow = () => {
    translateX.value = reduceMotion ? 0 : withTiming(0, { duration: 160 });
    unregisterOpenSwipeRow(swipeKey);
  };

  useEffect(() => {
    return () => {
      unregisterOpenSwipeRow(swipeKey);
    };
  }, [swipeKey]);

  const handleSwipeBegin = () => {
    closeAllOpenSwipeRows(swipeKey);
  };

  const handleSwipeSnapOpen = () => {
    registerOpenSwipeRow(swipeKey, closeSwipeRow);
  };

  const handleSwipeSnapClosed = () => {
    unregisterOpenSwipeRow(swipeKey);
  };

  const handleTapTrashButton = () => {
    closeSwipeRow();
    triggerMediumHaptic();
    onRequestDelete();
  };

  const swipePanGesture = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-12, 12])
    .failOffsetY([-8, 8])
    .onStart(() => {
      swipeStartX.value = translateX.value;
      runOnJS(handleSwipeBegin)();
    })
    .onUpdate((event) => {
      const next = swipeStartX.value + event.translationX;
      translateX.value = Math.max(-SWIPE_ACTION_WIDTH, Math.min(0, next));
    })
    .onEnd((event) => {
      const currentX = translateX.value;
      const shouldOpen =
        event.velocityX <= 200 &&
        (currentX <= -SWIPE_OPEN_THRESHOLD ||
          (event.velocityX < -280 && currentX < -10));
      if (shouldOpen) {
        translateX.value = reduceMotion
          ? -SWIPE_ACTION_WIDTH
          : withTiming(-SWIPE_ACTION_WIDTH, { duration: 160 });
        runOnJS(handleSwipeSnapOpen)();
      } else {
        translateX.value = reduceMotion ? 0 : withTiming(0, { duration: 160 });
        runOnJS(handleSwipeSnapClosed)();
      }
    })
    .onFinalize((_, success) => {
      if (!success && translateX.value < -1) {
        translateX.value = reduceMotion ? 0 : withTiming(0, { duration: 160 });
        runOnJS(handleSwipeSnapClosed)();
      }
    });

  const cardSurfaceBg = theme.surface.card;
  const animatedForegroundStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    backgroundColor: translateX.value < -0.5 ? cardSurfaceBg : 'transparent',
  }));

  const animatedDeleteBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      -translateX.value,
      [0, 8, 24],
      [0, 0, 1],
      Extrapolation.CLAMP,
    ),
  }));

  const scopeLabel = getNoteScopePlaceholderLabel(slot.scope);

  return (
    <View style={styles.noteSwipeContainer}>
      <Animated.View style={[styles.noteSwipeDeleteBg, animatedDeleteBgStyle]}>
        <Pressable
          onPress={handleTapTrashButton}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Elimina ${scopeLabel} ${noteIndex + 1}`}
          style={({ pressed }) => [
            styles.noteSwipeDeleteBtn,
            {
              backgroundColor: theme.accent.danger,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <AppSymbol
            name="trash.fill"
            size={15}
            color="#FFFFFF"
            weight="semibold"
          />
        </Pressable>
      </Animated.View>

      <GestureDetector gesture={swipePanGesture}>
        <Animated.View
          style={[styles.noteSwipeForeground, animatedForegroundStyle]}
        >
          <Pressable
            onPress={() => {
              closeAllOpenSwipeRows();
              Keyboard.dismiss();
              triggerLightHaptic();
              onPressTypeIcon();
            }}
            disabled={disabled}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`${scopeLabel}, tocca per cambiare tipo di nota`}
            style={({ pressed }) => [
              styles.noteTypeIconButton,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <NoteTypeIcon
              variant={slot.scope}
              size={16}
              surfaceTone="card"
              color={
                slot.scope === 'pinned'
                  ? theme.text.primary
                  : theme.text.secondary
              }
            />
          </Pressable>

          <TextInput
            ref={inputRef}
            value={slot.text}
            onChangeText={onChangeText}
            onFocus={(event) => {
              closeAllOpenSwipeRows();
              onFocusNote?.(event);
            }}
            onContentSizeChange={(event) => {
              onNoteContentSizeChange?.(event);
            }}
            editable={!disabled}
            placeholder={scopeLabel}
            placeholderTextColor={theme.text.muted}
            maxLength={MAX_EXERCISE_NOTE_LENGTH}
            multiline
            numberOfLines={2}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            accessibilityLabel={`${scopeLabel} ${noteIndex + 1}`}
            style={[styles.noteBorderlessInput, { color: theme.text.primary }]}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  noteSwipeContainer: {
    position: 'relative',
    borderRadius: 10,
    ...continuousCurve,
    overflow: 'hidden',
  },
  noteSwipeDeleteBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
    paddingVertical: 1,
  },
  noteSwipeDeleteBtn: {
    width: SWIPE_ACTION_WIDTH - 4,
    minHeight: 30,
    borderRadius: 9,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteSwipeForeground: {
    borderRadius: 10,
    ...continuousCurve,
    paddingHorizontal: 2,
    paddingVertical: 2,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  noteTypeIconButton: {
    width: 22,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  noteBorderlessInput: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    paddingHorizontal: 0,
    paddingVertical: 2,
    maxHeight: 42,
  },
});
