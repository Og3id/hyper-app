import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import {
  SESSION_KEYBOARD_ACCESSORY_ID,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardAccessory';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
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
  touchTargets,
  typography,
} from '@/theme/tokens';
import type {
  Exercise,
  PreviousSetReference,
  SessionExerciseItem,
  SessionSet,
  Side,
} from '@/types/domain';

const SWIPE_ACTION_WIDTH = 56;
const SWIPE_OPEN_THRESHOLD = 28;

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
  canReorder: boolean;
  canLinkSuperset: boolean;
  supersetBadge?: SupersetBadgeInfo;
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  userBodyWeightKg: number | null;
  toolbarSync: ToolbarDraftSync | null;
  onFocusInput: (input: FocusedSessionInput) => void;
  onBlurInput: (setId: string, field: SessionInputField) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenPlateCalculator: (sessionExerciseId: string) => void;
  onOpenWarmupGenerator: (sessionExerciseId: string) => void;
  onOpenRestPicker: (sessionExerciseId: string) => void;
  onOpenSetTypeSheet: (setItem: SessionSet) => void;
  onRequestLinkSuperset: (sessionExerciseId: string) => void;
  onUnlinkSuperset: (sessionExerciseId: string) => void;
  onUpdateNotes: (notes: string | null) => void;
  onToggleSkipped: () => void;
  onEnterReorderMode: () => void;
  onReplaceExercise: () => void;
  onRemoveExercise: () => void;
  onAddSet: () => void;
  onDeleteSet: (
    setId: string,
    options?: { readonly skipUndoToast?: boolean },
  ) => void;
  onUpdateSetFields: (setId: string, patch: SetFieldPatch) => void;
  onCopyPrevious: (setId: string, prev: PreviousSetReference) => void;
  onToggleSetCompleted: (setId: string) => ToggleSetCompletedResult;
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
  onFocusInput: (input: FocusedSessionInput) => void;
  onBlurInput: (setId: string, field: SessionInputField) => void;
  onDraftChange: (setId: string, field: SessionInputField, text: string) => void;
  onOpenSetTypeSheet: () => void;
  onOpenRirMenu: () => void;
  onToggleSide: () => void;
  onCopyPrevious: (prev: PreviousSetReference) => void;
  onUpdateFields: (patch: SetFieldPatch) => void;
  onCommitWeight: (weightKg: number | null, propagateDown: boolean) => void;
  onToggleCompleted: () => void;
  onRequestDelete: () => void;
  onValidationError: (message: string) => void;
}

function SetRowItem({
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
  onCopyPrevious,
  onUpdateFields,
  onCommitWeight,
  onToggleCompleted,
  onRequestDelete,
  onValidationError,
}: SetRowItemProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const mode = exercise.trackingMode;
  const isBodyweight = mode === 'bodyweight';
  const isTimed = mode === 'timed';
  const isCardio = mode === 'cardio';
  const allowSignedLoad = isBodyweight || isTimed;
  const isChildRow = setItem.parentSetId !== null;
  const accessoryId =
    Platform.OS === 'ios' ? SESSION_KEYBOARD_ACCESSORY_ID : undefined;

  type TextInputHandle = ComponentRef<typeof TextInput>;
  const weightInputRef = useRef<TextInputHandle>(null);
  const repsInputRef = useRef<TextInputHandle>(null);
  const durationInputRef = useRef<TextInputHandle>(null);
  const distanceInputRef = useRef<TextInputHandle>(null);
  const intensityInputRef = useRef<TextInputHandle>(null);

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
  const canTapFillPrevious =
    previousSet !== undefined &&
    previousMicroText !== null &&
    !setItem.isCompleted &&
    !disabled;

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

  const focusFieldInput = (field: SessionInputField) => {
    switch (field) {
      case 'weight':
        weightInputRef.current?.focus();
        break;
      case 'reps':
        repsInputRef.current?.focus();
        break;
      case 'duration':
        durationInputRef.current?.focus();
        break;
      case 'distance':
        distanceInputRef.current?.focus();
        break;
      case 'intensity':
        intensityInputRef.current?.focus();
        break;
    }
  };

  const evaluateWeightDraft = (
    raw: string,
    treatBareSignAsEmpty: boolean,
  ):
    | { readonly ok: true; readonly value: number | null }
    | { readonly ok: false; readonly error: string } => {
    const trimmed = raw.trim();
    if (
      trimmed.length === 0 ||
      (treatBareSignAsEmpty && (trimmed === '+' || trimmed === '-'))
    ) {
      return { ok: true, value: null };
    }
    if (trimmed === '+' || trimmed === '-') {
      return { ok: false, error: 'Carico: inserisci un valore valido.' };
    }
    const parsed = parseWeightInputToKg(raw, weightUnit, allowSignedLoad);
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
      onCommitWeight(validation.value, validation.value !== null);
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
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'weight',
      draftText: initialDraft,
    });
  };

  const handleWeightChange = (text: string) => {
    const cleaned = sanitizeWeightDraft(text, allowSignedLoad);
    weightDirtyRef.current = true;
    setWeightDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'weight', cleaned);
    const trimmed = cleaned.trim();
    if (trimmed === '+' || trimmed === '-') {
      setFieldInvalidDraft('weight', null);
      return;
    }
    const validation = evaluateWeightDraft(cleaned, false);
    if (validation.ok) {
      setFieldInvalidDraft('weight', null);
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
    setFocusedField(null);
    onBlurInput(setItem.id, 'weight');
  };

  const handleRepsFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.reps?.text ?? externalRepsText;
    setRepsDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('reps');
    onFocusInput({
      sessionExerciseId,
      setId: setItem.id,
      field: 'reps',
      draftText: initialDraft,
    });
  };

  const handleRepsChange = (text: string) => {
    const cleaned = sanitizeIntegerInput(text);
    setRepsDraftState({ text: cleaned, baseSyncSeq: currentSyncSeq });
    onDraftChange(setItem.id, 'reps', cleaned);
    const validation = evaluateRepsDraft(cleaned);
    if (validation.ok) {
      setFieldInvalidDraft('reps', null);
      onUpdateFields({ reps: validation.value });
    } else {
      setFieldInvalidDraft('reps', { text: cleaned, error: validation.error });
    }
  };

  const handleRepsBlur = () => {
    const validation = evaluateRepsDraft(activeRepsDraft);
    if (validation.ok) {
      setFieldInvalidDraft('reps', null);
      onUpdateFields({ reps: validation.value });
    } else {
      setFieldInvalidDraft('reps', {
        text: activeRepsDraft,
        error: validation.error,
      });
      onValidationError(validation.error);
    }
    setFocusedField(null);
    onBlurInput(setItem.id, 'reps');
  };

  const handleDurationFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.duration?.text ?? externalDurationText;
    setDurationDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('duration');
    onFocusInput({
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
    setFocusedField(null);
    onBlurInput(setItem.id, 'duration');
  };

  const handleDistanceFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.distance?.text ?? externalDistanceText;
    setDistanceDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('distance');
    onFocusInput({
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
    setFocusedField(null);
    onBlurInput(setItem.id, 'distance');
  };

  const handleIntensityFocus = () => {
    closeAllOpenSwipeRows();
    const initialDraft = invalidDrafts.intensity?.text ?? externalIntensityText;
    setIntensityDraftState({ text: initialDraft, baseSyncSeq: currentSyncSeq });
    setFocusedField('intensity');
    onFocusInput({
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
    setFocusedField(null);
    onBlurInput(setItem.id, 'intensity');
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
            false,
            weightDirtyRef.current || toolbarEdited,
          );
          if (!check.ok) {
            triggerErrorHaptic();
            onValidationError(check.error);
            focusFieldInput('weight');
            return;
          }
          setWeightDraftState({
            text: activeWeightDraft,
            baseSyncSeq: currentSyncSeq,
          });
        } else if (focusedField === 'reps') {
          const check = evaluateRepsDraft(activeRepsDraft);
          if (!check.ok) {
            setFieldInvalidDraft('reps', {
              text: activeRepsDraft,
              error: check.error,
            });
            triggerErrorHaptic();
            onValidationError(check.error);
            focusFieldInput('reps');
            return;
          }
          setFieldInvalidDraft('reps', null);
          onUpdateFields({ reps: check.value });
        } else if (focusedField === 'duration') {
          const check = evaluateDurationDraft(activeDurationDraft);
          if (!check.ok) {
            setFieldInvalidDraft('duration', {
              text: activeDurationDraft,
              error: check.error,
            });
            triggerErrorHaptic();
            onValidationError(check.error);
            focusFieldInput('duration');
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
            triggerErrorHaptic();
            onValidationError(check.error);
            focusFieldInput('distance');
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
            triggerErrorHaptic();
            onValidationError(check.error);
            focusFieldInput('intensity');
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
          triggerErrorHaptic();
          onValidationError(pendingError.error);
          focusFieldInput(field);
          return;
        }
      }
    }

    onToggleCompleted();
  };

  const getFieldInputStyle = (field: SessionInputField) => [
    ...inputBaseStyle,
    invalidDrafts[field]
      ? { borderColor: theme.accent.danger, borderWidth: 1 }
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
    ? touchTargets.min * 2 + 9
    : touchTargets.min + 6;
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
              size={18}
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
                    <MonoText variant="micro" color={badgeColors.text}>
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
                      accessibilityRole="button"
                      accessibilityLabel={`Lato ${getSideBadgeLabel(setItem.side)}, tocca per cambiare`}
                      style={({ pressed }) => [
                        styles.sideTogglePill,
                        {
                          backgroundColor:
                            setItem.side === 'right'
                              ? theme.accent.restSoft
                              : theme.surface.cardSubtle,
                          borderColor:
                            setItem.side === 'right'
                              ? theme.accent.rest
                              : theme.surface.border,
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <MonoText
                        variant="micro"
                        color={
                          setItem.side === 'right'
                            ? theme.accent.rest
                            : theme.text.secondary
                        }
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
                      onBlur={handleDurationBlur}
                      editable={!disabled}
                      placeholder={durationPlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType={
                        Platform.OS === 'ios'
                          ? 'numbers-and-punctuation'
                          : 'default'
                      }
                      inputAccessoryViewID={accessoryId}
                      returnKeyType="done"
                      selectTextOnFocus
                      accessibilityLabel="Durata minuti e secondi"
                      style={[getFieldInputStyle('duration'), styles.cardioDurInput]}
                    />
                    <TextInput
                      ref={distanceInputRef}
                      value={distanceText}
                      onChangeText={handleDistanceChange}
                      onFocus={handleDistanceFocus}
                      onBlur={handleDistanceBlur}
                      editable={!disabled}
                      placeholder={distancePlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      inputAccessoryViewID={accessoryId}
                      returnKeyType="done"
                      selectTextOnFocus
                      accessibilityLabel={`Distanza in ${distanceUnit}`}
                      style={[getFieldInputStyle('distance'), styles.cardioSubInput]}
                    />
                    <TextInput
                      ref={intensityInputRef}
                      value={intensityText}
                      onChangeText={handleIntensityChange}
                      onFocus={handleIntensityFocus}
                      onBlur={handleIntensityBlur}
                      editable={!disabled}
                      placeholder={intensityPlaceholder}
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      inputAccessoryViewID={accessoryId}
                      returnKeyType="done"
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
                      inputAccessoryViewID={accessoryId}
                      returnKeyType="done"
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
                        onBlur={handleDurationBlur}
                        editable={!disabled}
                        placeholder={durationPlaceholder}
                        placeholderTextColor={theme.text.muted}
                        keyboardType="number-pad"
                        inputAccessoryViewID={accessoryId}
                        returnKeyType="done"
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
                        onBlur={handleRepsBlur}
                        editable={!disabled}
                        placeholder={repsPlaceholder}
                        placeholderTextColor={theme.text.muted}
                        keyboardType="number-pad"
                        inputAccessoryViewID={accessoryId}
                        returnKeyType="done"
                        selectTextOnFocus
                        accessibilityLabel="Ripetizioni"
                        style={[getFieldInputStyle('reps'), styles.flexInput]}
                      />
                    )}
                  </View>
                )}

                {/* Complete checkmark button >= 44x44 */}
                <Pressable
                  onPress={handlePressCheck}
                  disabled={disabled}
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
                    size={15}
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

              {/* Unified sub-row: aligned "Prec:" tap-to-fill + RIR & PR badges */}
              {showSubRow ? (
                <View
                  style={[
                    styles.setSubRow,
                    { paddingLeft: subRowPaddingLeft },
                  ]}
                >
                  {previousMicroText ? (
                    canTapFillPrevious && previousSet ? (
                      <Pressable
                        onPress={() => {
                          closeAllOpenSwipeRows();
                          triggerLightHaptic();
                          setInvalidDrafts({});
                          onCopyPrevious(previousSet);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Precedente ${previousMicroText}, tocca per precompilare`}
                        style={({ pressed }) => [
                          styles.previousMicroPressable,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            opacity: pressed ? 0.65 : 1,
                          },
                        ]}
                      >
                        <MonoText
                          variant="microSubtle"
                          color={theme.text.secondary}
                          numberOfLines={1}
                        >
                          {`Prec: ${previousMicroText}`}
                        </MonoText>
                      </Pressable>
                    ) : (
                      <View
                        accessible
                        accessibilityRole="text"
                        accessibilityLabel={`Precedente ${previousMicroText}`}
                        style={styles.previousMicroStatic}
                      >
                        <MonoText
                          variant="microSubtle"
                          color={theme.text.muted}
                          numberOfLines={1}
                        >
                          {`Prec: ${previousMicroText}`}
                        </MonoText>
                      </View>
                    )
                  ) : null}

                  {hasRir || hasPr ? (
                    <View style={styles.metaBadgesCluster}>
                      {hasRir ? (
                        <Pressable
                          onPress={() => {
                            closeAllOpenSwipeRows();
                            triggerLightHaptic();
                            onOpenRirMenu();
                          }}
                          disabled={disabled}
                          accessibilityRole="button"
                          accessibilityLabel={`${formatRirBadgeLabel(setItem.rir)}, tocca per modificare`}
                          style={({ pressed }) => [
                            styles.rirBadgeTouchTarget,
                            {
                              backgroundColor: theme.accent.restSoft,
                              opacity: pressed ? 0.72 : 1,
                            },
                          ]}
                        >
                          <MonoText variant="micro" color={theme.accent.rest}>
                            {formatRirBadgeLabel(setItem.rir)}
                          </MonoText>
                        </Pressable>
                      ) : null}

                      {hasPr ? (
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
                  ) : null}
                </View>
              ) : null}
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </View>
  );
}

export function ExerciseSessionCard({
  item,
  canReorder,
  canLinkSuperset,
  supersetBadge,
  globalWeightUnit,
  globalDistanceUnit,
  userBodyWeightKg,
  toolbarSync,
  onFocusInput,
  onBlurInput,
  onDraftChange,
  onOpenExerciseDetail,
  onOpenPlateCalculator,
  onOpenWarmupGenerator,
  onOpenRestPicker,
  onOpenSetTypeSheet,
  onRequestLinkSuperset,
  onUnlinkSuperset,
  onUpdateNotes,
  onToggleSkipped,
  onEnterReorderMode,
  onReplaceExercise,
  onRemoveExercise,
  onAddSet,
  onDeleteSet,
  onUpdateSetFields,
  onCopyPrevious,
  onToggleSetCompleted,
}: ExerciseSessionCardProps) {
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const showToast = useUiPreviewStore((state) => state.showToast);
  const updateSetFieldsStore = useActiveSessionStore(
    (state) => state.updateSetFields,
  );

  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const lastReplaceTapMsRef = useRef(0);
  const cardTouchStartRef = useRef<{ x: number; y: number } | null>(null);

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

  const completionWashColor = theme.isDark
    ? 'rgba(52, 211, 153, 0.18)'
    : 'rgba(16, 185, 129, 0.16)';

  const setDividerColor = theme.isDark
    ? 'rgba(255, 255, 255, 0.10)'
    : 'rgba(0, 0, 0, 0.14)';

  const startEditingNote = () => {
    triggerLightHaptic();
    setNoteDraft(item.notes ?? '');
    setIsEditingNote(true);
  };

  const effectiveWeightUnit = resolveExerciseWeightUnit(
    item.weightUnitOverride,
    globalWeightUnit,
  );
  const mode = item.exercise.trackingMode;
  const isBarbell = item.exercise.equipment === 'barbell';
  const hasWarmupSets = item.sets.some((s) => s.setType === 'W');

  const triggerReplaceGuarded = () => {
    const now = Date.now();
    if (now - lastReplaceTapMsRef.current < 650) {
      return;
    }
    lastReplaceTapMsRef.current = now;
    onReplaceExercise();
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
      onPress: onToggleSkipped,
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
              onPress: onRemoveExercise,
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
            onUpdateSetFields(setItem.id, {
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
        onPress: () => onUpdateSetFields(setItem.id, { rir: o.value }),
      })),
      { text: 'Annulla', style: 'cancel' as const },
    ]);
  };

  const handleSaveNote = () => {
    onUpdateNotes(noteDraft);
    setIsEditingNote(false);
  };

  const handleToggleCompleted = (setId: string) => {
    const result = onToggleSetCompleted(setId);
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
            onPress: () => onDeleteSet(setRow.id, { skipUndoToast: true }),
          },
        ],
      );
      return;
    }

    onDeleteSet(setRow.id);
  };

  const displayIndices = computeDisplayIndices(item.sets);
  const matchedPreviousSets = matchPreviousSets(item.sets, item.previousSets);
  const trimmedNote = item.notes?.trim() ?? '';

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
            borderWidth: 1.25,
          },
          item.isSkipped && styles.skippedCard,
        ]}
        contentStyle={styles.cardInner}
      >
        {/* Animated Exercise Completion Background Fill */}
        <View pointerEvents="none" style={styles.completionWashClip}>
          <Animated.View
            style={[
              styles.completionWashFill,
              {
                backgroundColor: completionWashColor,
                borderTopColor: theme.accent.positive,
                borderTopWidth: isExerciseCompleted ? 1.5 : 0,
              },
              animatedCompletionWashStyle,
            ]}
          />
        </View>
      {/* Streamlined Gym Header */}
      <View style={styles.headerBlock}>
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
                  typography.cardTitle,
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
                        size={10}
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
                size={16}
                color={theme.accent.warning}
                weight="semibold"
              />
            </Pressable>

            <Pressable
              onPress={openExerciseMenu}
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
                size={16}
                color={theme.text.primary}
                weight="bold"
              />
            </Pressable>
          </View>
        </View>

        {/* Two clean quick controls below title: Rest Time + Note (>= 44pt) */}
        <View style={styles.quickControlsRow}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onOpenRestPicker(item.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Recupero esercizio ${formatRestClockLabel(item.restSec)}, tocca per modificare`}
            style={({ pressed }) => [
              styles.restControlPill,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="timer"
              size={14}
              color={theme.accent.rest}
              weight="semibold"
            />
            <MonoText variant="caption" color={theme.text.primary}>
              {formatRestClockLabel(item.restSec)}
            </MonoText>
          </Pressable>

          <Pressable
            onPress={startEditingNote}
            accessibilityRole="button"
            accessibilityLabel={
              trimmedNote.length > 0
                ? `Nota esercizio: ${trimmedNote}, tocca per modificare`
                : 'Aggiungi nota esercizio'
            }
            style={({ pressed }) => [
              styles.noteControlPill,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor:
                  trimmedNote.length > 0
                    ? theme.surface.borderHighlight
                    : theme.surface.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="note.text"
              size={14}
              color={
                trimmedNote.length > 0
                  ? theme.text.primary
                  : theme.text.secondary
              }
              weight="semibold"
            />
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.noteControlText,
                {
                  color:
                    trimmedNote.length > 0
                      ? theme.text.primary
                      : theme.text.secondary,
                },
              ]}
            >
              {trimmedNote.length > 0 ? trimmedNote : 'Nota'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Inline Note Editor */}
      {isEditingNote ? (
        <View
          style={[
            styles.noteEditorRow,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.borderHighlight,
            },
          ]}
        >
          <TextInput
            value={noteDraft}
            onChangeText={setNoteDraft}
            onBlur={handleSaveNote}
            onSubmitEditing={handleSaveNote}
            placeholder="Nota tecnica (es. panca foro 3)"
            placeholderTextColor={theme.text.muted}
            returnKeyType="done"
            autoFocus
            style={[
              typography.caption,
              styles.noteInput,
              { color: theme.text.primary },
            ]}
          />
          <Pressable
            onPress={handleSaveNote}
            accessibilityRole="button"
            accessibilityLabel="Salva nota"
            style={styles.noteSaveBtn}
          >
            <Text
              style={[
                typography.caption,
                { color: theme.accent.positive, fontWeight: '700' },
              ]}
            >
              Salva
            </Text>
          </Pressable>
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
                      typography.micro,
                      styles.setHeaderCol,
                      { color: theme.text.muted },
                    ]}
                  >
                    SET
                  </Text>
                  <Text
                    style={[
                      typography.micro,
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
                    typography.micro,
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
                      typography.micro,
                      styles.cardioDurHeader,
                      { color: theme.text.muted },
                    ]}
                  >
                    MIN:SEC
                  </Text>
                  <Text
                    style={[
                      typography.micro,
                      styles.cardioSubHeader,
                      { color: theme.text.muted },
                    ]}
                  >
                    {globalDistanceUnit.toUpperCase()}
                  </Text>
                  <Text
                    style={[
                      typography.micro,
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
                      typography.micro,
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
                      typography.micro,
                      styles.flexHeader,
                      { color: theme.text.muted },
                    ]}
                  >
                    {mode === 'timed' ? 'SEC' : 'RIP'}
                  </Text>
                </View>
              )}

              <View style={styles.checkHeaderCol}>
                <AppSymbol
                  name="checkmark"
                  size={11}
                  color={theme.text.muted}
                  weight="bold"
                />
              </View>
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
                    toolbarSync={toolbarSync}
                    onFocusInput={onFocusInput}
                    onBlurInput={onBlurInput}
                    onDraftChange={onDraftChange}
                    onOpenSetTypeSheet={() => onOpenSetTypeSheet(setRow)}
                    onOpenRirMenu={() => openRirMenu(setRow)}
                    onToggleSide={() =>
                      onUpdateSetFields(setRow.id, {
                        side: getNextUnilateralSide(setRow.side),
                      })
                    }
                    onCopyPrevious={(prev) => onCopyPrevious(setRow.id, prev)}
                    onUpdateFields={(patch) =>
                      onUpdateSetFields(setRow.id, patch)
                    }
                    onCommitWeight={(weightKg, propagateDown) =>
                      updateSetFieldsStore(
                        item.id,
                        setRow.id,
                        { weightKg },
                        { propagateWeightDown: propagateDown },
                      )
                    }
                    onToggleCompleted={() => handleToggleCompleted(setRow.id)}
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

          {/* Add Set Button */}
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
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
                opacity: pressed ? 0.72 : 1,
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
                { color: theme.text.primary },
              ]}
            >
              Aggiungi Serie
            </Text>
          </Pressable>
        </>
      ) : null}
      </SurfaceCard>
    </View>
  );
}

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
    padding: 14,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  headerBlock: {
    gap: 6,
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
    gap: spacing.sm,
    minHeight: touchTargets.min,
  },
  titleTextCluster: {
    flex: 1,
    gap: 3,
  },
  exerciseTitleText: {
    flexShrink: 1,
  },
  skippedTitle: {
    textDecorationLine: 'line-through',
  },
  inlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  supersetBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
    borderWidth: 0.75,
  },
  skippedBadgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  headerActionsCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerActionButton: {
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
  restControlPill: {
    alignSelf: 'flex-start',
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  noteControlPill: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noteControlText: {
    flexShrink: 1,
  },
  noteEditorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 1,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: touchTargets.min,
    gap: spacing.xs,
  },
  noteInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.sm,
    paddingRight: spacing.sm,
  },
  noteSaveBtn: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableSection: {
    gap: 3,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  setHeaderCol: {
    width: touchTargets.min,
    textAlign: 'center',
  },
  setHeaderClusterUnilateral: {
    width: touchTargets.min * 2 + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  standardInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardioInputsCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    width: touchTargets.min,
    alignItems: 'center',
  },
  setsList: {
    gap: 0,
  },
  setRowDivider: {
    height: 1,
    marginHorizontal: 12,
    marginVertical: 2,
  },
  childRowOuter: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingLeft: 6,
  },
  childConnectorCol: {
    width: 14,
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 2,
  },
  childConnectorBranch: {
    width: 10,
    height: 24,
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
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
  },
  swipeDeleteBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
    paddingVertical: 2,
  },
  swipeDeleteBtn: {
    width: SWIPE_ACTION_WIDTH - 4,
    minWidth: touchTargets.min,
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeForeground: {
    borderRadius: radii.input,
    ...continuousCurve,
  },
  setRowWrapper: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: 2,
    paddingVertical: 3,
    gap: 0,
  },
  setRowMain: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  setRowMainUnilateral: {
    gap: 5,
  },
  setBadgeCluster: {
    width: touchTargets.min,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  setBadgeClusterUnilateral: {
    width: touchTargets.min * 2 + 4,
    flexShrink: 0,
  },
  setTypePill: {
    width: touchTargets.min,
    height: touchTargets.min,
    minWidth: touchTargets.min,
    minHeight: touchTargets.min,
    flexShrink: 0,
    paddingHorizontal: 6,
    borderRadius: radii.input,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideTogglePill: {
    width: touchTargets.min,
    height: touchTargets.min,
    minWidth: touchTargets.min,
    minHeight: touchTargets.min,
    flexShrink: 0,
    paddingHorizontal: 5,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellInput: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 6,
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
    width: touchTargets.min,
    height: touchTargets.min,
    flexShrink: 0,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setSubRow: {
    marginTop: 4,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    rowGap: 4,
    paddingRight: 2,
  },
  previousMicroPressable: {
    minHeight: 30,
    minWidth: touchTargets.min,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radii.badge,
    ...continuousCurve,
    justifyContent: 'center',
    alignItems: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
  },
  previousMicroStatic: {
    minHeight: 24,
    paddingHorizontal: 2,
    paddingVertical: 2,
    justifyContent: 'center',
    flexShrink: 1,
  },
  metaBadgesCluster: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  rirBadgeTouchTarget: {
    minHeight: 30,
    minWidth: touchTargets.min,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: radii.badge,
    ...continuousCurve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  prPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  addSetButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addSetLabel: {
    fontWeight: '600',
  },
});
