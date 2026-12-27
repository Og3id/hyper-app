import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  formatCompactSetsNumber,
  formatCompletedSetSummary,
  formatDurationCompact,
  formatFullSessionDateTime,
  formatSideBadge,
  launchSessionFromPastSession,
} from '@/components/history/historyHelpers';
import {
  isSessionLaunchLocked,
  showNativeActionMenu,
} from '@/components/routines/routineHelpers';
import { useActiveSessionOverlay } from '@/components/session/ActiveSessionHost';
import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import {
  ShareCardPreviewSheet,
  type ShareCardPayload,
} from '@/components/share/ShareCardPreviewSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { getCompletedSessionDetail } from '@/db/repositories/historyRepository';
import { createRoutineFromSession } from '@/db/repositories/routineRepository';
import {
  isAnomalousSessionDuration,
  MAX_EDITABLE_SESSION_DURATION_MIN,
  MIN_EDITABLE_SESSION_DURATION_MIN,
  validateManualDurationMinutes,
} from '@/domain/history';
import {
  getSessionVisibilityIcon,
  getSessionVisibilityLabel,
  normalizeSessionVisibility,
} from '@/domain/sessionMetadata';
import { formatVolumeCompact } from '@/domain/profileStats';
import { resolveExerciseWeightUnit } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';
import {
  getMuscleLabel,
  type CompletedSessionDetail,
  type SessionSet,
} from '@/types/domain';

const DURATION_QUICK_PRESETS_MIN: readonly number[] = [45, 60, 75, 90];

function buildSupersetLabelMap(
  exercises: CompletedSessionDetail['exercises'],
): Map<string, string> {
  const counts = new Map<string, number>();
  for (const ex of exercises) {
    if (ex.supersetGroupId) {
      counts.set(
        ex.supersetGroupId,
        (counts.get(ex.supersetGroupId) ?? 0) + 1,
      );
    }
  }
  const labels = new Map<string, string>();
  let nextIndex = 1;
  for (const ex of exercises) {
    if (
      ex.supersetGroupId &&
      (counts.get(ex.supersetGroupId) ?? 0) >= 2 &&
      !labels.has(ex.supersetGroupId)
    ) {
      labels.set(ex.supersetGroupId, `SS ${nextIndex}`);
      nextIndex += 1;
    }
  }
  return labels;
}

function getSetPrSummary(s: SessionSet): string | null {
  const tags: string[] = [];
  if (s.isPrWeight) {
    tags.push('Carico');
  }
  if (s.isPrE1rm) {
    tags.push('1RM');
  }
  if (s.isPrSetVolume) {
    tags.push('Vol');
  }
  if (tags.length === 0) {
    return null;
  }
  return `PR ${tags.join('·')}`;
}

export default function SessionDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{ id?: string }>();
  const sessionId = typeof params.id === 'string' ? params.id : '';

  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const saveCompletedSessionNotes = useActiveSessionStore(
    (state) => state.saveCompletedSessionNotes,
  );
  const saveCompletedSessionDuration = useActiveSessionStore(
    (state) => state.saveCompletedSessionDuration,
  );
  const deleteCompletedSession = useActiveSessionStore(
    (state) => state.deleteCompletedSession,
  );
  const reloadRoutines = useRoutineStore((state) => state.reloadRoutines);
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [detail, setDetail] = useState<CompletedSessionDetail | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [durationSheetOpen, setDurationSheetOpen] = useState(false);
  const [durationMinutesInput, setDurationMinutesInput] = useState('');
  const [durationError, setDurationError] = useState<string | null>(null);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const navLockRef = useRef(false);
  const pushLockRef = useRef(false);
  const isSavingRoutineRef = useRef(false);
  const isLeavingRef = useRef(false);

  const loadDetail = useCallback(() => {
    if (!sessionId) {
      setDetail(null);
      setHasLoaded(true);
      return;
    }
    const loaded = getCompletedSessionDetail(sessionId);
    setDetail(loaded);
    setNotesDraft(loaded?.notes ?? '');
    setHasLoaded(true);
  }, [sessionId]);

  useFocusEffect(
    useCallback(() => {
      isLeavingRef.current = false;
      navLockRef.current = false;
      pushLockRef.current = false;
      loadDetail();
    }, [loadDetail]),
  );

  const handleGoBack = () => {
    if (isLeavingRef.current) {
      return;
    }
    isLeavingRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const { openSession } = useActiveSessionOverlay();

  const navigateToActiveSession = () => {
    if (
      useActiveSessionStore.getState().isSessionScreenOpen ||
      navLockRef.current
    ) {
      return;
    }
    navLockRef.current = true;
    setTimeout(() => {
      navLockRef.current = false;
    }, 600);
    openSession();
  };

  const handleRepeatWorkout = () => {
    if (!detail || isSessionLaunchLocked() || navLockRef.current) {
      return;
    }
    launchSessionFromPastSession({
      pastSessionId: detail.id,
      sessionTitle: detail.title,
      onNavigateToSession: navigateToActiveSession,
    });
  };

  const handleSaveAsRoutine = () => {
    if (!detail || isSavingRoutineRef.current) {
      return;
    }
    isSavingRoutineRef.current = true;
    try {
      const created = createRoutineFromSession(detail.id, detail.title);
      reloadRoutines();
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
      showToast({
        title: 'Salvata come seduta',
        subtitle: created.name,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
      setTimeout(() => {
        isSavingRoutineRef.current = false;
      }, 700);
    } catch (error) {
      isSavingRoutineRef.current = false;
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile creare la seduta da questa sessione.';
      Alert.alert('Errore', msg);
    }
  };

  const handleConfirmDelete = () => {
    if (!detail) {
      return;
    }
    Alert.alert(
      'Elimina allenamento',
      `Vuoi eliminare definitivamente "${detail.title}" dallo storico? L'azione non è reversibile.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            if (isLeavingRef.current) {
              return;
            }
            deleteCompletedSession(detail.id);
            if (Platform.OS !== 'web') {
              Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Success,
              ).catch(() => {});
            }
            showToast({
              title: 'Allenamento eliminato',
              subtitle: detail.title,
              symbol: 'trash.fill',
              tone: 'neutral',
            });
            handleGoBack();
          },
        },
      ],
    );
  };

  const handleOpenDurationEditor = () => {
    if (!detail) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const currentMin = Math.round(detail.durationSec / 60);
    const suggested = isAnomalousSessionDuration(detail.durationSec)
      ? '60'
      : String(
          Math.max(
            MIN_EDITABLE_SESSION_DURATION_MIN,
            Math.min(MAX_EDITABLE_SESSION_DURATION_MIN, currentMin || 1),
          ),
        );
    setDurationMinutesInput(suggested);
    setDurationError(null);
    setDurationSheetOpen(true);
  };

  const handleCloseDurationEditor = () => {
    Keyboard.dismiss();
    setDurationSheetOpen(false);
    setDurationError(null);
  };

  const handleSaveDuration = () => {
    if (!detail) {
      return;
    }
    const validation = validateManualDurationMinutes(durationMinutesInput);
    if (!validation.ok) {
      setDurationError(validation.error);
      return;
    }
    saveCompletedSessionDuration(detail.id, validation.durationSec);
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            durationSec: validation.durationSec,
            endedAtMs: prev.startedAtMs + validation.durationSec * 1000,
          }
        : prev,
    );
    Keyboard.dismiss();
    setDurationSheetOpen(false);
    setDurationError(null);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
    }
    showToast({
      title: 'Durata aggiornata',
      subtitle: formatDurationCompact(validation.durationSec),
      symbol: 'checkmark.circle.fill',
      tone: 'positive',
    });
  };

  const handleOpenShareSheet = () => {
    if (!detail) {
      return;
    }
    Keyboard.dismiss();
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setShareSheetOpen(true);
  };

  const handleOpenMenu = () => {
    if (!detail) {
      return;
    }
    showNativeActionMenu({
      title: detail.title,
      options: [
        {
          label: 'Condividi immagine',
          onPress: handleOpenShareSheet,
        },
        {
          label: 'Modifica durata',
          onPress: handleOpenDurationEditor,
        },
        {
          label: 'Ripeti allenamento',
          onPress: handleRepeatWorkout,
        },
        {
          label: 'Salva come seduta',
          onPress: handleSaveAsRoutine,
        },
        {
          label: 'Elimina allenamento',
          destructive: true,
          onPress: handleConfirmDelete,
        },
      ],
    });
  };

  const handleStartEditNotes = () => {
    setNotesDraft(detail?.notes ?? '');
    setIsEditingNotes(true);
  };

  const handleCancelEditNotes = () => {
    setNotesDraft(detail?.notes ?? '');
    setIsEditingNotes(false);
  };

  const handleSaveNotes = () => {
    if (!detail) {
      return;
    }
    const normalized = notesDraft.trim().length > 0 ? notesDraft.trim() : null;
    saveCompletedSessionNotes(detail.id, normalized);
    setDetail((prev) => (prev ? { ...prev, notes: normalized } : prev));
    setIsEditingNotes(false);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success,
      ).catch(() => {});
    }
    showToast({
      title: 'Note aggiornate',
      symbol: 'checkmark.circle.fill',
      tone: 'positive',
    });
  };

  const handleOpenExercise = (exerciseId: string) => {
    if (isLeavingRef.current || pushLockRef.current) {
      return;
    }
    pushLockRef.current = true;
    setTimeout(() => {
      pushLockRef.current = false;
    }, 500);
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id: exerciseId, fromSessionId: sessionId },
    });
  };

  if (hasLoaded && !detail) {
    return (
      <ScreenBackground glowPlacement="none">
        <View
          style={[
            styles.header,
            { paddingTop: insets.top + spacing.sm },
          ]}
        >
          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon="chevron.left"
            iconSize={18}
            iconWeight="bold"
            accessibilityLabel="Torna indietro"
            onPress={handleGoBack}
          />
          <View style={styles.headerTitleBlock}>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Sessione non trovata
            </Text>
          </View>
        </View>
      </ScreenBackground>
    );
  }

  const supersetLabels = detail
    ? buildSupersetLabelMap(detail.exercises)
    : new Map<string, string>();
  const hasAnomalousDuration = detail
    ? isAnomalousSessionDuration(detail.durationSec)
    : false;

  const sharePayload: ShareCardPayload | null = detail
    ? {
        kind: 'workout',
        data: {
          title: detail.title,
          dateMs: detail.startedAtMs,
          durationSec: detail.durationSec,
          totalVolumeKg: detail.totalVolumeKg,
          workingSetsCount: detail.workingSetsCount,
          prCount: detail.prCount,
          weightUnit: globalWeightUnit,
          gymName: detail.gymName ?? null,
          photoUri: detail.photoUri ?? null,
          exercises: detail.exercises
            .filter((ex) => !ex.isSkipped && ex.sets.length > 0)
            .map((ex) => {
              const workingSets = ex.sets.filter((s) => s.setType !== 'W');
              let bestWeightKg: number | null = null;
              let bestReps: number | null = null;
              for (const s of workingSets) {
                const w = s.weightKg ?? null;
                const r = s.reps ?? null;
                if (w !== null && Number.isFinite(w) && w > 0) {
                  if (
                    bestWeightKg === null ||
                    w > bestWeightKg ||
                    (w === bestWeightKg && (r ?? 0) > (bestReps ?? 0))
                  ) {
                    bestWeightKg = w;
                    bestReps = r;
                  }
                } else if (
                  bestWeightKg === null &&
                  r !== null &&
                  Number.isFinite(r) &&
                  r > 0 &&
                  (bestReps === null || r > bestReps)
                ) {
                  bestReps = r;
                }
              }
              return {
                exerciseName: ex.exercise.name,
                primaryMuscleLabel: getMuscleLabel(ex.exercise.primaryMuscle),
                workingSetsCount: workingSets.length,
                topWeightKg: bestWeightKg,
                topReps: bestReps,
              };
            }),
          prExerciseNames: detail.prDetails.map((d) => d.exerciseName),
        },
      }
    : null;

  return (
    <ScreenBackground ambientState="idle" glowPlacement="hero">
      <View
        style={[
          styles.header,
          { paddingTop: insets.top + spacing.sm },
        ]}
      >
        <LiquidGlassButton
          variant="circle"
          tone="neutral"
          icon="chevron.left"
          iconSize={18}
          iconWeight="bold"
          accessibilityLabel="Torna indietro"
          onPress={handleGoBack}
        />

        <View style={styles.headerTitleBlock}>
          {detail ? (
            <>
              <MonoText
                variant="micro"
                color={theme.text.secondary}
                numberOfLines={1}
              >
                {formatFullSessionDateTime(detail.startedAtMs).toUpperCase()}
              </MonoText>
              <Text
                numberOfLines={1}
                style={[
                  typography.h2,
                  styles.headerTitle,
                  { color: theme.text.primary },
                ]}
              >
                {detail.title}
              </Text>
            </>
          ) : null}
        </View>

        <View style={styles.headerActionsGroup}>
          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon="square.and.arrow.up"
            iconSize={17}
            accessibilityLabel="Condividi allenamento"
            disabled={!detail}
            onPress={handleOpenShareSheet}
          />

          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon="ellipsis"
            iconSize={18}
            accessibilityLabel="Azioni allenamento"
            disabled={!detail}
            onPress={handleOpenMenu}
          />
        </View>
      </View>

      {detail ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              {
                paddingBottom:
                  Math.max(insets.bottom, spacing.xl) + spacing.xxl,
              },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Anomalous Duration Warning Banner */}
            {hasAnomalousDuration ? (
              <View
                style={[
                  styles.anomalousBanner,
                  {
                    backgroundColor: theme.accent.warningSoft,
                    borderColor: theme.accent.warning,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <View style={styles.anomalousTextGroup}>
                  <AppSymbol
                    name="exclamationmark.triangle.fill"
                    size={16}
                    color={theme.accent.warning}
                    weight="semibold"
                  />
                  <View style={styles.flex}>
                    <Text
                      style={[
                        typography.caption,
                        styles.anomalousTitle,
                        { color: theme.accent.warning },
                      ]}
                    >
                      Durata anomala ({formatDurationCompact(detail.durationSec)})
                    </Text>
                    <Text
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Timer dimenticato aperto? Correggi la durata reale.
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={handleOpenDurationEditor}
                  accessibilityRole="button"
                  accessibilityLabel="Modifica durata sessione"
                  style={({ pressed }) => [
                    styles.anomalousActionPill,
                    {
                      backgroundColor: theme.accent.warning,
                      opacity: pressed ? 0.82 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.anomalousActionLabel,
                      { color: '#FFFFFF' },
                    ]}
                  >
                    Modifica durata
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {/* Compact Session Metadata Strip (Gym, Visibility & Photo) */}
            {detail.gymName ||
            detail.photoUri ||
            normalizeSessionVisibility(detail.visibility) !== 'private' ? (
              <SurfaceCard>
                <View style={styles.sessionMetaCardInner}>
                  <View style={styles.sessionMetaBadgesRow}>
                    {detail.gymName ? (
                      <View
                        style={[
                          styles.sessionMetaBadge,
                          { backgroundColor: theme.surface.cardSubtle },
                        ]}
                      >
                        <AppSymbol
                          name="mappin.and.ellipse"
                          size={12}
                          color={theme.brand.accentText}
                          weight="semibold"
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            typography.caption,
                            styles.sessionMetaBadgeText,
                            { color: theme.text.primary },
                          ]}
                        >
                          {detail.gymName}
                        </Text>
                      </View>
                    ) : null}

                    <View
                      style={[
                        styles.sessionMetaBadge,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <AppSymbol
                        name={getSessionVisibilityIcon(
                          normalizeSessionVisibility(detail.visibility),
                        )}
                        size={11}
                        color={theme.text.secondary}
                        weight="semibold"
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          styles.sessionMetaBadgeText,
                          { color: theme.text.secondary },
                        ]}
                      >
                        {getSessionVisibilityLabel(
                          normalizeSessionVisibility(detail.visibility),
                        )}
                      </Text>
                    </View>
                  </View>

                  {detail.photoUri ? (
                    <Pressable
                      onPress={handleOpenShareSheet}
                      accessibilityRole="button"
                      accessibilityLabel="Apri anteprima condivisione foto allenamento"
                      style={({ pressed }) => [
                        styles.sessionPhotoCard,
                        { opacity: pressed ? 0.88 : 1 },
                      ]}
                    >
                      <ProgressPhotoImage
                        uri={detail.photoUri}
                        resizeMode="cover"
                        style={styles.sessionPhotoImage}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </SurfaceCard>
            ) : null}

            {/* Compact KPI Grid */}
            <SurfaceCard>
              <View style={styles.kpiGrid}>
                <Pressable
                  onPress={handleOpenDurationEditor}
                  accessibilityRole="button"
                  accessibilityLabel={`Durata ${formatDurationCompact(detail.durationSec)}. Tocca per modificare`}
                  style={({ pressed }) => [
                    styles.kpiCell,
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={styles.kpiEditableLabelRow}>
                    <Text
                      style={[typography.micro, { color: theme.text.secondary }]}
                    >
                      DURATA
                    </Text>
                    <AppSymbol
                      name="pencil"
                      size={11}
                      color={
                        hasAnomalousDuration
                          ? theme.accent.warning
                          : theme.text.muted
                      }
                      weight="semibold"
                    />
                  </View>
                  <MonoText
                    variant="h2"
                    color={
                      hasAnomalousDuration
                        ? theme.accent.warning
                        : theme.accent.rest
                    }
                  >
                    {formatDurationCompact(detail.durationSec)}
                  </MonoText>
                </Pressable>

                <View
                  style={[
                    styles.kpiDivider,
                    { backgroundColor: theme.surface.border },
                  ]}
                />

                <View style={styles.kpiCell}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    VOLUME
                  </Text>
                  <MonoText
                    variant="h2"
                    color={theme.text.primary}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatVolumeCompact(detail.totalVolumeKg, globalWeightUnit)}
                  </MonoText>
                </View>
              </View>

              <View
                style={[
                  styles.kpiRowDivider,
                  { backgroundColor: theme.surface.border },
                ]}
              />

              <View style={styles.kpiGrid}>
                <View style={styles.kpiCell}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    SERIE ALLENANTI
                  </Text>
                  <MonoText variant="h2" color={theme.accent.positive}>
                    {formatCompactSetsNumber(detail.workingSetsCount)}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.kpiDivider,
                    { backgroundColor: theme.surface.border },
                  ]}
                />

                <View style={styles.kpiCell}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    RECORD PERSONALI
                  </Text>
                  <View style={styles.prKpiValueRow}>
                    {detail.prCount > 0 ? (
                      <AppSymbol
                        name="trophy.fill"
                        size={15}
                        color={theme.accent.pr}
                        weight="semibold"
                      />
                    ) : null}
                    <MonoText
                      variant="h2"
                      color={
                        detail.prCount > 0
                          ? theme.accent.pr
                          : theme.text.secondary
                      }
                    >
                      {detail.prCount}
                    </MonoText>
                  </View>
                </View>
              </View>

              {detail.routineName ? (
                <View
                  style={[
                    styles.routineOriginRow,
                    {
                      borderTopColor: theme.surface.border,
                      borderTopWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="list.bullet.rectangle.portrait"
                    size={13}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Seduta: {detail.routineName}
                  </Text>
                </View>
              ) : null}
            </SurfaceCard>

            {/* Session Notes (Inline Editable) */}
            <SurfaceCard>
              <View style={styles.notesHeaderRow}>
                <Text
                  style={[typography.micro, { color: theme.text.secondary }]}
                >
                  NOTE ALLENAMENTO
                </Text>
                {!isEditingNotes ? (
                  <Pressable
                    onPress={handleStartEditNotes}
                    accessibilityRole="button"
                    accessibilityLabel={
                      detail.notes ? 'Modifica note allenamento' : 'Aggiungi note allenamento'
                    }
                    style={({ pressed }) => [
                      styles.inlineEditBtn,
                      { opacity: pressed ? 0.7 : 1 },
                    ]}
                  >
                    <AppSymbol
                      name="pencil"
                      size={13}
                      color={theme.accent.positive}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.inlineEditLabel,
                        { color: theme.accent.positive },
                      ]}
                    >
                      {detail.notes ? 'Modifica' : 'Aggiungi'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {isEditingNotes ? (
                <View style={styles.notesEditor}>
                  <TextInput
                    value={notesDraft}
                    onChangeText={setNotesDraft}
                    multiline
                    placeholder="Sensazioni, energia, tecnica o modifiche per la prossima volta..."
                    placeholderTextColor={theme.text.muted}
                    textAlignVertical="top"
                    style={[
                      typography.body,
                      styles.notesInput,
                      {
                        color: theme.text.primary,
                        backgroundColor: theme.surface.cardSubtle,
                        borderColor: theme.surface.borderHighlight,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  />
                  <View style={styles.notesActionsRow}>
                    <Pressable
                      onPress={handleCancelEditNotes}
                      accessibilityRole="button"
                      accessibilityLabel="Annulla modifica note"
                      style={({ pressed }) => [
                        styles.noteActionPill,
                        {
                          backgroundColor: theme.button.secondaryBg,
                          borderColor: theme.button.secondaryBorder,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.noteActionText,
                          { color: theme.button.secondaryText },
                        ]}
                      >
                        Annulla
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={handleSaveNotes}
                      accessibilityRole="button"
                      accessibilityLabel="Salva note allenamento"
                      style={({ pressed }) => [
                        styles.noteActionPill,
                        {
                          backgroundColor: theme.button.primaryBg,
                          borderColor: theme.button.primaryBg,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          styles.noteActionText,
                          { color: theme.button.primaryText },
                        ]}
                      >
                        Salva note
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Text
                  style={[
                    typography.body,
                    styles.notesBodyText,
                    {
                      color: detail.notes
                        ? theme.text.primary
                        : theme.text.muted,
                    },
                  ]}
                >
                  {detail.notes ?? 'Nessuna nota registrata per questa sessione.'}
                </Text>
              )}
            </SurfaceCard>

            {/* Executed Exercises */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ESERCIZI ({detail.exercises.length})
              </Text>
              <MonoText variant="caption" color={theme.text.muted}>
                {detail.completedSetsCount} serie completate
              </MonoText>
            </View>

            <View style={styles.exercisesList}>
              {detail.exercises.map((ex) => {
                const supersetLabel = ex.supersetGroupId
                  ? (supersetLabels.get(ex.supersetGroupId) ?? null)
                  : null;
                const weightUnit = resolveExerciseWeightUnit(
                  ex.weightUnitOverride,
                  globalWeightUnit,
                );

                return (
                  <SurfaceCard
                    key={ex.id}
                    style={ex.isSkipped ? styles.skippedCard : undefined}
                  >
                    <Pressable
                      onPress={() => handleOpenExercise(ex.exerciseId)}
                      accessibilityRole="button"
                      accessibilityLabel={`Apri dettagli e progressi per ${ex.exercise.name}`}
                      style={({ pressed }) => [
                        styles.exerciseHeaderPress,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <View style={styles.exerciseHeaderInfo}>
                        <View style={styles.exerciseBadgesRow}>
                          {supersetLabel ? (
                            <View
                              style={[
                                styles.supersetBadge,
                                { backgroundColor: theme.accent.restSoft },
                              ]}
                            >
                              <MonoText
                                variant="micro"
                                color={theme.accent.rest}
                              >
                                {supersetLabel}
                              </MonoText>
                            </View>
                          ) : null}

                          {ex.isSkipped ? (
                            <View
                              style={[
                                styles.skippedBadge,
                                { backgroundColor: theme.surface.cardSubtle },
                              ]}
                            >
                              <Text
                                style={[
                                  typography.micro,
                                  { color: theme.text.muted },
                                ]}
                              >
                                SALTATO
                              </Text>
                            </View>
                          ) : null}

                          <Text
                            style={[
                              typography.micro,
                              { color: theme.text.muted },
                            ]}
                          >
                            {getMuscleLabel(ex.exercise.primaryMuscle).toUpperCase()}
                          </Text>
                        </View>

                        <Text
                          style={[
                            typography.h2,
                            styles.exerciseName,
                            {
                              color: ex.isSkipped
                                ? theme.text.secondary
                                : theme.text.primary,
                            },
                          ]}
                        >
                          {ex.exercise.name}
                        </Text>
                      </View>

                      <AppSymbol
                        name="chevron.right"
                        size={14}
                        color={theme.text.muted}
                        weight="semibold"
                      />
                    </Pressable>

                    {ex.notes ? (
                      <View
                        style={[
                          styles.exerciseNoteBox,
                          { backgroundColor: theme.surface.cardSubtle },
                        ]}
                      >
                        <Text
                          style={[
                            typography.caption,
                            { color: theme.text.secondary },
                          ]}
                        >
                          {ex.notes}
                        </Text>
                      </View>
                    ) : null}

                    {!ex.isSkipped && ex.sets.length > 0 ? (
                      <View
                        style={[
                          styles.setsList,
                          {
                            borderTopColor: theme.surface.border,
                            borderTopWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        {ex.sets.map((s, idx) => {
                          const badgeColors = theme.setBadges[s.setType];
                          const sideLabel = formatSideBadge(s.side);
                          const prLabel = getSetPrSummary(s);
                          const isDropChild =
                            s.setType === 'D' || s.parentSetId !== null;

                          return (
                            <View
                              key={s.id}
                              style={[
                                styles.setRow,
                                isDropChild && styles.setRowIndented,
                              ]}
                            >
                              <View style={styles.setLeftGroup}>
                                <View
                                  style={[
                                    styles.setTypeBadge,
                                    { backgroundColor: badgeColors.bg },
                                  ]}
                                >
                                  <MonoText
                                    variant="micro"
                                    color={badgeColors.text}
                                  >
                                    {s.setType === 'N'
                                      ? String(idx + 1)
                                      : s.setType}
                                  </MonoText>
                                </View>

                                {sideLabel ? (
                                  <View
                                    style={[
                                      styles.sideBadge,
                                      {
                                        backgroundColor:
                                          s.side === 'right'
                                            ? theme.sideBadges.bgRight
                                            : theme.sideBadges.bgLeft,
                                        borderColor: theme.sideBadges.border,
                                        borderWidth: StyleSheet.hairlineWidth,
                                      },
                                    ]}
                                  >
                                    <MonoText
                                      variant="micro"
                                      color={theme.sideBadges.text}
                                    >
                                      {sideLabel}
                                    </MonoText>
                                  </View>
                                ) : null}

                                <MonoText
                                  variant="body"
                                  color={theme.text.primary}
                                >
                                  {formatCompletedSetSummary({
                                    trackingMode: ex.exercise.trackingMode,
                                    weightKg: s.weightKg,
                                    reps: s.reps,
                                    durationSec: s.durationSec,
                                    distanceM: s.distanceM,
                                    weightUnit,
                                    distanceUnit: globalDistanceUnit,
                                  })}
                                </MonoText>
                              </View>

                              <View style={styles.setRightGroup}>
                                {s.rir !== null && Number.isFinite(s.rir) ? (
                                  <View
                                    style={[
                                      styles.rirBadge,
                                      {
                                        backgroundColor:
                                          theme.surface.cardSubtle,
                                      },
                                    ]}
                                  >
                                    <MonoText
                                      variant="micro"
                                      color={theme.text.secondary}
                                    >
                                      RIR {s.rir}
                                    </MonoText>
                                  </View>
                                ) : null}

                                {prLabel ? (
                                  <View
                                    style={[
                                      styles.prSetBadge,
                                      { backgroundColor: theme.accent.prSoft },
                                    ]}
                                  >
                                    <AppSymbol
                                      name="trophy.fill"
                                      size={10}
                                      color={theme.accent.pr}
                                      weight="semibold"
                                    />
                                    <MonoText
                                      variant="micro"
                                      color={theme.accent.pr}
                                    >
                                      {prLabel}
                                    </MonoText>
                                  </View>
                                ) : null}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : !ex.isSkipped ? (
                      <Text
                        style={[
                          typography.caption,
                          styles.noSetsLabel,
                          { color: theme.text.muted },
                        ]}
                      >
                        Nessuna serie completata
                      </Text>
                    ) : null}
                  </SurfaceCard>
                );
              })}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : null}

      {/* Bottom Sheet: Edit Session Duration via RootSheetPortal */}
      <RootSheetPortal
        visible={durationSheetOpen}
        variant="sheet"
        avoidKeyboard
        onRequestClose={handleCloseDurationEditor}
        backdropAccessibilityLabel="Chiudi modifica durata"
        zIndex={70}
      >
        {durationSheetOpen ? (
          <DurationEditorSheetContent
            value={durationMinutesInput}
            error={durationError}
            onChangeText={(text) => {
              const digitsOnly = text.replace(/[^0-9]/g, '').slice(0, 3);
              setDurationMinutesInput(digitsOnly);
              if (durationError) {
                setDurationError(null);
              }
            }}
            onSelectPreset={(minutes) => {
              if (Platform.OS !== 'web') {
                Haptics.selectionAsync().catch(() => {});
              }
              setDurationMinutesInput(String(minutes));
              if (durationError) {
                setDurationError(null);
              }
            }}
            onSave={handleSaveDuration}
            onClose={handleCloseDurationEditor}
          />
        ) : null}
      </RootSheetPortal>
      <ShareCardPreviewSheet
        visible={shareSheetOpen}
        payload={sharePayload}
        hapticsEnabled={hapticsEnabled}
        onClose={() => setShareSheetOpen(false)}
      />
    </ScreenBackground>
  );
}

interface DurationEditorSheetContentProps {
  readonly value: string;
  readonly error: string | null;
  readonly onChangeText: (text: string) => void;
  readonly onSelectPreset: (minutes: number) => void;
  readonly onSave: () => void;
  readonly onClose: () => void;
}

function DurationEditorSheetContent({
  value,
  error,
  onChangeText,
  onSelectPreset,
  onSave,
  onClose,
}: DurationEditorSheetContentProps) {
  const { theme, isHighContrast } = useAppTheme();

  return (
    <View style={styles.sheetInner}>
      <RootSheetDragHeader
        onDismiss={onClose}
        style={[
          styles.sheetDragHeader,
          { backgroundColor: theme.overlay.sheetSurface },
        ]}
      >
        <View style={styles.sheetGrabberWrap}>
          <View
            style={[
              styles.sheetGrabber,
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
            styles.sheetToolbar,
            {
              borderBottomWidth: theme.surface.borderWidth,
              borderBottomColor: theme.surface.border,
            },
          ]}
        >
          <Text style={[typography.h2, { color: theme.text.primary }]}>
            Modifica durata
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Chiudi"
            style={({ pressed }) => [
              styles.sheetCloseButton,
              { opacity: pressed ? 0.68 : 1 },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={15}
              color={theme.text.secondary}
              weight="bold"
            />
          </Pressable>
        </View>
      </RootSheetDragHeader>

          <View style={styles.sheetBody}>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Imposta la durata effettiva della seduta ({MIN_EDITABLE_SESSION_DURATION_MIN}–{MAX_EDITABLE_SESSION_DURATION_MIN} min).
              Media seduta e storico verranno ricalcolati subito.
            </Text>

            <View
              style={[
                styles.durationInputRow,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: error
                    ? theme.accent.danger
                    : theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <TextInput
                value={value}
                onChangeText={onChangeText}
                placeholder="Es. 60"
                placeholderTextColor={theme.text.muted}
                keyboardType="number-pad"
                autoFocus
                onSubmitEditing={onSave}
                style={[
                  styles.durationTextInput,
                  {
                    color: theme.text.primary,
                    fontVariant: ['tabular-nums'],
                  },
                ]}
                accessibilityLabel="Durata sessione in minuti"
              />
              <MonoText variant="body" color={theme.text.secondary}>
                min
              </MonoText>
            </View>

            <View style={styles.presetRow}>
              {DURATION_QUICK_PRESETS_MIN.map((presetMin) => {
                const selected = value === String(presetMin);
                return (
                  <Pressable
                    key={`preset-${presetMin}`}
                    onPress={() => onSelectPreset(presetMin)}
                    accessibilityRole="button"
                    accessibilityLabel={`Imposta ${presetMin} minuti`}
                    style={({ pressed }) => [
                      styles.presetPill,
                      {
                        backgroundColor: selected
                          ? theme.brand.primary
                          : theme.surface.cardSubtle,
                        borderColor: selected
                          ? theme.brand.primary
                          : theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed && !selected ? 0.72 : 1,
                      },
                    ]}
                  >
                    <MonoText
                      variant="caption"
                      color={
                        selected ? theme.brand.onPrimary : theme.text.secondary
                      }
                    >
                      {presetMin}m
                    </MonoText>
                  </Pressable>
                );
              })}
            </View>

            {error ? (
              <Text
                style={[typography.caption, { color: theme.accent.danger }]}
              >
                {error}
              </Text>
            ) : null}

            <View style={styles.sheetActionsRow}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Annulla modifica durata"
                style={({ pressed }) => [
                  styles.sheetSecondaryButton,
                  {
                    backgroundColor: theme.button.secondaryBg,
                    borderColor: theme.button.secondaryBorder,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    { color: theme.button.secondaryText },
                  ]}
                >
                  Annulla
                </Text>
              </Pressable>

              <Pressable
                onPress={onSave}
                accessibilityRole="button"
                accessibilityLabel="Salva durata sessione"
                style={({ pressed }) => [
                  styles.sheetPrimaryButton,
                  {
                    backgroundColor: theme.button.primaryBg,
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.body,
                    styles.sheetPrimaryLabel,
                    { color: theme.button.primaryText },
                  ]}
                >
                  Salva durata
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    paddingBottom: spacing.md,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  headerActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerTitle: {
    fontSize: 21,
    lineHeight: 26,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  kpiGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  kpiCell: {
    flex: 1,
    gap: 4,
    paddingVertical: 4,
  },
  kpiDivider: {
    width: 1,
    height: 36,
    marginHorizontal: spacing.md,
  },
  kpiRowDivider: {
    height: 1,
    marginVertical: spacing.md,
  },
  prKpiValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routineOriginRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  notesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  inlineEditBtn: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  inlineEditLabel: {
    fontWeight: '600',
  },
  notesBodyText: {
    marginTop: spacing.xs,
    lineHeight: 21,
  },
  notesEditor: {
    marginTop: spacing.sm,
    gap: spacing.md,
  },
  notesInput: {
    minHeight: 88,
    borderRadius: radii.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  notesActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
  noteActionPill: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    borderWidth: 0.75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteActionText: {
    fontWeight: '700',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  exercisesList: {
    gap: spacing.md,
  },
  skippedCard: {
    opacity: 0.68,
  },
  exerciseHeaderPress: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exerciseHeaderInfo: {
    flex: 1,
    gap: 4,
  },
  exerciseBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  supersetBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
  },
  skippedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.badge,
  },
  exerciseName: {
    fontSize: 18,
    lineHeight: 23,
  },
  exerciseNoteBox: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.input,
  },
  setsList: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 30,
  },
  setRowIndented: {
    paddingLeft: spacing.lg,
  },
  setLeftGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  setTypeBadge: {
    minWidth: 26,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: radii.badge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.badge,
  },
  setRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  rirBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.badge,
  },
  prSetBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  noSetsLabel: {
    marginTop: spacing.sm,
  },
  anomalousBanner: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  anomalousTextGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  anomalousTitle: {
    fontWeight: '700',
  },
  anomalousActionPill: {
    alignSelf: 'flex-start',
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  anomalousActionLabel: {
    fontWeight: '700',
  },
  kpiEditableLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sheetInner: {
    width: '100%',
  },
  sheetDragHeader: {
    minHeight: 76,
    width: '100%',
  },
  sheetGrabberWrap: {
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xs,
  },
  sheetGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  sheetToolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sheetCloseButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  durationInputRow: {
    minHeight: 54,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  durationTextInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    paddingVertical: spacing.sm,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  presetPill: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  sheetSecondaryButton: {
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetPrimaryButton: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetPrimaryLabel: {
    fontWeight: '700',
  },
  sessionMetaCardInner: {
    gap: spacing.sm,
  },
  sessionMetaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  sessionMetaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    maxWidth: '100%',
  },
  sessionMetaBadgeText: {
    fontWeight: '600',
    flexShrink: 1,
  },
  sessionPhotoCard: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  sessionPhotoImage: {
    width: '100%',
    height: '100%',
  },
});
