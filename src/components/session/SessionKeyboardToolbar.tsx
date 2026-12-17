import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  RIR_QUICK_OPTIONS,
  formatRirBadgeLabel,
  getQuickWeightStep,
  stepRepsValue,
  stepWeightValue,
  toggleBodyweightSign,
} from '@/domain/sessionTools';
import { resolveExerciseWeightUnit } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';

export const SESSION_KEYBOARD_ACCESSORY_ID = 'hyper-session-keyboard-toolbar';

export type SessionInputField =
  | 'weight'
  | 'reps'
  | 'duration'
  | 'distance'
  | 'intensity';

export interface FocusedSessionInput {
  readonly sessionExerciseId: string;
  readonly setId: string;
  readonly field: SessionInputField;
  readonly draftText?: string;
}

export interface ToolbarDraftSync {
  readonly seq: number;
  readonly setId: string;
  readonly field: SessionInputField;
  readonly text: string;
}

export interface SessionKeyboardToolbarProps {
  focusedInput: FocusedSessionInput | null;
  onSyncDraft: (
    setId: string,
    field: SessionInputField,
    text: string,
  ) => void;
}

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function getFieldHintLabel(field: SessionInputField): string {
  switch (field) {
    case 'duration':
      return 'Durata';
    case 'distance':
      return 'Distanza';
    case 'intensity':
      return 'Intensità';
    case 'reps':
      return 'Ripetizioni';
    case 'weight':
      return 'Carico';
  }
}

export function SessionKeyboardToolbar({
  focusedInput,
  onSyncDraft,
}: SessionKeyboardToolbarProps) {
  const { theme } = useAppTheme();
  const session = useActiveSessionStore((state) => state.session);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const hapticsEnabled = useActiveSessionStore((state) => state.hapticsEnabled);
  const updateSetFields = useActiveSessionStore(
    (state) => state.updateSetFields,
  );

  const [rirPickerKey, setRirPickerKey] = useState<string | null>(null);

  if (Platform.OS !== 'ios') {
    return null;
  }

  const activeKey = focusedInput
    ? `${focusedInput.setId}:${focusedInput.field}`
    : null;
  const isPickingRir = activeKey !== null && rirPickerKey === activeKey;

  const exerciseItem =
    focusedInput && session
      ? session.exercises.find((e) => e.id === focusedInput.sessionExerciseId)
      : undefined;
  const setItem =
    focusedInput && exerciseItem
      ? exerciseItem.sets.find((s) => s.id === focusedInput.setId)
      : undefined;

  const trackingMode = exerciseItem?.exercise.trackingMode ?? 'strength';
  const isBodyweight = trackingMode === 'bodyweight';
  const supportsRir = trackingMode !== 'cardio' && trackingMode !== 'timed';
  const effectiveUnit = exerciseItem
    ? resolveExerciseWeightUnit(
        exerciseItem.weightUnitOverride,
        globalWeightUnit,
      )
    : globalWeightUnit;
  const weightStep = getQuickWeightStep(effectiveUnit);

  const handleStepWeight = (delta: number) => {
    if (!focusedInput || !exerciseItem || !setItem) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    const next = stepWeightValue({
      currentWeightKg: setItem.weightKg,
      deltaDisplay: delta,
      unit: effectiveUnit,
      allowNegative: isBodyweight,
    });
    updateSetFields(exerciseItem.id, setItem.id, { weightKg: next.weightKg });
    onSyncDraft(setItem.id, 'weight', next.displayText);
  };

  const handleToggleSign = () => {
    if (!focusedInput || !exerciseItem || !setItem || !isBodyweight) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    const next = toggleBodyweightSign({
      currentWeightKg: setItem.weightKg,
      currentDraft: focusedInput.draftText ?? '',
      unit: effectiveUnit,
    });
    if (next.shouldPersist) {
      updateSetFields(exerciseItem.id, setItem.id, { weightKg: next.weightKg });
    }
    onSyncDraft(setItem.id, 'weight', next.displayText);
  };

  const handleStepReps = (delta: number) => {
    if (!focusedInput || !exerciseItem || !setItem) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    const next = stepRepsValue(setItem.reps, delta, {
      isCompleted: setItem.isCompleted,
    });
    updateSetFields(exerciseItem.id, setItem.id, { reps: next.reps });
    onSyncDraft(setItem.id, 'reps', next.displayText);
  };

  const handleSelectRir = (rirValue: number | null) => {
    if (!focusedInput || !exerciseItem || !setItem) {
      return;
    }
    triggerLightHaptic(hapticsEnabled);
    updateSetFields(exerciseItem.id, setItem.id, { rir: rirValue });
    setRirPickerKey(null);
  };

  const handleDismiss = () => {
    triggerLightHaptic(hapticsEnabled);
    setRirPickerKey(null);
    Keyboard.dismiss();
  };

  const hasRirValue = setItem?.rir !== null && setItem?.rir !== undefined;

  return (
    <InputAccessoryView nativeID={SESSION_KEYBOARD_ACCESSORY_ID}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.isDark ? '#121214' : '#F4F5F7',
            borderTopColor: theme.surface.borderHighlight,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        {isPickingRir && focusedInput && setItem ? (
          <View style={styles.leftCluster}>
            <Pressable
              onPress={() => {
                triggerLightHaptic(hapticsEnabled);
                setRirPickerKey(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Chiudi selettore RIR"
              style={({ pressed }) => [
                styles.iconActionBtn,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="chevron.left"
                size={14}
                color={theme.text.primary}
                weight="bold"
              />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.rirChipsScroll}
            >
              {RIR_QUICK_OPTIONS.map((option) => {
                const isSelected =
                  option.value === null
                    ? setItem.rir === null
                    : option.value === 4
                      ? setItem.rir !== null && setItem.rir >= 4
                      : setItem.rir === option.value;

                return (
                  <Pressable
                    key={option.label}
                    onPress={() => handleSelectRir(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={
                      option.value === null
                        ? 'Rimuovi RIR'
                        : `Imposta RIR ${option.label}`
                    }
                    style={({ pressed }) => [
                      styles.rirChip,
                      {
                        backgroundColor: isSelected
                          ? theme.accent.restSoft
                          : theme.surface.cardSubtle,
                        borderColor: isSelected
                          ? theme.accent.rest
                          : theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="caption"
                      color={
                        isSelected ? theme.accent.rest : theme.text.primary
                      }
                      style={styles.actionText}
                    >
                      {option.label}
                    </MonoText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : focusedInput && exerciseItem && setItem ? (
          <View style={styles.leftCluster}>
            {focusedInput.field === 'weight' ? (
              <>
                <Pressable
                  onPress={() => handleStepWeight(-weightStep)}
                  accessibilityRole="button"
                  accessibilityLabel={`Riduci carico di ${weightStep} ${effectiveUnit}`}
                  style={({ pressed }) => [
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={theme.text.primary}
                    style={styles.actionText}
                  >
                    -{weightStep}
                  </MonoText>
                </Pressable>

                <Pressable
                  onPress={() => handleStepWeight(weightStep)}
                  accessibilityRole="button"
                  accessibilityLabel={`Aumenta carico di ${weightStep} ${effectiveUnit}`}
                  style={({ pressed }) => [
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={theme.accent.positive}
                    style={styles.actionText}
                  >
                    +{weightStep}
                  </MonoText>
                </Pressable>

                {isBodyweight ? (
                  <Pressable
                    onPress={handleToggleSign}
                    accessibilityRole="button"
                    accessibilityLabel="Inverti segno carico corpo libero"
                    style={({ pressed }) => [
                      styles.signBtn,
                      {
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="body"
                      color={theme.text.primary}
                      style={styles.actionText}
                    >
                      ±
                    </MonoText>
                  </Pressable>
                ) : null}

                {supportsRir ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic(hapticsEnabled);
                      setRirPickerKey(activeKey);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Seleziona RIR"
                    style={({ pressed }) => [
                      styles.rirTriggerBtn,
                      {
                        backgroundColor: hasRirValue
                          ? theme.accent.restSoft
                          : theme.surface.cardSubtle,
                        borderColor: hasRirValue
                          ? theme.accent.rest
                          : theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="caption"
                      color={
                        hasRirValue ? theme.accent.rest : theme.text.secondary
                      }
                      style={styles.actionText}
                    >
                      {formatRirBadgeLabel(setItem.rir)}
                    </MonoText>
                  </Pressable>
                ) : null}
              </>
            ) : focusedInput.field === 'reps' ? (
              <>
                <Pressable
                  onPress={() => handleStepReps(-1)}
                  accessibilityRole="button"
                  accessibilityLabel="Riduci di 1 ripetizione"
                  style={({ pressed }) => [
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={theme.text.primary}
                    style={styles.actionText}
                  >
                    -1
                  </MonoText>
                </Pressable>

                <Pressable
                  onPress={() => handleStepReps(1)}
                  accessibilityRole="button"
                  accessibilityLabel="Aumenta di 1 ripetizione"
                  style={({ pressed }) => [
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <MonoText
                    variant="caption"
                    color={theme.accent.positive}
                    style={styles.actionText}
                  >
                    +1
                  </MonoText>
                </Pressable>

                {supportsRir ? (
                  <Pressable
                    onPress={() => {
                      triggerLightHaptic(hapticsEnabled);
                      setRirPickerKey(activeKey);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Seleziona RIR"
                    style={({ pressed }) => [
                      styles.rirTriggerBtn,
                      {
                        backgroundColor: hasRirValue
                          ? theme.accent.restSoft
                          : theme.surface.cardSubtle,
                        borderColor: hasRirValue
                          ? theme.accent.rest
                          : theme.surface.border,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="caption"
                      color={
                        hasRirValue ? theme.accent.rest : theme.text.secondary
                      }
                      style={styles.actionText}
                    >
                      {formatRirBadgeLabel(setItem.rir)}
                    </MonoText>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <Text
                style={[
                  typography.caption,
                  styles.hintLabel,
                  { color: theme.text.secondary },
                ]}
              >
                {getFieldHintLabel(focusedInput.field)}
              </Text>
            )}
          </View>
        ) : (
          <View style={styles.leftCluster} />
        )}

        <Pressable
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel="Chiudi tastiera"
          style={({ pressed }) => [
            styles.doneBtn,
            {
              backgroundColor: theme.button.primaryBg,
              opacity: pressed ? 0.84 : 1,
            },
          ]}
        >
          <Text
            style={[
              typography.caption,
              styles.doneLabel,
              { color: theme.button.primaryText },
            ]}
          >
            Fine
          </Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 58,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  leftCluster: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    minHeight: touchTargets.min,
    minWidth: 52,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signBtn: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 8,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionBtn: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rirTriggerBtn: {
    minHeight: touchTargets.min,
    minWidth: 54,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rirChipsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  rirChip: {
    minHeight: touchTargets.min,
    minWidth: touchTargets.min,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontWeight: '700',
  },
  hintLabel: {
    paddingHorizontal: spacing.xs,
  },
  doneBtn: {
    minHeight: touchTargets.min,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontWeight: '700',
  },
});
