import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import type { WheelPickerOption } from '@/components/ui/IOSWheelPicker';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  PickerDrawer,
  type MultiSelectOption,
} from '@/components/ui/PickerDrawer';
import {
  RootSheetPortalProvider,
  SheetKeyboardDismissPill,
  useFormSheetKeyboardStyles,
} from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getCompatibleEquipment,
  isTrackingEquipmentCompatible,
  sanitizeSecondaryMuscles,
  validateCustomExercise,
  validateRestSec,
} from '@/domain/validation';
import { useExerciseStore } from '@/store/exerciseStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import {
  TAXONOMY,
  getEquipmentMeta,
  getMuscleLabel,
  getTrackingModeMeta,
  getTrainingTypeMeta,
  type DisciplineKey,
  type DumbbellWeightMode,
  type EquipmentKey,
  type MuscleKey,
  type TrackingMode,
  type TrainingTypeKey,
} from '@/types/domain';

type ActivePickerField =
  | 'trainingType'
  | 'equipment'
  | 'trackingMode'
  | 'restSec'
  | 'primaryMuscle'
  | 'secondaryMuscles'
  | null;

function suggestDefaultsForTrainingType(
  nextType: TrainingTypeKey,
  currentTrackingMode: TrackingMode,
  currentEquipment: EquipmentKey,
): { readonly trackingMode: TrackingMode; readonly equipment: EquipmentKey } {
  let nextTrackingMode: TrackingMode = currentTrackingMode;
  let preferredEquipment: EquipmentKey = currentEquipment;

  switch (nextType) {
    case 'cardio':
      nextTrackingMode = 'cardio';
      preferredEquipment = 'cardio_machine';
      break;
    case 'isometric':
    case 'mobility_stretching':
      nextTrackingMode = 'timed';
      preferredEquipment =
        isTrackingEquipmentCompatible('timed', currentEquipment) &&
        currentEquipment !== 'cardio_machine'
          ? currentEquipment
          : 'bodyweight';
      break;
    case 'olympic_weightlifting':
      nextTrackingMode = 'strength';
      preferredEquipment =
        currentEquipment === 'barbell' || currentEquipment === 'kettlebell'
          ? currentEquipment
          : 'barbell';
      break;
    case 'plyometrics_power':
      nextTrackingMode =
        currentTrackingMode === 'cardio' || currentTrackingMode === 'timed'
          ? 'bodyweight'
          : currentTrackingMode;
      preferredEquipment =
        isTrackingEquipmentCompatible(nextTrackingMode, currentEquipment) &&
        currentEquipment !== 'cardio_machine'
          ? currentEquipment
          : nextTrackingMode === 'bodyweight'
            ? 'bodyweight'
            : getCompatibleEquipment(nextTrackingMode)[0];
      break;
    case 'strength_hypertrophy':
      nextTrackingMode =
        currentTrackingMode === 'cardio' || currentTrackingMode === 'timed'
          ? 'strength'
          : currentTrackingMode;
      preferredEquipment = isTrackingEquipmentCompatible(
        nextTrackingMode,
        currentEquipment,
      )
        ? currentEquipment
        : getCompatibleEquipment(nextTrackingMode)[0];
      break;
  }

  const resolvedEquipment = isTrackingEquipmentCompatible(
    nextTrackingMode,
    preferredEquipment,
  )
    ? preferredEquipment
    : getCompatibleEquipment(nextTrackingMode)[0];

  return {
    trackingMode: nextTrackingMode,
    equipment: resolvedEquipment,
  };
}

function deriveDisciplineForStorage(
  trainingType: TrainingTypeKey,
  trackingMode: TrackingMode,
  equipment: EquipmentKey,
): DisciplineKey {
  if (
    trainingType === 'cardio' ||
    trackingMode === 'cardio' ||
    equipment === 'cardio_machine'
  ) {
    return 'cardio';
  }
  if (trainingType === 'mobility_stretching' || trainingType === 'isometric') {
    return 'core_mobility';
  }
  if (
    trackingMode === 'bodyweight' ||
    equipment === 'bodyweight' ||
    equipment === 'suspension'
  ) {
    return 'bodyweight';
  }
  if (
    equipment === 'machine' ||
    equipment === 'smith_machine' ||
    equipment === 'cable'
  ) {
    return 'machines_cables';
  }
  return 'free_weights';
}

const BASE_REST_STEPS: readonly number[] = Array.from(
  { length: 21 },
  (_, index) => index * 15,
); // 0s to 300s in 15s steps

function formatRestDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildRestWheelOptions(
  currentValue: number,
): WheelPickerOption<number>[] {
  const uniqueSteps = Array.from(new Set([...BASE_REST_STEPS, currentValue]))
    .filter((v) => v >= 0 && v <= 600)
    .sort((a, b) => a - b);

  return uniqueSteps.map((sec) => ({
    value: sec,
    label: sec === 0 ? '00:00 (Nessuno)' : formatRestDuration(sec),
  }));
}

function formatSecondarySummary(muscles: readonly MuscleKey[]): string {
  if (muscles.length === 0) {
    return 'Nessuno';
  }
  const labels = muscles.map((key) => getMuscleLabel(key));
  if (labels.length <= 2) {
    return labels.join(', ');
  }
  return `${labels[0]}, ${labels[1]} +${labels.length - 2}`;
}

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

interface SelectorRowProps {
  label: string;
  valueText: string;
  valueSymbol?: SFSymbol;
  monoValue?: boolean;
  subtitle?: string;
  accentValue?: boolean;
  onPress: () => void;
}

function SelectorRow({
  label,
  valueText,
  valueSymbol,
  monoValue = false,
  subtitle,
  accentValue = false,
  onPress,
}: SelectorRowProps) {
  const { theme } = useAppTheme();
  const valueColor = accentValue ? theme.accent.rest : theme.text.secondary;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${valueText}`}
      style={({ pressed }) => [
        styles.rowPressable,
        { opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View style={styles.rowMainLine}>
        <Text
          numberOfLines={1}
          style={[typography.body, styles.rowLabel, { color: theme.text.primary }]}
        >
          {label}
        </Text>

        <View style={styles.rowValueCluster}>
          {valueSymbol ? (
            <AppSymbol
              name={valueSymbol}
              size={14}
              color={valueColor}
              weight="semibold"
            />
          ) : null}

          {monoValue ? (
            <MonoText
              variant="body"
              color={valueColor}
              numberOfLines={1}
              style={styles.rowValueText}
            >
              {valueText}
            </MonoText>
          ) : (
            <Text
              numberOfLines={1}
              style={[
                typography.body,
                styles.rowValueText,
                { color: valueColor },
              ]}
            >
              {valueText}
            </Text>
          )}

          <AppSymbol
            name="chevron.up.chevron.down"
            size={12}
            color={theme.text.muted}
            weight="semibold"
          />
        </View>
      </View>

      {subtitle ? (
        <Text
          numberOfLines={1}
          style={[
            typography.caption,
            styles.rowSubtitle,
            { color: theme.text.muted },
          ]}
        >
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function ExerciseFormModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isKeyboardOpen, containerStyle, footerStyle } =
    useFormSheetKeyboardStyles(insets.bottom);
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();

  const editId = typeof params.id === 'string' ? params.id : '';
  const existing = useExerciseStore((state) =>
    editId
      ? (state.exercises.find((item) => item.id === editId) ?? null)
      : null,
  );
  const createCustom = useExerciseStore((state) => state.createCustom);
  const updateCustom = useExerciseStore((state) => state.updateCustom);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const isEditing = Boolean(existing && existing.isCustom);

  const initialTrackingMode: TrackingMode =
    existing?.trackingMode ?? 'strength';
  const rawInitialEquipment: EquipmentKey = existing?.equipment ?? 'barbell';
  const initialEquipment: EquipmentKey = isTrackingEquipmentCompatible(
    initialTrackingMode,
    rawInitialEquipment,
  )
    ? rawInitialEquipment
    : getCompatibleEquipment(initialTrackingMode)[0];

  const [name, setName] = useState(existing?.name ?? '');
  const [trainingType, setTrainingType] = useState<TrainingTypeKey>(
    existing?.trainingType ?? 'strength_hypertrophy',
  );
  const [trackingMode, setTrackingMode] =
    useState<TrackingMode>(initialTrackingMode);
  const [equipment, setEquipment] =
    useState<EquipmentKey>(initialEquipment);
  const [dumbbellWeightMode, setDumbbellWeightMode] =
    useState<Exclude<DumbbellWeightMode, null>>(
      existing?.dumbbellWeightMode ?? 'per_hand',
    );
  const [isUnilateral, setIsUnilateral] = useState(
    existing?.isUnilateral ?? false,
  );
  const [defaultRestSec, setDefaultRestSec] = useState<number>(
    existing?.defaultRestSec ?? 120,
  );
  const [primaryMuscle, setPrimaryMuscle] = useState<MuscleKey>(
    existing?.primaryMuscle ?? 'chest',
  );
  const [secondaryMuscles, setSecondaryMuscles] = useState<MuscleKey[]>(() =>
    sanitizeSecondaryMuscles(
      existing?.primaryMuscle ?? 'chest',
      existing ? [...existing.secondaryMuscles] : [],
    ),
  );
  const [instructionsText, setInstructionsText] = useState(
    existing ? existing.instructions.join('\n') : '',
  );
  const [tipsText, setTipsText] = useState(
    existing ? existing.tips.join('\n') : '',
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activePicker, setActivePicker] = useState<ActivePickerField>(null);

  const openPicker = (field: Exclude<ActivePickerField, null>) => {
    Keyboard.dismiss();
    triggerLightHaptic();
    setActivePicker(field);
  };

  const handleSelectTrainingType = (nextType: TrainingTypeKey) => {
    setTrainingType(nextType);
    const suggested = suggestDefaultsForTrainingType(
      nextType,
      trackingMode,
      equipment,
    );
    setTrackingMode(suggested.trackingMode);
    setEquipment(suggested.equipment);
  };

  const handleSelectPrimaryMuscle = (nextPrimary: MuscleKey) => {
    setPrimaryMuscle(nextPrimary);
    setSecondaryMuscles((prev) => sanitizeSecondaryMuscles(nextPrimary, prev));
  };

  const handleSelectTrackingMode = (nextMode: TrackingMode) => {
    setTrackingMode(nextMode);
    setEquipment((currentEquipment) =>
      isTrackingEquipmentCompatible(nextMode, currentEquipment)
        ? currentEquipment
        : getCompatibleEquipment(nextMode)[0],
    );
  };

  const handleToggleSecondaryMuscle = (muscle: MuscleKey) => {
    setSecondaryMuscles((prev) =>
      prev.includes(muscle)
        ? prev.filter((item) => item !== muscle)
        : [...prev, muscle],
    );
  };

  const handleSave = () => {
    Keyboard.dismiss();
    const validation = validateCustomExercise({
      name,
      trackingMode,
      equipment,
      primaryMuscles: [primaryMuscle],
      secondaryMuscles,
    });
    if (!validation.ok) {
      setErrorMessage(validation.errors.join('\n'));
      return;
    }
    const restCheck = validateRestSec(defaultRestSec);
    if (!restCheck.ok) {
      setErrorMessage(restCheck.error);
      return;
    }
    const trimmedName = validation.value.name;

    const instructions = instructionsText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const tips = tipsText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const payload = {
      name: trimmedName,
      discipline: deriveDisciplineForStorage(
        trainingType,
        trackingMode,
        equipment,
      ),
      trainingType,
      trackingMode,
      dumbbellWeightMode:
        trackingMode === 'dumbbell' ? dumbbellWeightMode : null,
      isUnilateral,
      primaryMuscle,
      secondaryMuscles: validation.value.secondaryMuscles as MuscleKey[],
      equipment,
      defaultRestSec: restCheck.value,
      instructions,
      tips,
    };

    try {
      if (isEditing && existing) {
        updateCustom(existing.id, payload);
        showToast({
          title: 'Esercizio aggiornato',
          subtitle: trimmedName,
          symbol: 'checkmark.circle.fill',
          tone: 'positive',
        });
      } else {
        createCustom(payload);
        showToast({
          title: 'Esercizio creato',
          subtitle: trimmedName,
          symbol: 'checkmark.circle.fill',
          tone: 'positive',
        });
      }

      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
      router.back();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Errore nel salvataggio su database locale.';
      setErrorMessage(msg);
    }
  };

  const trainingTypeMeta = getTrainingTypeMeta(trainingType);
  const equipmentMeta = getEquipmentMeta(equipment);
  const trackingMeta = getTrackingModeMeta(trackingMode);

  const trainingTypeOptions: WheelPickerOption<TrainingTypeKey>[] =
    TAXONOMY.trainingTypes.map((item) => ({
      value: item.key,
      label: item.label,
      sfSymbol: item.sfSymbol,
    }));

  const equipmentOptions: WheelPickerOption<EquipmentKey>[] =
    TAXONOMY.equipment
      .filter((item) => isTrackingEquipmentCompatible(trackingMode, item.key))
      .map((item) => ({
        value: item.key,
        label: item.label,
        sfSymbol: item.sfSymbol,
      }));

  const trackingOptions: WheelPickerOption<TrackingMode>[] =
    TAXONOMY.trackingModes.map((item) => ({
      value: item.key,
      label: item.label,
    }));

  const primaryMuscleOptions: WheelPickerOption<MuscleKey>[] =
    TAXONOMY.muscles.map((item) => ({
      value: item.key,
      label: item.label,
    }));

  const secondaryMuscleOptions: MultiSelectOption<MuscleKey>[] =
    TAXONOMY.muscles
      .filter((item) => item.key !== primaryMuscle)
      .map((item) => ({
        value: item.key,
        label: item.label,
      }));

  const restOptions = buildRestWheelOptions(defaultRestSec);

  const rowDivider = (
    <View
      style={[
        styles.rowDivider,
        {
          backgroundColor: theme.surface.border,
          height: theme.surface.borderWidth,
        },
      ]}
    />
  );

  return (
    <GestureHandlerRootView style={styles.flex}>
      <Stack.Screen options={{ gestureEnabled: activePicker === null }} />
      <RootSheetPortalProvider>
        <ScreenBackground glowPlacement="modalBottom">
      <Animated.View style={[styles.flex, containerStyle]}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.topBar}>
            <View style={styles.titleBlock}>
              <Text style={[typography.micro, { color: theme.accent.positive }]}>
                {isEditing
                  ? 'MODIFICA PERSONALIZZATO'
                  : 'ESERCIZIO PERSONALIZZATO'}
              </Text>
              <Text
                style={[
                  typography.h1,
                  styles.modalTitle,
                  { color: theme.text.primary },
                ]}
              >
                {isEditing ? 'Modifica Esercizio' : 'Nuovo Esercizio'}
              </Text>
            </View>

            <View style={styles.topBarActions}>
              {isKeyboardOpen ? <SheetKeyboardDismissPill /> : null}
              <LiquidGlassButton
                variant="circle"
                tone="neutral"
                icon="xmark"
                iconSize={16}
                iconWeight="bold"
                accessibilityLabel="Chiudi modulo"
                onPress={() => {
                  Keyboard.dismiss();
                  router.back();
                }}
              />
            </View>
          </View>

          <ScrollView
            bounces={false}
            alwaysBounceVertical={false}
            overScrollMode="never"
            contentContainerStyle={styles.scrollBody}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {errorMessage ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: theme.accent.dangerSoft,
                    borderColor: theme.accent.danger,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <Text
                  style={[typography.caption, { color: theme.accent.danger }]}
                >
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* SEZIONE 1: GENERALE */}
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.micro,
                  styles.sectionHeader,
                  { color: theme.text.secondary },
                ]}
              >
                GENERALE
              </Text>

              <SurfaceCard padded={false} radius={24}>
                <View style={styles.inputRow}>
                  <TextInput
                    value={name}
                    onChangeText={(value) => {
                      setName(value);
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    placeholder="Nome esercizio (es. Spinte Panca 30°)"
                    placeholderTextColor={theme.text.muted}
                    maxLength={80}
                    autoCapitalize="sentences"
                    returnKeyType="done"
                    style={[
                      typography.body,
                      styles.nameInput,
                      { color: theme.text.primary },
                    ]}
                  />
                  {name.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        triggerLightHaptic();
                        setName('');
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Cancella nome esercizio"
                      style={styles.clearInlineButton}
                    >
                      <AppSymbol
                        name="xmark.circle.fill"
                        size={17}
                        color={theme.text.muted}
                        weight="regular"
                      />
                    </Pressable>
                  ) : null}
                </View>

                {rowDivider}

                <SelectorRow
                  label="Tipo"
                  valueText={trainingTypeMeta.label}
                  valueSymbol={trainingTypeMeta.sfSymbol}
                  subtitle={trainingTypeMeta.description}
                  onPress={() => openPicker('trainingType')}
                />
              </SurfaceCard>
            </View>

            {/* SEZIONE 2: TRACCIAMENTO, ATTREZZATURA & RECUPERO */}
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.micro,
                  styles.sectionHeader,
                  { color: theme.text.secondary },
                ]}
              >
                TRACCIAMENTO & ATTREZZATURA
              </Text>

              <SurfaceCard padded={false} radius={24}>
                <SelectorRow
                  label="Modello"
                  valueText={trackingMeta.label}
                  subtitle={trackingMeta.description}
                  onPress={() => openPicker('trackingMode')}
                />

                {rowDivider}

                <SelectorRow
                  label="Attrezzatura"
                  valueText={equipmentMeta.label}
                  valueSymbol={equipmentMeta.sfSymbol}
                  onPress={() => openPicker('equipment')}
                />

                {trackingMode === 'dumbbell' ? (
                  <>
                    {rowDivider}
                    <View style={styles.segmentedRow}>
                      <Text
                        style={[
                          typography.body,
                          styles.segmentedLabel,
                          { color: theme.text.primary },
                        ]}
                      >
                        Modalità manubri
                      </Text>

                      <View
                        style={[
                          styles.dumbbellSegment,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <Pressable
                          onPress={() => {
                            triggerLightHaptic();
                            setDumbbellWeightMode('per_hand');
                          }}
                          hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                          accessibilityRole="tab"
                          accessibilityState={{
                            selected: dumbbellWeightMode === 'per_hand',
                          }}
                          style={[
                            styles.dumbbellOption,
                            dumbbellWeightMode === 'per_hand' && {
                              backgroundColor: theme.button.primaryBg,
                            },
                          ]}
                        >
                          <MonoText
                            variant="caption"
                            color={
                              dumbbellWeightMode === 'per_hand'
                                ? theme.button.primaryText
                                : theme.text.secondary
                            }
                            style={styles.segmentOptionText}
                          >
                            Per mano (×2)
                          </MonoText>
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            triggerLightHaptic();
                            setDumbbellWeightMode('total_pair');
                          }}
                          hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                          accessibilityRole="tab"
                          accessibilityState={{
                            selected: dumbbellWeightMode === 'total_pair',
                          }}
                          style={[
                            styles.dumbbellOption,
                            dumbbellWeightMode === 'total_pair' && {
                              backgroundColor: theme.button.primaryBg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              styles.segmentOptionText,
                              {
                                color:
                                  dumbbellWeightMode === 'total_pair'
                                    ? theme.button.primaryText
                                    : theme.text.secondary,
                              },
                            ]}
                          >
                            Coppia totale
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </>
                ) : null}

                {rowDivider}

                <View style={styles.switchRow}>
                  <View style={styles.switchTextBlock}>
                    <Text
                      style={[typography.body, { color: theme.text.primary }]}
                    >
                      Esercizio Unilaterale
                    </Text>
                    <Text
                      style={[
                        typography.caption,
                        { color: theme.text.muted },
                      ]}
                    >
                      Mostra indicatore per lato (SX / DX)
                    </Text>
                  </View>
                  <Switch
                    value={isUnilateral}
                    onValueChange={(value) => {
                      triggerLightHaptic();
                      setIsUnilateral(value);
                    }}
                    trackColor={{
                      false: theme.surface.cardSubtle,
                      true: theme.brand.primary,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {rowDivider}

                <SelectorRow
                  label="Recupero predefinito"
                  valueText={
                    defaultRestSec === 0
                      ? '00:00'
                      : formatRestDuration(defaultRestSec)
                  }
                  valueSymbol="timer"
                  monoValue
                  accentValue
                  onPress={() => openPicker('restSec')}
                />
              </SurfaceCard>
            </View>

            {/* SEZIONE 3: MUSCOLI */}
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.micro,
                  styles.sectionHeader,
                  { color: theme.text.secondary },
                ]}
              >
                MUSCOLI
              </Text>

              <SurfaceCard padded={false} radius={24}>
                <SelectorRow
                  label="Muscolo primario"
                  valueText={getMuscleLabel(primaryMuscle)}
                  onPress={() => openPicker('primaryMuscle')}
                />

                {rowDivider}

                <SelectorRow
                  label="Muscoli secondari"
                  valueText={formatSecondarySummary(secondaryMuscles)}
                  accentValue={secondaryMuscles.length > 0}
                  onPress={() => openPicker('secondaryMuscles')}
                />
              </SurfaceCard>
            </View>

            {/* SEZIONE 4: NOTE / ISTRUZIONI OPZIONALI */}
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.micro,
                  styles.sectionHeader,
                  { color: theme.text.secondary },
                ]}
              >
                NOTE & ISTRUZIONI (OPZIONALI)
              </Text>

              <SurfaceCard padded={false} radius={24}>
                <View style={styles.multilineBlock}>
                  <Text
                    style={[typography.caption, { color: theme.text.secondary }]}
                  >
                    Istruzioni esecuzione (una riga per passaggio)
                  </Text>
                  <TextInput
                    value={instructionsText}
                    onChangeText={setInstructionsText}
                    multiline
                    numberOfLines={3}
                    textAlignVertical="top"
                    placeholder="es. Scapole addotte&#10;Fase eccentrica controllata 2s"
                    placeholderTextColor={theme.text.muted}
                    style={[
                      typography.body,
                      styles.multilineInput,
                      { color: theme.text.primary },
                    ]}
                  />
                </View>

                {rowDivider}

                <View style={styles.multilineBlock}>
                  <Text
                    style={[typography.caption, { color: theme.text.secondary }]}
                  >
                    Consigli tecnici
                  </Text>
                  <TextInput
                    value={tipsText}
                    onChangeText={setTipsText}
                    multiline
                    numberOfLines={2}
                    textAlignVertical="top"
                    placeholder="es. Non perdere la tensione nel punto basso"
                    placeholderTextColor={theme.text.muted}
                    style={[
                      typography.body,
                      styles.multilineInputCompact,
                      { color: theme.text.primary },
                    ]}
                  />
                </View>
              </SurfaceCard>
            </View>
          </ScrollView>

          {/* Bottom Primary White Pill Button */}
          <Animated.View style={[styles.footer, footerStyle]}>
            <Pressable
              onPress={handleSave}
              accessibilityRole="button"
              accessibilityLabel={
                isEditing
                  ? 'Salva modifiche esercizio'
                  : 'Salva nuovo esercizio'
              }
              style={({ pressed }) => [
                styles.savePillButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.85 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <Text
                style={[
                  typography.body,
                  styles.saveButtonLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                {isEditing ? 'Salva Modifiche' : 'Salva Esercizio'}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>

      {/* Bottom Overlay PickerDrawers (inside formSheet, zero nested native modals) */}
      <PickerDrawer
        visible={activePicker === 'trainingType'}
        title="Tipo di allenamento"
        mode="wheel"
        options={trainingTypeOptions}
        selectedValue={trainingType}
        onValueChange={handleSelectTrainingType}
        onClose={() => setActivePicker(null)}
      />

      <PickerDrawer
        visible={activePicker === 'trackingMode'}
        title="Modello di tracciamento"
        mode="wheel"
        options={trackingOptions}
        selectedValue={trackingMode}
        onValueChange={handleSelectTrackingMode}
        onClose={() => setActivePicker(null)}
      />

      <PickerDrawer
        visible={activePicker === 'equipment'}
        title="Attrezzatura"
        mode="wheel"
        options={equipmentOptions}
        selectedValue={equipment}
        onValueChange={setEquipment}
        onClose={() => setActivePicker(null)}
      />

      <PickerDrawer
        visible={activePicker === 'restSec'}
        title="Recupero predefinito"
        mode="wheel"
        options={restOptions}
        selectedValue={defaultRestSec}
        onValueChange={setDefaultRestSec}
        mono
        onClose={() => setActivePicker(null)}
      />

      <PickerDrawer
        visible={activePicker === 'primaryMuscle'}
        title="Muscolo primario"
        mode="wheel"
        options={primaryMuscleOptions}
        selectedValue={primaryMuscle}
        onValueChange={handleSelectPrimaryMuscle}
        onClose={() => setActivePicker(null)}
      />

      <PickerDrawer
        visible={activePicker === 'secondaryMuscles'}
        title="Muscoli secondari"
        mode="multiSelect"
        options={secondaryMuscleOptions}
        selectedValues={secondaryMuscles}
        onToggleValue={handleToggleSecondaryMuscle}
        onClearAll={() => setSecondaryMuscles([])}
        onClose={() => setActivePicker(null)}
      />
        </ScreenBackground>
      </RootSheetPortalProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingTop: spacing.xl,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  modalTitle: {
    fontSize: 24,
    lineHeight: 30,
  },
  scrollBody: {
    gap: spacing.lg,
    paddingBottom: 12,
  },
  errorBanner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.input,
    ...continuousCurve,
  },
  sectionBlock: {
    gap: spacing.sm,
  },
  sectionHeader: {
    paddingHorizontal: spacing.sm,
  },
  rowDivider: {
    marginLeft: spacing.lg,
  },
  inputRow: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nameInput: {
    flex: 1,
    minHeight: 48,
    paddingVertical: spacing.sm,
  },
  clearInlineButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowPressable: {
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 4,
  },
  rowMainLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  rowLabel: {
    flexShrink: 0,
  },
  rowValueCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  rowValueText: {
    flexShrink: 1,
    textAlign: 'right',
  },
  rowSubtitle: {
    paddingRight: spacing.lg,
  },
  segmentedRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  segmentedLabel: {
    fontWeight: '500',
  },
  dumbbellSegment: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 3,
    gap: 4,
  },
  dumbbellOption: {
    flex: 1,
    minHeight: 38,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  segmentOptionText: {
    fontWeight: '600',
  },
  switchRow: {
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  switchTextBlock: {
    flex: 1,
    gap: 2,
  },
  multilineBlock: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  multilineInput: {
    minHeight: 72,
    paddingVertical: spacing.xs,
  },
  multilineInputCompact: {
    minHeight: 52,
    paddingVertical: spacing.xs,
  },
  footer: {
    paddingTop: spacing.md,
  },
  savePillButton: {
    minHeight: 54,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  saveButtonLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
});
