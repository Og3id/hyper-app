import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import {
  showNativeActionMenu,
  type ActionSheetOption,
} from '@/components/routines/routineHelpers';
import { ExerciseNoteSwipeRow } from '@/components/session/ExerciseNoteSwipeRow';
import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  KeyboardAwareTextInput,
  useKeyboardFocusScroll,
} from '@/components/ui/KeyboardAwareScrollView';
import { MonoText } from '@/components/ui/MonoText';
import { NoteTypeIcon } from '@/components/ui/NoteTypeIcon';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  MAX_EXERCISE_NOTES,
  addScopedNote,
  buildScopedExerciseNotes,
  changeScopedNoteType,
  removeScopedNote,
  splitScopedNotesForStorage,
  updateScopedNoteText,
  type ExerciseNoteScope,
  type ScopedExerciseNote,
} from '@/domain/exerciseNotes';
import {
  formatRepsRangeDisplay,
  formatRoutineDistanceDisplay,
  formatRoutineDurationDisplay,
  validateRoutineDistanceDraft,
  validateRoutineDurationDraft,
  validateRoutineRepsRangeDraft,
  validateRoutineWeightDraft,
} from '@/domain/routines';
import {
  formatWeightInputDisplay,
  type SupersetBadgeInfo,
} from '@/domain/sessionTools';
import {
  resolveExerciseWeightUnit,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import {
  isIncompleteRepsRangeDraft,
  isIncompleteWeightDraft,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  selectSetCascadeTargetSetIds,
} from '@/domain/validation';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { Exercise, RoutineTargetSet } from '@/types/domain';

export interface RoutineDraftExercise {
  readonly id: string;
  readonly exerciseId: string;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: WeightUnit | null;
  readonly recurringNotes: string | null;
  readonly pinnedNotes?: string | null;
  readonly targetSets: readonly RoutineTargetSet[];
  readonly exercise: Exercise;
}

export type RoutineSetInputField = 'weight' | 'reps' | 'duration' | 'distance';

export interface RoutineExerciseEditorCardProps {
  item: RoutineDraftExercise;
  exerciseNumber?: number;
  canLinkSuperset: boolean;
  supersetBadge?: SupersetBadgeInfo;
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  userBodyWeightKg: number | null;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenRestPicker: (draftExerciseId: string) => void;
  onOpenNoteTypeSheet: (
    noteId: string,
    currentScope: ExerciseNoteScope,
    onSelectScope: (nextScope: ExerciseNoteScope) => void,
  ) => void;
  onRequestLinkSuperset: (draftExerciseId: string) => void;
  onUnlinkSuperset: (draftExerciseId: string) => void;
  onRemoveExercise: () => void;
  onUpdateScopedNotes: (
    pinnedNotes: string | null,
    templateNotes: string | null,
  ) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onUpdateSet: (setId: string, patch: Partial<RoutineTargetSet>) => void;
  onOpenSetTypePicker: (setItem: RoutineTargetSet) => void;
  onPropagateSetWeight?: (setId: string, weightKg: number | null) => void;
  onPropagateSetReps?: (
    setId: string,
    reps: number | null,
    repsMax: number | null,
  ) => void;
  onFieldErrorChange?: (
    setId: string,
    field: RoutineSetInputField,
    error: string | null,
  ) => void;
}

type SetInputField = RoutineSetInputField;
const ALL_SET_INPUT_FIELDS: readonly SetInputField[] = [
  'weight',
  'reps',
  'duration',
  'distance',
];

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function sanitizeRoutineWeightDraft(raw: string, allowSigned: boolean): string {
  const trimmedStart = raw.trimStart();
  const hasLeadingPlus = allowSigned && trimmedStart.startsWith('+');
  const sanitized = sanitizeDecimalInput(
    hasLeadingPlus ? trimmedStart.slice(1) : raw,
    {
      allowNegative: allowSigned && !hasLeadingPlus,
      maxDecimals: 2,
    },
  );
  return hasLeadingPlus ? `+${sanitized}` : sanitized;
}

function sanitizeRoutineRepsDraft(raw: string): string {
  const dashIndex = raw.indexOf('-');
  if (dashIndex >= 0) {
    const minClean = sanitizeIntegerInput(raw.slice(0, dashIndex));
    const maxClean = sanitizeIntegerInput(raw.slice(dashIndex + 1));
    return `${minClean}-${maxClean}`;
  }
  return sanitizeIntegerInput(raw);
}

function sanitizeRoutineCardioDurationDraft(raw: string): string {
  const colonIndex = raw.indexOf(':');
  if (colonIndex >= 0) {
    const minsClean = sanitizeIntegerInput(raw.slice(0, colonIndex));
    const secsClean = raw
      .slice(colonIndex + 1)
      .replace(/[^0-9]/g, '')
      .slice(0, 2);
    return `${minsClean}:${secsClean}`;
  }
  return sanitizeDecimalInput(raw, { maxDecimals: 2 });
}

function computeSetBadgeLabels(targetSets: readonly RoutineTargetSet[]): string[] {
  let normalIndex = 0;
  const labels: string[] = [];
  for (const setItem of targetSets) {
    if (setItem.setType === 'N') {
      normalIndex += 1;
      labels.push(String(normalIndex));
    } else {
      labels.push(setItem.setType);
    }
  }
  return labels;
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

export function RoutineExerciseEditorCard({
  item,
  exerciseNumber,
  canLinkSuperset,
  supersetBadge,
  globalWeightUnit,
  globalDistanceUnit,
  userBodyWeightKg,
  onOpenExerciseDetail,
  onOpenRestPicker,
  onOpenNoteTypeSheet,
  onRequestLinkSuperset,
  onUnlinkSuperset,
  onRemoveExercise,
  onUpdateScopedNotes,
  onAddSet,
  onRemoveSet,
  onUpdateSet,
  onOpenSetTypePicker,
  onPropagateSetWeight,
  onPropagateSetReps,
  onFieldErrorChange,
}: RoutineExerciseEditorCardProps) {
  const { theme } = useAppTheme();
  const { handleInputFocus, handleInputContentSizeChange } =
    useKeyboardFocusScroll();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  type NoteInputHandle = ComponentRef<typeof TextInput>;
  const itemPinnedNotes =
    item.pinnedNotes !== undefined
      ? item.pinnedNotes
      : (item.exercise.pinnedNotes ?? null);
  const itemTemplateNotes = item.recurringNotes ?? null;

  const nextNoteKeyRef = useRef(0);
  const lastPersistedScopeNotesRef = useRef<{
    pinned: string | null;
    template: string | null;
  }>({
    pinned: itemPinnedNotes,
    template: itemTemplateNotes,
  });
  const noteInputRefs = useRef<Record<string, NoteInputHandle | null>>({});
  const pendingFocusNoteIdRef = useRef<string | null>(null);
  const [noteSlots, setNoteSlots] = useState<ScopedExerciseNote[]>(() =>
    buildScopedExerciseNotes({
      pinnedNotes: itemPinnedNotes,
      templateNotes: itemTemplateNotes,
      sessionNotes: null,
      allowTemplateScope: true,
      idPrefix: 'init-',
    }),
  );

  useEffect(() => {
    const prev = lastPersistedScopeNotesRef.current;
    if (
      itemPinnedNotes === prev.pinned &&
      itemTemplateNotes === prev.template
    ) {
      return;
    }
    lastPersistedScopeNotesRef.current = {
      pinned: itemPinnedNotes,
      template: itemTemplateNotes,
    };
    const prefix = `ext-${nextNoteKeyRef.current++}-`;
    setNoteSlots(
      buildScopedExerciseNotes({
        pinnedNotes: itemPinnedNotes,
        templateNotes: itemTemplateNotes,
        sessionNotes: null,
        allowTemplateScope: true,
        idPrefix: prefix,
      }),
    );
  }, [itemPinnedNotes, itemTemplateNotes]);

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

  const isNotesLimitReached = noteSlots.length >= MAX_EXERCISE_NOTES;

  const persistScopedSlots = (nextSlots: readonly ScopedExerciseNote[]) => {
    const serialized = splitScopedNotesForStorage(nextSlots, {
      allowTemplateScope: true,
    });
    lastPersistedScopeNotesRef.current = {
      pinned: serialized.pinnedNotes,
      template: serialized.templateNotes,
    };
    onUpdateScopedNotes(serialized.pinnedNotes, serialized.templateNotes);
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
        scope: 'template',
        allowTemplateScope: true,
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
    if (nextScope === 'session') {
      return;
    }
    const result = changeScopedNoteType(noteSlots, slotId, nextScope, {
      allowTemplateScope: true,
    });
    if (!result.changed) {
      return;
    }
    setNoteSlots(result.notes);
    persistScopedSlots(result.notes);
  };

  const unit = resolveExerciseWeightUnit(
    item.weightUnitOverride,
    globalWeightUnit,
  );
  const trackingMode = item.exercise.trackingMode;
  const isBodyweight = trackingMode === 'bodyweight';
  const allowSignedLoad = isBodyweight || trackingMode === 'timed';

  const makeDraftKey = (setId: string, field: SetInputField) =>
    `${setId}:${field}`;

  const setFieldValidationError = (
    setId: string,
    field: SetInputField,
    badgeLabel: string,
    error: string | null,
  ) => {
    const key = makeDraftKey(setId, field);
    setFieldErrors((prev) => {
      if (error === null) {
        if (!(key in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (prev[key] === error) {
        return prev;
      }
      return { ...prev, [key]: error };
    });
    onFieldErrorChange?.(
      setId,
      field,
      error ? `${item.exercise.name} (serie ${badgeLabel}): ${error}` : null,
    );
  };

  const clearDraftKey = (setId: string, field: SetInputField) => {
    const key = makeDraftKey(setId, field);
    setDrafts((prev) => {
      if (!(key in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const clearAllSetState = (setId: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const f of ALL_SET_INPUT_FIELDS) {
        delete next[makeDraftKey(setId, f)];
      }
      return next;
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const f of ALL_SET_INPUT_FIELDS) {
        delete next[makeDraftKey(setId, f)];
      }
      return next;
    });
    for (const f of ALL_SET_INPUT_FIELDS) {
      onFieldErrorChange?.(setId, f, null);
    }
  };

  const getFieldText = (setItem: RoutineTargetSet, field: SetInputField): string => {
    const key = makeDraftKey(setItem.id, field);
    if (key in drafts) {
      return drafts[key];
    }

    switch (field) {
      case 'weight':
        return formatWeightInputDisplay(setItem.weightKg, unit, allowSignedLoad);
      case 'reps':
        return formatRepsRangeDisplay(setItem.reps, setItem.repsMax);
      case 'duration':
        return formatRoutineDurationDisplay(
          setItem.durationSec,
          trackingMode === 'cardio' ? 'cardio' : 'timed',
        );
      case 'distance':
        return formatRoutineDistanceDisplay(
          setItem.distanceM,
          globalDistanceUnit,
        );
    }
  };

  const hasFieldError = (setId: string, field: SetInputField): boolean =>
    Boolean(fieldErrors[makeDraftKey(setId, field)]);

  const commitAndPropagateWeight = (
    setItem: RoutineTargetSet,
    nextWeightKg: number | null,
  ) => {
    const cascadeTargetIds = selectSetCascadeTargetSetIds(
      item.targetSets.map((s, idx) => ({
        id: s.id,
        setOrder: idx,
        setType: s.setType,
        isCompleted: false,
      })),
      setItem.id,
    );

    if (onPropagateSetWeight) {
      onPropagateSetWeight(setItem.id, nextWeightKg);
    } else {
      onUpdateSet(setItem.id, { weightKg: nextWeightKg });
      for (const targetId of cascadeTargetIds) {
        onUpdateSet(targetId, { weightKg: nextWeightKg });
      }
    }

    for (const targetId of cascadeTargetIds) {
      clearDraftKey(targetId, 'weight');
      setFieldValidationError(targetId, 'weight', '', null);
    }
  };

  const commitAndPropagateReps = (
    setItem: RoutineTargetSet,
    nextReps: number | null,
    nextRepsMax: number | null,
  ) => {
    const cascadeTargetIds = selectSetCascadeTargetSetIds(
      item.targetSets.map((s, idx) => ({
        id: s.id,
        setOrder: idx,
        setType: s.setType,
        isCompleted: false,
      })),
      setItem.id,
    );

    if (onPropagateSetReps) {
      onPropagateSetReps(setItem.id, nextReps, nextRepsMax);
    } else {
      onUpdateSet(setItem.id, { reps: nextReps, repsMax: nextRepsMax });
      for (const targetId of cascadeTargetIds) {
        onUpdateSet(targetId, { reps: nextReps, repsMax: nextRepsMax });
      }
    }

    for (const targetId of cascadeTargetIds) {
      clearDraftKey(targetId, 'reps');
      setFieldValidationError(targetId, 'reps', '', null);
    }
  };

  const handleWeightChange = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
    text: string,
  ) => {
    const cleaned = sanitizeRoutineWeightDraft(text, allowSignedLoad);
    const key = makeDraftKey(setItem.id, 'weight');
    setDrafts((prev) => ({ ...prev, [key]: cleaned }));

    if (cleaned.trim().length === 0) {
      setFieldValidationError(setItem.id, 'weight', badgeLabel, null);
      commitAndPropagateWeight(setItem, null);
      return;
    }

    if (isIncompleteWeightDraft(cleaned)) {
      setFieldValidationError(setItem.id, 'weight', badgeLabel, null);
      return;
    }

    const result = validateRoutineWeightDraft(cleaned, {
      trackingMode,
      weightUnit: unit,
      userBodyWeightKg,
    });
    if (result.ok) {
      commitAndPropagateWeight(setItem, result.value);
      setFieldValidationError(setItem.id, 'weight', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'weight', badgeLabel, result.error);
    }
  };

  const handleWeightBlur = (setItem: RoutineTargetSet, badgeLabel: string) => {
    const key = makeDraftKey(setItem.id, 'weight');
    if (!(key in drafts)) {
      return;
    }
    const raw = drafts[key];
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed === '+' || trimmed === '-') {
      commitAndPropagateWeight(setItem, null);
      clearDraftKey(setItem.id, 'weight');
      setFieldValidationError(setItem.id, 'weight', badgeLabel, null);
      return;
    }

    const effectiveRaw =
      trimmed.endsWith(',') || trimmed.endsWith('.')
        ? trimmed.slice(0, -1)
        : raw;

    const result = validateRoutineWeightDraft(effectiveRaw, {
      trackingMode,
      weightUnit: unit,
      userBodyWeightKg,
    });
    if (result.ok) {
      commitAndPropagateWeight(setItem, result.value);
      clearDraftKey(setItem.id, 'weight');
      setFieldValidationError(setItem.id, 'weight', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'weight', badgeLabel, result.error);
    }
  };

  const handleRepsChange = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
    text: string,
  ) => {
    const cleaned = sanitizeRoutineRepsDraft(text);
    const key = makeDraftKey(setItem.id, 'reps');
    setDrafts((prev) => ({ ...prev, [key]: cleaned }));

    if (cleaned.trim().length === 0) {
      setFieldValidationError(setItem.id, 'reps', badgeLabel, null);
      commitAndPropagateReps(setItem, null, null);
      return;
    }

    if (isIncompleteRepsRangeDraft(cleaned)) {
      setFieldValidationError(setItem.id, 'reps', badgeLabel, null);
      return;
    }

    const result = validateRoutineRepsRangeDraft(cleaned);
    if (result.ok) {
      commitAndPropagateReps(setItem, result.value.reps, result.value.repsMax);
      setFieldValidationError(setItem.id, 'reps', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'reps', badgeLabel, result.error);
    }
  };

  const handleRepsBlur = (setItem: RoutineTargetSet, badgeLabel: string) => {
    const key = makeDraftKey(setItem.id, 'reps');
    if (!(key in drafts)) {
      return;
    }
    const raw = drafts[key];
    const trimmed = raw.trim();
    const effectiveRaw = isIncompleteRepsRangeDraft(trimmed)
      ? trimmed.slice(0, -1)
      : raw;
    const result = validateRoutineRepsRangeDraft(effectiveRaw);
    if (result.ok) {
      commitAndPropagateReps(setItem, result.value.reps, result.value.repsMax);
      clearDraftKey(setItem.id, 'reps');
      setFieldValidationError(setItem.id, 'reps', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'reps', badgeLabel, result.error);
    }
  };

  const handleDurationChange = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
    text: string,
  ) => {
    const mode = trackingMode === 'cardio' ? 'cardio' : 'timed';
    const cleaned =
      mode === 'cardio'
        ? sanitizeRoutineCardioDurationDraft(text)
        : sanitizeIntegerInput(text);
    const key = makeDraftKey(setItem.id, 'duration');
    setDrafts((prev) => ({ ...prev, [key]: cleaned }));

    const result = validateRoutineDurationDraft(cleaned, mode);
    if (result.ok) {
      onUpdateSet(setItem.id, { durationSec: result.value });
      setFieldValidationError(setItem.id, 'duration', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'duration', badgeLabel, result.error);
    }
  };

  const handleDurationBlur = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
  ) => {
    const key = makeDraftKey(setItem.id, 'duration');
    if (!(key in drafts)) {
      return;
    }
    const mode = trackingMode === 'cardio' ? 'cardio' : 'timed';
    const result = validateRoutineDurationDraft(drafts[key], mode);
    if (result.ok) {
      onUpdateSet(setItem.id, { durationSec: result.value });
      clearDraftKey(setItem.id, 'duration');
      setFieldValidationError(setItem.id, 'duration', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'duration', badgeLabel, result.error);
    }
  };

  const handleDistanceChange = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
    text: string,
  ) => {
    const cleaned = sanitizeDecimalInput(text, { maxDecimals: 2 });
    const key = makeDraftKey(setItem.id, 'distance');
    setDrafts((prev) => ({ ...prev, [key]: cleaned }));

    const result = validateRoutineDistanceDraft(cleaned, globalDistanceUnit);
    if (result.ok) {
      onUpdateSet(setItem.id, { distanceM: result.value });
      setFieldValidationError(setItem.id, 'distance', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'distance', badgeLabel, result.error);
    }
  };

  const handleDistanceBlur = (
    setItem: RoutineTargetSet,
    badgeLabel: string,
  ) => {
    const key = makeDraftKey(setItem.id, 'distance');
    if (!(key in drafts)) {
      return;
    }
    const result = validateRoutineDistanceDraft(
      drafts[key],
      globalDistanceUnit,
    );
    if (result.ok) {
      onUpdateSet(setItem.id, { distanceM: result.value });
      clearDraftKey(setItem.id, 'distance');
      setFieldValidationError(setItem.id, 'distance', badgeLabel, null);
    } else {
      setFieldValidationError(setItem.id, 'distance', badgeLabel, result.error);
    }
  };

  const handleOpenExerciseMenu = () => {
    triggerLightHaptic();
    const options: ActionSheetOption[] = [];

    if (item.supersetGroupId) {
      options.push({
        label: 'Scollega Superserie',
        onPress: () => onUnlinkSuperset(item.id),
      });
    } else if (canLinkSuperset) {
      options.push({
        label: 'Collega in Superserie',
        onPress: () => onRequestLinkSuperset(item.id),
      });
    }

    options.push({
      label: 'Rimuovi esercizio',
      destructive: true,
      onPress: onRemoveExercise,
    });

    showNativeActionMenu({
      title: item.exercise.name,
      options,
    });
  };

  const renderColumnHeaders = () => {
    let col1 = `CARICO (${unit.toUpperCase()})`;
    let col2 = 'RIP / RANGE';

    if (trackingMode === 'bodyweight') {
      col1 = `±${unit.toUpperCase()} (OPZ.)`;
      col2 = 'RIP / RANGE';
    } else if (trackingMode === 'timed') {
      col1 = 'SECONDI';
      col2 = `CARICO (${unit.toUpperCase()})`;
    } else if (trackingMode === 'cardio') {
      col1 = 'TEMPO (MM:SS)';
      col2 = `DIST (${globalDistanceUnit.toUpperCase()})`;
    }

    return (
      <View style={styles.tableHeaderRow}>
        <Text
          style={[
            typography.micro,
            styles.colSetHeader,
            { color: theme.text.muted },
          ]}
        >
          SERIE
        </Text>
        <Text
          style={[
            typography.micro,
            styles.colInputHeader,
            { color: theme.text.muted },
          ]}
        >
          {col1}
        </Text>
        <Text
          style={[
            typography.micro,
            styles.colInputHeader,
            { color: theme.text.muted },
          ]}
        >
          {col2}
        </Text>
        <View style={styles.colDeleteHeader} />
      </View>
    );
  };

  const setBadgeLabels = computeSetBadgeLabels(item.targetSets);
  const activeCardError = (() => {
    for (const setItem of item.targetSets) {
      for (const f of ALL_SET_INPUT_FIELDS) {
        const err = fieldErrors[makeDraftKey(setItem.id, f)];
        if (err) {
          return err;
        }
      }
    }
    return null;
  })();

  return (
    <SurfaceCard contentStyle={styles.cardInner}>
      {/* Exercise Card Header */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => onOpenExerciseDetail(item.exerciseId)}
          accessibilityRole="button"
          accessibilityLabel={`Dettagli ${item.exercise.name}`}
          style={styles.titlePressable}
        >
          <View style={styles.titleRow}>
            {exerciseNumber !== undefined ? (
              <View
                style={[
                  styles.exerciseNumberBadge,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                  },
                ]}
              >
                <MonoText
                  variant="micro"
                  color={theme.text.secondary}
                  style={styles.exerciseNumberText}
                >
                  {exerciseNumber}
                </MonoText>
              </View>
            ) : null}
            <ExerciseThumbnail exercise={item.exercise} size={36} />
            <View style={styles.titleBadgeLine}>
              {supersetBadge ? (
                <View
                  style={[
                    styles.supersetBadge,
                    { backgroundColor: theme.accent.restSoft },
                  ]}
                >
                  <MonoText
                    variant="micro"
                    color={theme.accent.rest}
                    style={styles.supersetBadgeText}
                  >
                    {supersetBadge.label}
                  </MonoText>
                </View>
              ) : null}

              <Text
                numberOfLines={2}
                style={[
                  typography.cardTitle,
                  styles.exerciseTitle,
                  { color: theme.text.primary },
                ]}
              >
                {item.exercise.name}
              </Text>
            </View>
          </View>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            onPress={handleOpenExerciseMenu}
            accessibilityRole="button"
            accessibilityLabel={`Opzioni per ${item.exercise.name}`}
            style={({ pressed }) => [
              styles.menuButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="ellipsis"
              size={16}
              color={theme.text.secondary}
              weight="semibold"
            />
          </Pressable>
        </View>
      </View>

      {/* Compact Quick Controls below title: Rest Time + Add Note */}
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
              isNotesLimitReached ? theme.text.muted : theme.text.secondary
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

      {/* Borderless Swipe-to-Delete Exercise Notes (pinned + template, max 5) */}
      {noteSlots.length > 0 ? (
        <View style={styles.notesListSection}>
          {noteSlots.map((slot, noteIdx) => (
            <ExerciseNoteSwipeRow
              key={slot.id}
              swipeKey={`routine-note:${item.id}:${slot.id}`}
              slot={slot}
              noteIndex={noteIdx}
              disabled={false}
              inputRef={(ref) => {
                noteInputRefs.current[slot.id] = ref;
              }}
              onFocusNote={(event) =>
                handleInputFocus(noteInputRefs.current[slot.id] ?? event)
              }
              onNoteContentSizeChange={(event) =>
                handleInputContentSizeChange(
                  noteInputRefs.current[slot.id] ?? event,
                )
              }
              onPressTypeIcon={() =>
                onOpenNoteTypeSheet(slot.id, slot.scope, (nextScope) =>
                  handleChangeNoteSlotScope(slot.id, nextScope),
                )
              }
              onChangeText={(text) => handleChangeNoteSlot(slot.id, text)}
              onRequestDelete={() => handleRemoveNoteSlot(slot.id)}
            />
          ))}
        </View>
      ) : null}

      {/* Planned Sets Table */}
      <View style={styles.tableWrap}>
        {renderColumnHeaders()}

        <View style={styles.rowsStack}>
          {item.targetSets.map((setItem, index) => {
            const badgeColors = theme.setBadges[setItem.setType];
            const badgeLabel = setBadgeLabels[index] ?? setItem.setType;
            const canDeleteSet = item.targetSets.length > 1;

            return (
              <View key={setItem.id}>
                <View style={styles.setRow}>
                  {/* Set Type / Index Badge */}
                <Pressable
                  onPress={() => {
                    triggerLightHaptic();
                    onOpenSetTypePicker(setItem);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Tipo serie ${setItem.setType}`}
                  style={({ pressed }) => [
                    styles.setTypeButton,
                    {
                      backgroundColor: badgeColors.bg,
                      opacity: pressed ? 0.74 : 1,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={badgeColors.text}
                    style={styles.setBadgeText}
                  >
                    {badgeLabel}
                  </MonoText>
                </Pressable>

                {/* Adaptive Input Columns */}
                {trackingMode === 'strength' ||
                trackingMode === 'dumbbell' ||
                trackingMode === 'bodyweight' ? (
                  <>
                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'weight')}
                      onChangeText={(text) =>
                        handleWeightChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleWeightBlur(setItem, badgeLabel)}
                      placeholder={isBodyweight ? 'BW' : '—'}
                      placeholderTextColor={theme.text.muted}
                      keyboardType={
                        allowSignedLoad
                          ? 'numbers-and-punctuation'
                          : 'decimal-pad'
                      }
                      selectTextOnFocus
                      accessibilityLabel={`Carico serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'weight')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'weight')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'reps')}
                      onChangeText={(text) =>
                        handleRepsChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleRepsBlur(setItem, badgeLabel)}
                      placeholder="8-10"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="numbers-and-punctuation"
                      selectTextOnFocus
                      accessibilityLabel={`Ripetizioni serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'reps')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'reps')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </>
                ) : trackingMode === 'timed' ? (
                  <>
                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'duration')}
                      onChangeText={(text) =>
                        handleDurationChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleDurationBlur(setItem, badgeLabel)}
                      placeholder="45"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="number-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Durata secondi serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'duration')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'duration')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'weight')}
                      onChangeText={(text) =>
                        handleWeightChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleWeightBlur(setItem, badgeLabel)}
                      placeholder="—"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="numbers-and-punctuation"
                      selectTextOnFocus
                      accessibilityLabel={`Carico opzionale serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'weight')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'weight')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </>
                ) : (
                  <>
                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'duration')}
                      onChangeText={(text) =>
                        handleDurationChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleDurationBlur(setItem, badgeLabel)}
                      placeholder="20:00"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="numbers-and-punctuation"
                      selectTextOnFocus
                      accessibilityLabel={`Tempo cardio serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'duration')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'duration')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <KeyboardAwareTextInput
                      value={getFieldText(setItem, 'distance')}
                      onChangeText={(text) =>
                        handleDistanceChange(setItem, badgeLabel, text)
                      }
                      onBlur={() => handleDistanceBlur(setItem, badgeLabel)}
                      placeholder="5,0"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Distanza cardio serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: hasFieldError(setItem.id, 'distance')
                            ? theme.accent.danger
                            : theme.surface.border,
                          borderWidth: hasFieldError(setItem.id, 'distance')
                            ? 1
                            : 0.5,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </>
                )}

                {/* Quick Remove Set Button */}
                <Pressable
                  onPress={() => {
                    if (!canDeleteSet) {
                      return;
                    }
                    triggerLightHaptic();
                    clearAllSetState(setItem.id);
                    onRemoveSet(setItem.id);
                  }}
                  disabled={!canDeleteSet}
                  accessibilityRole="button"
                  accessibilityLabel={`Rimuovi serie ${badgeLabel}`}
                  accessibilityState={{ disabled: !canDeleteSet }}
                  style={({ pressed }) => [
                    styles.removeSetButton,
                    {
                      opacity: !canDeleteSet ? 0.25 : pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="minus.circle"
                    size={18}
                    color={theme.text.muted}
                    weight="medium"
                  />
                </Pressable>
                </View>
                {index < item.targetSets.length - 1 ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.setRowDivider,
                      { backgroundColor: theme.surface.divider },
                    ]}
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        {activeCardError ? (
          <View
            style={[
              styles.inlineErrorBanner,
              {
                backgroundColor: theme.accent.dangerSoft,
                borderColor: theme.accent.danger,
              },
            ]}
          >
            <Text style={[typography.caption, { color: theme.accent.danger }]}>
              {activeCardError}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Add Set Footer Button */}
      <Pressable
        onPress={() => {
          triggerLightHaptic();
          onAddSet();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Aggiungi serie a ${item.exercise.name}`}
        style={({ pressed }) => [
          styles.addSetButton,
          {
            backgroundColor: theme.surface.cardSubtle,
            opacity: pressed ? 0.76 : 1,
          },
        ]}
      >
        <AppSymbol
          name="plus"
          size={14}
          color={theme.accent.positive}
          weight="bold"
        />
        <Text
          style={[
            typography.caption,
            styles.addSetLabel,
            { color: theme.accent.positive },
          ]}
        >
          Aggiungi serie
        </Text>
      </Pressable>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  cardInner: {
    padding: 14,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titlePressable: {
    flex: 1,
    minHeight: touchTargets.min,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  exerciseNumberBadge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: radii.badge,
    ...continuousCurve,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseNumberText: {
    fontWeight: '700',
  },
  titleBadgeLine: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flexWrap: 'wrap',
  },
  supersetBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  supersetBadgeText: {
    fontWeight: '700',
  },
  exerciseTitle: {
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  menuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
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
  notesListSection: {
    gap: 2,
  },
  tableWrap: {
    gap: 3,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  colSetHeader: {
    width: touchTargets.min,
    textAlign: 'center',
  },
  colInputHeader: {
    flex: 1,
    textAlign: 'center',
  },
  colDeleteHeader: {
    width: touchTargets.min,
  },
  rowsStack: {
    gap: 0,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  setRowDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
    marginVertical: 2,
  },
  setTypeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setBadgeText: {
    fontWeight: '700',
  },
  metricInput: {
    flex: 1,
    height: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: 6,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  removeSetButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSetButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  addSetLabel: {
    fontWeight: '700',
  },
  inlineErrorBanner: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
  },
});
