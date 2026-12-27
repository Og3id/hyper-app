import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { InlineDatePicker } from '@/components/ui/InlineDatePicker';
import {
  KeyboardAwareScrollView,
  KeyboardAwareTextInput,
} from '@/components/ui/KeyboardAwareScrollView';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import {
  collectCheckInDates,
  hasUnsavedBodyCheckInChanges,
  resolveMeasurementTimestampForIsoDate,
  validateUnifiedCheckInInput,
  type BodyCheckInDraftSnapshot,
  type BodyCheckInEntry,
} from '@/domain/bodyCheckIn';
import {
  estimateLeanMassKg,
  MAX_MEASUREMENT_NOTE_LENGTH,
  validateBodyMeasurementInput,
  type BodyMeasurement,
  type ValidatedBodyMeasurementInput,
} from '@/domain/bodyMeasurements';
import {
  convertCircumferenceFromCm,
  type LengthUnit,
} from '@/domain/bodyMetrics';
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
import {
  sanitizeDecimalInput,
  validateBodyWeightKg,
  validateOptionalBodyFatPct,
} from '@/domain/validation';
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
  readonly lengthUnit?: LengthUnit;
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

function toEditableWeightString(
  kgValue: number | null | undefined,
  weightUnit: WeightUnit,
): string {
  if (kgValue === null || kgValue === undefined || !Number.isFinite(kgValue)) {
    return '';
  }
  const converted =
    weightUnit === 'lb' ? kgToLb(kgValue, 1) : roundClean(kgValue, 1);
  return String(converted).replace('.', ',');
}

function toEditableCircumferenceString(
  cmValue: number | null | undefined,
  lengthUnit: LengthUnit,
): string {
  if (cmValue === null || cmValue === undefined || !Number.isFinite(cmValue)) {
    return '';
  }
  const converted = convertCircumferenceFromCm(cmValue, lengthUnit, 1);
  return String(converted).replace('.', ',');
}

function hasAnyOptionalMetrics(
  item: BodyMeasurement | null | undefined,
): boolean {
  if (!item) {
    return false;
  }
  return (
    (item.bodyFatPct !== null && item.bodyFatPct !== undefined) ||
    (item.leanMassKg !== null && item.leanMassKg !== undefined) ||
    (item.neckCm !== null && item.neckCm !== undefined) ||
    (item.shouldersCm !== null && item.shouldersCm !== undefined) ||
    item.chestCm !== null ||
    item.armCm !== null ||
    (item.forearmCm !== null && item.forearmCm !== undefined) ||
    item.waistCm !== null ||
    (item.hipsCm !== null && item.hipsCm !== undefined) ||
    (item.glutesCm !== null && item.glutesCm !== undefined) ||
    item.thighCm !== null ||
    (item.calfCm !== null && item.calfCm !== undefined)
  );
}

interface BodyCheckInSheetContentProps
  extends Omit<BodyCheckInSheetProps, 'visible'> {
  readonly onRegisterDismissAttempt: (handler: (() => void) | null) => void;
}

function BodyCheckInSheetContent({
  measurements,
  photos,
  weightUnit,
  lengthUnit = 'cm',
  hapticsEnabled,
  initialEntry = null,
  initialCircumferencesExpanded = false,
  extraBottomPadding = 0,
  onClose,
  onSaveMeasurement,
  onSavePhoto,
  onDeletePhoto,
  onDeleteMeasurement,
  onRegisterDismissAttempt,
}: BodyCheckInSheetContentProps) {
  const { theme, isHighContrast } = useAppTheme();

  const [nowAnchorMs] = useState<number>(() => Date.now());
  const [todayIso] = useState<string>(() => getLocalIsoDate(nowAnchorMs));

  const initialMeasurement = initialEntry?.measurement ?? null;
  const isEditing = initialEntry !== null;

  const [initialSnapshot] = useState<BodyCheckInDraftSnapshot>(() => {
    const initialWeightText = toEditableWeightString(
      initialMeasurement?.weightKg,
      weightUnit,
    );
    const existingPhotoNote = initialEntry?.photos.find((p) => p.notes)?.notes;
    return {
      date: initialEntry?.date ?? todayIso,
      weightText: initialWeightText,
      bodyFatText: toEditableDecimalString(initialMeasurement?.bodyFatPct),
      leanMassText: toEditableWeightString(
        initialMeasurement?.leanMassKg,
        weightUnit,
      ),
      neckText: toEditableCircumferenceString(
        initialMeasurement?.neckCm,
        lengthUnit,
      ),
      shouldersText: toEditableCircumferenceString(
        initialMeasurement?.shouldersCm,
        lengthUnit,
      ),
      chestText: toEditableCircumferenceString(
        initialMeasurement?.chestCm,
        lengthUnit,
      ),
      armText: toEditableCircumferenceString(
        initialMeasurement?.armCm,
        lengthUnit,
      ),
      forearmText: toEditableCircumferenceString(
        initialMeasurement?.forearmCm,
        lengthUnit,
      ),
      waistText: toEditableCircumferenceString(
        initialMeasurement?.waistCm,
        lengthUnit,
      ),
      hipsText: toEditableCircumferenceString(
        initialMeasurement?.hipsCm,
        lengthUnit,
      ),
      glutesText: toEditableCircumferenceString(
        initialMeasurement?.glutesCm,
        lengthUnit,
      ),
      thighText: toEditableCircumferenceString(
        initialMeasurement?.thighCm,
        lengthUnit,
      ),
      calfText: toEditableCircumferenceString(
        initialMeasurement?.calfCm,
        lengthUnit,
      ),
      noteText: initialMeasurement?.note ?? existingPhotoNote ?? '',
    };
  });

  const [checkInDate, setCheckInDate] = useState<string>(
    () => initialSnapshot.date,
  );
  const [weightText, setWeightText] = useState<string>(
    () => initialSnapshot.weightText,
  );
  const [bodyFatText, setBodyFatText] = useState<string>(
    () => initialSnapshot.bodyFatText,
  );
  const [leanMassText, setLeanMassText] = useState<string>(
    () => initialSnapshot.leanMassText ?? '',
  );
  const [leanMassManual, setLeanMassManual] = useState<boolean>(
    () => (initialSnapshot.leanMassText ?? '').trim().length > 0,
  );
  const [neckText, setNeckText] = useState<string>(
    () => initialSnapshot.neckText ?? '',
  );
  const [shouldersText, setShouldersText] = useState<string>(
    () => initialSnapshot.shouldersText,
  );
  const [chestText, setChestText] = useState<string>(
    () => initialSnapshot.chestText,
  );
  const [armText, setArmText] = useState<string>(() => initialSnapshot.armText);
  const [forearmText, setForearmText] = useState<string>(
    () => initialSnapshot.forearmText ?? '',
  );
  const [waistText, setWaistText] = useState<string>(
    () => initialSnapshot.waistText,
  );
  const [hipsText, setHipsText] = useState<string>(
    () => initialSnapshot.hipsText,
  );
  const [glutesText, setGlutesText] = useState<string>(
    () => initialSnapshot.glutesText ?? '',
  );
  const [thighText, setThighText] = useState<string>(
    () => initialSnapshot.thighText,
  );
  const [calfText, setCalfText] = useState<string>(
    () => initialSnapshot.calfText ?? '',
  );
  const [noteText, setNoteText] = useState<string>(
    () => initialSnapshot.noteText,
  );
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
  const discardAlertOpenRef = useRef(false);

  const savedPhotosForDate = photos.filter((p) => p.taken_date === checkInDate);
  const getSavedPhotosForPose = (pose: ProgressPhotoPose): ProgressPhoto[] =>
    savedPhotosForDate
      .filter((p) => p.pose === pose)
      .sort((a, b) => a.created_at - b.created_at);

  const hasAnyMeasurementDraftText = [
    weightText,
    bodyFatText,
    leanMassText,
    neckText,
    shouldersText,
    chestText,
    armText,
    forearmText,
    waistText,
    hipsText,
    glutesText,
    thighText,
    calfText,
  ].some((val) => val.trim().length > 0);

  const parsedWeightForEstimate =
    weightText.trim().length > 0
      ? validateBodyWeightKg(weightText, weightUnit)
      : null;
  const parsedBodyFatForEstimate =
    bodyFatText.trim().length > 0
      ? validateOptionalBodyFatPct(bodyFatText, 'Massa grassa')
      : null;
  const estimatedLeanMassKg =
    parsedWeightForEstimate?.ok &&
    parsedBodyFatForEstimate?.ok &&
    parsedBodyFatForEstimate.value !== null
      ? estimateLeanMassKg(
          parsedWeightForEstimate.value,
          parsedBodyFatForEstimate.value,
        )
      : null;
  const estimatedLeanMassDisplay =
    estimatedLeanMassKg !== null
      ? toEditableWeightString(estimatedLeanMassKg, weightUnit)
      : null;
  const showLeanMassSuggestion =
    estimatedLeanMassDisplay !== null &&
    !leanMassManual &&
    leanMassText.trim() !== estimatedLeanMassDisplay;

  const resolvedRecordedAtMs = resolveMeasurementTimestampForIsoDate(
    checkInDate,
    initialMeasurement?.recordedAtMs ?? null,
    nowAnchorMs,
  );

  const measurementDraftInput = {
    weightInput: weightText,
    weightUnit,
    lengthUnit,
    bodyFatPctInput: bodyFatText,
    leanMassInput: leanMassText,
    neckCmInput: neckText,
    shouldersCmInput: shouldersText,
    chestCmInput: chestText,
    armCmInput: armText,
    forearmCmInput: forearmText,
    waistCmInput: waistText,
    hipsCmInput: hipsText,
    glutesCmInput: glutesText,
    thighCmInput: thighText,
    calfCmInput: calfText,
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

  const filledOptionalCount = [
    bodyFatText,
    leanMassText,
    neckText,
    shouldersText,
    chestText,
    armText,
    forearmText,
    waistText,
    hipsText,
    glutesText,
    thighText,
    calfText,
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

  const replacingPhotosCount = Object.values(replacingSavedPhotoIds).filter(
    (id): id is string => typeof id === 'string' && id.length > 0,
  ).length;

  const hasUnsavedChanges = hasUnsavedBodyCheckInChanges({
    initial: initialSnapshot,
    current: {
      date: checkInDate,
      weightText,
      bodyFatText,
      leanMassText,
      neckText,
      shouldersText,
      chestText,
      armText,
      forearmText,
      waistText,
      hipsText,
      glutesText,
      thighText,
      calfText,
      noteText,
    },
    pendingPhotosCount: pendingPoseList.length,
    replacingPhotosCount,
    existingSavedPhotosCount: initialEntry?.photos.length ?? 0,
  });

  const handleClose = useCallback(() => {
    if (isSaving || discardAlertOpenRef.current) {
      return;
    }
    if (!hasUnsavedChanges) {
      Keyboard.dismiss();
      triggerLightHaptic(hapticsEnabled);
      onClose();
      return;
    }

    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    discardAlertOpenRef.current = true;
    Alert.alert(
      'Modifiche non salvate',
      'Hai inserito dei dati nel check-in. Vuoi uscire senza salvare?',
      [
        {
          text: 'Continua',
          style: 'cancel',
          onPress: () => {
            discardAlertOpenRef.current = false;
          },
        },
        {
          text: 'Scarta',
          style: 'destructive',
          onPress: () => {
            discardAlertOpenRef.current = false;
            onClose();
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          discardAlertOpenRef.current = false;
        },
      },
    );
  }, [hasUnsavedChanges, hapticsEnabled, isSaving, onClose]);

  useEffect(() => {
    onRegisterDismissAttempt(handleClose);
    return () => {
      onRegisterDismissAttempt(null);
    };
  }, [handleClose, onRegisterDismissAttempt]);

  const handleChangeCheckInDate = (nextDate: string) => {
    setCheckInDate(nextDate);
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
            options: ['Annulla', 'Scatta foto', 'Scegli dalla libreria'],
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
              'Scatta foto',
              'Scegli dalla libreria',
              'Rimuovi foto',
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
          text: 'Scegli dalla libreria',
          onPress: () => {
            pickImageForPose(pose, 'library').catch(() => {});
          },
        },
        { text: 'Annulla', style: 'cancel' },
      ]);
    } else {
      Alert.alert(`Foto ${poseLabel}`, 'Gestisci lo scatto selezionato', [
        {
          text: 'Scatta foto',
          onPress: () => {
            pickImageForPose(pose, 'camera', replaceId).catch(() => {});
          },
        },
        {
          text: 'Scegli dalla libreria',
          onPress: () => {
            pickImageForPose(pose, 'library', replaceId).catch(() => {});
          },
        },
        {
          text: 'Rimuovi foto',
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

  const sheetBg = theme.overlay.sheetSurface;
  const bottomPadding =
    extraBottomPadding > 0 ? extraBottomPadding : spacing.xs;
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

  const handleChangeLeanMass = (text: string) => {
    const cleaned = sanitizeDecimalInput(text, { maxDecimals: 1 });
    setLeanMassText(cleaned);
    setLeanMassManual(cleaned.trim().length > 0);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleApplyEstimatedLeanMass = () => {
    if (!estimatedLeanMassDisplay) {
      return;
    }
    triggerSelectionHaptic(hapticsEnabled);
    setLeanMassText(estimatedLeanMassDisplay);
    setLeanMassManual(false);
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  return (
    <View style={styles.sheetInner}>
      {/* 1 solo grabber + fascia drag-to-dismiss dedicata */}
      <RootSheetDragHeader
        onDismiss={handleClose}
        snapBackOnDismiss={hasUnsavedChanges}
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
      </RootSheetDragHeader>

              <KeyboardAwareScrollView
                bounces={false}
                alwaysBounceVertical={false}
                overScrollMode="never"
                keyboardPaddingMode="sheet"
                style={styles.formScroll}
                contentContainerStyle={[
                  styles.formContent,
                  { paddingBottom: bottomPadding },
                ]}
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

                {/* 1. Barra data `<  [icona] data  >` con calendario mensile inline */}
                <View style={styles.fieldGroup}>
                  <InlineDatePicker
                    value={checkInDate}
                    todayIso={todayIso}
                    onChange={handleChangeCheckInDate}
                    hapticsEnabled={hapticsEnabled}
                    variant="default"
                    resolveMarkedDates={() =>
                      collectCheckInDates(measurements, photos)
                    }
                    accessibilityDateLabelPrefix="Data check-in"
                    closeOnKeyboardShow
                  />
                </View>

                {/* 2. Peso Corporeo rapido in evidenza */}
                <View style={styles.fieldGroup}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    PESO CORPOREO ({weightUnit.toUpperCase()}) · OPZIONALE
                  </Text>
                  <KeyboardAwareTextInput
                    value={weightText}
                    onChangeText={makeDecimalHandler(setWeightText)}
                    keyboardType="decimal-pad"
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
                      <MonoText variant="micro" color={theme.brand.accentText}>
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
                              <>
                                <View style={styles.slotCameraCornerBadge}>
                                  <AppSymbol
                                    name="camera.fill"
                                    size={10}
                                    color="#FFFFFF"
                                    weight="semibold"
                                  />
                                </View>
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
                              </>
                            ) : null}
                          </Pressable>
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
                          <MonoText variant="micro" color={theme.brand.accentText}>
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
                      {/* Area Composizione Corporea: Massa grassa (%) | Massa magra (kg/lb) */}
                      <View style={styles.compositionSection}>
                        <Text
                          style={[
                            typography.micro,
                            { color: theme.text.secondary },
                          ]}
                        >
                          COMPOSIZIONE CORPOREA
                        </Text>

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
                            <KeyboardAwareTextInput
                              value={bodyFatText}
                              onChangeText={makeDecimalHandler(setBodyFatText)}
                              keyboardType="decimal-pad"
                              placeholder="Es. 14,0"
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
                              {`Massa magra (${weightUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={leanMassText}
                              onChangeText={handleChangeLeanMass}
                              keyboardType="decimal-pad"
                              placeholder={
                                estimatedLeanMassDisplay
                                  ? `Stima ${estimatedLeanMassDisplay}`
                                  : weightUnit === 'lb'
                                    ? 'Es. 142,0'
                                    : 'Es. 64,5'
                              }
                              placeholderTextColor={theme.text.muted}
                              accessibilityLabel={`Massa magra in ${weightUnit}`}
                              style={[
                                styles.numericInput,
                                inputSurfaceStyle,
                                { backgroundColor: theme.overlay.sheetSurface },
                              ]}
                            />
                          </View>
                        </View>

                        {showLeanMassSuggestion && estimatedLeanMassDisplay ? (
                          <Pressable
                            onPress={handleApplyEstimatedLeanMass}
                            accessibilityRole="button"
                            accessibilityLabel={`Applica stima automatica massa magra ${estimatedLeanMassDisplay} ${weightUnit}`}
                            style={({ pressed }) => [
                              styles.leanEstimatePill,
                              {
                                backgroundColor: theme.brand.soft,
                                borderColor: theme.brand.border,
                                borderWidth: theme.surface.borderWidth,
                                opacity: pressed ? 0.75 : 1,
                              },
                            ]}
                          >
                            <View style={styles.leanEstimateLeft}>
                              <AppSymbol
                                name="sparkles"
                                size={13}
                                color={theme.brand.accentText}
                                weight="semibold"
                              />
                              <Text
                                numberOfLines={1}
                                style={[
                                  typography.caption,
                                  { color: theme.text.secondary },
                                ]}
                              >
                                Stima automatica:{' '}
                              </Text>
                              <MonoText
                                variant="caption"
                                color={theme.brand.accentText}
                                style={styles.leanEstimateValue}
                              >
                                {`${estimatedLeanMassDisplay} ${weightUnit}`}
                              </MonoText>
                            </View>
                            <Text
                              style={[
                                typography.micro,
                                styles.leanEstimateAction,
                                { color: theme.brand.accentText },
                              ]}
                            >
                              USA STIMA
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>

                      <View
                        style={[
                          styles.sectionDivider,
                          { backgroundColor: theme.surface.border },
                        ]}
                      />

                      {/* 10 Circonferenze Muscolari ordinate dall'alto verso il basso */}
                      <View style={styles.circumferencesSection}>
                        <Text
                          style={[
                            typography.micro,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {`CIRCONFERENZE (${lengthUnit.toUpperCase()})`}
                        </Text>

                        <View style={styles.twoColGrid}>
                          <View style={styles.halfField}>
                            <Text
                              style={[
                                typography.caption,
                                { color: theme.text.secondary },
                              ]}
                            >
                              {`Collo (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={neckText}
                              onChangeText={makeDecimalHandler(setNeckText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza collo in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Spalle (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={shouldersText}
                              onChangeText={makeDecimalHandler(setShouldersText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza spalle in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Petto (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={chestText}
                              onChangeText={makeDecimalHandler(setChestText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza petto in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Braccio (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={armText}
                              onChangeText={makeDecimalHandler(setArmText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza braccio in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Avambraccio (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={forearmText}
                              onChangeText={makeDecimalHandler(setForearmText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza avambraccio in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Vita (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={waistText}
                              onChangeText={makeDecimalHandler(setWaistText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza vita in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Fianchi (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={hipsText}
                              onChangeText={makeDecimalHandler(setHipsText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza fianchi in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Glutei (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={glutesText}
                              onChangeText={makeDecimalHandler(setGlutesText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza glutei in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Coscia (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={thighText}
                              onChangeText={makeDecimalHandler(setThighText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza coscia in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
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
                              {`Polpaccio (${lengthUnit})`}
                            </Text>
                            <KeyboardAwareTextInput
                              value={calfText}
                              onChangeText={makeDecimalHandler(setCalfText)}
                              keyboardType="decimal-pad"
                              accessibilityLabel={`Circonferenza polpaccio in ${lengthUnit === 'in' ? 'pollici' : 'centimetri'}`}
                              style={[
                                styles.numericInput,
                                inputSurfaceStyle,
                                { backgroundColor: theme.overlay.sheetSurface },
                              ]}
                            />
                          </View>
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
                  <KeyboardAwareTextInput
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
              </KeyboardAwareScrollView>
    </View>
  );
}

export function BodyCheckInSheet({
  visible,
  measurements,
  photos,
  weightUnit,
  lengthUnit = 'cm',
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
  const dismissAttemptRef = useRef<(() => void) | null>(null);

  const registerDismissAttempt = useCallback((handler: (() => void) | null) => {
    dismissAttemptRef.current = handler;
  }, []);

  const handlePortalRequestClose = useCallback(() => {
    if (dismissAttemptRef.current) {
      dismissAttemptRef.current();
      return;
    }
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const baseKey = initialEntry
    ? `edit-${initialEntry.date}-${initialEntry.measurement?.id ?? 'no-m'}`
    : initialCircumferencesExpanded
      ? 'new-circ'
      : 'new';
  const sheetKey = `${baseKey}-${weightUnit}-${lengthUnit}`;

  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      onRequestClose={handlePortalRequestClose}
      backdropAccessibilityLabel="Chiudi scheda check-in corporeo"
      zIndex={65}
      maxHeight="90%"
    >
      {visible ? (
        <BodyCheckInSheetContent
          key={sheetKey}
          measurements={measurements}
          photos={photos}
          weightUnit={weightUnit}
          lengthUnit={lengthUnit}
          hapticsEnabled={hapticsEnabled}
          initialEntry={initialEntry}
          initialCircumferencesExpanded={initialCircumferencesExpanded}
          extraBottomPadding={extraBottomPadding}
          onClose={onClose}
          onSaveMeasurement={onSaveMeasurement}
          onSavePhoto={onSavePhoto}
          onDeletePhoto={onDeletePhoto}
          onDeleteMeasurement={onDeleteMeasurement}
          onRegisterDismissAttempt={registerDismissAttempt}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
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
  slotCameraCornerBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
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
    gap: spacing.md,
  },
  compositionSection: {
    gap: spacing.xs + 2,
  },
  circumferencesSection: {
    gap: spacing.xs + 2,
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
  },
  leanEstimatePill: {
    minHeight: touchTargets.min,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  leanEstimateLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  leanEstimateValue: {
    fontWeight: '700',
  },
  leanEstimateAction: {
    fontWeight: '700',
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
