import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  DRAWER_DISMISS_DISTANCE_PT,
  DRAWER_DISMISS_VELOCITY,
} from '@/components/ui/PickerDrawer';
import { RootSheetPortal } from '@/components/ui/RootSheetPortal';
import {
  buildCheckInCalendarGrid,
  canNavigateToNextMonth,
  CHECKIN_CALENDAR_WEEKDAY_LABELS,
  collectCheckInDates,
  formatItalianCheckInDate,
  formatItalianMonthYear,
  parseIsoDateParts,
  resolveMeasurementTimestampForIsoDate,
  selectCheckInCalendarDate,
  shiftCheckInCalendarMonth,
  validateUnifiedCheckInInput,
  type BodyCheckInEntry,
  type CheckInCalendarCell,
  type CheckInCalendarMonth,
} from '@/domain/bodyCheckIn';
import {
  MAX_MEASUREMENT_NOTE_LENGTH,
  validateBodyMeasurementInput,
  type BodyMeasurement,
  type ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
import {
  formatTakenDateShort,
  getLocalIsoDate,
  getProgressPhotoPoseLabel,
  matchClosestWeightForDate,
  PROGRESS_PHOTO_POSE_OPTIONS,
  PROGRESS_PHOTO_POSES,
  type ProgressPhoto,
  type ProgressPhotoPose,
} from '@/domain/progressPhotos';
import { kgToLb, roundClean, type WeightUnit } from '@/domain/units';
import { sanitizeDecimalInput } from '@/domain/validation';
import type { AddProgressPhotoParams } from '@/store/progressPhotoStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface BodyCheckInSheetProps {
  readonly visible: boolean;
  readonly measurements: readonly BodyMeasurement[];
  readonly photos: readonly ProgressPhoto[];
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly initialEntry?: BodyCheckInEntry | null;
  readonly initialCircumferencesExpanded?: boolean;
  readonly extraBottomPadding?: number;
  readonly onClose: () => void;
  readonly onSaveMeasurement: (
    value: ValidatedBodyMeasurementInput,
    existingId?: string,
  ) => void;
  readonly onSavePhoto: (params: AddProgressPhotoParams) => Promise<unknown>;
  readonly onDeletePhoto: (id: string) => void;
  readonly onDeleteMeasurement: (id: string) => void;
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerSelectionHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.selectionAsync().catch(() => {});
}

function triggerNotificationHaptic(
  enabled: boolean,
  type: Haptics.NotificationFeedbackType,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.notificationAsync(type).catch(() => {});
}

function toEditableDecimalString(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return String(roundClean(value, 1)).replace('.', ',');
}

function hasAnyOptionalMetrics(
  item: BodyMeasurement | null | undefined,
): boolean {
  if (!item) {
    return false;
  }
  return (
    (item.bodyFatPct !== null && item.bodyFatPct !== undefined) ||
    item.waistCm !== null ||
    item.chestCm !== null ||
    (item.shouldersCm !== null && item.shouldersCm !== undefined) ||
    (item.hipsCm !== null && item.hipsCm !== undefined) ||
    item.armCm !== null ||
    item.thighCm !== null
  );
}

function BodyCheckInSheetContent({
  measurements,
  photos,
  weightUnit,
  hapticsEnabled,
  initialEntry = null,
  initialCircumferencesExpanded = false,
  extraBottomPadding = 0,
  onClose,
  onSaveMeasurement,
  onSavePhoto,
  onDeletePhoto,
  onDeleteMeasurement,
}: Omit<BodyCheckInSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const [nowAnchorMs] = useState<number>(() => Date.now());
  const [todayIso] = useState<string>(() => getLocalIsoDate(nowAnchorMs));

  const initialMeasurement = initialEntry?.measurement ?? null;
  const isEditing = initialEntry !== null;

  const [reduceMotion, setReduceMotion] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const [checkInDate, setCheckInDate] = useState<string>(
    () => initialEntry?.date ?? todayIso,
  );
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<CheckInCalendarMonth>(
    () => {
      const initialParts = parseIsoDateParts(initialEntry?.date ?? todayIso);
      if (initialParts) {
        return { year: initialParts.year, month: initialParts.month };
      }
      const fallbackDate = new Date(nowAnchorMs);
      return {
        year: fallbackDate.getFullYear(),
        month: fallbackDate.getMonth() + 1,
      };
    },
  );
  const [weightText, setWeightText] = useState<string>(() => {
    if (initialMeasurement?.weightKg == null) {
      return '';
    }
    const converted =
      weightUnit === 'lb'
        ? kgToLb(initialMeasurement.weightKg, 1)
        : roundClean(initialMeasurement.weightKg, 1);
    return String(converted).replace('.', ',');
  });
  const [bodyFatText, setBodyFatText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.bodyFatPct),
  );
  const [waistText, setWaistText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.waistCm),
  );
  const [chestText, setChestText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.chestCm),
  );
  const [shouldersText, setShouldersText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.shouldersCm),
  );
  const [hipsText, setHipsText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.hipsCm),
  );
  const [armText, setArmText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.armCm),
  );
  const [thighText, setThighText] = useState<string>(() =>
    toEditableDecimalString(initialMeasurement?.thighCm),
  );
  const [noteText, setNoteText] = useState<string>(() => {
    if (initialMeasurement?.note) {
      return initialMeasurement.note;
    }
    const existingPhotoNote = initialEntry?.photos.find((p) => p.notes)?.notes;
    return existingPhotoNote ?? '';
  });
  const [circumferencesExpanded, setCircumferencesExpanded] = useState<boolean>(
    () =>
      initialCircumferencesExpanded ||
      hasAnyOptionalMetrics(initialMeasurement),
  );

  // Pending new photos chosen during this sheet session, keyed by pose
  const [pendingPhotos, setPendingPhotos] = useState<
    Partial<Record<ProgressPhotoPose, string>>
  >({});
  // If user chose to replace an existing saved photo in a slot, delete old one only upon save
  const [replacingSavedPhotoIds, setReplacingSavedPhotoIds] = useState<
    Partial<Record<ProgressPhotoPose, string>>
  >({});

  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const translateY = useSharedValue(0);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
      setCalendarOpen(false);
    });
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const savedPhotosForDate = photos.filter((p) => p.taken_date === checkInDate);
  const getSavedPhotosForPose = (pose: ProgressPhotoPose): ProgressPhoto[] =>
    savedPhotosForDate
      .filter((p) => p.pose === pose)
      .sort((a, b) => a.created_at - b.created_at);

  const hasAnyMeasurementDraftText = [
    weightText,
    bodyFatText,
    waistText,
    chestText,
    shouldersText,
    hipsText,
    armText,
    thighText,
  ].some((val) => val.trim().length > 0);

  const resolvedRecordedAtMs = resolveMeasurementTimestampForIsoDate(
    checkInDate,
    initialMeasurement?.recordedAtMs ?? null,
    nowAnchorMs,
  );

  const measurementDraftInput = {
    weightInput: weightText,
    weightUnit,
    bodyFatPctInput: bodyFatText,
    waistCmInput: waistText,
    chestCmInput: chestText,
    shouldersCmInput: shouldersText,
    hipsCmInput: hipsText,
    armCmInput: armText,
    thighCmInput: thighText,
    note: noteText,
    recordedAtMs: resolvedRecordedAtMs,
  };

  const measurementValidation = hasAnyMeasurementDraftText
    ? validateBodyMeasurementInput(measurementDraftInput)
    : null;

  const hasValidMeasurementField =
    measurementValidation !== null && measurementValidation.ok;
  const measurementDraftError =
    measurementValidation !== null && !measurementValidation.ok
      ? measurementValidation.error
      : null;

  const pendingPoseList = PROGRESS_PHOTO_POSES.filter(
    (pose) => typeof pendingPhotos[pose] === 'string' && pendingPhotos[pose]!.length > 0,
  );

  const unifiedValidation = validateUnifiedCheckInInput({
    date: checkInDate,
    hasValidMeasurementField,
    pendingPhotosCount: pendingPoseList.length,
    measurementError: measurementDraftError,
  });

  const canSave = unifiedValidation.ok && !isSaving && !isPicking;

  const canGoNextMonth = canNavigateToNextMonth(
    calendarMonth.year,
    calendarMonth.month,
    todayIso,
  );

  const calendarWeeks: CheckInCalendarCell[][] = [];
  if (calendarOpen) {
    const checkInDates = collectCheckInDates(measurements, photos);
    const gridCells = buildCheckInCalendarGrid({
      year: calendarMonth.year,
      month: calendarMonth.month,
      todayIso,
      selectedDate: checkInDate,
      checkInDates,
    });
    for (let i = 0; i < gridCells.length; i += 7) {
      calendarWeeks.push(gridCells.slice(i, i + 7));
    }
  }

  const formattedCheckInDate = formatItalianCheckInDate(checkInDate);
  const formattedCalendarHeader = formatItalianMonthYear(
    calendarMonth.year,
    calendarMonth.month,
  );

  const filledOptionalCount = [
    bodyFatText,
    waistText,
    chestText,
    shouldersText,
    hipsText,
    armText,
    thighText,
  ].filter((val) => val.trim().length > 0).length;

  const totalSlotPhotosCount = PROGRESS_PHOTO_POSES.reduce((acc, pose) => {
    if (pendingPhotos[pose]) {
      return acc + 1;
    }
    if (getSavedPhotosForPose(pose).length > 0) {
      return acc + 1;
    }
    return acc;
  }, 0);

  const handleClose = () => {
    if (isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    onClose();
  };

  const handleToggleCalendar = () => {
    triggerSelectionHaptic(hapticsEnabled);
    if (!calendarOpen) {
      Keyboard.dismiss();
      const parts = parseIsoDateParts(checkInDate);
      if (parts) {
        setCalendarMonth({ year: parts.year, month: parts.month });
      }
      setCalendarOpen(true);
    } else {
      setCalendarOpen(false);
    }
  };

  const handleShiftCalendarMonth = (deltaMonths: number) => {
    if (deltaMonths > 0 && !canGoNextMonth) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setCalendarMonth((prev) =>
      shiftCheckInCalendarMonth(prev.year, prev.month, deltaMonths, todayIso),
    );
  };

  const handleSelectCalendarDate = (dateIso: string) => {
    const resolvedDate = selectCheckInCalendarDate(
      dateIso,
      checkInDate,
      todayIso,
    );
    if (resolvedDate !== dateIso) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setCheckInDate(resolvedDate);
    setCalendarOpen(false);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const pickImageForPose = async (
    pose: ProgressPhotoPose,
    source: 'camera' | 'library',
    replaceSavedId?: string,
  ) => {
    if (isPicking || isSaving) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    setErrorMessage(null);
    setIsPicking(true);

    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setErrorMessage(
            'Permesso fotocamera negato. Abilita l’accesso alla fotocamera nelle Impostazioni del dispositivo per scattare una foto.',
          );
          triggerNotificationHaptic(
            hapticsEnabled,
            Haptics.NotificationFeedbackType.Warning,
          );
          return;
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.85,
          allowsEditing: false,
        });

        if (!result.canceled && result.assets && result.assets[0]?.uri) {
          const uri = result.assets[0].uri;
          setPendingPhotos((prev) => ({ ...prev, [pose]: uri }));
          if (replaceSavedId) {
            setReplacingSavedPhotoIds((prev) => ({
              ...prev,
              [pose]: replaceSavedId,
            }));
          }
        }
      } else {
        const permission =
          await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setErrorMessage(
            'Permesso libreria foto negato. Abilita l’accesso alle foto nelle Impostazioni del dispositivo per selezionare un’immagine.',
          );
          triggerNotificationHaptic(
            hapticsEnabled,
            Haptics.NotificationFeedbackType.Warning,
          );
          return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
          allowsEditing: false,
        });

        if (!result.canceled && result.assets && result.assets[0]?.uri) {
          const uri = result.assets[0].uri;
          setPendingPhotos((prev) => ({ ...prev, [pose]: uri }));
          if (replaceSavedId) {
            setReplacingSavedPhotoIds((prev) => ({
              ...prev,
              [pose]: replaceSavedId,
            }));
          }
        }
      }
    } catch {
      setErrorMessage(
        source === 'camera'
          ? 'Fotocamera non disponibile su questo dispositivo. Puoi scegliere una foto dalla libreria.'
          : 'Impossibile aprire la libreria foto in questo momento. Riprova.',
      );
    } finally {
      setIsPicking(false);
    }
  };

  const confirmDeleteSavedSlotPhoto = (photo: ProgressPhoto) => {
    triggerLightHaptic(hapticsEnabled);
    Alert.alert(
      'Elimina foto',
      `Vuoi eliminare definitivamente la foto "${getProgressPhotoPoseLabel(photo.pose)}" del ${formatTakenDateShort(photo.taken_date)}?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            onDeletePhoto(photo.id);
            setReplacingSavedPhotoIds((prev) => {
              const next = { ...prev };
              if (next[photo.pose] === photo.id) {
                delete next[photo.pose];
              }
              return next;
            });
          },
        },
      ],
    );
  };

  const handleRemoveSlot = (
    pose: ProgressPhotoPose,
    savedPhoto: ProgressPhoto | null,
  ) => {
    if (pendingPhotos[pose]) {
      triggerSelectionHaptic(hapticsEnabled);
      setPendingPhotos((prev) => {
        const next = { ...prev };
        delete next[pose];
        return next;
      });
      setReplacingSavedPhotoIds((prev) => {
        const next = { ...prev };
        delete next[pose];
        return next;
      });
      return;
    }
    if (savedPhoto) {
      confirmDeleteSavedSlotPhoto(savedPhoto);
    }
  };

  const handlePressPhotoSlot = (
    pose: ProgressPhotoPose,
    savedPhoto: ProgressPhoto | null,
  ) => {
    if (isPicking || isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);

    const hasPending = Boolean(pendingPhotos[pose]);
    const hasPhoto = hasPending || savedPhoto !== null;
    const poseLabel = getProgressPhotoPoseLabel(pose);
    const replaceId = !hasPending && savedPhoto ? savedPhoto.id : undefined;

    if (Platform.OS === 'ios') {
      if (!hasPhoto) {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: `Foto ${poseLabel}`,
            options: ['Annulla', 'Scatta foto', 'Scegli da libreria'],
            cancelButtonIndex: 0,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) {
              pickImageForPose(pose, 'camera').catch(() => {});
            } else if (buttonIndex === 2) {
              pickImageForPose(pose, 'library').catch(() => {});
            }
          },
        );
      } else {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title: `Foto ${poseLabel}`,
            options: [
              'Annulla',
              'Scatta nuova foto',
              'Scegli da libreria',
              hasPending ? 'Rimuovi foto' : 'Elimina foto salvata',
            ],
            cancelButtonIndex: 0,
            destructiveButtonIndex: 3,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) {
              pickImageForPose(pose, 'camera', replaceId).catch(() => {});
            } else if (buttonIndex === 2) {
              pickImageForPose(pose, 'library', replaceId).catch(() => {});
            } else if (buttonIndex === 3) {
              handleRemoveSlot(pose, savedPhoto);
            }
          },
        );
      }
      return;
    }

    if (!hasPhoto) {
      Alert.alert(`Foto ${poseLabel}`, 'Scegli la sorgente della foto', [
        {
          text: 'Scatta foto',
          onPress: () => {
            pickImageForPose(pose, 'camera').catch(() => {});
          },
        },
        {
          text: 'Scegli da libreria',
          onPress: () => {
            pickImageForPose(pose, 'library').catch(() => {});
          },
        },
        { text: 'Annulla', style: 'cancel' },
      ]);
    } else {
      Alert.alert(`Foto ${poseLabel}`, 'Gestisci lo scatto selezionato', [
        {
          text: 'Scatta nuova foto',
          onPress: () => {
            pickImageForPose(pose, 'camera', replaceId).catch(() => {});
          },
        },
        {
          text: 'Scegli da libreria',
          onPress: () => {
            pickImageForPose(pose, 'library', replaceId).catch(() => {});
          },
        },
        {
          text: hasPending ? 'Rimuovi foto' : 'Elimina foto salvata',
          style: 'destructive',
          onPress: () => handleRemoveSlot(pose, savedPhoto),
        },
        { text: 'Annulla', style: 'cancel' },
      ]);
    }
  };

  const handleConfirmDeleteCheckIn = () => {
    if (!initialEntry || isSaving) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);

    const entryMeasurements = initialEntry.measurements;
    const entryPhotos = photos.filter((p) => p.taken_date === initialEntry.date);
    const hasMeas = entryMeasurements.length > 0;
    const hasPh = entryPhotos.length > 0;

    if (!hasMeas && !hasPh) {
      onClose();
      return;
    }

    const parts: string[] = [];
    if (hasMeas) {
      parts.push(
        entryMeasurements.length === 1
          ? 'la misurazione'
          : `le ${entryMeasurements.length} misurazioni`,
      );
    }
    if (hasPh) {
      parts.push(
        entryPhotos.length === 1
          ? 'la foto'
          : `le ${entryPhotos.length} foto`,
      );
    }

    Alert.alert(
      'Elimina check-in',
      `Vuoi eliminare definitivamente ${parts.join(' e ')} del ${formatTakenDateShort(initialEntry.date)}?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            for (const m of entryMeasurements) {
              onDeleteMeasurement(m.id);
            }
            for (const p of entryPhotos) {
              onDeletePhoto(p.id);
            }
            onClose();
          },
        },
      ],
    );
  };

  const handleConfirmSave = async () => {
    if (isSaving || isPicking) {
      return;
    }

    if (!unifiedValidation.ok) {
      setErrorMessage(unifiedValidation.error);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Error,
      );
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    Keyboard.dismiss();

    try {
      const validatedMeasurement =
        measurementValidation && measurementValidation.ok
          ? measurementValidation.value
          : null;

      if (validatedMeasurement !== null) {
        onSaveMeasurement(validatedMeasurement, initialMeasurement?.id);
      }

      const trimmedNote =
        noteText.trim().length > 0 ? noteText.trim() : null;

      const weightForPhotos =
        validatedMeasurement?.weightKg != null
          ? validatedMeasurement.weightKg
          : matchClosestWeightForDate(checkInDate, measurements);

      for (const pose of pendingPoseList) {
        const sourceUri = pendingPhotos[pose];
        if (!sourceUri) {
          continue;
        }
        await onSavePhoto({
          sourceUri,
          taken_date: checkInDate,
          pose,
          weight_kg: weightForPhotos,
          notes: trimmedNote,
        });
        const oldSavedId = replacingSavedPhotoIds[pose];
        if (oldSavedId) {
          onDeletePhoto(oldSavedId);
        }
      }

      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );
      onClose();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore durante il salvataggio del check-in.';
      setErrorMessage(message);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Error,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const topPanGesture = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= DRAWER_DISMISS_DISTANCE_PT ||
        event.velocityY >= DRAWER_DISMISS_VELOCITY
      ) {
        runOnJS(handleClose)();
      } else {
        translateY.value = withTiming(0, { duration: 180 });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        translateY.value = withTiming(0, { duration: 180 });
      }
    });

  const sheetDragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding =
    (keyboardVisible ? 12 : Math.max(insets.bottom, 12)) + extraBottomPadding;
  const subtleBoxStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
  };
  const inputSurfaceStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
    color: theme.text.primary,
  };

  const makeDecimalHandler =
    (setter: (value: string) => void) => (text: string) => {
      setter(sanitizeDecimalInput(text, { maxDecimals: 1 }));
      if (errorMessage) {
        setErrorMessage(null);
      }
    };

  return (
    <View
      style={styles.overlayRoot}
      pointerEvents="box-none"
      accessibilityViewIsModal
    >
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
        exiting={reduceMotion ? undefined : FadeOut.duration(140)}
        style={[styles.backdrop, { backgroundColor: theme.overlay.scrim }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Chiudi scheda check-in corporeo"
        />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}
        pointerEvents="box-none"
      >
        <Animated.View
          entering={
            reduceMotion
              ? undefined
              : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
          }
          exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
          style={styles.sheetPositioner}
        >
          <Animated.View style={[styles.sheetAnimatedWrap, sheetDragStyle]}>
            <View
              style={[
                styles.sheetSurface,
                {
                  backgroundColor: sheetBg,
                  borderColor: theme.overlay.sheetBorder,
                  borderTopWidth: theme.surface.borderWidth,
                  borderLeftWidth: theme.surface.borderWidth,
                  borderRightWidth: theme.surface.borderWidth,
                  borderBottomWidth: 0,
                },
              ]}
            >
              {/* 1 solo grabber + fascia drag-to-dismiss dedicata */}
              <GestureDetector gesture={topPanGesture}>
                <View
                  collapsable={false}
                  style={[styles.dragHeaderArea, { backgroundColor: sheetBg }]}
                >
                  <View style={styles.grabberWrap}>
                    <View
                      style={[
                        styles.grabber,
                        {
                          backgroundColor: isHighContrast
                            ? 'rgba(0, 0, 0, 0.28)'
                            : 'rgba(255, 255, 255, 0.36)',
                        },
                      ]}
                    />
                  </View>

                  <View
                    style={[
                      styles.toolbar,
                      {
                        borderBottomWidth: theme.surface.borderWidth,
                        borderBottomColor: theme.surface.border,
                      },
                    ]}
                  >
                    <View style={styles.toolbarTitleStack}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.h2,
                          styles.toolbarTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        {isEditing ? 'Modifica Check-in' : 'Nuovo Check-in'}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: theme.text.secondary },
                        ]}
                      >
                        Peso, foto progressi e circonferenze in un unico record
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => {
                        handleConfirmSave().catch(() => {});
                      }}
                      disabled={!canSave}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !canSave }}
                      accessibilityLabel="Salva check-in corporeo"
                      style={({ pressed }) => [
                        styles.doneButton,
                        {
                          backgroundColor: theme.brand.primary,
                          opacity: !canSave ? 0.38 : pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      {isSaving ? (
                        <ActivityIndicator
                          size="small"
                          color={theme.brand.onPrimary}
                        />
                      ) : (
                        <Text
                          style={[
                            typography.caption,
                            styles.doneLabel,
                            { color: theme.brand.onPrimary },
                          ]}
                        >
                          Salva
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              </GestureDetector>

              <ScrollView
                bounces={false}
                alwaysBounceVertical={false}
                overScrollMode="never"
                style={styles.formScroll}
                contentContainerStyle={[
                  styles.formContent,
                  { paddingBottom: bottomPadding },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {errorMessage ? (
                  <View
                    style={[
                      styles.errorBanner,
                      {
                        borderColor: theme.accent.danger,
                        borderWidth: theme.surface.borderWidth,
                        backgroundColor: theme.surface.cardSubtle,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="exclamationmark.triangle.fill"
                      size={16}
                      color={theme.accent.danger}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.errorText,
                        { color: theme.accent.danger },
                      ]}
                    >
                      {errorMessage}
                    </Text>
                  </View>
                ) : null}

                {/* 1. Data compatta con calendario mensile inline */}
                <View style={styles.fieldGroup}>
                  <Pressable
                    onPress={handleToggleCalendar}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: calendarOpen }}
                    accessibilityLabel={`Data check-in ${formattedCheckInDate}. Tocca per ${calendarOpen ? 'chiudere' : 'aprire'} il calendario`}
                    style={({ pressed }) => [
                      styles.datePickerRow,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: calendarOpen
                          ? theme.brand.border
                          : theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <View style={styles.datePickerLeft}>
                      <Text
                        style={[
                          typography.micro,
                          { color: theme.text.secondary },
                        ]}
                      >
                        DATA
                      </Text>
                      <MonoText
                        variant="body"
                        color={theme.text.primary}
                        style={styles.datePickerValue}
                      >
                        {formattedCheckInDate}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.dateCalendarIconButton,
                        {
                          backgroundColor: calendarOpen
                            ? theme.brand.primary
                            : theme.brand.soft,
                          borderColor: calendarOpen
                            ? theme.brand.primary
                            : theme.brand.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="calendar"
                        size={17}
                        color={
                          calendarOpen
                            ? theme.brand.onPrimary
                            : theme.brand.primary
                        }
                        weight="semibold"
                      />
                    </View>
                  </Pressable>

                  {calendarOpen ? (
                    <View style={[styles.inlineCalendarCard, subtleBoxStyle]}>
                      <View style={styles.calendarMonthHeader}>
                        <Pressable
                          onPress={() => handleShiftCalendarMonth(-1)}
                          accessibilityRole="button"
                          accessibilityLabel="Mese precedente"
                          style={({ pressed }) => [
                            styles.calendarNavButton,
                            { opacity: pressed ? 0.65 : 1 },
                          ]}
                        >
                          <AppSymbol
                            name="chevron.left"
                            size={15}
                            color={theme.text.primary}
                            weight="semibold"
                          />
                        </Pressable>

                        <MonoText
                          variant="body"
                          color={theme.text.primary}
                          style={styles.calendarMonthTitle}
                        >
                          {formattedCalendarHeader}
                        </MonoText>

                        <Pressable
                          onPress={() => handleShiftCalendarMonth(1)}
                          disabled={!canGoNextMonth}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !canGoNextMonth }}
                          accessibilityLabel="Mese successivo"
                          style={({ pressed }) => [
                            styles.calendarNavButton,
                            {
                              opacity: !canGoNextMonth
                                ? 0.28
                                : pressed
                                  ? 0.65
                                  : 1,
                            },
                          ]}
                        >
                          <AppSymbol
                            name="chevron.right"
                            size={15}
                            color={theme.text.primary}
                            weight="semibold"
                          />
                        </Pressable>
                      </View>

                      <View style={styles.calendarWeekdaysRow}>
                        {CHECKIN_CALENDAR_WEEKDAY_LABELS.map((label, idx) => (
                          <View
                            key={`${label}-${idx}`}
                            style={styles.calendarWeekdayCell}
                          >
                            <Text
                              style={[
                                typography.microSubtle,
                                styles.calendarWeekdayLabel,
                                { color: theme.text.muted },
                              ]}
                            >
                              {label}
                            </Text>
                          </View>
                        ))}
                      </View>

                      <View style={styles.calendarWeeksStack}>
                        {calendarWeeks.map((week) => (
                          <View
                            key={week[0]?.date ?? 'week'}
                            style={styles.calendarWeekRow}
                          >
                            {week.map((cell) => {
                              if (!cell.inCurrentMonth) {
                                return (
                                  <View
                                    key={cell.date}
                                    style={styles.calendarDayCellSpacer}
                                  />
                                );
                              }

                              const dayTextColor = cell.isSelected
                                ? theme.brand.onPrimary
                                : cell.isToday
                                  ? theme.brand.primary
                                  : cell.isFuture
                                    ? theme.text.muted
                                    : theme.text.primary;

                              return (
                                <Pressable
                                  key={cell.date}
                                  onPress={() =>
                                    handleSelectCalendarDate(cell.date)
                                  }
                                  disabled={cell.isFuture}
                                  accessibilityRole="button"
                                  accessibilityState={{
                                    selected: cell.isSelected,
                                    disabled: cell.isFuture,
                                  }}
                                  accessibilityLabel={`${formatItalianCheckInDate(cell.date)}${cell.isToday ? ', oggi' : ''}${cell.hasCheckIn ? ', check-in registrato' : ''}`}
                                  style={({ pressed }) => [
                                    styles.calendarDayCell,
                                    {
                                      opacity: cell.isFuture
                                        ? 0.32
                                        : pressed
                                          ? 0.68
                                          : 1,
                                    },
                                  ]}
                                >
                                  <View
                                    style={[
                                      styles.calendarDayCircle,
                                      {
                                        backgroundColor: cell.isSelected
                                          ? theme.brand.primary
                                          : cell.isToday
                                            ? theme.brand.soft
                                            : 'transparent',
                                        borderColor:
                                          cell.isSelected || cell.isToday
                                            ? theme.brand.primary
                                            : 'transparent',
                                      },
                                    ]}
                                  >
                                    <MonoText
                                      variant="caption"
                                      color={dayTextColor}
                                      style={
                                        cell.isSelected || cell.isToday
                                          ? styles.calendarDayTextStrong
                                          : styles.calendarDayText
                                      }
                                    >
                                      {String(cell.dayOfMonth)}
                                    </MonoText>
                                  </View>

                                  <View style={styles.calendarDotSlot}>
                                    {cell.hasCheckIn ? (
                                      <View
                                        style={[
                                          styles.calendarCheckInDot,
                                          {
                                            backgroundColor:
                                              theme.brand.primary,
                                          },
                                        ]}
                                      />
                                    ) : null}
                                  </View>
                                </Pressable>
                              );
                            })}
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* 2. Peso Corporeo rapido in evidenza */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    PESO CORPOREO ({weightUnit.toUpperCase()}) · OPZIONALE
                  </Text>
                  <TextInput
                    value={weightText}
                    onChangeText={makeDecimalHandler(setWeightText)}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    placeholder={weightUnit === 'lb' ? 'Es. 165,0' : 'Es. 75,0'}
                    placeholderTextColor={theme.text.muted}
                    accessibilityLabel={`Peso corporeo in ${weightUnit} opzionale`}
                    style={[styles.numericInput, inputSurfaceStyle]}
                  />
                </View>

                {/* 3. Sezione Foto Progressi (opzionali) — 3 slot affiancati Fronte | Lato | Schiena */}
                <View style={styles.fieldGroup}>
                  <View style={styles.photoSectionHeader}>
                    <Text
                      style={[typography.micro, { color: theme.text.secondary }]}
                    >
                      FOTO PROGRESSI (OPZIONALI)
                    </Text>
                    {totalSlotPhotosCount > 0 ? (
                      <MonoText variant="micro" color={theme.brand.primary}>
                        {`${totalSlotPhotosCount}/3`}
                      </MonoText>
                    ) : (
                      <Text
                        style={[
                          typography.microSubtle,
                          { color: theme.text.muted },
                        ]}
                      >
                        Solo locali
                      </Text>
                    )}
                  </View>

                  <View style={styles.photoSlotsRow}>
                    {PROGRESS_PHOTO_POSE_OPTIONS.map((option) => {
                      const pose = option.key;
                      const pendingUri = pendingPhotos[pose] ?? null;
                      const savedList = getSavedPhotosForPose(pose);
                      const savedPhoto =
                        savedList.length > 0
                          ? savedList[savedList.length - 1]
                          : null;
                      const hasPhoto =
                        pendingUri !== null || savedPhoto !== null;
                      const extraCount =
                        !pendingUri && savedList.length > 1
                          ? savedList.length - 1
                          : 0;

                      return (
                        <View key={pose} style={styles.photoSlotCol}>
                          <Pressable
                            onPress={() =>
                              handlePressPhotoSlot(pose, savedPhoto)
                            }
                            disabled={isPicking || isSaving}
                            accessibilityRole="button"
                            accessibilityLabel={
                              hasPhoto
                                ? `Gestisci foto ${option.label}`
                                : `Aggiungi foto ${option.label}`
                            }
                            style={({ pressed }) => [
                              styles.photoSlotCard,
                              {
                                backgroundColor: theme.surface.cardSubtle,
                                borderColor: pendingUri
                                  ? theme.brand.primary
                                  : theme.surface.border,
                                borderWidth: theme.surface.borderWidth,
                                opacity:
                                  isPicking || isSaving
                                    ? 0.55
                                    : pressed
                                      ? 0.78
                                      : 1,
                              },
                            ]}
                          >
                            {pendingUri ? (
                              <Image
                                source={{ uri: pendingUri }}
                                resizeMode="cover"
                                style={styles.slotImage}
                              />
                            ) : savedPhoto ? (
                              <ProgressPhotoImage
                                uri={savedPhoto.file_uri}
                                style={styles.slotImage}
                                fallbackCompact
                              />
                            ) : (
                              <View style={styles.emptySlotInner}>
                                <View
                                  style={[
                                    styles.emptySlotIconWrap,
                                    { backgroundColor: theme.brand.soft },
                                  ]}
                                >
                                  <AppSymbol
                                    name="camera"
                                    size={16}
                                    color={theme.brand.primary}
                                    weight="semibold"
                                  />
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    typography.micro,
                                    styles.emptySlotLabel,
                                    { color: theme.text.secondary },
                                  ]}
                                >
                                  {option.label}
                                </Text>
                              </View>
                            )}

                            {hasPhoto ? (
                              <View style={styles.slotBottomOverlay}>
                                <View style={styles.slotPoseBadge}>
                                  <Text
                                    numberOfLines={1}
                                    style={[
                                      typography.microSubtle,
                                      styles.slotPoseBadgeText,
                                    ]}
                                  >
                                    {extraCount > 0
                                      ? `${option.label} +${extraCount}`
                                      : option.label}
                                  </Text>
                                </View>
                              </View>
                            ) : null}
                          </Pressable>

                          {hasPhoto ? (
                            <Pressable
                              onPress={() =>
                                handleRemoveSlot(pose, savedPhoto)
                              }
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={
                                pendingUri
                                  ? `Rimuovi foto ${option.label}`
                                  : `Elimina foto salvata ${option.label}`
                              }
                              style={({ pressed }) => [
                                styles.slotRemoveBadge,
                                { opacity: pressed ? 0.7 : 1 },
                              ]}
                            >
                              <AppSymbol
                                name={pendingUri ? 'xmark' : 'trash'}
                                size={11}
                                color="#FFFFFF"
                                weight="bold"
                              />
                            </Pressable>
                          ) : null}
                        </View>
                      );
                    })}
                  </View>
                </View>

                {/* 4. Accordion Circonferenze e Composizione (collassato di default) */}
                <View style={[styles.accordionBox, subtleBoxStyle]}>
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic(hapticsEnabled);
                      setCircumferencesExpanded((prev) => !prev);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: circumferencesExpanded }}
                    accessibilityLabel="Mostra o nascondi circonferenze e composizione opzionali"
                    style={({ pressed }) => [
                      styles.accordionHeader,
                      { opacity: pressed ? 0.72 : 1 },
                    ]}
                  >
                    <View style={styles.accordionHeaderLeft}>
                      <AppSymbol
                        name="ruler"
                        size={15}
                        color={theme.brand.primary}
                        weight="semibold"
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.accordionTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        Circonferenze e Composizione
                      </Text>
                    </View>

                    <View style={styles.accordionHeaderRight}>
                      {filledOptionalCount > 0 ? (
                        <View
                          style={[
                            styles.filledBadge,
                            { backgroundColor: theme.brand.soft },
                          ]}
                        >
                          <MonoText variant="micro" color={theme.brand.primary}>
                            {String(filledOptionalCount)}
                          </MonoText>
                        </View>
                      ) : null}
                      <AppSymbol
                        name={
                          circumferencesExpanded ? 'chevron.up' : 'chevron.down'
                        }
                        size={13}
                        color={theme.text.secondary}
                        weight="semibold"
                      />
                    </View>
                  </Pressable>

                  {circumferencesExpanded ? (
                    <View
                      style={[
                        styles.accordionBody,
                        {
                          borderTopWidth: theme.surface.borderWidth,
                          borderTopColor: theme.surface.border,
                        },
                      ]}
                    >
                      <View style={styles.twoColGrid}>
                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Massa grassa (%)
                          </Text>
                          <TextInput
                            value={bodyFatText}
                            onChangeText={makeDecimalHandler(setBodyFatText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="14,5"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Percentuale massa grassa"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Vita (cm)
                          </Text>
                          <TextInput
                            value={waistText}
                            onChangeText={makeDecimalHandler(setWaistText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="80,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza vita in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Petto (cm)
                          </Text>
                          <TextInput
                            value={chestText}
                            onChangeText={makeDecimalHandler(setChestText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="100,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza petto in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Spalle (cm)
                          </Text>
                          <TextInput
                            value={shouldersText}
                            onChangeText={makeDecimalHandler(setShouldersText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="118,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza spalle in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Fianchi (cm)
                          </Text>
                          <TextInput
                            value={hipsText}
                            onChangeText={makeDecimalHandler(setHipsText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="95,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza fianchi in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Braccio (cm)
                          </Text>
                          <TextInput
                            value={armText}
                            onChangeText={makeDecimalHandler(setArmText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="36,5"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza braccio in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>

                        <View style={styles.halfField}>
                          <Text
                            style={[
                              typography.caption,
                              { color: theme.text.secondary },
                            ]}
                          >
                            Coscia (cm)
                          </Text>
                          <TextInput
                            value={thighText}
                            onChangeText={makeDecimalHandler(setThighText)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                            placeholder="58,0"
                            placeholderTextColor={theme.text.muted}
                            accessibilityLabel="Circonferenza coscia in centimetri"
                            style={[
                              styles.numericInput,
                              inputSurfaceStyle,
                              { backgroundColor: theme.overlay.sheetSurface },
                            ]}
                          />
                        </View>
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* 5. Nota breve condivisa */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    NOTA BREVE (OPZIONALE)
                  </Text>
                  <TextInput
                    value={noteText}
                    onChangeText={(text) => {
                      setNoteText(text);
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    maxLength={MAX_MEASUREMENT_NOTE_LENGTH}
                    returnKeyType="done"
                    placeholder="Es. peso mattutino a digiuno, luce naturale"
                    placeholderTextColor={theme.text.muted}
                    accessibilityLabel="Nota breve opzionale"
                    style={[styles.textInput, inputSurfaceStyle]}
                  />
                </View>

                {/* Eliminazione record in modalità modifica */}
                {isEditing ? (
                  <Pressable
                    onPress={handleConfirmDeleteCheckIn}
                    disabled={isSaving}
                    accessibilityRole="button"
                    accessibilityLabel="Elimina questo check-in"
                    style={({ pressed }) => [
                      styles.deleteCheckInButton,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.accent.danger,
                        borderWidth: theme.surface.borderWidth,
                        opacity: isSaving ? 0.45 : pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppSymbol
                      name="trash"
                      size={15}
                      color={theme.accent.danger}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.deleteCheckInLabel,
                        { color: theme.accent.danger },
                      ]}
                    >
                      Elimina check-in
                    </Text>
                  </Pressable>
                ) : null}
              </ScrollView>
            </View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

export function BodyCheckInSheet({
  visible,
  measurements,
  photos,
  weightUnit,
  hapticsEnabled,
  initialEntry = null,
  initialCircumferencesExpanded = false,
  extraBottomPadding = 0,
  onClose,
  onSaveMeasurement,
  onSavePhoto,
  onDeletePhoto,
  onDeleteMeasurement,
}: BodyCheckInSheetProps) {
  const sheetKey = initialEntry
    ? `edit-${initialEntry.date}-${initialEntry.measurement?.id ?? 'no-m'}`
    : initialCircumferencesExpanded
      ? 'new-circ'
      : 'new';

  return (
    <RootSheetPortal visible={visible} onRequestClose={onClose}>
      {visible ? (
        <BodyCheckInSheetContent
          key={sheetKey}
          measurements={measurements}
          photos={photos}
          weightUnit={weightUnit}
          hapticsEnabled={hapticsEnabled}
          initialEntry={initialEntry}
          initialCircumferencesExpanded={initialCircumferencesExpanded}
          extraBottomPadding={extraBottomPadding}
          onClose={onClose}
          onSaveMeasurement={onSaveMeasurement}
          onSavePhoto={onSavePhoto}
          onDeletePhoto={onDeletePhoto}
          onDeleteMeasurement={onDeleteMeasurement}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 65,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  keyboardAvoiding: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPositioner: {
    width: '100%',
    maxHeight: '90%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetAnimatedWrap: {
    width: '100%',
    maxHeight: '100%',
  },
  sheetSurface: {
    width: '100%',
    maxHeight: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    ...continuousCurve,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 16,
  },
  dragHeaderArea: {
    minHeight: 76,
    width: '100%',
  },
  grabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  toolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toolbarTitleStack: {
    flex: 1,
    gap: 1,
  },
  toolbarTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  doneButton: {
    minHeight: touchTargets.min,
    minWidth: 74,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontWeight: '700',
  },
  formScroll: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 520,
  },
  formContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  errorBanner: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  datePickerRow: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: 4,
    gap: spacing.sm,
  },
  datePickerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  datePickerValue: {
    fontWeight: '600',
  },
  dateCalendarIconButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.cardCompact - 4,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalendarCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  calendarMonthHeader: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calendarNavButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthTitle: {
    fontWeight: '700',
  },
  calendarWeekdaysRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 2,
  },
  calendarWeekdayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarWeekdayLabel: {
    fontWeight: '700',
  },
  calendarWeeksStack: {
    gap: 2,
  },
  calendarWeekRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  calendarDayCellSpacer: {
    flex: 1,
    minHeight: touchTargets.min,
  },
  calendarDayCell: {
    flex: 1,
    minHeight: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    gap: 2,
  },
  calendarDayCircle: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayText: {
    fontWeight: '500',
  },
  calendarDayTextStrong: {
    fontWeight: '700',
  },
  calendarDotSlot: {
    height: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCheckInDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  photoSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  photoSlotsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  photoSlotCol: {
    flex: 1,
    position: 'relative',
  },
  photoSlotCard: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  slotImage: {
    width: '100%',
    height: '100%',
  },
  emptySlotInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  emptySlotIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlotLabel: {
    fontWeight: '700',
    textAlign: 'center',
  },
  slotBottomOverlay: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  slotPoseBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  slotPoseBadgeText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  slotRemoveBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  accordionHeader: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  accordionHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  accordionTitle: {
    fontWeight: '600',
  },
  accordionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  filledBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accordionBody: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  halfField: {
    width: '48.4%',
    flexGrow: 1,
    gap: 4,
  },
  numericInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  deleteCheckInButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  deleteCheckInLabel: {
    fontWeight: '700',
  },
});
