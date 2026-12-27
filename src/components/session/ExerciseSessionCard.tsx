import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import {
  type BlurFieldTarget,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardAccessory';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { NoteTypeIcon } from '@/components/ui/NoteTypeIcon';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  DEFAULT_EXERCISE_NOTE_SCOPE,
  MAX_EXERCISE_NOTES,
  MAX_EXERCISE_NOTE_LENGTH,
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
  formatRirBadgeLabel,
  formatWeightInputDisplay,
  parseWeightInputToKg,
  type SupersetBadgeInfo,
} from '@/domain/sessionTools';
import {
  kmToMeters,
  metersToKm,
  metersToMi,
  miToMeters,
  resolveExerciseWeightUnit,
  roundClean,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import {
  isIncompleteWeightDraft,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
  validateDistanceM,
  validateDurationSec,
  validateIntensity,
  validateLoadKg,
  validateReps,
} from '@/domain/validation';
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
  Exercise,
  PreviousSetReference,
  SessionExerciseItem,
  SessionSet,
  Side,
} from '@/types/domain';

const SWIPE_ACTION_WIDTH = 52;
const SWIPE_OPEN_THRESHOLD = 26;
const COMPACT_CELL_HEIGHT = 37;
const COMPACT_SET_COL_WIDTH = 38;
const COMPACT_CHECK_COL_WIDTH = 42;
const COMPACT_UNILATERAL_CLUSTER_WIDTH = COMPACT_SET_COL_WIDTH * 2 + 4;

type SwipeRowCloser = () => void;
const openSwipeRegistry = new Map<string, SwipeRowCloser>();

function registerOpenSwipeRow(setId: string, close: SwipeRowCloser): void {
  for (const [id, closeOther] of openSwipeRegistry.entries()) {
    if (id !== setId) {
      closeOther();
      openSwipeRegistry.delete(id);
    }
  }
  openSwipeRegistry.set(setId, close);
}

function unregisterOpenSwipeRow(setId: string): void {
  openSwipeRegistry.delete(setId);
}

function closeAllOpenSwipeRows(exceptSetId?: string): void {
  for (const [id, closeRow] of openSwipeRegistry.entries()) {
    if (id !== exceptSetId) {
      closeRow();
      openSwipeRegistry.delete(id);
    }
  }
}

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

function triggerMediumHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

function triggerErrorHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {},
    );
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

function sanitizeWeightDraft(raw: string, allowSigned: boolean): string {
  const trimmedStart = raw.trimStart();
  const hasLeadingPlus = allowSigned && trimmedStart.startsWith('+');
  const sanitized = sanitizeDecimalInput(
    hasLeadingPlus ? trimmedStart.slice(1) : raw,
    {
      allowNegative: allowSigned && !hasLeadingPlus,
      maxDecimals: 2,
    },
  );
  if (hasLeadingPlus) {
    return `+${sanitized}`;
  }
  return sanitized;
}

function sanitizeCardioDurationDraft(raw: string): string {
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

function parseDecimalInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (trimmed === '.') {
    return { valid: false, value: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: roundClean(parsed, 2) };
}

function formatCardioDuration(durationSec: number | null): string {
  if (durationSec === null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  const totalSec = Math.round(durationSec);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseCardioDurationToSec(
  raw: string,
): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, value: null };
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2) {
      return { valid: false, value: null };
    }
    const minsRaw = parts[0].trim();
    const secsRaw = parts[1].trim();
    if (secsRaw.length === 0) {
      return { valid: false, value: null };
    }
    const mins = minsRaw.length === 0 ? 0 : Number.parseInt(minsRaw, 10);
    const secs = Number.parseInt(secsRaw, 10);
    if (
      !Number.isFinite(mins) ||
      !Number.isFinite(secs) ||
      mins < 0 ||
      secs < 0 ||
      secs > 59
    ) {
      return { valid: false, value: null };
    }
    return { valid: true, value: mins * 60 + secs };
  }

  const parsedMinutes = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsedMinutes) || parsedMinutes < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Math.round(parsedMinutes * 60) };
}

function formatDistanceDisplay(
  distanceM: number | null,
  unit: DistanceUnit,
): string {
  if (distanceM === null || !Number.isFinite(distanceM) || distanceM <= 0) {
    return '';
  }
  const converted =
    unit === 'mi' ? metersToMi(distanceM, 2) : metersToKm(distanceM, 2);
  return String(converted);
}

function formatPreviousMicroText(
  prev: PreviousSetReference | undefined,
  exercise: Exercise,
  weightUnit: WeightUnit,
  distanceUnit: DistanceUnit,
): string | null {
  if (!prev) {
    return null;
  }

  switch (exercise.trackingMode) {
    case 'strength':
    case 'dumbbell': {
      const w = formatWeightInputDisplay(prev.weightKg, weightUnit, false);
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (w && r) {
        return `${w} ${weightUnit} × ${r}`;
      }
      if (r) {
        return `× ${r}`;
      }
      return w ? `${w} ${weightUnit}` : null;
    }

    case 'bodyweight': {
      const r = prev.reps !== null ? String(prev.reps) : '';
      if (prev.weightKg !== null && prev.weightKg !== 0) {
        const w = formatWeightInputDisplay(prev.weightKg, weightUnit, true);
        return r ? `${w} ${weightUnit} × ${r}` : `${w} ${weightUnit}`;
      }
      return r ? `BW × ${r}` : null;
    }

    case 'timed': {
      const sec = prev.durationSec !== null ? `${prev.durationSec}s` : '';
      if (prev.weightKg !== null && prev.weightKg !== 0) {
        const w = formatWeightInputDisplay(prev.weightKg, weightUnit, true);
        return sec ? `${w} ${weightUnit} · ${sec}` : `${w} ${weightUnit}`;
      }
      return sec || null;
    }

    case 'cardio': {
      const dur = formatCardioDuration(prev.durationSec);
      const dist = formatDistanceDisplay(prev.distanceM, distanceUnit);
      if (dur && dist) {
        return `${dur} · ${dist} ${distanceUnit}`;
      }
      if (dur) {
        return dur;
      }
      if (dist) {
        return `${dist} ${distanceUnit}`;
      }
      return null;
    }
  }
}

function getNextUnilateralSide(current: Side): Side {
  if (current === 'left') {
    return 'right';
  }
  return 'left';
}

function getSideBadgeLabel(side: Side): string {
  if (side === 'left') {
    return 'SX';
  }
  if (side === 'right') {
    return 'DX';
  }
  return '2L';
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

interface SetRowItemProps {
  sessionExerciseId: string;
  setItem: SessionSet;
  displayIndex: number;
  previousSet: PreviousSetReference | undefined;
  exercise: Exercise;
  weightUnit: WeightUnit;
  distanceUnit: DistanceUnit;
  userBodyWeightKg: number | null;
  disabled: boolean;
  toolbarSync: ToolbarDraftSync | null;
  onFocusInput: (input: Omit<FocusedSessionInput, 'focusToken'>) => number;
  onBlurInput: (target: BlurFieldTarget) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenSetTypeSheet: () => void;
  onOpenRirMenu: () => void;
  onToggleSide: () => void;
  onUpdateFields: (patch: SetFieldPatch) => void;
  onCommitWeight: (weightKg: number | null, propagateDown: boolean) => void;
  onCommitReps: (reps: number | null, propagateDown: boolean) => void;
  onToggleCompleted: () => void;
  onRequestDelete: () => void;
  onValidationError: (message: string) => void;
}

const SetRowItem = memo(function SetRowItem({
  sessionExerciseId,
  setItem,
  displayIndex,
  previousSet,
  exercise,
  weightUnit,
  distanceUnit,
  userBodyWeightKg,
  disabled,
  toolbarSync,
  onFocusInput,
  onBlurInput,
  onDraftChange,
  onOpenSetTypeSheet,
  onOpenRirMenu,
  onToggleSide,
  onUpdateFields,
  onCommitWeight,
  onCommitReps,
  onToggleCompleted,
  onRequestDelete,
  onValidationError,
}: SetRowItemProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReduceMotion();
  const mode = exercise.trackingMode;
  const isBodyweight = mode === 'bodyweight';
  const isTimed = mode === 'timed';
  const isCardio = mode === 'cardio';
  const allowSignedLoad = isBodyweight || isTimed;
  const isChildRow = setItem.parentSetId !== null;

  type TextInputHandle = ComponentRef<typeof TextInput>;
  const weightInputRef = useRef<TextInputHandle>(null);
  const repsInputRef = useRef<TextInputHandle>(null);
  const durationInputRef = useRef<TextInputHandle>(null);
  const distanceInputRef = useRef<TextInputHandle>(null);
  const intensityInputRef = useRef<TextInputHandle>(null);
  const fieldFocusTokensRef = useRef<
    Partial<Record<SessionInputField, number>>
  >({});

  const [weightDraftState, setWeightDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [repsDraftState, setRepsDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [durationDraftState, setDurationDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [distanceDraftState, setDistanceDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [intensityDraftState, setIntensityDraftState] = useState<{
    text: string;
    baseSyncSeq: number;
  }>({ text: '', baseSyncSeq: 0 });
  const [focusedField, setFocusedField] = useState<SessionInputField | null>(
    null,
  );
  const [invalidDrafts, setInvalidDrafts] = useState<
    Partial<Record<SessionInputField, { text: string; error: string }>>
  >({});
  const weightDirtyRef = useRef(false);
  const repsDirtyRef = useRef(false);
  const prevExternalWeightRef = useRef(setItem.weightKg);
  const prevExternalRepsRef = useRef(setItem.reps);

  useEffect(() => {
    if (prevExternalWeightRef.current !== setItem.weightKg) {
      prevExternalWeightRef.current = setItem.weightKg;
      if (focusedField !== 'weight') {
        setInvalidDrafts((prev) => {
          if (!('weight' in prev)) {
            return prev;
          }
          const next = { ...prev };
          delete next.weight;
          return next;
        });
      }
    }
  }, [setItem.weightKg, focusedField]);

  useEffect(() => {
    if (prevExternalRepsRef.current !== setItem.reps) {
      prevExternalRepsRef.current = setItem.reps;
      if (focusedField !== 'reps') {
        setInvalidDrafts((prev) => {
          if (!('reps' in prev)) {
            return prev;
          }
          const next = { ...prev };
          delete next.reps;
          return next;
        });
      }
    }
  }, [setItem.reps, focusedField]);

  // Swipe-to-reveal trash action (delete ONLY on tap, zero auto-delete)
  const translateX = useSharedValue(0);
  const swipeStartX = useSharedValue(0);

  const closeSwipeRow = () => {
    translateX.value = reduceMotion ? 0 : withTiming(0, { duration: 160 });
    unregisterOpenSwipeRow(setItem.id);
  };

  useEffect(() => {
    return () => {
      unregisterOpenSwipeRow(setItem.id);
    };
  }, [setItem.id]);

  const handleSwipeBegin = () => {
    closeAllOpenSwipeRows(setItem.id);
  };

  const handleSwipeSnapOpen = () => {
    registerOpenSwipeRow(setItem.id, closeSwipeRow);
  };

  const handleSwipeSnapClosed = () => {
    unregisterOpenSwipeRow(setItem.id);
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

  const currentSyncSeq = toolbarSync?.seq ?? 0;

  const activeWeightDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'weight' &&
    toolbarSync.seq > weightDraftState.baseSyncSeq
      ? toolbarSync.text
      : weightDraftState.text;

  const activeRepsDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'reps' &&
    toolbarSync.seq > repsDraftState.baseSyncSeq
      ? toolbarSync.text
      : repsDraftState.text;

  const activeDurationDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'duration' &&
    toolbarSync.seq > durationDraftState.baseSyncSeq
      ? toolbarSync.text
      : durationDraftState.text;

  const activeDistanceDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'distance' &&
    toolbarSync.seq > distanceDraftState.baseSyncSeq
      ? toolbarSync.text
      : distanceDraftState.text;

  const activeIntensityDraft =
    toolbarSync &&
    toolbarSync.setId === setItem.id &&
    toolbarSync.field === 'intensity' &&
    toolbarSync.seq > intensityDraftState.baseSyncSeq
      ? toolbarSync.text
      : intensityDraftState.text;

  const externalWeightText = formatWeightInputDisplay(
    setItem.weightKg,
    weightUnit,
    allowSignedLoad,
  );
  const externalRepsText =
    setItem.reps !== null ? String(setItem.reps) : '';
  const externalDurationText = isCardio
    ? formatCardioDuration(setItem.durationSec)
    : setItem.durationSec !== null
      ? String(setItem.durationSec)
      : '';
  const externalDistanceText = formatDistanceDisplay(
    setItem.distanceM,
    distanceUnit,
  );
  const externalIntensityText =
    setItem.intensityValue !== null ? String(setItem.intensityValue) : '';

  const weightText =
    focusedField === 'weight'
      ? activeWeightDraft
      : (invalidDrafts.weight?.text ?? externalWeightText);
  const repsText =
    focusedField === 'reps'
      ? activeRepsDraft
      : (invalidDrafts.reps?.text ?? externalRepsText);
  const durationText =
    focusedField === 'duration'
      ? activeDurationDraft
      : (invalidDrafts.duration?.text ?? externalDurationText);
  const distanceText =
    focusedField === 'distance'
      ? activeDistanceDraft
      : (invalidDrafts.distance?.text ?? externalDistanceText);
  const intensityText =
    focusedField === 'intensity'
      ? activeIntensityDraft
      : (invalidDrafts.intensity?.text ?? externalIntensityText);

  const badgeColors = theme.setBadges[setItem.setType];
  const badgeLabel =
    setItem.setType === 'N' ? String(displayIndex) : setItem.setType;
  const hasPr =
    setItem.isCompleted &&
    (setItem.isPrWeight || setItem.isPrE1rm || setItem.isPrSetVolume);
  const hasRir = setItem.rir !== null && Number.isFinite(setItem.rir);

  const previousMicroText = !isChildRow
    ? formatPreviousMicroText(previousSet, exercise, weightUnit, distanceUnit)
    : null;

  const setFieldInvalidDraft = (
    field: SessionInputField,
    invalid: { text: string; error: string } | null,
  ) => {
    setInvalidDrafts((prev) => {
      if (invalid === null) {
        if (!(field in prev)) {
          return prev;
        }
        const next = { ...prev };
        delete next[field];
        return next;
      }
      const cur = prev[field];
      if (cur && cur.text === invalid.text && cur.error === invalid.error) {
        return prev;
      }
      return { ...prev, [field]: invalid };
    });
  };

  const evaluateWeightDraft = (
    raw: string,
    normalizeTrailing: boolean,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    const isBareSymbol =
      trimmed === '+' ||
      trimmed === '-' ||
      trimmed === '.' ||
      trimmed === ',' ||
      trimmed === '+.' ||
      trimmed === '+,' ||
      trimmed === '-.' ||
      trimmed === '-,';
    if (trimmed.length === 0 || (normalizeTrailing && isBareSymbol)) {
      return { ok: true, value: null };
    }
    if (isBareSymbol) {
      return { ok: false, error: 'Carico: inserisci un valore valido.' };
    }
    const effectiveRaw =
      normalizeTrailing && (trimmed.endsWith(',') || trimmed.endsWith('.'))
        ? trimmed.slice(0, -1)
        : trimmed;
    const parsed = parseWeightInputToKg(effectiveRaw, weightUnit, allowSignedLoad);
    if (!parsed.valid || parsed.value === null) {
      return { ok: false, error: 'Carico: valore non valido.' };
    }
    return validateLoadKg(parsed.value, {
      trackingMode: mode,
      userBodyWeightKg,
    });
  };

  const evaluateRepsDraft = (
    raw: string,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return { ok: true, value: null };
    }
    return validateReps(trimmed);
  };

  const evaluateDurationDraft = (
    raw: string,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return { ok: true, value: null };
    }
    if (isCardio) {
      const parsed = parseCardioDurationToSec(trimmed);
      if (!parsed.valid || parsed.value === null) {
        return {
          ok: false,
          error: 'Durata: usa il formato MM:SS oppure i minuti.',
        };
      }
      return validateDurationSec(parsed.value);
    }
    return validateDurationSec(trimmed);
  };

  const evaluateDistanceDraft = (
    raw: string,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return { ok: true, value: null };
    }
    const parsed = parseDecimalInput(trimmed);
    if (!parsed.valid || parsed.value === null) {
      return { ok: false, error: 'Distanza: valore non valido.' };
    }
    const meters =
      distanceUnit === 'mi'
        ? miToMeters(parsed.value, 1)
        : kmToMeters(parsed.value, 1);
    return validateDistanceM(meters);
  };

  const evaluateIntensityDraft = (
    raw: string,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return { ok: true, value: null };
    }
    return validateIntensity(trimmed);
  };

  const commitWeightDraft = (
    raw: string,
    treatBareSignAsEmpty: boolean,
    wasEdited: boolean,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const validation = evaluateWeightDraft(raw, treatBareSignAsEmpty);
    if (!validation.ok) {
      setFieldInvalidDraft('weight', {
        text: raw,
        error: validation.error,
      });
      return validation;
    }

    setFieldInvalidDraft('weight', null);
    const valueChanged = validation.value !== setItem.weightKg;
    if (wasEdited || valueChanged) {
      onCommitWeight(validation.value, true);
      weightDirtyRef.current = false;
    }
    return validation;
  };

  const handleWeightFocus = () => {
    closeAllOpenSwipeRows();
    weightDirtyRef.current = false;
    const initialDraft = invalidDrafts.weight?.text ?? externalWeightText;
    setWeightDraftState({
      text: initialDraft,
      baseSyncSeq: currentSyncSeq,
    });
    setFocusedField('weight');
    fieldFocusTokensRef.current.weight = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'weight',
      draftText: initialDraft,
    });
  };

  const reassertFieldActive = (field: SessionInputField) => {
    if (disabled) {
      return;
    }
    const currentDraft =
      field === 'weight'
        ? focusedField === 'weight'
          ? activeWeightDraft
          : (invalidDrafts.weight?.text ?? externalWeightText)
        : field === 'reps'
          ? focusedField === 'reps'
            ? activeRepsDraft
            : (invalidDrafts.reps?.text ?? externalRepsText)
          : field === 'duration'
            ? focusedField === 'duration'
              ? activeDurationDraft
              : (invalidDrafts.duration?.text ?? externalDurationText)
            : field === 'distance'
              ? focusedField === 'distance'
                ? activeDistanceDraft
                : (invalidDrafts.distance?.text ?? externalDistanceText)
              : focusedField === 'intensity'
                ? activeIntensityDraft
                : (invalidDrafts.intensity?.text ?? externalIntensityText);

    if (focusedField !== field) {
      if (field === 'weight') {
        setWeightDraftState({ text: currentDraft, baseSyncSeq: currentSyncSeq });
      } else if (field === 'reps') {
        setRepsDraftState({ text: currentDraft, baseSyncSeq: currentSyncSeq });
      } else if (field === 'duration') {
        setDurationDraftState({ text: currentDraft, baseSyncSeq: currentSyncSeq });
      } else if (field === 'distance') {
        setDistanceDraftState({ text: currentDraft, baseSyncSeq: currentSyncSeq });
      } else {
        setIntensityDraftState({ text: currentDraft, baseSyncSeq: currentSyncSeq });
      }
      setFocusedField(field);
    }

    fieldFocusTokensRef.current[field] = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field,
      draftText: currentDraft,
    });
  };

  const handleWeightChange = (text: string) => {
    const cleaned = sanitizeWeightDraft(text, allowSignedLoad);
    weightDirtyRef.current = true;
    setWeightDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'weight', cleaned);

    if (cleaned.trim().length === 0) {
      setFieldInvalidDraft('weight', null);
      onCommitWeight(null, true);
      weightDirtyRef.current = false;
      return;
    }

    if (isIncompleteWeightDraft(cleaned)) {
      setFieldInvalidDraft('weight', null);
      return;
    }

    const validation = evaluateWeightDraft(cleaned, false);
    if (validation.ok) {
      setFieldInvalidDraft('weight', null);
      onCommitWeight(validation.value, true);
      weightDirtyRef.current = false;
    } else {
      setFieldInvalidDraft('weight', { text: cleaned, error: validation.error });
    }
  };

  const handleWeightBlur = () => {
    const toolbarEdited = Boolean(
      toolbarSync &&
        toolbarSync.setId === setItem.id &&
        toolbarSync.field === 'weight' &&
        toolbarSync.seq > weightDraftState.baseSyncSeq,
    );
    const validation = commitWeightDraft(
      activeWeightDraft,
      true,
      weightDirtyRef.current || toolbarEdited,
    );
    if (validation.ok) {
      if (validation.value === null) {
        setWeightDraftState({ text: '', baseSyncSeq: currentSyncSeq });
      }
    } else {
      onValidationError(validation.error);
    }
    setFocusedField((prev) => (prev === 'weight' ? null : prev));
    onBlurInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'weight',
      focusToken: fieldFocusTokensRef.current.weight,
    });
  };

  const handleRepsFocus = () => {
    closeAllOpenSwipeRows();
    repsDirtyRef.current = false;
    const initialDraft = invalidDrafts.reps?.text ?? externalRepsText;
    setRepsDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('reps');
    fieldFocusTokensRef.current.reps = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'reps',
      draftText: initialDraft,
    });
  };

  const handleRepsChange = (text: string) => {
    const cleaned = sanitizeIntegerInput(text);
    repsDirtyRef.current = true;
    setRepsDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'reps', cleaned);
    const validation = evaluateRepsDraft(cleaned);
    if (validation.ok) {
      setFieldInvalidDraft('reps', null);
      onCommitReps(validation.value, true);
      repsDirtyRef.current = false;
    } else {
      setFieldInvalidDraft('reps', { text: cleaned, error: validation.error });
    }
  };

  const handleRepsBlur = () => {
    const toolbarEdited = Boolean(
      toolbarSync &&
        toolbarSync.setId === setItem.id &&
        toolbarSync.field === 'reps' &&
        toolbarSync.seq > repsDraftState.baseSyncSeq,
    );
    const validation = evaluateRepsDraft(activeRepsDraft);
    if (validation.ok) {
      setFieldInvalidDraft('reps', null);
      const valueChanged = validation.value !== setItem.reps;
      if (repsDirtyRef.current || toolbarEdited || valueChanged) {
        onCommitReps(validation.value, true);
        repsDirtyRef.current = false;
      }
    } else {
      setFieldInvalidDraft('reps', {
        text: activeRepsDraft,
        error: validation.error,
      });
      onValidationError(validation.error);
    }
    setFocusedField((prev) => (prev === 'reps' ? null : prev));
    onBlurInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'reps',
      focusToken: fieldFocusTokensRef.current.reps,
    });
  };

  const handleDurationFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.duration?.text ?? externalDurationText;
    setDurationDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('duration');
    fieldFocusTokensRef.current.duration = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'duration',
      draftText: initialDraft,
    });
  };

  const handleDurationChange = (text: string) => {
    const cleaned = isCardio
      ? sanitizeCardioDurationDraft(text)
      : sanitizeIntegerInput(text);
    setDurationDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'duration', cleaned);
    const validation = evaluateDurationDraft(cleaned);
    if (validation.ok) {
      setFieldInvalidDraft('duration', null);
      onUpdateFields({ durationSec: validation.value });
    } else {
      setFieldInvalidDraft('duration', {
        text: cleaned,
        error: validation.error,
      });
    }
  };

  const handleDurationBlur = () => {
    const validation = evaluateDurationDraft(activeDurationDraft);
    if (validation.ok) {
      setFieldInvalidDraft('duration', null);
      onUpdateFields({ durationSec: validation.value });
    } else {
      setFieldInvalidDraft('duration', {
        text: activeDurationDraft,
        error: validation.error,
      });
      onValidationError(validation.error);
    }
    setFocusedField((prev) => (prev === 'duration' ? null : prev));
    onBlurInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'duration',
      focusToken: fieldFocusTokensRef.current.duration,
    });
  };

  const handleDistanceFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.distance?.text ?? externalDistanceText;
    setDistanceDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('distance');
    fieldFocusTokensRef.current.distance = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'distance',
      draftText: initialDraft,
    });
  };

  const handleDistanceChange = (text: string) => {
    const cleaned = sanitizeDecimalInput(text, { maxDecimals: 2 });
    setDistanceDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'distance', cleaned);
    const validation = evaluateDistanceDraft(cleaned);
    if (validation.ok) {
      setFieldInvalidDraft('distance', null);
      onUpdateFields({ distanceM: validation.value });
    } else {
      setFieldInvalidDraft('distance', {
        text: cleaned,
        error: validation.error,
      });
    }
  };

  const handleDistanceBlur = () => {
    const validation = evaluateDistanceDraft(activeDistanceDraft);
    if (validation.ok) {
      setFieldInvalidDraft('distance', null);
      onUpdateFields({ distanceM: validation.value });
    } else {
      setFieldInvalidDraft('distance', {
        text: activeDistanceDraft,
        error: validation.error,
      });
      onValidationError(validation.error);
    }
    setFocusedField((prev) => (prev === 'distance' ? null : prev));
    onBlurInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'distance',
      focusToken: fieldFocusTokensRef.current.distance,
    });
  };

  const handleIntensityFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.intensity?.text ?? externalIntensityText;
    setIntensityDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('intensity');
    fieldFocusTokensRef.current.intensity = onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'intensity',
      draftText: initialDraft,
    });
  };

  const handleIntensityChange = (text: string) => {
    const cleaned = sanitizeDecimalInput(text, { maxDecimals: 2 });
    setIntensityDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'intensity', cleaned);
    const validation = evaluateIntensityDraft(cleaned);
    if (validation.ok) {
      setFieldInvalidDraft('intensity', null);
      onUpdateFields({ intensityValue: validation.value });
    } else {
      setFieldInvalidDraft('intensity', {
        text: cleaned,
        error: validation.error,
      });
    }
  };

  const handleIntensityBlur = () => {
    const validation = evaluateIntensityDraft(activeIntensityDraft);
    if (validation.ok) {
      setFieldInvalidDraft('intensity', null);
      onUpdateFields({ intensityValue: validation.value });
    } else {
      setFieldInvalidDraft('intensity', {
        text: activeIntensityDraft,
        error: validation.error,
      });
      onValidationError(validation.error);
    }
    setFocusedField((prev) => (prev === 'intensity' ? null : prev));
    onBlurInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'intensity',
      focusToken: fieldFocusTokensRef.current.intensity,
    });
  };

  const handlePressCheck = () => {
    closeAllOpenSwipeRows();
    if (!setItem.isCompleted) {
      const applicableFields: readonly SessionInputField[] = isCardio
        ? ['duration', 'distance', 'intensity']
        : isTimed
          ? ['weight', 'duration']
          : ['weight', 'reps'];

      if (focusedField && applicableFields.includes(focusedField)) {
        if (focusedField === 'weight') {
          const toolbarEdited = Boolean(
            toolbarSync &&
              toolbarSync.setId === setItem.id &&
              toolbarSync.field === 'weight' &&
              toolbarSync.seq > weightDraftState.baseSyncSeq,
          );
          const check = commitWeightDraft(
            activeWeightDraft,
            true,
            weightDirtyRef.current || toolbarEdited,
          );
          if (!check.ok) {
            Keyboard.dismiss();
            triggerErrorHaptic();
            onValidationError(check.error);
            return;
          }
          setWeightDraftState({
            text: activeWeightDraft,
            baseSyncSeq: currentSyncSeq,
          });
        } else if (focusedField === 'reps') {
          const toolbarEdited = Boolean(
            toolbarSync &&
              toolbarSync.setId === setItem.id &&
              toolbarSync.field === 'reps' &&
              toolbarSync.seq > repsDraftState.baseSyncSeq,
          );
          const check = evaluateRepsDraft(activeRepsDraft);
          if (!check.ok) {
            setFieldInvalidDraft('reps', {
              text: activeRepsDraft,
              error: check.error,
            });
            Keyboard.dismiss();
            triggerErrorHaptic();
            onValidationError(check.error);
            return;
          }
          setFieldInvalidDraft('reps', null);
          if (
            repsDirtyRef.current ||
            toolbarEdited ||
            check.value !== setItem.reps
          ) {
            onCommitReps(check.value, true);
            repsDirtyRef.current = false;
          }
        } else if (focusedField === 'duration') {
          const check = evaluateDurationDraft(activeDurationDraft);
          if (!check.ok) {
            setFieldInvalidDraft('duration', {
              text: activeDurationDraft,
              error: check.error,
            });
            Keyboard.dismiss();
            triggerErrorHaptic();
            onValidationError(check.error);
            return;
          }
          setFieldInvalidDraft('duration', null);
          onUpdateFields({ durationSec: check.value });
        } else if (focusedField === 'distance') {
          const check = evaluateDistanceDraft(activeDistanceDraft);
          if (!check.ok) {
            setFieldInvalidDraft('distance', {
              text: activeDistanceDraft,
              error: check.error,
            });
            Keyboard.dismiss();
            triggerErrorHaptic();
            onValidationError(check.error);
            return;
          }
          setFieldInvalidDraft('distance', null);
          onUpdateFields({ distanceM: check.value });
        } else if (focusedField === 'intensity') {
          const check = evaluateIntensityDraft(activeIntensityDraft);
          if (!check.ok) {
            setFieldInvalidDraft('intensity', {
              text: activeIntensityDraft,
              error: check.error,
            });
            Keyboard.dismiss();
            triggerErrorHaptic();
            onValidationError(check.error);
            return;
          }
          setFieldInvalidDraft('intensity', null);
          onUpdateFields({ intensityValue: check.value });
        }
      }

      for (const field of applicableFields) {
        if (field === focusedField) {
          continue;
        }
        const pendingError = invalidDrafts[field];
        if (pendingError) {
          Keyboard.dismiss();
          triggerErrorHaptic();
          onValidationError(pendingError.error);
          return;
        }
      }
    }

    Keyboard.dismiss();
    onToggleCompleted();
  };

  const getFieldInputStyle = (field: SessionInputField) => [
    ...inputBaseStyle,
    invalidDrafts[field]
      ? { borderColor: theme.accent.danger, borderWidth: 1 }
      : focusedField === field
        ? { borderColor: theme.brand.primary, borderWidth: 1 }
        : null,
  ];

  const inputBaseStyle = [
    styles.cellInput,
    {
      backgroundColor: setItem.isCompleted
        ? theme.isDark
          ? 'rgba(0, 0, 0, 0.24)'
          : 'rgba(255, 255, 255, 0.72)'
        : theme.surface.cardSubtle,
      borderColor: theme.surface.border,
      color: theme.text.primary,
    },
  ];

  const weightPlaceholder =
    previousSet && previousSet.weightKg !== null
      ? formatWeightInputDisplay(
          previousSet.weightKg,
          weightUnit,
          allowSignedLoad,
        )
      : isBodyweight
        ? '0'
        : isTimed
          ? 'opz'
          : '0';

  const repsPlaceholder =
    previousSet && previousSet.reps !== null ? String(previousSet.reps) : '0';

  const durationPlaceholder = isCardio
    ? previousSet && previousSet.durationSec !== null
      ? formatCardioDuration(previousSet.durationSec)
      : '20:00'
    : previousSet && previousSet.durationSec !== null
      ? String(previousSet.durationSec)
      : '60';

  const distancePlaceholder =
    previousSet && previousSet.distanceM !== null
      ? formatDistanceDisplay(previousSet.distanceM, distanceUnit)
      : '0.0';

  const intensityPlaceholder =
    previousSet && previousSet.intensityValue !== null
      ? String(previousSet.intensityValue)
      : '—';

  const connectorColor =
    setItem.setType === 'D' || setItem.setType === 'M'
      ? badgeColors.text
      : theme.surface.borderHighlight;

  const subRowPaddingLeft = exercise.isUnilateral
    ? COMPACT_UNILATERAL_CLUSTER_WIDTH + 5
    : COMPACT_SET_COL_WIDTH + 5;
  const showSubRow = Boolean(previousMicroText) || hasRir || hasPr;

  return (
    <View style={isChildRow ? styles.childRowOuter : undefined}>
      {isChildRow ? (
        <View pointerEvents="none" style={styles.childConnectorCol}>
          <View
            style={[
              styles.childConnectorBranch,
              {
                borderLeftColor: connectorColor,
                borderBottomColor: connectorColor,
              },
            ]}
          />
        </View>
      ) : null}

      <View
        style={[
          styles.swipeContainer,
          isChildRow && styles.childRowWrapperFlex,
        ]}
      >
        {/* Red Swipe Trash-Only Action Layer (delete exclusively on tap) */}
        <Animated.View
          style={[styles.swipeDeleteBg, animatedDeleteBgStyle]}
        >
          <Pressable
            onPress={handleTapTrashButton}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="Elimina serie"
            style={({ pressed }) => [
              styles.swipeDeleteBtn,
              {
                backgroundColor: theme.accent.danger,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <AppSymbol
              name="trash.fill"
              size={16}
              color="#FFFFFF"
              weight="semibold"
            />
          </Pressable>
        </Animated.View>

        {/* Sliding Foreground Row */}
        <GestureDetector gesture={swipePanGesture}>
          <Animated.View
            style={[styles.swipeForeground, animatedForegroundStyle]}
          >
            <View
              style={[
                styles.setRowWrapper,
                {
                  backgroundColor: setItem.isCompleted
                    ? theme.accent.positiveSoft
                    : 'transparent',
                  borderColor: setItem.isCompleted
                    ? theme.accent.positive
                    : theme.surface.border,
                  borderWidth: setItem.isCompleted ? 0.75 : 0,
                },
              ]}
            >
              <View
                style={[
                  styles.setRowMain,
                  exercise.isUnilateral && styles.setRowMainUnilateral,
                ]}
              >
                {/* Set type badge + optional unilateral SX/DX toggle (>= 44x44 pt native, zero overlap) */}
                <View
                  style={[
                    styles.setBadgeCluster,
                    exercise.isUnilateral && styles.setBadgeClusterUnilateral,
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic();
                      onOpenSetTypeSheet();
                    }}
                    disabled={disabled}
                    hitSlop={{ top: 4, bottom: 4, left: 3, right: 3 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Tipo serie ${setItem.setType}, tocca per cambiare`}
                    style={({ pressed }) => [
                      styles.setTypePill,
                      {
                        backgroundColor: badgeColors.bg,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="micro"
                      color={badgeColors.text}
                      style={styles.compactBadgeText}
                    >
                      {badgeLabel}
                    </MonoText>
                  </Pressable>

                  {exercise.isUnilateral ? (
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        onToggleSide();
                      }}
                      disabled={disabled}
                      hitSlop={{ top: 4, bottom: 4, left: 3, right: 3 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Lato ${getSideBadgeLabel(setItem.side)}, tocca per cambiare`}
                      style={({ pressed }) => [
                        styles.sideTogglePill,
                        {
                          backgroundColor:
                            setItem.side === 'right'
                              ? theme.sideBadges.bgRight
                              : theme.sideBadges.bgLeft,
                          borderColor: theme.sideBadges.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText
                        variant="micro"
                        color={theme.sideBadges.text}
                        style={styles.compactSideText}
                      >
                        {getSideBadgeLabel(setItem.side)}
                      </MonoText>
                    </Pressable>
                  ) : null}
                </View>

                {/* Adaptive inputs by tracking mode (full horizontal room without PREC col) */}
                {isCardio ? (
                  <View style={styles.cardioInputsCluster}>
                    <TextInput
                      ref={durationInputRef}
                      value={durationText}
                      onChangeText={handleDurationChange}
                      onFocus={handleDurationFocus}
                      onPressIn={() => reassertFieldActive('duration')}
                      onSelectionChange={() => {
                        if (focusedField === 'duration') {
                          reassertFieldActive('duration');
                        }
                      }}
                      onBlur={handleDurationBlur}
                      editable={!disabled}
                      placeholder={durationPlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType={
                        Platform.OS === 'ios'
                          ? 'numbers-and-punctuation'
                          : 'default'
                      }
                      selectTextOnFocus
                      accessibilityLabel="Durata minuti e secondi"
                      style={[getFieldInputStyle('duration'), styles.cardioDurInput]}
                    />
                    <TextInput
                      ref={distanceInputRef}
                      value={distanceText}
                      onChangeText={handleDistanceChange}
                      onFocus={handleDistanceFocus}
                      onPressIn={() => reassertFieldActive('distance')}
                      onSelectionChange={() => {
                        if (focusedField === 'distance') {
                          reassertFieldActive('distance');
                        }
                      }}
                      onBlur={handleDistanceBlur}
                      editable={!disabled}
                      placeholder={distancePlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Distanza in ${distanceUnit}`}
                      style={[getFieldInputStyle('distance'), styles.cardioSubInput]}
                    />
                    <TextInput
                      ref={intensityInputRef}
                      value={intensityText}
                      onChangeText={handleIntensityChange}
                      onFocus={handleIntensityFocus}
                      onPressIn={() => reassertFieldActive('intensity')}
                      onSelectionChange={() => {
                        if (focusedField === 'intensity') {
                          reassertFieldActive('intensity');
                        }
                      }}
                      onBlur={handleIntensityBlur}
                      editable={!disabled}
                      placeholder={intensityPlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel="Intensità o livello"
                      style={[getFieldInputStyle('intensity'), styles.cardioSubInput]}
                    />
                  </View>
                ) : (
                  <View style={styles.standardInputsCluster}>
                    <TextInput
                      ref={weightInputRef}
                      value={weightText}
                      onChangeText={handleWeightChange}
                      onFocus={handleWeightFocus}
                      onPressIn={() => reassertFieldActive('weight')}
                      onSelectionChange={() => {
                        if (focusedField === 'weight') {
                          reassertFieldActive('weight');
                        }
                      }}
                      onBlur={handleWeightBlur}
                      onSubmitEditing={() => weightInputRef.current?.blur()}
                      editable={!disabled}
                      placeholder={weightPlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType={
                        allowSignedLoad
                          ? Platform.OS === 'ios'
                            ? 'numbers-and-punctuation'
                            : 'decimal-pad'
                          : 'decimal-pad'
                      }
                      selectTextOnFocus
                      accessibilityLabel={
                        isBodyweight
                          ? `Sovraccarico o assistenza in ${weightUnit}`
                          : `Carico in ${weightUnit}`
                      }
                      style={[getFieldInputStyle('weight'), styles.flexInput]}
                    />

                    {isTimed ? (
                      <TextInput
                        ref={durationInputRef}
                        value={durationText}
                        onChangeText={handleDurationChange}
                        onFocus={handleDurationFocus}
                        onPressIn={() => reassertFieldActive('duration')}
                        onSelectionChange={() => {
                          if (focusedField === 'duration') {
                            reassertFieldActive('duration');
                          }
                        }}
                        onBlur={handleDurationBlur}
                        editable={!disabled}
                        placeholder={durationPlaceholder}
                        placeholderTextColor={theme.text.muted}
                        keyboardType="number-pad"
                        selectTextOnFocus
                        accessibilityLabel="Durata in secondi"
                        style={[getFieldInputStyle('duration'), styles.flexInput]}
                      />
                    ) : (
                      <TextInput
                        ref={repsInputRef}
                        value={repsText}
                        onChangeText={handleRepsChange}
                        onFocus={handleRepsFocus}
                        onPressIn={() => reassertFieldActive('reps')}
                        onSelectionChange={() => {
                          if (focusedField === 'reps') {
                            reassertFieldActive('reps');
                          }
                        }}
                        onBlur={handleRepsBlur}
                        editable={!disabled}
                        placeholder={repsPlaceholder}
                        placeholderTextColor={theme.text.muted}
                        keyboardType="number-pad"
                        selectTextOnFocus
                        accessibilityLabel="Ripetizioni"
                        style={[getFieldInputStyle('reps'), styles.flexInput]}
                      />
                    )}
                  </View>
                )}

                {/* Complete checkmark button */}
                <Pressable
                  onPress={handlePressCheck}
                  disabled={disabled}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: setItem.isCompleted }}
                  accessibilityLabel={
                    setItem.isCompleted
                      ? 'Serie completata, tocca per annullare'
                      : 'Segna serie come completata'
                  }
                  style={({ pressed }) => [
                    styles.checkButton,
                    {
                      backgroundColor: setItem.isCompleted
                        ? theme.accent.positive
                        : theme.surface.cardSubtle,
                      borderColor: setItem.isCompleted
                        ? theme.accent.positive
                        : theme.surface.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="checkmark"
                    size={16}
                    color={
                      setItem.isCompleted
                        ? theme.isDark
                          ? '#000000'
                          : '#FFFFFF'
                        : theme.text.muted
                    }
                    weight="bold"
                  />
                </Pressable>
              </View>

              {/* Unified sub-row: Precedente + RIR on the same horizontal row, PR Carico stacked cleanly below RIR */}
              {showSubRow ? (
                <View
                  style={[
                    styles.setSubRow,
                    { paddingLeft: subRowPaddingLeft },
                  ]}
                >
                  {hasRir ? (
                    <>
                      <View style={styles.setSubRowTopLine}>
                        <View style={styles.previousMetaCol}>
                          {previousMicroText ? (
                            <MonoText
                              variant="microSubtle"
                              color={theme.text.secondary}
                              numberOfLines={1}
                              ellipsizeMode="tail"
                              style={styles.previousMicroStaticText}
                            >
                              {`Precedente: ${previousMicroText}`}
                            </MonoText>
                          ) : null}
                        </View>

                        <Pressable
                          onPress={() => {
                            closeAllOpenSwipeRows();
                            triggerLightHaptic();
                            onOpenRirMenu();
                          }}
                          disabled={disabled}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={`${formatRirBadgeLabel(setItem.rir)}, tocca per modificare`}
                          style={({ pressed }) => [
                            styles.rirBadgeTouchTarget,
                            {
                              backgroundColor: theme.brand.soft,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <MonoText variant="micro" color={theme.brand.accentText}>
                            {formatRirBadgeLabel(setItem.rir)}
                          </MonoText>
                        </Pressable>
                      </View>

                      {hasPr ? (
                        <View style={styles.prSubRow}>
                          <View
                            style={[
                              styles.prPill,
                              { backgroundColor: theme.accent.prSoft },
                            ]}
                          >
                            <AppSymbol
                              name="trophy.fill"
                              size={11}
                              color={theme.accent.pr}
                              weight="semibold"
                            />
                            <Text
                              numberOfLines={1}
                              style={[
                                typography.micro,
                                { color: theme.accent.pr },
                              ]}
                            >
                              {[
                                setItem.isPrWeight ? 'PR Carico' : null,
                                setItem.isPrE1rm ? 'PR 1RM' : null,
                                setItem.isPrSetVolume ? 'PR Volume' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <View style={styles.setSubRowFallbackLine}>
                      {previousMicroText ? (
                        <MonoText
                          variant="microSubtle"
                          color={theme.text.secondary}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={styles.previousMicroStaticText}
                        >
                          {`Precedente: ${previousMicroText}`}
                        </MonoText>
                      ) : null}

                      {hasPr ? (
                        <View
                          style={[
                            styles.prPill,
                            styles.prPillAlignEnd,
                            { backgroundColor: theme.accent.prSoft },
                          ]}
                        >
                          <AppSymbol
                            name="trophy.fill"
                            size={11}
                            color={theme.accent.pr}
                            weight="semibold"
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              { color: theme.accent.pr },
                            ]}
                          >
                            {[
                              setItem.isPrWeight ? 'PR Carico' : null,
                              setItem.isPrE1rm ? 'PR 1RM' : null,
                              setItem.isPrSetVolume ? 'PR Volume' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              ) : null}
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
});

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

interface ExerciseNoteSwipeRowProps {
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

const ExerciseNoteSwipeRow = memo(function ExerciseNoteSwipeRow({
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
        tone: 'neutral',
      });
    }
  };

  const handleValidationError = (message: string) => {
    showToast({
      title: 'Valore fuori limite',
      subtitle: message,
      symbol: 'exclamationmark.circle.fill',
      tone: 'neutral',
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
      onTouchStart={(e) => {
        cardTouchStartRef.current = {
          x: e.nativeEvent.pageX,
          y: e.nativeEvent.pageY,
        };
      }}
      onTouchMove={(e) => {
        if (openSwipeRegistry.size === 0 || !cardTouchStartRef.current) {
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
          isExerciseCompleted && {
            borderColor: theme.accent.positive,
            borderWidth: 1,
          },
          item.isSkipped && styles.skippedCard,
        ]}
        contentStyle={styles.cardInner}
      >
        {/* Animated Exercise Completion Background Fill (single outer border only; zero duplicate top line) */}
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
    </View>
  );
});

const styles = StyleSheet.create({
  cardOverflow: {
    overflow: 'hidden',
  },
  completionWashClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.cardLarge,
    ...continuousCurve,
    overflow: 'hidden',
  },
  completionWashFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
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
  childRowOuter: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingLeft: 5,
  },
  childConnectorCol: {
    width: 13,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 2,
  },
  childConnectorBranch: {
    width: 9,
    height: 20,
    borderLeftWidth: 1.5,
    borderBottomWidth: 1.5,
    borderBottomLeftRadius: 6,
    opacity: 0.72,
  },
  childRowWrapperFlex: {
    flex: 1,
  },
  swipeContainer: {
    position: 'relative',
    borderRadius: 10,
    ...continuousCurve,
    overflow: 'hidden',
  },
  swipeDeleteBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
    paddingVertical: 1.5,
  },
  swipeDeleteBtn: {
    width: SWIPE_ACTION_WIDTH - 4,
    minWidth: COMPACT_CELL_HEIGHT,
    minHeight: COMPACT_CELL_HEIGHT,
    borderRadius: 10,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeForeground: {
    borderRadius: 10,
    ...continuousCurve,
  },
  setRowWrapper: {
    borderRadius: 10,
    ...continuousCurve,
    paddingHorizontal: 2,
    paddingVertical: 2,
    gap: 0,
  },
  setRowMain: {
    minHeight: COMPACT_CELL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  setRowMainUnilateral: {
    gap: 4,
  },
  setBadgeCluster: {
    width: COMPACT_SET_COL_WIDTH,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  setBadgeClusterUnilateral: {
    width: COMPACT_UNILATERAL_CLUSTER_WIDTH,
    flexShrink: 0,
  },
  setTypePill: {
    width: COMPACT_SET_COL_WIDTH,
    height: COMPACT_CELL_HEIGHT,
    flexShrink: 0,
    paddingHorizontal: 4,
    borderRadius: 10,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideTogglePill: {
    width: COMPACT_SET_COL_WIDTH,
    height: COMPACT_CELL_HEIGHT,
    flexShrink: 0,
    paddingHorizontal: 4,
    borderRadius: 10,
    ...continuousCurve,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactBadgeText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
  },
  compactSideText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '700',
  },
  cellInput: {
    height: COMPACT_CELL_HEIGHT,
    minHeight: COMPACT_CELL_HEIGHT,
    minWidth: COMPACT_SET_COL_WIDTH,
    borderRadius: 10,
    ...continuousCurve,
    borderWidth: 0.5,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 5,
    paddingVertical: 0,
  },
  flexInput: {
    flex: 1,
  },
  cardioDurInput: {
    flex: 1.25,
  },
  cardioSubInput: {
    flex: 1,
  },
  checkButton: {
    width: COMPACT_CHECK_COL_WIDTH,
    height: COMPACT_CELL_HEIGHT,
    flexShrink: 0,
    borderRadius: 10,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setSubRow: {
    marginTop: 2,
    gap: 4,
    paddingRight: 2,
  },
  setSubRowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
  },
  setSubRowFallbackLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    rowGap: 4,
  },
  previousMetaCol: {
    flex: 1,
    minWidth: 0,
  },
  previousMicroStaticText: {
    fontSize: 10.5,
    lineHeight: 14,
    flexShrink: 1,
  },
  rirBadgeTouchTarget: {
    flexShrink: 0,
    minHeight: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  prSubRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  prPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  prPillAlignEnd: {
    marginLeft: 'auto',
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
