import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
  useKeyboardVisible,
} from '@/components/ui/RootSheetPortal';
import {
  resolveDefaultRoutineUpdateMode,
  type RoutineDiffResult,
  type RoutineUpdateMode,
} from '@/domain/routineDiff';
import { formatWeight, type WeightUnit } from '@/domain/units';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import type { CompletedSessionSummary } from '@/types/domain';

const SHARE_DISMISS_GUARD_MS = 380;
const SUMMARY_SHEET_MIN_HEIGHT_RATIO = 0.76;

export interface SessionSummaryModalProps {
  summary: CompletedSessionSummary | null;
  weightUnit: WeightUnit;
  routineDiff?: RoutineDiffResult | null;
  routineName?: string | null;
  onUpdateRoutine?: (
    summary: CompletedSessionSummary,
    mode: 'targets_only' | 'full',
  ) => boolean;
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

function buildShareSummaryText(
  summary: CompletedSessionSummary,
  weightUnit: WeightUnit,
): string {
  const lines: string[] = [
    `HYPER — ${summary.title}`,
    `Durata: ${formatDurationHuman(summary.durationSec)}`,
    `Volume totale: ${formatWeight(summary.totalVolumeKg, weightUnit, 0)}`,
    `Serie allenanti: ${summary.workingSetsCount}`,
  ];

  const prDetails = summary.prDetails ?? [];
  if (prDetails.length > 0) {
    lines.push('');
    lines.push(
      summary.prCount === 1
        ? 'Nuovo Record Personale:'
        : `Nuovi Record Personali (${summary.prCount}):`,
    );
    for (const detail of prDetails) {
      const perf =
        detail.weightKg !== null && detail.reps !== null
          ? ` — ${formatWeight(detail.weightKg, weightUnit, 1)} x ${detail.reps}`
          : '';
      const labels =
        detail.labels.length > 0 ? ` (${detail.labels.join(', ')})` : '';
      lines.push(`• ${detail.exerciseName}${perf}${labels}`);
    }
  } else if (summary.prCount > 0) {
    lines.push(`Nuovi PR: ${summary.prCount}`);
  }

  return lines.join('\n');
}

export function SessionSummaryModal({
  summary,
  weightUnit,
  routineDiff,
  routineName,
  onUpdateRoutine,
  onSaveAsRoutine,
  onClose,
}: SessionSummaryModalProps) {
  const { theme, isHighContrast } = useAppTheme();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();

  const isMountedRef = useRef(true);
  const isSharingRef = useRef(false);
  const shareGuardUntilMsRef = useRef(0);

  const [savedRoutineForSessionId, setSavedRoutineForSessionId] = useState<
    string | null
  >(null);
  const [routineChoiceState, setRoutineChoiceState] = useState<{
    sessionId: string | null;
    selectedMode: RoutineUpdateMode;
    appliedMode: 'targets_only' | 'full' | null;
  }>({ sessionId: null, selectedMode: 'keep', appliedMode: null });
  const [isSharing, setIsSharing] = useState(false);
  const [notesState, setNotesState] = useState<{
    sessionId: string | null;
    text: string;
  }>({ sessionId: null, text: '' });

  const sheetMinHeight = Math.round(
    Math.min(
      windowHeight * SUMMARY_SHEET_MIN_HEIGHT_RATIO,
      Math.max(360, windowHeight - insets.top - 48),
    ),
  );
  const closedBottomPad = Math.max(insets.bottom, 16);
  const sheetInnerMinHeight = Math.max(320, sheetMinHeight - closedBottomPad);
  const sheetSurfaceStyle = isKeyboardVisible
    ? undefined
    : { minHeight: sheetMinHeight };

  const isShareDismissGuarded = () =>
    isSharingRef.current || Date.now() < shareGuardUntilMsRef.current;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isSharingRef.current = false;
      shareGuardUntilMsRef.current = 0;
    };
  }, []);

  const notesDraft =
    summary && notesState.sessionId === summary.id
      ? notesState.text
      : (summary?.notes ?? '');

  const defaultRoutineMode = resolveDefaultRoutineUpdateMode(routineDiff);

  const selectedRoutineMode: RoutineUpdateMode =
    summary && routineChoiceState.sessionId === summary.id
      ? routineChoiceState.selectedMode
      : defaultRoutineMode;

  const appliedRoutineMode: 'targets_only' | 'full' | null =
    summary && routineChoiceState.sessionId === summary.id
      ? routineChoiceState.appliedMode
      : null;

  const canUpdateRoutine =
    Boolean(summary) &&
    Boolean(onUpdateRoutine) &&
    Boolean(summary?.templateDayId) &&
    Boolean(routineDiff?.hasRoutine) &&
    Boolean(routineDiff?.hasAnyChanges);

  const handleConfirmClose = () => {
    if (!summary || isSharingRef.current) {
      return;
    }
    Keyboard.dismiss();
    if (
      canUpdateRoutine &&
      onUpdateRoutine &&
      appliedRoutineMode === null &&
      selectedRoutineMode !== 'keep'
    ) {
      onUpdateRoutine(summary, selectedRoutineMode);
    }
    onClose(notesDraft);
  };

  const handleGuardedDismiss = () => {
    if (isShareDismissGuarded()) {
      return;
    }
    handleConfirmClose();
  };

  useEffect(() => {
    isSharingRef.current = false;
    shareGuardUntilMsRef.current = 0;
    if (!summary) {
      return;
    }
    Keyboard.dismiss();
  }, [summary]);

  if (!summary) {
    return (
      <RootSheetPortal
        visible={false}
        variant="sheet"
        avoidKeyboard
        dismissOnBackdropPress={false}
        backdropStrength="strong"
        zIndex={80}
        maxHeight="90%"
        surfaceStyle={sheetSurfaceStyle}
      >
        {null}
      </RootSheetPortal>
    );
  }

  const prDetails = summary.prDetails ?? [];
  const canSaveAsRoutine =
    Boolean(onSaveAsRoutine) &&
    !summary.templateDayId &&
    summary.exerciseCount > 0;
  const isRoutineSaved = savedRoutineForSessionId === summary.id;

  const routineUpdateOptions: readonly {
    readonly mode: RoutineUpdateMode;
    readonly title: string;
    readonly subtitle: string;
  }[] = canUpdateRoutine && routineDiff
    ? [
        ...(routineDiff.hasTargetChanges
          ? [
              {
                mode: 'targets_only' as const,
                title: 'Aggiorna carichi e ripetizioni',
                subtitle: 'Aggiorna pesi, rip e serie sugli esercizi esistenti',
              },
            ]
          : []),
        ...(routineDiff.hasStructureChanges
          ? [
              {
                mode: 'full' as const,
                title: 'Aggiorna esercizi, ordine e target',
                subtitle: 'Salva struttura, ordine e tutti i target della seduta',
              },
            ]
          : []),
        {
          mode: 'keep',
          title: 'Mantieni originale',
          subtitle: 'Salva solo nello storico allenamenti',
        },
      ]
    : [];

  const handleSelectRoutineMode = (nextMode: RoutineUpdateMode) => {
    if (appliedRoutineMode !== null) {
      return;
    }
    setRoutineChoiceState({
      sessionId: summary.id,
      selectedMode: nextMode,
      appliedMode: null,
    });
  };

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

  const handleSharePress = async () => {
    if (isSharingRef.current) {
      return;
    }
    Keyboard.dismiss();
    isSharingRef.current = true;
    shareGuardUntilMsRef.current = Number.POSITIVE_INFINITY;
    setIsSharing(true);
    try {
      await Share.share({
        title: `HYPER — ${summary.title}`,
        message: buildShareSummaryText(summary, weightUnit),
      });
    } catch {
      // Ignore user cancellation or transient native share dismissal
    } finally {
      isSharingRef.current = false;
      shareGuardUntilMsRef.current = Date.now() + SHARE_DISMISS_GUARD_MS;
      if (isMountedRef.current) {
        setIsSharing(false);
      }
    }
  };

  const sheetBg = theme.overlay.sheetSurface;

  return (
    <RootSheetPortal
      visible={true}
      variant="sheet"
      avoidKeyboard
      dismissOnBackdropPress={false}
      backdropStrength="strong"
      backdropAccessibilityLabel="Riepilogo sessione completata"
      zIndex={80}
      maxHeight="90%"
      surfaceStyle={sheetSurfaceStyle}
      onRequestClose={handleGuardedDismiss}
    >
      <View
        style={[
          styles.sheetInner,
          !isKeyboardVisible && { minHeight: sheetInnerMinHeight },
        ]}
      >
        <RootSheetDragHeader
          onDismiss={handleGuardedDismiss}
          enabled={!isSharing}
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

          <View style={styles.headerBlock}>
            <Text style={[typography.micro, { color: theme.accent.positive }]}>
              SESSIONE SALVATA
            </Text>
            <View style={styles.titleRow}>
              <AppSymbol
                name="checkmark.circle.fill"
                size={22}
                color={theme.accent.positive}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.h2,
                  styles.titleText,
                  { color: theme.text.primary },
                ]}
              >
                {summary.title}
              </Text>
            </View>
          </View>
        </RootSheetDragHeader>

        <ScrollView
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          style={styles.summaryScroll}
          contentContainerStyle={[
            styles.summaryScrollContent,
            !isKeyboardVisible && styles.summaryScrollContentExpanded,
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.metricsGrid}>
            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <View style={styles.metricLabelRow}>
                <AppSymbol
                  name="clock.fill"
                  size={13}
                  color={theme.accent.rest}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Durata
                </Text>
              </View>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatDurationHuman(summary.durationSec)}
              </MonoText>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <View style={styles.metricLabelRow}>
                <AppSymbol
                  name="scalemass.fill"
                  size={13}
                  color={theme.text.primary}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Volume Totale
                </Text>
              </View>
              <MonoText
                variant="h2"
                color={theme.text.primary}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatWeight(summary.totalVolumeKg, weightUnit, 0)}
              </MonoText>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <View style={styles.metricLabelRow}>
                <AppSymbol
                  name="flame.fill"
                  size={13}
                  color={theme.accent.positive}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Serie Allenanti
                </Text>
              </View>
              <MonoText
                variant="h2"
                color={theme.accent.positive}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {summary.workingSetsCount}
              </MonoText>
            </View>

            <View
              style={[
                styles.metricBox,
                { backgroundColor: theme.surface.cardSubtle },
              ]}
            >
              <View style={styles.metricLabelRow}>
                <AppSymbol
                  name="trophy.fill"
                  size={13}
                  color={
                    summary.prCount > 0 ? theme.accent.pr : theme.text.muted
                  }
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  PR Sbloccati
                </Text>
              </View>
              <MonoText
                variant="h2"
                color={
                  summary.prCount > 0 ? theme.accent.pr : theme.text.primary
                }
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {summary.prCount}
              </MonoText>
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
                <Text style={[typography.micro, { color: theme.accent.pr }]}>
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
                          typography.caption,
                          styles.prExerciseName,
                          { color: theme.text.primary },
                        ]}
                      >
                        {detail.exerciseName}
                      </Text>

                      {detail.weightKg !== null && detail.reps !== null ? (
                        <MonoText
                          variant="micro"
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

          {/* Granular Routine Update Card */}
          {canUpdateRoutine ? (
            <View
              style={[
                styles.routineUpdateCard,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor:
                    appliedRoutineMode !== null
                      ? theme.accent.positive
                      : theme.surface.border,
                },
              ]}
            >
              <View style={styles.routineCardHeaderRow}>
                <View style={styles.sectionHeaderRow}>
                  <AppSymbol
                    name={
                      appliedRoutineMode !== null
                        ? 'checkmark.circle.fill'
                        : 'arrow.triangle.2.circlepath'
                    }
                    size={12}
                    color={
                      appliedRoutineMode !== null
                        ? theme.accent.positive
                        : theme.text.primary
                    }
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.micro,
                      {
                        color:
                          appliedRoutineMode !== null
                            ? theme.accent.positive
                            : theme.text.primary,
                      },
                    ]}
                  >
                    AGGIORNA SEDUTA
                  </Text>
                </View>

                {routineName ? (
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      styles.routineNameInline,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {routineName}
                  </Text>
                ) : null}
              </View>

              {appliedRoutineMode !== null ? (
                <View
                  style={[
                    styles.routineConfirmedBanner,
                    {
                      backgroundColor: theme.accent.positiveSoft,
                      borderColor: theme.accent.positive,
                    },
                  ]}
                >
                  <AppSymbol
                    name="checkmark.circle.fill"
                    size={15}
                    color={theme.accent.positive}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.caption,
                      styles.routineConfirmedText,
                      { color: theme.accent.positive },
                    ]}
                  >
                    {appliedRoutineMode === 'targets_only'
                      ? 'Seduta aggiornata · Carichi e ripetizioni salvati'
                      : 'Seduta aggiornata · Esercizi, ordine e target salvati'}
                  </Text>
                </View>
              ) : (
                <View style={styles.routineOptionsList}>
                  {routineUpdateOptions.map((option) => {
                    const selected = selectedRoutineMode === option.mode;
                    return (
                      <Pressable
                        key={option.mode}
                        onPress={() => handleSelectRoutineMode(option.mode)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={option.title}
                        style={({ pressed }) => [
                          styles.routineOptionRow,
                          {
                            backgroundColor: selected
                              ? theme.overlay.sheetSurface
                              : 'transparent',
                            borderColor: selected
                              ? theme.text.primary
                              : theme.surface.border,
                            borderWidth: selected
                              ? 1
                              : theme.surface.borderWidth,
                            opacity: pressed ? 0.78 : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name={selected ? 'checkmark.circle.fill' : 'circle'}
                          size={17}
                          color={
                            selected
                              ? theme.accent.positive
                              : theme.text.muted
                          }
                          weight="semibold"
                        />
                        <View style={styles.routineOptionTextWrap}>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.caption,
                              styles.routineOptionTitle,
                              { color: theme.text.primary },
                            ]}
                          >
                            {option.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.micro,
                              styles.routineOptionSubtitle,
                              { color: theme.text.secondary },
                            ]}
                          >
                            {option.subtitle}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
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
              placeholder="Sensazioni, energia o appunti per la prossima seduta..."
              placeholderTextColor={theme.text.muted}
              multiline
              numberOfLines={2}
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
                size={14}
                color={
                  isRoutineSaved
                    ? theme.accent.positive
                    : theme.button.secondaryText
                }
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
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

        </ScrollView>

        <View style={styles.footerContainer}>
          <View style={styles.footerActionsRow}>
            <Pressable
              onPress={handleSharePress}
              disabled={isSharing}
              accessibilityRole="button"
              accessibilityLabel="Condividi riepilogo allenamento"
              accessibilityState={{ disabled: isSharing }}
              style={({ pressed }) => [
                styles.shareSummaryButton,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  opacity: pressed || isSharing ? 0.76 : 1,
                },
              ]}
            >
              <AppSymbol
                name="square.and.arrow.up"
                size={15}
                color={theme.button.secondaryText}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.shareSummaryLabel,
                  { color: theme.button.secondaryText },
                ]}
              >
                Condividi
              </Text>
            </Pressable>

            <Pressable
              onPress={handleConfirmClose}
              disabled={isSharing}
              accessibilityRole="button"
              accessibilityLabel="Salva note e torna alla tab Allenamento"
              accessibilityState={{ disabled: isSharing }}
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
                numberOfLines={1}
                style={[
                  typography.body,
                  styles.doneButtonLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Fine
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
    justifyContent: 'space-between',
  },
  dragHeaderArea: {
    width: '100%',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  grabberWrap: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  summaryScroll: {
    flexGrow: 1,
    flexShrink: 1,
  },
  summaryScrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  summaryScrollContentExpanded: {
    flexGrow: 1,
    justifyContent: 'space-evenly',
  },
  headerBlock: {
    alignItems: 'center',
    gap: 4,
    paddingTop: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    maxWidth: '100%',
  },
  titleText: {
    flexShrink: 1,
    textAlign: 'center',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  metricBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm + 4,
    alignItems: 'center',
    gap: 4,
  },
  metricLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  prSection: {
    gap: spacing.xs + 2,
  },
  prList: {
    gap: spacing.xs,
  },
  prItemCard: {
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.75,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    gap: 4,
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
    gap: 5,
  },
  prTypeChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
    ...continuousCurve,
  },
  notesSection: {
    gap: spacing.xs + 2,
  },
  routineUpdateCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    borderWidth: 0.75,
    padding: spacing.sm + 4,
    gap: spacing.xs + 2,
  },
  routineCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  routineNameInline: {
    flexShrink: 1,
    textAlign: 'right',
  },
  routineOptionsList: {
    gap: spacing.xs,
  },
  routineOptionRow: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  routineOptionTextWrap: {
    flex: 1,
    gap: 1,
  },
  routineOptionTitle: {
    fontWeight: '600',
  },
  routineOptionSubtitle: {
    textTransform: 'none',
    letterSpacing: 0,
    fontSize: 11,
    lineHeight: 14,
  },
  routineConfirmedBanner: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  routineConfirmedText: {
    flex: 1,
    fontWeight: '600',
  },
  notesInput: {
    minHeight: 64,
    maxHeight: 96,
    borderRadius: radii.input,
    ...continuousCurve,
    borderWidth: 0.5,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
  },
  saveAsRoutineButton: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
  },
  saveAsRoutineLabel: {
    fontWeight: '600',
  },
  footerContainer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  shareSummaryButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: 0.75,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md + 2,
  },
  shareSummaryLabel: {
    fontWeight: '600',
  },
  doneButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  doneButtonLabel: {
    fontWeight: '700',
  },
});
