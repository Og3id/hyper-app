import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import {
  FinishSessionModal,
  type FinishSessionConfirmPayload,
} from '@/components/session/FinishSessionModal';
import {
  ShareCardPreviewSheet,
  type ShareCardPayload,
} from '@/components/share/ShareCardPreviewSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
  useKeyboardVisible,
} from '@/components/ui/RootSheetPortal';
import type { UpdateSessionMetadataPatch } from '@/db/repositories/historyRepository';
import { formatItalianCheckInDate } from '@/domain/bodyCheckIn';
import { moderateText } from '@/domain/contentModeration';
import { getLocalIsoDate } from '@/domain/progressPhotos';
import {
  resolveDefaultRoutineUpdateMode,
  type RoutineDiffResult,
  type RoutineUpdateMode,
} from '@/domain/routineDiff';
import {
  getSessionVisibilityIcon,
  getSessionVisibilityLabel,
  normalizeSessionVisibility,
} from '@/domain/sessionMetadata';
import { formatWeight, type WeightUnit } from '@/domain/units';
import {
  persistWorkoutPhotoFile,
  pickWorkoutPhotoFromSource,
  promptWorkoutPhotoSource,
} from '@/services/workoutPhotoStorage';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSocialStore } from '@/store/socialStore';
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
  onUpdateMetadata?: (
    sessionId: string,
    patch: UpdateSessionMetadataPatch,
  ) => void;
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
  routineDiff,
  routineName,
  onUpdateRoutine,
  onSaveAsRoutine,
  onUpdateMetadata,
  onClose,
}: SessionSummaryModalProps) {
  const { theme, isHighContrast } = useAppTheme();
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardVisible();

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
  const [shareSheetSessionId, setShareSheetSessionId] = useState<string | null>(
    null,
  );
  const [editDetailsSessionId, setEditDetailsSessionId] = useState<
    string | null
  >(null);
  const [notesState, setNotesState] = useState<{
    sessionId: string | null;
    text: string;
  }>({ sessionId: null, text: '' });
  const [isUpdatingPhoto, setIsUpdatingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const hasPublishedFeedPost = useSocialStore((state) =>
    summary ? state.hasPublishedWorkoutPostForSession(summary.id) : false,
  );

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
    return () => {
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

  const isShareSheetOpen =
    summary !== null && shareSheetSessionId === summary.id;
  const isEditDetailsOpen =
    summary !== null && editDetailsSessionId === summary.id;
  const hasChildSheetOpen = isShareSheetOpen || isEditDetailsOpen;

  if (!summary) {
    return (
      <>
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
        <FinishSessionModal
          visible={false}
          sessionId={null}
          completedCount={0}
          incompleteCount={0}
          hapticsEnabled={hapticsEnabled}
          mode="edit"
          zIndex={88}
          onClose={() => setEditDetailsSessionId(null)}
          onDiscard={() => {}}
          onConfirmSave={() => {}}
        />
        <ShareCardPreviewSheet
          visible={false}
          payload={null}
          hapticsEnabled={hapticsEnabled}
          onClose={() => setShareSheetSessionId(null)}
        />
      </>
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

  const handleSharePress = () => {
    if (isSharingRef.current) {
      return;
    }
    Keyboard.dismiss();
    isSharingRef.current = true;
    shareGuardUntilMsRef.current = Number.POSITIVE_INFINITY;
    setShareSheetSessionId(summary.id);
  };

  const handleCloseShareSheet = () => {
    setShareSheetSessionId(null);
    isSharingRef.current = false;
    shareGuardUntilMsRef.current = Date.now() + SHARE_DISMISS_GUARD_MS;
  };

  const handleOpenEditDetails = () => {
    if (!onUpdateMetadata || isSharingRef.current) {
      return;
    }
    Keyboard.dismiss();
    isSharingRef.current = true;
    shareGuardUntilMsRef.current = Number.POSITIVE_INFINITY;
    setEditDetailsSessionId(summary.id);
  };

  const handleCloseEditDetails = () => {
    setEditDetailsSessionId(null);
    isSharingRef.current = false;
    shareGuardUntilMsRef.current = Date.now() + SHARE_DISMISS_GUARD_MS;
  };

  const handleConfirmEditedDetails = (payload: FinishSessionConfirmPayload) => {
    if (!onUpdateMetadata) {
      handleCloseEditDetails();
      return;
    }
    onUpdateMetadata(summary.id, {
      sessionDateIso: payload.sessionDateIso,
      gymName: payload.gymName,
      visibility: payload.visibility,
      photoUri: payload.photoUri,
    });

    const latestSummary =
      useActiveSessionStore.getState().lastFinishedSummary ?? summary;
    const syncedSummary: CompletedSessionSummary = {
      ...latestSummary,
      notes: notesDraft,
      gymName: payload.gymName,
      visibility: payload.visibility,
      photoUri: payload.photoUri,
    };

    const canPublishOnline =
      payload.visibility === 'private' ||
      (moderateText(syncedSummary.title, 'session_title').ok &&
        moderateText(syncedSummary.notes, 'session_notes').ok);

    void useSocialStore.getState().syncWorkoutPostForSession({
      summary: syncedSummary,
      visibility: canPublishOnline ? payload.visibility : 'private',
      publishToFeed: canPublishOnline && payload.publishToFeed,
      gymName: payload.gymName,
      photoUri: payload.photoUri,
    });

    handleCloseEditDetails();
  };

  const handlePickOrReplacePhoto = () => {
    if (!onUpdateMetadata || isUpdatingPhoto || isSharingRef.current) {
      return;
    }
    Keyboard.dismiss();
    setPhotoError(null);

    promptWorkoutPhotoSource((source) => {
      isSharingRef.current = true;
      shareGuardUntilMsRef.current = Number.POSITIVE_INFINITY;
      setIsUpdatingPhoto(true);
      void pickWorkoutPhotoFromSource(source)
        .then(async (result) => {
          if (result.status === 'picked') {
            const persistedUri = await persistWorkoutPhotoFile(
              result.uri,
              summary.id,
            );
            onUpdateMetadata(summary.id, { photoUri: persistedUri });
            if (hasPublishedFeedPost) {
              void useSocialStore.getState().syncWorkoutPostForSession({
                summary: { ...summary, notes: notesDraft, photoUri: persistedUri },
                visibility: normalizeSessionVisibility(summary.visibility),
                publishToFeed: true,
                gymName: summary.gymName ?? null,
                photoUri: persistedUri,
              });
            }
            setPhotoError(null);
          } else if (result.status === 'denied' || result.status === 'error') {
            setPhotoError(result.message);
          }
        })
        .catch(() => {
          setPhotoError('Impossibile salvare la foto allenamento.');
        })
        .finally(() => {
          setIsUpdatingPhoto(false);
          isSharingRef.current = false;
          shareGuardUntilMsRef.current = Date.now() + SHARE_DISMISS_GUARD_MS;
        });
    });
  };

  const handleRemoveSummaryPhoto = () => {
    if (!onUpdateMetadata || isUpdatingPhoto) {
      return;
    }
    Keyboard.dismiss();
    setPhotoError(null);
    onUpdateMetadata(summary.id, { photoUri: null });
    if (hasPublishedFeedPost) {
      void useSocialStore.getState().syncWorkoutPostForSession({
        summary: { ...summary, notes: notesDraft, photoUri: null },
        visibility: normalizeSessionVisibility(summary.visibility),
        publishToFeed: true,
        gymName: summary.gymName ?? null,
        photoUri: null,
      });
    }
  };

  const resolvedVisibility = normalizeSessionVisibility(summary.visibility);
  const currentSessionDateIso = getLocalIsoDate(summary.startedAtMs);
  const formattedSessionDate = formatItalianCheckInDate(currentSessionDateIso);

  const sharePayload: ShareCardPayload = {
    kind: 'workout',
    data: {
      title: summary.title,
      dateMs: summary.startedAtMs,
      durationSec: summary.durationSec,
      totalVolumeKg: summary.totalVolumeKg,
      workingSetsCount: summary.workingSetsCount,
      prCount: summary.prCount,
      weightUnit,
      gymName: summary.gymName ?? null,
      photoUri: summary.photoUri ?? null,
      exercises: summary.exerciseSummaries ?? [],
      prExerciseNames: prDetails.map((detail) => detail.exerciseName),
    },
  };

  const sheetBg = theme.overlay.sheetSurface;

  return (
    <>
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
          enabled={!hasChildSheetOpen}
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

            {/* Compact saved details: Date · Gym · Visibility */}
            <View style={styles.metaPillsRow}>
              <View
                style={[
                  styles.metaPill,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <AppSymbol
                  name="calendar"
                  size={11}
                  color={theme.text.secondary}
                  weight="semibold"
                />
                <MonoText
                  variant="micro"
                  color={theme.text.secondary}
                  numberOfLines={1}
                >
                  {formattedSessionDate}
                </MonoText>
              </View>

              {summary.gymName ? (
                <View
                  style={[
                    styles.metaPill,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name="mappin.and.ellipse"
                    size={11}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.microSubtle,
                      styles.metaPillText,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {summary.gymName}
                  </Text>
                </View>
              ) : null}

              <View
                style={[
                  styles.metaPill,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <AppSymbol
                  name={getSessionVisibilityIcon(resolvedVisibility)}
                  size={10}
                  color={theme.text.muted}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.microSubtle,
                    styles.metaPillText,
                    { color: theme.text.muted },
                  ]}
                >
                  {getSessionVisibilityLabel(resolvedVisibility)}
                </Text>
              </View>
            </View>

            {onUpdateMetadata ? (
              <Pressable
                onPress={handleOpenEditDetails}
                disabled={hasChildSheetOpen}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Modifica dettagli seduta salvata"
                accessibilityState={{ disabled: hasChildSheetOpen }}
                style={({ pressed }) => [
                  styles.editDetailsButton,
                  {
                    backgroundColor: theme.brand.soft,
                    borderColor: theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed || hasChildSheetOpen ? 0.72 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="pencil"
                  size={12}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.caption,
                    styles.editDetailsLabel,
                    { color: theme.brand.accentText },
                  ]}
                >
                  Modifica dettagli
                </Text>
              </Pressable>
            ) : null}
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

          {/* Compact Workout Photo Strip (add / change / remove before sharing) */}
          {onUpdateMetadata ? (
            <View style={styles.summaryPhotoBlock}>
              {summary.photoUri ? (
                <View
                  style={[
                    styles.summaryPhotoRow,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <View style={styles.summaryPhotoThumbWrap}>
                    <ProgressPhotoImage
                      uri={summary.photoUri}
                      resizeMode="cover"
                      fallbackCompact
                      style={styles.summaryPhotoThumb}
                    />
                  </View>

                  <View style={styles.summaryPhotoTextCol}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        styles.summaryPhotoTitle,
                        { color: theme.text.primary },
                      ]}
                    >
                      Foto seduta
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Inclusa nella card condivisibile
                    </Text>
                  </View>

                  <View style={styles.summaryPhotoActions}>
                    <Pressable
                      onPress={handlePickOrReplacePhoto}
                      disabled={isUpdatingPhoto}
                      accessibilityRole="button"
                      accessibilityLabel="Cambia foto seduta"
                      style={({ pressed }) => [
                        styles.summaryPhotoActionPill,
                        {
                          backgroundColor: theme.button.secondaryBg,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed || isUpdatingPhoto ? 0.72 : 1,
                        },
                      ]}
                    >
                      {isUpdatingPhoto ? (
                        <ActivityIndicator
                          size="small"
                          color={theme.text.primary}
                        />
                      ) : (
                        <Text
                          style={[
                            typography.micro,
                            styles.summaryPhotoActionText,
                            { color: theme.text.primary },
                          ]}
                        >
                          Cambia
                        </Text>
                      )}
                    </Pressable>

                    <Pressable
                      onPress={handleRemoveSummaryPhoto}
                      disabled={isUpdatingPhoto}
                      accessibilityRole="button"
                      accessibilityLabel="Rimuovi foto seduta"
                      style={({ pressed }) => [
                        styles.summaryPhotoRemoveBtn,
                        {
                          backgroundColor: theme.surface.card,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                          opacity: pressed || isUpdatingPhoto ? 0.72 : 1,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="trash"
                        size={13}
                        color={theme.accent.danger}
                        weight="semibold"
                      />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={handlePickOrReplacePhoto}
                  disabled={isUpdatingPhoto}
                  accessibilityRole="button"
                  accessibilityLabel="Aggiungi foto allenamento"
                  style={({ pressed }) => [
                    styles.summaryAddPhotoBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed || isUpdatingPhoto ? 0.74 : 1,
                    },
                  ]}
                >
                  {isUpdatingPhoto ? (
                    <ActivityIndicator size="small" color={theme.text.primary} />
                  ) : (
                    <AppSymbol
                      name="camera.fill"
                      size={14}
                      color={theme.brand.accentText}
                      weight="semibold"
                    />
                  )}
                  <Text
                    style={[
                      typography.caption,
                      styles.summaryAddPhotoLabel,
                      { color: theme.text.primary },
                    ]}
                  >
                    {isUpdatingPhoto ? 'Salvataggio foto...' : '+ Aggiungi foto'}
                  </Text>
                </Pressable>
              )}

              {photoError ? (
                <Text
                  style={[
                    typography.microSubtle,
                    { color: theme.accent.warning },
                  ]}
                >
                  {photoError}
                </Text>
              ) : null}
            </View>
          ) : null}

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
              disabled={hasChildSheetOpen}
              accessibilityRole="button"
              accessibilityLabel="Condividi riepilogo allenamento"
              accessibilityState={{ disabled: hasChildSheetOpen }}
              style={({ pressed }) => [
                styles.shareSummaryButton,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  opacity: pressed || hasChildSheetOpen ? 0.76 : 1,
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
              disabled={hasChildSheetOpen}
              accessibilityRole="button"
              accessibilityLabel="Salva note e torna alla tab Allenamento"
              accessibilityState={{ disabled: hasChildSheetOpen }}
              style={({ pressed }) => [
                styles.doneButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed || hasChildSheetOpen ? 0.86 : 1,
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

    <FinishSessionModal
      visible={isEditDetailsOpen}
      sessionId={summary.id}
      sessionTitle={summary.title}
      sessionNotes={notesDraft}
      completedCount={Math.max(1, summary.workingSetsCount)}
      incompleteCount={0}
      hapticsEnabled={hapticsEnabled}
      mode="edit"
      zIndex={88}
      initialValues={{
        sessionDateIso: currentSessionDateIso,
        gymName: summary.gymName ?? null,
        visibility: resolvedVisibility,
        publishToFeed:
          resolvedVisibility === 'private' ? true : hasPublishedFeedPost,
        photoUri: summary.photoUri ?? null,
      }}
      onClose={handleCloseEditDetails}
      onDiscard={handleCloseEditDetails}
      onConfirmSave={handleConfirmEditedDetails}
    />

    <ShareCardPreviewSheet
      visible={isShareSheetOpen}
      payload={sharePayload}
      hapticsEnabled={hapticsEnabled}
      onClose={handleCloseShareSheet}
    />
    </>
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
  metaPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    maxWidth: 180,
  },
  metaPillText: {
    flexShrink: 1,
    fontWeight: '600',
  },
  editDetailsButton: {
    marginTop: 6,
    minHeight: 34,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  editDetailsLabel: {
    fontWeight: '600',
  },
  summaryPhotoBlock: {
    gap: 4,
  },
  summaryPhotoRow: {
    borderRadius: radii.input,
    ...continuousCurve,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  summaryPhotoThumbWrap: {
    width: 42,
    height: 42,
    borderRadius: radii.badge + 2,
    ...continuousCurve,
    overflow: 'hidden',
    flexShrink: 0,
  },
  summaryPhotoThumb: {
    width: '100%',
    height: '100%',
  },
  summaryPhotoTextCol: {
    flex: 1,
    gap: 1,
    minWidth: 0,
  },
  summaryPhotoTitle: {
    fontWeight: '600',
  },
  summaryPhotoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  summaryPhotoActionPill: {
    minHeight: 34,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryPhotoActionText: {
    fontWeight: '700',
    textTransform: 'none',
    letterSpacing: 0,
  },
  summaryPhotoRemoveBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryAddPhotoBtn: {
    minHeight: touchTargets.min,
    borderRadius: radii.input,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
  },
  summaryAddPhotoLabel: {
    fontWeight: '600',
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
