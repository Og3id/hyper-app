import * as Haptics from 'expo-haptics';
import { useState } from 'react';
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
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  formatRepsRangeDisplay,
  formatRoutineDistanceDisplay,
  formatRoutineDurationDisplay,
  parseRepsRangeInput,
  parseRoutineDistanceToMeters,
  parseRoutineDurationInput,
} from '@/domain/routines';
import {
  formatRestDurationCompact,
  formatWeightInputDisplay,
  parseWeightInputToKg,
  type SupersetBadgeInfo,
} from '@/domain/sessionTools';
import {
  resolveExerciseWeightUnit,
  type DistanceUnit,
  type WeightUnit,
} from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  getMuscleLabel,
  type Exercise,
  type RoutineTargetSet,
  type SetType,
} from '@/types/domain';

export interface RoutineDraftExercise {
  readonly id: string;
  readonly exerciseId: string;
  readonly supersetGroupId: string | null;
  readonly restSec: number;
  readonly warmupRestSec: number;
  readonly myoRestSec: number;
  readonly weightUnitOverride: WeightUnit | null;
  readonly recurringNotes: string | null;
  readonly targetSets: readonly RoutineTargetSet[];
  readonly exercise: Exercise;
}

export interface RoutineExerciseEditorCardProps {
  item: RoutineDraftExercise;
  isFirst: boolean;
  isLast: boolean;
  canLinkSuperset: boolean;
  supersetBadge?: SupersetBadgeInfo;
  globalWeightUnit: WeightUnit;
  globalDistanceUnit: DistanceUnit;
  onOpenExerciseDetail: (exerciseId: string) => void;
  onOpenRestPicker: (draftExerciseId: string) => void;
  onRequestLinkSuperset: (draftExerciseId: string) => void;
  onUnlinkSuperset: (draftExerciseId: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemoveExercise: () => void;
  onUpdateNotes: (notes: string | null) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onUpdateSet: (setId: string, patch: Partial<RoutineTargetSet>) => void;
}

const SET_TYPE_OPTIONS: readonly { type: SetType; label: string }[] = [
  { type: 'N', label: 'Normale (N)' },
  { type: 'W', label: 'Riscaldamento (W)' },
  { type: 'D', label: 'Drop-set (D)' },
  { type: 'M', label: 'Myo-reps (M)' },
  { type: 'F', label: 'Cedimento (F)' },
];

type SetInputField = 'weight' | 'reps' | 'duration' | 'distance';

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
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

function getTrackingBadge(exercise: Exercise): string | null {
  if (exercise.trackingMode === 'dumbbell') {
    return exercise.dumbbellWeightMode === 'total_pair'
      ? 'Manubri Coppia'
      : 'Manubri ×2';
  }
  if (exercise.trackingMode === 'bodyweight') {
    return 'Corpo Libero';
  }
  if (exercise.trackingMode === 'timed') {
    return 'A Tempo';
  }
  if (exercise.trackingMode === 'cardio') {
    return 'Cardio';
  }
  return null;
}

export function RoutineExerciseEditorCard({
  item,
  isFirst,
  isLast,
  canLinkSuperset,
  supersetBadge,
  globalWeightUnit,
  globalDistanceUnit,
  onOpenExerciseDetail,
  onOpenRestPicker,
  onRequestLinkSuperset,
  onUnlinkSuperset,
  onMoveUp,
  onMoveDown,
  onRemoveExercise,
  onUpdateNotes,
  onAddSet,
  onRemoveSet,
  onUpdateSet,
}: RoutineExerciseEditorCardProps) {
  const { theme } = useAppTheme();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showNotesField, setShowNotesField] = useState(
    Boolean(item.recurringNotes && item.recurringNotes.trim().length > 0),
  );

  const unit = resolveExerciseWeightUnit(
    item.weightUnitOverride,
    globalWeightUnit,
  );
  const trackingMode = item.exercise.trackingMode;
  const trackingBadge = getTrackingBadge(item.exercise);
  const isBodyweight = trackingMode === 'bodyweight';

  const makeDraftKey = (setId: string, field: SetInputField) =>
    `${setId}:${field}`;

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

  const getFieldText = (setItem: RoutineTargetSet, field: SetInputField): string => {
    const key = makeDraftKey(setItem.id, field);
    if (key in drafts) {
      return drafts[key];
    }

    switch (field) {
      case 'weight':
        return formatWeightInputDisplay(setItem.weightKg, unit, isBodyweight);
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

  const handleWeightChange = (setItem: RoutineTargetSet, text: string) => {
    const key = makeDraftKey(setItem.id, 'weight');
    setDrafts((prev) => ({ ...prev, [key]: text }));

    const parsed = parseWeightInputToKg(text, unit, isBodyweight);
    if (parsed.valid) {
      onUpdateSet(setItem.id, { weightKg: parsed.value });
    }
  };

  const handleRepsChange = (setItem: RoutineTargetSet, text: string) => {
    const key = makeDraftKey(setItem.id, 'reps');
    setDrafts((prev) => ({ ...prev, [key]: text }));

    const parsed = parseRepsRangeInput(text);
    if (parsed.valid) {
      onUpdateSet(setItem.id, { reps: parsed.reps, repsMax: parsed.repsMax });
    }
  };

  const handleDurationChange = (setItem: RoutineTargetSet, text: string) => {
    const key = makeDraftKey(setItem.id, 'duration');
    setDrafts((prev) => ({ ...prev, [key]: text }));

    const mode = trackingMode === 'cardio' ? 'cardio' : 'timed';
    const parsed = parseRoutineDurationInput(text, mode);
    if (parsed.valid) {
      onUpdateSet(setItem.id, { durationSec: parsed.value });
    }
  };

  const handleDistanceChange = (setItem: RoutineTargetSet, text: string) => {
    const key = makeDraftKey(setItem.id, 'distance');
    setDrafts((prev) => ({ ...prev, [key]: text }));

    const parsed = parseRoutineDistanceToMeters(text, globalDistanceUnit);
    if (parsed.valid) {
      onUpdateSet(setItem.id, { distanceM: parsed.value });
    }
  };

  const handleOpenSetTypePicker = (setItem: RoutineTargetSet) => {
    triggerLightHaptic();
    showNativeActionMenu({
      title: 'Tipo di serie',
      options: SET_TYPE_OPTIONS.map((opt) => ({
        label:
          opt.type === setItem.setType ? `${opt.label} (attuale)` : opt.label,
        onPress: () => {
          onUpdateSet(setItem.id, { setType: opt.type });
        },
      })),
    });
  };

  const handleOpenExerciseMenu = () => {
    triggerLightHaptic();
    const options: ActionSheetOption[] = [
      {
        label: `Imposta recupero (${formatRestDurationCompact(item.restSec)})`,
        onPress: () => onOpenRestPicker(item.id),
      },
    ];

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
      label: showNotesField ? 'Nascondi nota esercizio' : 'Aggiungi nota esercizio',
      onPress: () => setShowNotesField((prev) => !prev),
    });

    if (!isFirst) {
      options.push({
        label: 'Sposta su',
        onPress: onMoveUp,
      });
    }

    if (!isLast) {
      options.push({
        label: 'Sposta giù',
        onPress: onMoveDown,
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
            <ExerciseThumbnail exercise={item.exercise} size={38} />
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
                  typography.h2,
                  styles.exerciseTitle,
                  { color: theme.text.primary },
                ]}
              >
                {item.exercise.name}
              </Text>
            </View>
          </View>

          <View style={styles.metaLine}>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              {getMuscleLabel(item.exercise.primaryMuscle)}
            </Text>
            {trackingBadge ? (
              <>
                <Text style={[typography.caption, { color: theme.text.muted }]}>
                  ·
                </Text>
                <Text style={[typography.caption, { color: theme.text.muted }]}>
                  {trackingBadge}
                </Text>
              </>
            ) : null}
          </View>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              triggerLightHaptic();
              onOpenRestPicker(item.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Recupero ${formatRestDurationCompact(item.restSec)}`}
            style={({ pressed }) => [
              styles.restPill,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="timer"
              size={13}
              color={theme.accent.rest}
              weight="semibold"
            />
            <MonoText variant="caption" color={theme.text.primary}>
              {formatRestDurationCompact(item.restSec)}
            </MonoText>
          </Pressable>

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

      {/* Optional Recurring Technical Notes */}
      {showNotesField ? (
        <TextInput
          value={item.recurringNotes ?? ''}
          onChangeText={(text) =>
            onUpdateNotes(text.length > 0 ? text : null)
          }
          placeholder="Nota ricorrente (es. fermo 1s al petto, presa larga...)"
          placeholderTextColor={theme.text.muted}
          maxLength={240}
          accessibilityLabel={`Note per ${item.exercise.name}`}
          style={[
            typography.caption,
            styles.notesInput,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.border,
              color: theme.text.primary,
            },
          ]}
        />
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
              <View key={setItem.id} style={styles.setRow}>
                {/* Set Type / Index Badge */}
                <Pressable
                  onPress={() => handleOpenSetTypePicker(setItem)}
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
                    <TextInput
                      value={getFieldText(setItem, 'weight')}
                      onChangeText={(text) => handleWeightChange(setItem, text)}
                      onBlur={() => clearDraftKey(setItem.id, 'weight')}
                      placeholder={isBodyweight ? 'BW' : '—'}
                      placeholderTextColor={theme.text.muted}
                      keyboardType={
                        isBodyweight ? 'numbers-and-punctuation' : 'decimal-pad'
                      }
                      selectTextOnFocus
                      accessibilityLabel={`Carico serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <TextInput
                      value={getFieldText(setItem, 'reps')}
                      onChangeText={(text) => handleRepsChange(setItem, text)}
                      onBlur={() => clearDraftKey(setItem.id, 'reps')}
                      placeholder="8-10"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="numbers-and-punctuation"
                      selectTextOnFocus
                      accessibilityLabel={`Ripetizioni serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </>
                ) : trackingMode === 'timed' ? (
                  <>
                    <TextInput
                      value={getFieldText(setItem, 'duration')}
                      onChangeText={(text) =>
                        handleDurationChange(setItem, text)
                      }
                      onBlur={() => clearDraftKey(setItem.id, 'duration')}
                      placeholder="45"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="number-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Durata secondi serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <TextInput
                      value={getFieldText(setItem, 'weight')}
                      onChangeText={(text) => handleWeightChange(setItem, text)}
                      onBlur={() => clearDraftKey(setItem.id, 'weight')}
                      placeholder="—"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Carico opzionale serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />
                  </>
                ) : (
                  <>
                    <TextInput
                      value={getFieldText(setItem, 'duration')}
                      onChangeText={(text) =>
                        handleDurationChange(setItem, text)
                      }
                      onBlur={() => clearDraftKey(setItem.id, 'duration')}
                      placeholder="20:00"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="numbers-and-punctuation"
                      selectTextOnFocus
                      accessibilityLabel={`Tempo cardio serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          color: theme.text.primary,
                        },
                      ]}
                    />

                    <TextInput
                      value={getFieldText(setItem, 'distance')}
                      onChangeText={(text) =>
                        handleDistanceChange(setItem, text)
                      }
                      onBlur={() => clearDraftKey(setItem.id, 'distance')}
                      placeholder="5,0"
                      placeholderTextColor={theme.text.muted}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      accessibilityLabel={`Distanza cardio serie ${badgeLabel}`}
                      style={[
                        styles.metricInput,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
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
            );
          })}
        </View>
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
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titlePressable: {
    flex: 1,
    minHeight: touchTargets.min,
    justifyContent: 'center',
    gap: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  supersetBadgeText: {
    fontWeight: '700',
  },
  exerciseTitle: {
    flexShrink: 1,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  restPill: {
    minHeight: touchTargets.min,
    paddingHorizontal: 11,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  menuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notesInput: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tableWrap: {
    gap: spacing.xs + 2,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
    gap: spacing.xs + 2,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  setTypeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: radii.input,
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
    borderWidth: 0.5,
    paddingHorizontal: spacing.sm,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  addSetLabel: {
    fontWeight: '700',
  },
});
