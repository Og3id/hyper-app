import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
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
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  type BlurFieldTarget,
  type FocusedSessionInput,
  type SessionInputField,
  type ToolbarDraftSync,
} from '@/components/session/SessionKeyboardAccessory';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { useReduceMotion } from '@/components/ui/RootSheetPortal';
import {
  formatRirBadgeLabel,
  formatWeightInputDisplay,
  parseWeightInputToKg,
} from '@/domain/sessionTools';
import {
  kmToMeters,
  metersToKm,
  metersToMi,
  miToMeters,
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
import type { SetFieldPatch } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import type {
  Exercise,
  PreviousSetReference,
  SessionSet,
  Side,
} from '@/types/domain';

export const SWIPE_ACTION_WIDTH = 52;
export const SWIPE_OPEN_THRESHOLD = 26;
export const COMPACT_CELL_HEIGHT = 37;
export const COMPACT_SET_COL_WIDTH = 38;
export const COMPACT_CHECK_COL_WIDTH = 42;
export const COMPACT_UNILATERAL_CLUSTER_WIDTH = COMPACT_SET_COL_WIDTH * 2 + 4;

type SwipeRowCloser = () => void;
const openSwipeRegistry = new Map<string, SwipeRowCloser>();

export function registerOpenSwipeRow(
  setId: string,
  close: SwipeRowCloser,
): void {
  for (const [id, closeOther] of openSwipeRegistry.entries()) {
    if (id !== setId) {
      closeOther();
      openSwipeRegistry.delete(id);
    }
  }
  openSwipeRegistry.set(setId, close);
}

export function unregisterOpenSwipeRow(setId: string): void {
  openSwipeRegistry.delete(setId);
}

export function closeAllOpenSwipeRows(exceptSetId?: string): void {
  for (const [id, closeRow] of openSwipeRegistry.entries()) {
    if (id !== exceptSetId) {
      closeRow();
      openSwipeRegistry.delete(id);
    }
  }
}

export function hasOpenSwipeRows(): boolean {
  return openSwipeRegistry.size > 0;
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

function getSideBadgeLabel(side: Side): string {
  if (side === 'left') {
    return 'SX';
  }
  if (side === 'right') {
    return 'DX';
  }
  return '2L';
}

export interface SetRowItemProps {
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

export const SetRowItem = memo(function SetRowItem({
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

  const getFieldInputStyle = (field: SessionInputField) => [
    ...inputBaseStyle,
    invalidDrafts[field]
      ? { borderColor: theme.accent.danger, borderWidth: 1 }
      : focusedField === field
        ? { borderColor: theme.brand.primary, borderWidth: 1 }
        : null,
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

const styles = StyleSheet.create({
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
});
