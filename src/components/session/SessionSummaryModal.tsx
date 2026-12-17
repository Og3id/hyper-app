import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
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
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { formatWeight, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionSummary } from '@/types/domain';

export interface SessionSummaryModalProps {
  summary: CompletedSessionSummary | null;
  weightUnit: WeightUnit;
  onSaveAsRoutine?: (summary: CompletedSessionSummary) => boolean;
  onClose: (notes?: string | null) => void;
}

function formatDurationHuman(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SessionSummaryModal({
  summary,
  weightUnit,
  onSaveAsRoutine,
  onClose,
}: SessionSummaryModalProps) {
  const { theme } = useAppTheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [savedRoutineForSessionId, setSavedRoutineForSessionId] = useState<
    string | null
  >(null);
  const [notesState, setNotesState] = useState<{
    sessionId: string | null;
    text: string;
  }>({ sessionId: null, text: '' });

  const notesDraft =
    summary && notesState.sessionId === summary.id
      ? notesState.text
      : (summary?.notes ?? '');

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!summary) {
      return;
    }

    Keyboard.dismiss();
  }, [summary]);

  useEffect(() => {
    if (!summary) {
      return;
    }

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose(notesDraft);
      return true;
    });

    return () => {
      backSub.remove();
    };
  }, [summary, onClose, notesDraft]);

  if (!summary) {
    return null;
  }

  const prDetails = summary.prDetails ?? [];
  const canSaveAsRoutine =
    Boolean(onSaveAsRoutine) &&
    !summary.templateDayId &&
    summary.exerciseCount > 0;
  const isRoutineSaved = savedRoutineForSessionId === summary.id;

  const handleSaveAsRoutinePress = () => {
    if (!onSaveAsRoutine || isRoutineSaved) {
      return;
    }
    Keyboard.dismiss();
    const ok = onSaveAsRoutine(summary);
    if (ok) {
      setSavedRoutineForSessionId(summary.id);
    }
  };

  const handleConfirmClose = () => {
    Keyboard.dismiss();
    onClose(notesDraft);
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(180)}
      exiting={reduceMotion ? undefined : FadeOut.duration(140)}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.overlayRoot,
        {
          backgroundColor: theme.overlay.scrimStrong,
        },
      ]}
    >
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={styles.safeContainer}
      >
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scrollCenter}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <SurfaceCard
              highlighted
              style={[
                styles.sheetCard,
                {
                  backgroundColor: theme.overlay.sheetSurface,
                  borderColor: theme.overlay.sheetBorder,
                  borderWidth: 1,
                },
              ]}
            >
              <View style={styles.headerBlock}>
                <View
                  style={[
                    styles.heroBadge,
                    {
                      backgroundColor:
                        summary.prCount > 0
                          ? theme.accent.prSoft
                          : theme.accent.positiveSoft,
                    },
                  ]}
                >
                  <AppSymbol
                    name={
                      summary.prCount > 0
                        ? 'trophy.fill'
                        : 'checkmark.circle.fill'
                    }
                    size={26}
                    color={
                      summary.prCount > 0
                        ? theme.accent.pr
                        : theme.accent.positive
                    }
                    weight="semibold"
                  />
                </View>

                <Text
                  style={[typography.micro, { color: theme.accent.positive }]}
                >
                  SESSIONE SALVATA
                </Text>
                <Text
                  style={[
                    typography.h1,
                    styles.titleText,
                    { color: theme.text.primary },
                  ]}
                >
                  {summary.title}
                </Text>
              </View>

              <View style={styles.metricsGrid}>
                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="clock.fill"
                    size={15}
                    color={theme.accent.rest}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.text.primary}>
                    {formatDurationHuman(summary.durationSec)}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Durata
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="scalemass.fill"
                    size={15}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.text.primary}>
                    {formatWeight(summary.totalVolumeKg, weightUnit, 0)}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Volume Totale
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="flame.fill"
                    size={15}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                  <MonoText variant="h2" color={theme.accent.positive}>
                    {summary.workingSetsCount}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Serie Allenanti
                  </Text>
                </View>

                <View
                  style={[
                    styles.metricBox,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="trophy.fill"
                    size={15}
                    color={
                      summary.prCount > 0 ? theme.accent.pr : theme.text.muted
                    }
                    weight="semibold"
                  />
                  <MonoText
                    variant="h2"
                    color={
                      summary.prCount > 0 ? theme.accent.pr : theme.text.primary
                    }
                  >
                    {summary.prCount}
                  </MonoText>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    PR Sbloccati
                  </Text>
                </View>
              </View>

              {/* Detailed PR Breakdown */}
              {prDetails.length > 0 ? (
                <View style={styles.prSection}>
                  <View style={styles.sectionHeaderRow}>
                    <AppSymbol
                      name="trophy.fill"
                      size={12}
                      color={theme.accent.pr}
                      weight="semibold"
                    />
                    <Text
                      style={[typography.micro, { color: theme.accent.pr }]}
                    >
                      RECORD PERSONALI SBLOCCATI
                    </Text>
                  </View>

                  <View style={styles.prList}>
                    {prDetails.map((detail) => (
                      <View
                        key={detail.setId}
                        style={[
                          styles.prItemCard,
                          {
                            backgroundColor: theme.surface.cardSubtle,
                            borderColor: theme.accent.prSoft,
                          },
                        ]}
                      >
                        <View style={styles.prItemTop}>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.body,
                              styles.prExerciseName,
                              { color: theme.text.primary },
                            ]}
                          >
                            {detail.exerciseName}
                          </Text>

                          {detail.weightKg !== null && detail.reps !== null ? (
                            <MonoText
                              variant="caption"
                              color={theme.text.secondary}
                            >
                              {formatWeight(detail.weightKg, weightUnit, 1)} ×{' '}
                              {detail.reps}
                            </MonoText>
                          ) : null}
                        </View>

                        <View style={styles.prChipsRow}>
                          {detail.labels.map((label) => (
                            <View
                              key={label}
                              style={[
                                styles.prTypeChip,
                                { backgroundColor: theme.accent.prSoft },
                              ]}
                            >
                              <Text
                                style={[
                                  typography.micro,
                                  { color: theme.accent.pr },
                                ]}
                              >
                                {label}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {/* Optional Workout Notes */}
              <View style={styles.notesSection}>
                <View style={styles.sectionHeaderRow}>
                  <AppSymbol
                    name="note.text"
                    size={12}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    NOTE ALLENAMENTO (OPZIONALE)
                  </Text>
                </View>

                <TextInput
                  value={notesDraft}
                  onChangeText={(text) =>
                    setNotesState({ sessionId: summary.id, text })
                  }
                  placeholder="Sensazioni, energia, tecnica o appunti per la prossima seduta..."
                  placeholderTextColor={theme.text.muted}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  accessibilityLabel="Note allenamento"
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
              </View>

              {canSaveAsRoutine ? (
                <Pressable
                  onPress={handleSaveAsRoutinePress}
                  disabled={isRoutineSaved}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isRoutineSaved
                      ? 'Seduta già salvata'
                      : 'Salva questo allenamento libero come seduta'
                  }
                  accessibilityState={{ disabled: isRoutineSaved }}
                  style={({ pressed }) => [
                    styles.saveAsRoutineButton,
                    {
                      backgroundColor: isRoutineSaved
                        ? theme.accent.positiveSoft
                        : theme.button.secondaryBg,
                      borderColor: isRoutineSaved
                        ? theme.accent.positive
                        : theme.button.secondaryBorder,
                      opacity: pressed && !isRoutineSaved ? 0.78 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name={
                      isRoutineSaved
                        ? 'checkmark.circle.fill'
                        : 'square.grid.2x2.fill'
                    }
                    size={15}
                    color={
                      isRoutineSaved
                        ? theme.accent.positive
                        : theme.button.secondaryText
                    }
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.body,
                      styles.saveAsRoutineLabel,
                      {
                        color: isRoutineSaved
                          ? theme.accent.positive
                          : theme.button.secondaryText,
                      },
                    ]}
                  >
                    {isRoutineSaved
                      ? 'Salvata nelle tue Sedute'
                      : 'Salva come seduta'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={handleConfirmClose}
                accessibilityRole="button"
                accessibilityLabel="Salva note e torna alla tab Allenamento"
                style={({ pressed }) => [
                  styles.doneButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.86 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.doneButtonLabel,
                    { color: theme.button.primaryText },
                  ]}
                >
                  Torna ad Allenamento
                </Text>
              </Pressable>
            </SurfaceCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  overlayRoot: {
    zIndex: 80,
    elevation: 20,
  },
  safeContainer: {
    flex: 1,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  scrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.xl,
  },
  sheetCard: {
    width: '100%',
  },
  headerBlock: {
    alignItems: 'center',
    gap: spacing.xs + 2,
    marginBottom: spacing.lg,
  },
  heroBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  titleText: {
    textAlign: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  metricBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prSection: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  prList: {
    gap: spacing.xs + 2,
  },
  prItemCard: {
    borderRadius: radii.input,
    borderWidth: 0.75,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 6,
  },
  prItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  prExerciseName: {
    flex: 1,
    fontWeight: '600',
  },
  prChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  prTypeChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  notesSection: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  notesInput: {
    minHeight: 82,
    borderRadius: radii.input,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  saveAsRoutineButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  saveAsRoutineLabel: {
    fontWeight: '600',
  },
  doneButton: {
    minHeight: touchTargets.sessionControl + 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  doneButtonLabel: {
    fontWeight: '700',
  },
});
