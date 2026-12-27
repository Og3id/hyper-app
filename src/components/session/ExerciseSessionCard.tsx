import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import { ExerciseNoteSwipeRow } from '@/components/session/ExerciseNoteSwipeRow';
import {
  type BlurFieldTarget,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardAccessory';
import {
  COMPACT_CHECK_COL_WIDTH,
  COMPACT_SET_COL_WIDTH,
  COMPACT_UNILATERAL_CLUSTER_WIDTH,
  SetRowItem,
  closeAllOpenSwipeRows,
  hasOpenSwipeRows,
} from '@/components/session/SetRowItem';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { NoteTypeIcon } from '@/components/ui/NoteTypeIcon';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  DEFAULT_EXERCISE_NOTE_SCOPE,
  MAX_EXERCISE_NOTES,
  addScopedNote,
  buildScopedExerciseNotes,
  changeScopedNoteType,
  formatLastTimeNotesPreview,
  removeScopedNote,
  splitScopedNotesForStorage,
  updateScopedNoteText,
  type ExerciseNoteScope,
  type ScopedExerciseNote,
} from '@/domain/exerciseNotes';
import type { MesocycleWeekState } from '@/domain/mesocycle';
import { computeExerciseProgressionHint } from '@/domain/mesocycleProgression';
import {
  RIR_QUICK_OPTIONS,
  type SupersetBadgeInfo,
} from '@/domain/sessionTools';
import {
  resolveExerciseWeightUnit,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import {
  useActiveSessionStore,
  type SetFieldPatch,
  type ToggleSetCompletedResult,
} from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import type {
  PreviousSetReference,
  SessionExerciseItem,
  SessionSet,
  Side,
} from '@/types/domain';

export interface ExerciseSessionCardProps {
  item: SessionExerciseItem;
  canUseTemplateNotes: boolean;
  canReorder: boolean;
  canLinkSuperset: boolean;
  supersetBadge?: SupersetBadgeInfo;
  mesocycleWeekState?: MesocycleWeekState | null;
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  userBodyWeightKg: number | null;
  toolbarSync: ToolbarDraftSync | null;
  onFocusInput: (input: Omit<FocusedSessionInput, 'focusToken'>) => number;
  onBlurInput: (target: BlurFieldTarget) => void;
  onFocusNoteInput?: (target?: unknown) => void;
  onNoteContentSizeChange?: (target?: unknown) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenPlateCalculator: (sessionExerciseId: string) => void;
  onOpenWarmupGenerator: (sessionExerciseId: string) => void;
  onOpenRestPicker: (sessionExerciseId: string) => void;
  onOpenSetTypeSheet: (sessionExerciseId: string, setId: string) => void;
  onOpenRirPicker?: (sessionExerciseId: string, setId: string) => void;
  onOpenNoteTypeSheet: (
    sessionExerciseId: string,
    noteId: string,
    currentScope: ExerciseNoteScope,
    onSelectScope: (nextScope: ExerciseNoteScope) => void,
  ) => void;
  onRequestLinkSuperset: (sessionExerciseId: string) => void;
  onUnlinkSuperset: (sessionExerciseId: string) => void;
  onUpdateScopedNotes: (
    sessionExerciseId: string,
    notes: readonly ScopedExerciseNote[],
  ) => void;
  onToggleSkipped: (sessionExerciseId: string) => void;
  onEnterReorderMode: () => void;
  onReplaceExercise: (sessionExerciseId: string) => void;
  onRemoveExercise: (sessionExerciseId: string) => void;
  onAddSet: (sessionExerciseId: string) => void;
  onDeleteSet: (
    sessionExerciseId: string,
    setId: string,
    options?: { readonly skipUndoToast?: boolean },
  ) => void;
  onUpdateSetFields: (
    sessionExerciseId: string,
    setId: string,
    patch: SetFieldPatch,
  ) => void;
  onToggleSetCompleted: (
    sessionExerciseId: string,
    setId: string,
  ) => ToggleSetCompletedResult;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function formatRestClockLabel(restSec: number): string {
  const safe = Number.isFinite(restSec) ? Math.max(0, Math.round(restSec)) : 0;
  if (safe === 0) {
    return 'Off';
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getNextUnilateralSide(current: Side): Side {
  if (current === 'left') {
    return 'right';
  }
  return 'left';
}

function computeDisplayIndices(sets: readonly SessionSet[]): number[] {
  let workingCounter = 0;
  return sets.map((s, idx) => {
    if (s.setType === 'W' || s.parentSetId !== null) {
      return idx + 1;
    }
    workingCounter += 1;
    return workingCounter;
  });
}

function matchPreviousSets(
  sets: readonly SessionSet[],
  previousSets: readonly PreviousSetReference[],
): (PreviousSetReference | undefined)[] {
  const prevWarmups = previousSets.filter((p) => p.setType === 'W');
  const prevWorking = previousSets.filter((p) => p.setType !== 'W');
  let warmupIdx = 0;
  let workingIdx = 0;

  return sets.map((s) => {
    if (s.parentSetId !== null) {
      return undefined;
    }
    if (s.setType === 'W') {
      const match = prevWarmups[warmupIdx];
      warmupIdx += 1;
      return match;
    }
    const match = prevWorking[workingIdx];
    workingIdx += 1;
    return match;
  });
}

export const ExerciseSessionCard = memo(function ExerciseSessionCard({
  item,
  canUseTemplateNotes,
  canReorder,
  canLinkSuperset,
  supersetBadge,
  mesocycleWeekState = null,
  globalWeightUnit,
  globalDistanceUnit,
  userBodyWeightKg,
  toolbarSync,
  onFocusInput,
  onBlurInput,
  onFocusNoteInput,
  onNoteContentSizeChange,
  onDraftChange,
  onOpenExerciseDetail,
  onOpenPlateCalculator,
  onOpenWarmupGenerator,
  onOpenRestPicker,
  onOpenSetTypeSheet,
  onOpenRirPicker,
  onOpenNoteTypeSheet,
  onRequestLinkSuperset,
  onUnlinkSuperset,
  onUpdateScopedNotes,
  onToggleSkipped,
  onEnterReorderMode,
  onReplaceExercise,
  onRemoveExercise,
  onAddSet,
  onDeleteSet,
  onUpdateSetFields,
  onToggleSetCompleted,
}: ExerciseSessionCardProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReduceMotion();
  const showToast = useUiPreviewStore((state) => state.showToast);
  const updateSetFieldsStore = useActiveSessionStore(
    (state) => state.updateSetFields,
  );

  type NoteInputHandle = ComponentRef<typeof TextInput>;
  const nextNoteKeyRef = useRef(0);
  const lastPersistedScopeNotesRef = useRef<{
    pinned: string | null;
    template: string | null;
    session: string | null;
  }>({
    pinned: item.pinnedNotes ?? null,
    template: item.templateNotes ?? null,
    session: item.notes ?? null,
  });
  const noteInputRefs = useRef<Record<string, NoteInputHandle | null>>({});
  const pendingFocusNoteIdRef = useRef<string | null>(null);
  const [noteSlots, setNoteSlots] = useState<ScopedExerciseNote[]>(() =>
    buildScopedExerciseNotes({
      pinnedNotes: item.pinnedNotes ?? null,
      templateNotes: item.templateNotes ?? null,
      sessionNotes: item.notes ?? null,
      allowTemplateScope: canUseTemplateNotes,
      idPrefix: 'init-',
    }),
  );
  const lastReplaceTapMsRef = useRef(0);
  const cardTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  const itemPinnedNotes = item.pinnedNotes ?? null;
  const itemTemplateNotes = item.templateNotes ?? null;
  const itemSessionNotes = item.notes ?? null;

  useEffect(() => {
    const prev = lastPersistedScopeNotesRef.current;
    if (
      itemPinnedNotes === prev.pinned &&
      itemTemplateNotes === prev.template &&
      itemSessionNotes === prev.session
    ) {
      return;
    }
    lastPersistedScopeNotesRef.current = {
      pinned: itemPinnedNotes,
      template: itemTemplateNotes,
      session: itemSessionNotes,
    };
    const prefix = `ext-${nextNoteKeyRef.current++}-`;
    setNoteSlots(
      buildScopedExerciseNotes({
        pinnedNotes: itemPinnedNotes,
        templateNotes: itemTemplateNotes,
        sessionNotes: itemSessionNotes,
        allowTemplateScope: canUseTemplateNotes,
        idPrefix: prefix,
      }),
    );
  }, [
    itemPinnedNotes,
    itemTemplateNotes,
    itemSessionNotes,
    canUseTemplateNotes,
  ]);

  useEffect(() => {
    const focusId = pendingFocusNoteIdRef.current;
    if (!focusId) {
      return;
    }
    const handle = noteInputRefs.current[focusId];
    if (handle) {
      pendingFocusNoteIdRef.current = null;
      handle.focus();
    }
  }, [noteSlots]);

  const isExerciseCompleted =
    !item.isSkipped &&
    item.sets.length > 0 &&
    item.sets.every((s) => s.isCompleted);

  const completionFill = useSharedValue(isExerciseCompleted ? 1 : 0);

  useEffect(() => {
    const target = isExerciseCompleted ? 1 : 0;
    completionFill.value = reduceMotion
      ? target
      : withTiming(target, {
          duration: isExerciseCompleted ? 460 : 240,
          easing: Easing.out(Easing.cubic),
        });
  }, [isExerciseCompleted, reduceMotion, completionFill]);

  const animatedCompletionWashStyle = useAnimatedStyle(() => ({
    height: `${completionFill.value * 100}%`,
    opacity: interpolate(
      completionFill.value,
      [0, 0.08, 1],
      [0, 0.75, 1],
      Extrapolation.CLAMP,
    ),
  }));

  const animatedCompletionBorderStyle = useAnimatedStyle(() => ({
    opacity: completionFill.value,
  }));

  const completionWashColor = theme.accent.positiveSoft;

  const setDividerColor = theme.surface.divider;

  const isNotesLimitReached = noteSlots.length >= MAX_EXERCISE_NOTES;
  const lastTimePreviewText = formatLastTimeNotesPreview(
    item.previousSessionNotes,
  );

  const persistScopedSlots = (nextSlots: readonly ScopedExerciseNote[]) => {
    const serialized = splitScopedNotesForStorage(nextSlots, {
      allowTemplateScope: canUseTemplateNotes,
    });
    lastPersistedScopeNotesRef.current = {
      pinned: serialized.pinnedNotes,
      template: canUseTemplateNotes
        ? serialized.templateNotes
        : lastPersistedScopeNotesRef.current.template,
      session: serialized.sessionNotes,
    };
    onUpdateScopedNotes(item.id, nextSlots);
  };

  const handleAddNoteSlot = () => {
    if (noteSlots.length >= MAX_EXERCISE_NOTES) {
      return;
    }
    triggerLightHaptic();
    const newId = `note-${nextNoteKeyRef.current++}`;
    pendingFocusNoteIdRef.current = newId;
    setNoteSlots((prev) => {
      const res = addScopedNote(prev, {
        id: newId,
        text: '',
        scope: DEFAULT_EXERCISE_NOTE_SCOPE,
        allowTemplateScope: canUseTemplateNotes,
      });
      return res.added ? res.notes : prev;
    });
  };

  const handleChangeNoteSlot = (slotId: string, rawText: string) => {
    const nextSlots = updateScopedNoteText(noteSlots, slotId, rawText);
    setNoteSlots(nextSlots);
    persistScopedSlots(nextSlots);
  };

  const handleRemoveNoteSlot = (slotId: string) => {
    triggerLightHaptic();
    const nextSlots = removeScopedNote(noteSlots, slotId);
    setNoteSlots(nextSlots);
    delete noteInputRefs.current[slotId];
    persistScopedSlots(nextSlots);
  };

  const handleChangeNoteSlotScope = (
    slotId: string,
    nextScope: ExerciseNoteScope,
  ) => {
    const result = changeScopedNoteType(noteSlots, slotId, nextScope, {
      allowTemplateScope: canUseTemplateNotes,
    });
    if (!result.changed) {
      return;
    }
    setNoteSlots(result.notes);
    persistScopedSlots(result.notes);
  };

  const effectiveWeightUnit = resolveExerciseWeightUnit(
    item.weightUnitOverride,
    globalWeightUnit,
  );
  const progressionHint = mesocycleWeekState
    ? computeExerciseProgressionHint({
        weekState: mesocycleWeekState,
        unit: effectiveWeightUnit,
        targetRepRange: item.targetRepRange ?? null,
        previousSets: item.previousSets,
        trackingMode: item.exercise.trackingMode,
      })
    : null;
  const mode = item.exercise.trackingMode;
  const isBarbell = item.exercise.equipment === 'barbell';
  const hasWarmupSets = item.sets.some((s) => s.setType === 'W');

  const triggerReplaceGuarded = () => {
    const now = Date.now();
    if (now - lastReplaceTapMsRef.current < 650) {
      return;
    }
    lastReplaceTapMsRef.current = now;
    onReplaceExercise(item.id);
  };

  const openExerciseMenu = () => {
    triggerLightHaptic();

    interface MenuAction {
      label: string;
      destructive?: boolean;
      onPress: () => void;
    }

    const actions: MenuAction[] = [];

    actions.push({
      label: 'Sostituisci esercizio',
      onPress: triggerReplaceGuarded,
    });

    if (canReorder) {
      actions.push({
        label: 'Sposta',
        onPress: onEnterReorderMode,
      });
    }

    if (isBarbell) {
      actions.push({
        label: 'Calcolatore dischi',
        onPress: () => onOpenPlateCalculator(item.id),
      });
    }

    if (item.supersetGroupId) {
      actions.push({
        label: 'Scollega Superserie',
        onPress: () => onUnlinkSuperset(item.id),
      });
    } else if (canLinkSuperset) {
      actions.push({
        label: 'Collega in Superserie',
        onPress: () => onRequestLinkSuperset(item.id),
      });
    }

    actions.push({
      label: item.isSkipped ? 'Ripristina esercizio' : 'Salta esercizio',
      onPress: () => onToggleSkipped(item.id),
    });

    actions.push({
      label: 'Rimuovi esercizio',
      destructive: true,
      onPress: () => {
        Alert.alert(
          'Rimuovi esercizio',
          `Vuoi rimuovere "${item.exercise.name}" dalla sessione?`,
          [
            { text: 'Annulla', style: 'cancel' },
            {
              text: 'Rimuovi',
              style: 'destructive',
              onPress: () => onRemoveExercise(item.id),
            },
          ],
        );
      },
    });

    if (Platform.OS === 'ios') {
      const options = [...actions.map((a) => a.label), 'Annulla'];
      const cancelButtonIndex = options.length - 1;
      const destructiveButtonIndex = actions.findIndex((a) => a.destructive);

      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: item.exercise.name,
          options,
          cancelButtonIndex,
          destructiveButtonIndex:
            destructiveButtonIndex >= 0 ? destructiveButtonIndex : undefined,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < actions.length) {
            actions[buttonIndex].onPress();
          }
        },
      );
      return;
    }

    Alert.alert(item.exercise.name, undefined, [
      ...actions.map((action) => ({
        text: action.label,
        style: action.destructive
          ? ('destructive' as const)
          : ('default' as const),
        onPress: action.onPress,
      })),
      { text: 'Annulla', style: 'cancel' },
    ]);
  };

  const openRirMenu = (setItem: SessionSet) => {
    if (onOpenRirPicker) {
      onOpenRirPicker(item.id, setItem.id);
      return;
    }

    const options = [
      ...RIR_QUICK_OPTIONS.map((o) =>
        o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
      ),
      'Annulla',
    ];
    const cancelButtonIndex = options.length - 1;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: 'Ripetizioni in Riserva (RIR)',
          options,
          cancelButtonIndex,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex >= 0 && buttonIndex < RIR_QUICK_OPTIONS.length) {
            onUpdateSetFields(item.id, setItem.id, {
              rir: RIR_QUICK_OPTIONS[buttonIndex].value,
            });
          }
        },
      );
      return;
    }

    Alert.alert('Ripetizioni in Riserva (RIR)', undefined, [
      ...RIR_QUICK_OPTIONS.map((o) => ({
        text: o.value === null ? 'Rimuovi RIR' : `RIR ${o.label}`,
        onPress: () => onUpdateSetFields(item.id, setItem.id, { rir: o.value }),
      })),
      { text: 'Annulla', style: 'cancel' as const },
    ]);
  };

  const handleToggleCompleted = (setId: string) => {
    const result = onToggleSetCompleted(item.id, setId);
    if (result.validationError) {
      showToast({
        title: 'Dati non validi',
        subtitle: result.validationError,
        symbol: 'exclamationmark.circle.fill',
        tone: 'warning',
      });
    }
  };

  const handleValidationError = (message: string) => {
    showToast({
      title: 'Valore fuori limite',
      subtitle: message,
      symbol: 'exclamationmark.circle.fill',
      tone: 'warning',
    });
  };

  const handleRequestDeleteSet = (setRow: SessionSet) => {
    const linkedChildren = item.sets.filter((s) => s.parentSetId === setRow.id);
    if (linkedChildren.length > 0) {
      const hasDropChildren = linkedChildren.some((s) => s.setType === 'D');
      const count = linkedChildren.length;
      Alert.alert(
        hasDropChildren ? 'Elimina serie e drop-set' : 'Elimina serie collegata',
        hasDropChildren
          ? count === 1
            ? 'Questa serie ha 1 drop-set collegato che verrà eliminato insieme ad essa. Vuoi continuare?'
            : `Questa serie ha ${count} drop-set collegati che verranno eliminati insieme ad essa. Vuoi continuare?`
          : count === 1
            ? 'Questa serie ha 1 mini-serie collegata che verrà eliminata insieme ad essa. Vuoi continuare?'
            : `Questa serie ha ${count} mini-serie collegate che verranno eliminate insieme ad essa. Vuoi continuare?`,
        [
          { text: 'Annulla', style: 'cancel' },
          {
            text: 'Elimina',
            style: 'destructive',
            onPress: () =>
              onDeleteSet(item.id, setRow.id, { skipUndoToast: true }),
          },
        ],
      );
      return;
    }

    onDeleteSet(item.id, setRow.id);
  };

  const displayIndices = computeDisplayIndices(item.sets);
  const matchedPreviousSets = matchPreviousSets(item.sets, item.previousSets);

  return (
    <View
      style={styles.cardOuterFrame}
      onTouchStart={(e) => {
        cardTouchStartRef.current = {
          x: e.nativeEvent.pageX,
          y: e.nativeEvent.pageY,
        };
      }}
      onTouchMove={(e) => {
        if (!hasOpenSwipeRows() || !cardTouchStartRef.current) {
          return;
        }
        const dx = Math.abs(e.nativeEvent.pageX - cardTouchStartRef.current.x);
        const dy = Math.abs(e.nativeEvent.pageY - cardTouchStartRef.current.y);
        if (dy > 8 && dy > dx) {
          closeAllOpenSwipeRows();
        }
      }}
      onTouchEnd={() => {
        cardTouchStartRef.current = null;
      }}
      onTouchCancel={() => {
        cardTouchStartRef.current = null;
      }}
    >
      <SurfaceCard
        style={[
          styles.cardOverflow,
          item.isSkipped && styles.skippedCard,
        ]}
        contentStyle={styles.cardInner}
      >
        {/* Animated Exercise Completion Background Fill (clipped cleanly by outer SurfaceCard radius) */}
        <View pointerEvents="none" style={styles.completionWashClip}>
          <Animated.View
            style={[
              styles.completionWashFill,
              {
                backgroundColor: completionWashColor,
              },
              animatedCompletionWashStyle,
            ]}
          />
        </View>

        {/* Compact Gym Header */}
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onOpenExerciseDetail(item.exerciseId);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Apri dettagli ${item.exercise.name}`}
            style={({ pressed }) => [
              styles.titlePressable,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <ExerciseThumbnail exercise={item.exercise} size={36} />
            <View style={styles.titleTextCluster}>
              <Text
                numberOfLines={2}
                style={[
                  styles.exerciseTitleText,
                  item.isSkipped && styles.skippedTitle,
                  { color: theme.text.primary },
                ]}
              >
                {item.exercise.name}
              </Text>
              {supersetBadge || item.isSkipped ? (
                <View style={styles.inlineStatusRow}>
                  {supersetBadge ? (
                    <View
                      style={[
                        styles.supersetBadgePill,
                        {
                          backgroundColor: theme.accent.restSoft,
                          borderColor: theme.accent.rest,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="link"
                        size={9}
                        color={theme.accent.rest}
                        weight="bold"
                      />
                      <MonoText variant="micro" color={theme.accent.rest}>
                        {supersetBadge.label}
                      </MonoText>
                    </View>
                  ) : null}

                  {item.isSkipped ? (
                    <View
                      style={[
                        styles.skippedBadgePill,
                        { backgroundColor: theme.accent.dangerSoft },
                      ]}
                    >
                      <Text
                        style={[typography.micro, { color: theme.accent.danger }]}
                      >
                        Saltato
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          </Pressable>

          <View style={styles.headerActionsCluster}>
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                onOpenWarmupGenerator(item.id);
              }}
              hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Genera riscaldamento per ${item.exercise.name}`}
              style={({ pressed }) => [
                styles.headerActionButton,
                {
                  backgroundColor: theme.accent.warningSoft,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name={hasWarmupSets ? 'flame.fill' : 'flame'}
                size={17}
                color={theme.accent.warning}
                weight="semibold"
              />
            </Pressable>

            <Pressable
              onPress={openExerciseMenu}
              hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Azioni per ${item.exercise.name}`}
              style={({ pressed }) => [
                styles.headerActionButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="ellipsis"
                size={17}
                color={theme.text.primary}
                weight="bold"
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.cardBody}>
          {/* Compact Mesocycle Progression Hint Pill (Zero SQLite reads in render) */}
          {progressionHint && !item.isSkipped ? (
              <View
                style={[
                  styles.progressionHintPill,
                  {
                    backgroundColor:
                      progressionHint.tone === 'positive'
                        ? theme.accent.positiveSoft
                        : progressionHint.tone === 'warning'
                          ? theme.accent.warningSoft
                          : progressionHint.tone === 'brand'
                            ? theme.brand.soft
                            : theme.surface.cardSubtle,
                    borderColor:
                      progressionHint.tone === 'positive'
                        ? theme.accent.positive
                        : progressionHint.tone === 'warning'
                          ? theme.accent.warning
                          : progressionHint.tone === 'brand'
                            ? theme.brand.border
                            : theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <AppSymbol
                  name={
                    progressionHint.tone === 'positive'
                      ? 'arrow.up.right'
                      : progressionHint.tone === 'warning'
                        ? 'arrow.down.circle.fill'
                        : progressionHint.tone === 'brand'
                          ? 'arrow.up.circle.fill'
                          : 'target'
                  }
                  size={12}
                  color={
                    progressionHint.tone === 'positive'
                      ? theme.accent.positive
                      : progressionHint.tone === 'warning'
                        ? theme.accent.warning
                        : progressionHint.tone === 'brand'
                          ? theme.brand.accentText
                          : theme.text.secondary
                  }
                  weight="semibold"
                />
                <MonoText
                  variant="micro"
                  color={
                    progressionHint.tone === 'positive'
                      ? theme.accent.positive
                      : progressionHint.tone === 'warning'
                        ? theme.accent.warning
                        : progressionHint.tone === 'brand'
                          ? theme.brand.accentText
                          : theme.text.secondary
                  }
                  numberOfLines={1}
                  style={styles.progressionHintText}
                >
                  {progressionHint.shortLabel}
                </MonoText>
              </View>
            ) : null}

            {/* Compact Quick Controls below title: Rest Time + Add Note (Level 3 — smallest) */}
            <View style={styles.quickControlsRow}>
              <Pressable
                onPress={() => {
                  triggerLightHaptic();
                  onOpenRestPicker(item.id);
                }}
                hitSlop={{ top: 9, bottom: 9, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={`Recupero esercizio ${formatRestClockLabel(item.restSec)}, tocca per modificare`}
                style={({ pressed }) => [
                  styles.quickControlPill,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="timer"
                  size={12}
                  color={theme.accent.rest}
                  weight="semibold"
                />
                <MonoText
                  variant="micro"
                  color={theme.text.primary}
                  style={styles.quickControlText}
                >
                  {formatRestClockLabel(item.restSec)}
                </MonoText>
              </Pressable>

              <Pressable
                onPress={handleAddNoteSlot}
                disabled={isNotesLimitReached}
                hitSlop={{ top: 9, bottom: 9, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityState={{ disabled: isNotesLimitReached }}
                accessibilityLabel={
                  isNotesLimitReached
                    ? `Limite massimo di ${MAX_EXERCISE_NOTES} note raggiunto`
                    : 'Aggiungi nota esercizio'
                }
                style={({ pressed }) => [
                  styles.quickControlPill,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    opacity: isNotesLimitReached ? 0.42 : pressed ? 0.72 : 1,
                  },
                ]}
              >
                <NoteTypeIcon
                  variant="add"
                  size={14}
                  surfaceTone="pill"
                  color={
                    isNotesLimitReached
                      ? theme.text.muted
                      : theme.text.secondary
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.quickControlText,
                    {
                      color: isNotesLimitReached
                        ? theme.text.muted
                        : theme.text.secondary,
                    },
                  ]}
                >
                  {isNotesLimitReached
                    ? `Nota (${MAX_EXERCISE_NOTES}/${MAX_EXERCISE_NOTES})`
                    : 'Nota'}
                </Text>
              </Pressable>
            </View>

            {/* Borderless Swipe-to-Delete 3-Scope Exercise Notes directly below Timer/Nota (max 5) */}
            {noteSlots.length > 0 ? (
              <View style={styles.notesListSection}>
                {noteSlots.map((slot, noteIdx) => (
                  <ExerciseNoteSwipeRow
                    key={slot.id}
                    swipeKey={`note:${item.id}:${slot.id}`}
                    slot={slot}
                    noteIndex={noteIdx}
                    disabled={false}
                    inputRef={(ref) => {
                      noteInputRefs.current[slot.id] = ref;
                    }}
                    onFocusNote={(event) =>
                      onFocusNoteInput?.(noteInputRefs.current[slot.id] ?? event)
                    }
                    onNoteContentSizeChange={(event) =>
                      onNoteContentSizeChange?.(
                        noteInputRefs.current[slot.id] ?? event,
                      )
                    }
                    onPressTypeIcon={() =>
                      onOpenNoteTypeSheet(item.id, slot.id, slot.scope, (nextScope) =>
                        handleChangeNoteSlotScope(slot.id, nextScope),
                      )
                    }
                    onChangeText={(text) => handleChangeNoteSlot(slot.id, text)}
                    onRequestDelete={() => handleRemoveNoteSlot(slot.id)}
                  />
                ))}
              </View>
            ) : null}

            {/* Read-only "Ultima volta" previous session note preview (does not count in the 3 editable notes limit) */}
            {lastTimePreviewText ? (
              <View style={styles.lastTimeNoteRow}>
                <NoteTypeIcon
                  variant="session"
                  size={13}
                  surfaceTone="card"
                  color={theme.text.muted}
                />
                <Text
                  numberOfLines={2}
                  style={[
                    styles.lastTimeNoteText,
                    { color: theme.text.secondary },
                  ]}
                >
                  <Text style={[styles.lastTimeNoteLabel, { color: theme.text.muted }]}>
                    {'Ultima volta: '}
                  </Text>
                  {`"${lastTimePreviewText}"`}
                </Text>
              </View>
            ) : null}

            {/* Adaptive Table Header + Compact Set Rows */}
            {!item.isSkipped ? (
              <>
                <View style={styles.tableSection}>
                  <View
                    style={[
                      styles.tableHeaderRow,
                      item.exercise.isUnilateral && styles.setRowMainUnilateral,
                    ]}
                  >
                    {item.exercise.isUnilateral ? (
                      <View style={styles.setHeaderClusterUnilateral}>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.setHeaderCol,
                            { color: theme.text.muted },
                          ]}
                        >
                          SET
                        </Text>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.setHeaderCol,
                            { color: theme.text.muted },
                          ]}
                        >
                          LATO
                        </Text>
                      </View>
                    ) : (
                      <Text
                        style={[
                          styles.tableHeaderText,
                          styles.setHeaderCol,
                          { color: theme.text.muted },
                        ]}
                      >
                        SET
                      </Text>
                    )}

                    {mode === 'cardio' ? (
                      <View style={styles.cardioInputsCluster}>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.cardioDurHeader,
                            { color: theme.text.muted },
                          ]}
                        >
                          MIN:SEC
                        </Text>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.cardioSubHeader,
                            { color: theme.text.muted },
                          ]}
                        >
                          {globalDistanceUnit.toUpperCase()}
                        </Text>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.cardioSubHeader,
                            { color: theme.text.muted },
                          ]}
                        >
                          INT.
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.standardInputsCluster}>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.flexHeader,
                            { color: theme.text.muted },
                          ]}
                        >
                          {mode === 'bodyweight'
                            ? `+/- ${effectiveWeightUnit.toUpperCase()}`
                            : mode === 'timed'
                              ? `${effectiveWeightUnit.toUpperCase()} OPZ.`
                              : effectiveWeightUnit.toUpperCase()}
                        </Text>
                        <Text
                          style={[
                            styles.tableHeaderText,
                            styles.flexHeader,
                            { color: theme.text.muted },
                          ]}
                        >
                          {mode === 'timed' ? 'SEC' : 'RIP'}
                        </Text>
                      </View>
                    )}

                    <Text
                      numberOfLines={1}
                      style={[
                        styles.tableHeaderText,
                        styles.checkHeaderCol,
                        { color: theme.text.muted },
                      ]}
                    >
                      FATTO
                    </Text>
                  </View>

                  {/* Set Rows with internal inset hairline separator */}
                  <View style={styles.setsList}>
                    {item.sets.map((setRow, index) => (
                      <View key={setRow.id}>
                        <SetRowItem
                          sessionExerciseId={item.id}
                          setItem={setRow}
                          displayIndex={displayIndices[index]}
                          previousSet={matchedPreviousSets[index]}
                          exercise={item.exercise}
                          weightUnit={effectiveWeightUnit}
                          distanceUnit={globalDistanceUnit}
                          userBodyWeightKg={userBodyWeightKg}
                          disabled={item.isSkipped}
                          toolbarSync={
                            toolbarSync && toolbarSync.setId === setRow.id
                              ? toolbarSync
                              : null
                          }
                          onFocusInput={onFocusInput}
                          onBlurInput={onBlurInput}
                          onDraftChange={onDraftChange}
                          onOpenSetTypeSheet={() =>
                            onOpenSetTypeSheet(item.id, setRow.id)
                          }
                          onOpenRirMenu={() => openRirMenu(setRow)}
                          onToggleSide={() =>
                            onUpdateSetFields(item.id, setRow.id, {
                              side: getNextUnilateralSide(setRow.side),
                            })
                          }
                          onUpdateFields={(patch) =>
                            onUpdateSetFields(item.id, setRow.id, patch)
                          }
                          onCommitWeight={(weightKg, propagateDown) =>
                            updateSetFieldsStore(
                              item.id,
                              setRow.id,
                              { weightKg },
                              { propagateWeightDown: propagateDown },
                            )
                          }
                          onCommitReps={(reps, propagateDown) =>
                            updateSetFieldsStore(
                              item.id,
                              setRow.id,
                              { reps },
                              { propagateRepsDown: propagateDown },
                            )
                          }
                          onToggleCompleted={() =>
                            handleToggleCompleted(setRow.id)
                          }
                          onRequestDelete={() => handleRequestDeleteSet(setRow)}
                          onValidationError={handleValidationError}
                        />
                        {index < item.sets.length - 1 ? (
                          <View
                            pointerEvents="none"
                            style={[
                              styles.setRowDivider,
                              { backgroundColor: setDividerColor },
                            ]}
                          />
                        ) : null}
                      </View>
                    ))}
                  </View>
                </View>

                {/* Compact Add Set Button */}
                <Pressable
                  onPress={() => {
                    triggerLightHaptic();
                    onAddSet(item.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Aggiungi serie a ${item.exercise.name}`}
                  style={({ pressed }) => [
                    styles.addSetButton,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="plus"
                    size={13}
                    color={theme.accent.positive}
                    weight="bold"
                  />
                  <Text
                    style={[
                      styles.addSetLabel,
                      { color: theme.text.primary },
                    ]}
                  >
                    Aggiungi Serie
                  </Text>
                </Pressable>
              </>
            ) : null}
        </View>
      </SurfaceCard>

      {/* Single pixel-aligned continuous green perimeter border overlay (zero layout shift) */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.completionBorderOverlay,
          { borderColor: theme.accent.positive },
          animatedCompletionBorderStyle,
        ]}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  cardOuterFrame: {
    position: 'relative',
  },
  cardOverflow: {
    overflow: 'hidden',
  },
  completionWashClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: 0,
    overflow: 'hidden',
  },
  completionWashFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  completionBorderOverlay: {
    borderRadius: radii.card,
    ...continuousCurve,
    borderWidth: 1.5,
  },
  skippedCard: {
    opacity: 0.56,
  },
  cardInner: {
    position: 'relative',
    padding: 12,
    gap: 0,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titlePressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 36,
  },
  titleTextCluster: {
    flex: 1,
    gap: 2,
  },
  exerciseTitleText: {
    flexShrink: 1,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  skippedTitle: {
    textDecorationLine: 'line-through',
  },
  inlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  supersetBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.badge,
    ...continuousCurve,
    borderWidth: 0.75,
  },
  skippedBadgePill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  headerActionsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    paddingTop: 6,
    gap: 7,
  },
  progressionHintPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    minHeight: 24,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  progressionHintText: {
    fontWeight: '600',
    flexShrink: 1,
  },
  quickControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickControlPill: {
    alignSelf: 'flex-start',
    height: 27,
    paddingHorizontal: 9,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quickControlText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '600',
  },
  tableSection: {
    gap: 2,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 2,
    paddingBottom: 1,
  },
  tableHeaderText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
    letterSpacing: 0.35,
  },
  setHeaderCol: {
    width: COMPACT_SET_COL_WIDTH,
    textAlign: 'center',
  },
  setHeaderClusterUnilateral: {
    width: COMPACT_UNILATERAL_CLUSTER_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  standardInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardioInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  flexHeader: {
    flex: 1,
    textAlign: 'center',
  },
  cardioDurHeader: {
    flex: 1.25,
    textAlign: 'center',
  },
  cardioSubHeader: {
    flex: 1,
    textAlign: 'center',
  },
  checkHeaderCol: {
    width: COMPACT_CHECK_COL_WIDTH,
    textAlign: 'center',
  },
  setsList: {
    gap: 0,
  },
  setRowDivider: {
    height: 0.75,
    marginHorizontal: 10,
    marginVertical: 1.5,
  },
  setRowMainUnilateral: {
    gap: 4,
  },
  addSetButton: {
    minHeight: 34,
    paddingVertical: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  addSetLabel: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  notesListSection: {
    gap: 2,
  },
  lastTimeNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  lastTimeNoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  lastTimeNoteLabel: {
    fontWeight: '600',
  },
});
