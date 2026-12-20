import { GlassContainer, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseThumbnail } from '@/components/catalog/ExerciseThumbnail';
import { ExerciseProgressChart } from '@/components/history/ExerciseProgressChart';
import {
  formatCompletedSetSummary,
  formatDistance,
  formatFullSessionDateTime,
  formatSideBadge,
  formatTimedSec,
} from '@/components/history/historyHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getExerciseHistoryAndProgress,
  type ExerciseHistoryAndProgress,
} from '@/db/repositories/historyRepository';
import { formatWeight, resolveExerciseWeightUnit } from '@/domain/units';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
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
  getEquipmentMeta,
  getMuscleLabel,
  getTrackingModeMeta,
  getTrainingTypeMeta,
} from '@/types/domain';

type DetailTab = 'details' | 'progress';

function formatRestSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ExerciseDetailModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<{
    id?: string;
    fromSessionId?: string;
    tab?: string;
  }>();

  const exerciseId = typeof params.id === 'string' ? params.id : '';
  const fromSessionId =
    typeof params.fromSessionId === 'string' ? params.fromSessionId : '';

  const [activeTab, setActiveTab] = useState<DetailTab>(
    params.tab === 'progress' ? 'progress' : 'details',
  );
  const [progressData, setProgressData] =
    useState<ExerciseHistoryAndProgress | null>(null);

  const exercise = useExerciseStore((state) =>
    exerciseId
      ? (state.exercises.find((item) => item.id === exerciseId) ?? null)
      : null,
  );
  const deleteCustom = useExerciseStore((state) => state.deleteCustom);
  const toggleFavorite = useExerciseStore((state) => state.toggleFavorite);
  const globalWeightUnit = useActiveSessionStore(
    (state) => state.globalWeightUnit,
  );
  const globalDistanceUnit = useActiveSessionStore(
    (state) => state.globalDistanceUnit,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  useFocusEffect(
    useCallback(() => {
      if (!exerciseId) {
        setProgressData(null);
        return;
      }
      setProgressData(getExerciseHistoryAndProgress(exerciseId, 20));
    }, [exerciseId]),
  );

  const usesNativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

  const handleClose = () => {
    router.back();
  };

  const handleSelectTab = (nextTab: DetailTab) => {
    if (nextTab === activeTab) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setActiveTab(nextTab);
  };

  const handleOpenPastSession = (targetSessionId: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (fromSessionId && fromSessionId === targetSessionId) {
      router.back();
      return;
    }
    router.back();
    setTimeout(() => {
      router.push({
        pathname: '/session-detail',
        params: { id: targetSessionId },
      });
    }, 120);
  };

  if (!exercise) {
    return (
      <ScreenBackground glowPlacement="none">
        <View
          style={[
            styles.notFoundWrap,
            {
              paddingTop: spacing.xl,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={styles.topBar}>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Esercizio non trovato
            </Text>
            <LiquidGlassButton
              variant="circle"
              tone="neutral"
              icon="xmark"
              iconSize={16}
              iconWeight="bold"
              accessibilityLabel="Chiudi dettaglio"
              onPress={handleClose}
            />
          </View>
        </View>
      </ScreenBackground>
    );
  }

  const trainingTypeMeta = getTrainingTypeMeta(exercise.trainingType);
  const equipmentMeta = getEquipmentMeta(exercise.equipment);
  const trackingMeta = getTrackingModeMeta(exercise.trackingMode);

  const handleToggleFavorite = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    toggleFavorite(exercise.id);
  };

  const confirmDelete = () => {
    Alert.alert(
      'Elimina esercizio',
      `Vuoi eliminare definitivamente "${exercise.name}"?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina',
          style: 'destructive',
          onPress: () => {
            try {
              const removed = deleteCustom(exercise.id);
              if (removed) {
                if (Platform.OS !== 'web') {
                  Haptics.notificationAsync(
                    Haptics.NotificationFeedbackType.Success,
                  ).catch(() => {});
                }
                showToast({
                  title: 'Esercizio eliminato',
                  subtitle: exercise.name,
                  symbol: 'checkmark.circle.fill',
                  tone: 'neutral',
                });
                router.back();
              }
            } catch {
              Alert.alert(
                'Impossibile eliminare',
                'Questo esercizio è collegato a una seduta o a una sessione registrata e non può essere eliminato.',
                [{ text: 'OK', style: 'default' }],
              );
            }
          },
        },
      ],
    );
  };

  const handleEdit = () => {
    router.push({
      pathname: '/exercise-form-modal',
      params: { id: exercise.id },
    });
  };

  const handleOpenMenu = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: exercise.name,
          options: ['Modifica esercizio', 'Elimina esercizio', 'Annulla'],
          destructiveButtonIndex: 1,
          cancelButtonIndex: 2,
          userInterfaceStyle: theme.isDark ? 'dark' : 'light',
        },
        (buttonIndex) => {
          if (buttonIndex === 0) {
            handleEdit();
          } else if (buttonIndex === 1) {
            confirmDelete();
          }
        },
      );
      return;
    }

    Alert.alert(exercise.name, 'Azioni esercizio personalizzato', [
      { text: 'Modifica esercizio', onPress: handleEdit },
      {
        text: 'Elimina esercizio',
        style: 'destructive',
        onPress: confirmDelete,
      },
      { text: 'Annulla', style: 'cancel' },
    ]);
  };

  const headerButtons = (
    <View style={styles.headerActions}>
      <Pressable
        onPress={handleToggleFavorite}
        accessibilityRole="button"
        accessibilityState={{ selected: exercise.isFavorite }}
        accessibilityLabel={
          exercise.isFavorite
            ? 'Rimuovi dai preferiti'
            : 'Aggiungi ai preferiti'
        }
        style={({ pressed }) => [
          styles.favoriteHeaderButton,
          {
            backgroundColor: exercise.isFavorite
              ? theme.accent.prSoft
              : theme.surface.card,
            borderColor: exercise.isFavorite
              ? theme.accent.pr
              : theme.surface.border,
            borderWidth: exercise.isFavorite ? 1 : theme.surface.borderWidth,
            opacity: pressed ? 0.76 : 1,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          },
        ]}
      >
        <AppSymbol
          name={exercise.isFavorite ? 'star.fill' : 'star'}
          size={17}
          color={exercise.isFavorite ? theme.accent.pr : theme.text.secondary}
          weight="semibold"
        />
      </Pressable>

      {exercise.isCustom ? (
        <LiquidGlassButton
          variant="circle"
          tone="neutral"
          icon="ellipsis"
          iconSize={18}
          accessibilityLabel="Azioni esercizio personalizzato"
          onPress={handleOpenMenu}
        />
      ) : null}

      <LiquidGlassButton
        variant="circle"
        tone="neutral"
        icon="xmark"
        iconSize={16}
        iconWeight="bold"
        accessibilityLabel="Chiudi dettaglio esercizio"
        onPress={handleClose}
      />
    </View>
  );

  return (
    <ScreenBackground glowPlacement="modalBottom">
      <View style={styles.container}>
        <View style={styles.topBar}>
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.accent.rest }]}>
              {trainingTypeMeta.label.toUpperCase()}
              {exercise.isCustom ? ' • PERSONALIZZATO' : ''}
            </Text>
            <View style={styles.titleRow}>
              <ExerciseThumbnail exercise={exercise} size={42} />
              <Text
                numberOfLines={2}
                style={[
                  typography.h1,
                  styles.modalTitle,
                  { color: theme.text.primary },
                ]}
              >
                {exercise.name}
              </Text>
            </View>
          </View>

          {usesNativeGlass ? (
            <GlassContainer spacing={8}>{headerButtons}</GlassContainer>
          ) : (
            headerButtons
          )}
        </View>

        {/* Segmented Control: Dettagli | Progressi */}
        <View
          style={[
            styles.segmentedTrack,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <Pressable
            onPress={() => handleSelectTab('details')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'details' }}
            accessibilityLabel="Dettagli esercizio"
            style={[
              styles.segmentedOption,
              activeTab === 'details' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentedLabel,
                {
                  color:
                    activeTab === 'details'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Dettagli
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleSelectTab('progress')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'progress' }}
            accessibilityLabel="Storico e progressi esercizio"
            style={[
              styles.segmentedOption,
              activeTab === 'progress' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentedLabel,
                {
                  color:
                    activeTab === 'progress'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Progressi
              {progressData && progressData.totalSessionsCount > 0
                ? ` (${progressData.totalSessionsCount})`
                : ''}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 12) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {activeTab === 'details' ? (
            <>
              {/* Tracking & Rest KPIs */}
          <SurfaceCard padded={false}>
            <View style={styles.heroMetaBlock}>
              <View style={styles.heroBadgesRow}>
                <View
                  style={[
                    styles.metaPill,
                    { backgroundColor: theme.accent.restSoft },
                  ]}
                >
                  <Text style={[typography.micro, { color: theme.accent.rest }]}>
                    {trackingMeta.label}
                  </Text>
                </View>

                {exercise.trackingMode === 'dumbbell' ? (
                  <View
                    style={[
                      styles.metaPill,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <MonoText variant="micro" color={theme.text.primary}>
                      {exercise.dumbbellWeightMode === 'total_pair'
                        ? 'Coppia totale'
                        : 'Per mano (×2)'}
                    </MonoText>
                  </View>
                ) : null}

                {exercise.isUnilateral ? (
                  <View
                    style={[
                      styles.metaPill,
                      { backgroundColor: theme.accent.positiveSoft },
                    ]}
                  >
                    <Text
                      style={[
                        typography.micro,
                        { color: theme.accent.positive },
                      ]}
                    >
                      Unilaterale (Per lato)
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.restRow}>
                <View style={styles.restMetric}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    RECUPERO SERIE
                  </Text>
                  <MonoText variant="h2" color={theme.text.primary}>
                    {formatRestSec(exercise.defaultRestSec)}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.restDivider,
                    { backgroundColor: theme.surface.border },
                  ]}
                />

                <View style={styles.restMetric}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    RISCALDAMENTO
                  </Text>
                  <MonoText variant="h2" color={theme.text.secondary}>
                    {formatRestSec(exercise.defaultWarmupRestSec)}
                  </MonoText>
                </View>

                <View
                  style={[
                    styles.restDivider,
                    { backgroundColor: theme.surface.border },
                  ]}
                />

                <View style={styles.restMetric}>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    ATTREZZO
                  </Text>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                    style={[typography.body, { color: theme.text.primary }]}
                  >
                    {equipmentMeta.label}
                  </Text>
                </View>
              </View>
            </View>
          </SurfaceCard>

          {/* Muscles */}
          <SurfaceCard>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              MUSCOLI COINVOLTI
            </Text>

            <View style={styles.muscleGroupBlock}>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Primario
              </Text>
              <View style={styles.pillsWrap}>
                <View
                  style={[
                    styles.musclePill,
                    {
                      backgroundColor: theme.accent.positiveSoft,
                      borderColor: theme.accent.positive,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      styles.pillBold,
                      { color: theme.accent.positive },
                    ]}
                  >
                    {getMuscleLabel(exercise.primaryMuscle)}
                  </Text>
                </View>
              </View>
            </View>

            {exercise.secondaryMuscles.length > 0 ? (
              <View style={styles.muscleGroupBlock}>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Secondari
                </Text>
                <View style={styles.pillsWrap}>
                  {exercise.secondaryMuscles.map((muscleKey) => (
                    <View
                      key={muscleKey}
                      style={[
                        styles.musclePill,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          typography.caption,
                          { color: theme.text.primary },
                        ]}
                      >
                        {getMuscleLabel(muscleKey)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </SurfaceCard>

          {/* Execution steps */}
          {exercise.instructions.length > 0 ? (
            <SurfaceCard>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                ESECUZIONE
              </Text>
              <View style={styles.stepsList}>
                {exercise.instructions.map((step, index) => (
                  <View key={`${index}-${step.slice(0, 12)}`} style={styles.stepRow}>
                    <View
                      style={[
                        styles.stepNumber,
                        { backgroundColor: theme.surface.cardSubtle },
                      ]}
                    >
                      <MonoText variant="caption" color={theme.text.primary}>
                        {index + 1}
                      </MonoText>
                    </View>
                    <Text
                      style={[
                        typography.body,
                        styles.stepText,
                        { color: theme.text.primary },
                      ]}
                    >
                      {step}
                    </Text>
                  </View>
                ))}
              </View>
            </SurfaceCard>
          ) : null}

          {/* Technical tips */}
          {exercise.tips.length > 0 ? (
            <SurfaceCard>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                CONSIGLI TECNICI
              </Text>
              <View style={styles.tipsList}>
                {exercise.tips.map((tip, index) => (
                  <View key={`${index}-${tip.slice(0, 12)}`} style={styles.tipRow}>
                    <View
                      style={[
                        styles.tipIconWrap,
                        { backgroundColor: theme.accent.prSoft },
                      ]}
                    >
                      <AppSymbol
                        name="lightbulb.fill"
                        size={14}
                        color={theme.accent.pr}
                        weight="semibold"
                      />
                    </View>
                    <Text
                      style={[
                        typography.body,
                        styles.stepText,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {tip}
                    </Text>
                  </View>
                  ))}
                </View>
              </SurfaceCard>
            ) : null}
            </>
          ) : (
            <>
              {/* Personal Records Card */}
              <SurfaceCard>
                <View style={styles.prHeaderRow}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    RECORD PERSONALI (PR)
                  </Text>
                  <AppSymbol
                    name="trophy.fill"
                    size={14}
                    color={
                      progressData?.personalRecords.hasHistory
                        ? theme.accent.pr
                        : theme.text.muted
                    }
                    weight="semibold"
                  />
                </View>

                {exercise.trackingMode === 'cardio' ? (
                  <View style={styles.prKpiRow}>
                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        DURATA MAX
                      </Text>
                      <MonoText variant="h2" color={theme.accent.pr}>
                        {progressData?.personalRecords.maxDurationSec !== null &&
                        progressData?.personalRecords.maxDurationSec !== undefined
                          ? formatTimedSec(
                              progressData.personalRecords.maxDurationSec,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        DISTANZA MAX
                      </Text>
                      <MonoText variant="h2" color={theme.text.primary}>
                        {progressData?.personalRecords.maxDistanceM !== null &&
                        progressData?.personalRecords.maxDistanceM !== undefined
                          ? formatDistance(
                              progressData.personalRecords.maxDistanceM,
                              globalDistanceUnit,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        SESSIONI
                      </Text>
                      <MonoText variant="h2" color={theme.accent.positive}>
                        {progressData?.totalSessionsCount ?? 0}
                      </MonoText>
                    </View>
                  </View>
                ) : exercise.trackingMode === 'timed' ? (
                  <View style={styles.prKpiRow}>
                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        DURATA MAX
                      </Text>
                      <MonoText variant="h2" color={theme.accent.pr}>
                        {progressData?.personalRecords.maxDurationSec !== null &&
                        progressData?.personalRecords.maxDurationSec !== undefined
                          ? formatTimedSec(
                              progressData.personalRecords.maxDurationSec,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        CARICO MAX
                      </Text>
                      <MonoText variant="h2" color={theme.text.primary}>
                        {progressData?.personalRecords.maxEffectiveLoadKg !==
                          null &&
                        progressData?.personalRecords.maxEffectiveLoadKg !==
                          undefined
                          ? formatWeight(
                              progressData.personalRecords.maxEffectiveLoadKg,
                              globalWeightUnit,
                              1,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        SESSIONI
                      </Text>
                      <MonoText variant="h2" color={theme.accent.positive}>
                        {progressData?.totalSessionsCount ?? 0}
                      </MonoText>
                    </View>
                  </View>
                ) : (
                  <View style={styles.prKpiRow}>
                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        CARICO MAX
                      </Text>
                      <MonoText
                        variant="h2"
                        color={theme.accent.pr}
                        numberOfLines={1}
                      >
                        {progressData?.personalRecords.maxEffectiveLoadKg !==
                          null &&
                        progressData?.personalRecords.maxEffectiveLoadKg !==
                          undefined
                          ? formatWeight(
                              progressData.personalRecords.maxEffectiveLoadKg,
                              globalWeightUnit,
                              1,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        1RM STIMATO
                      </Text>
                      <MonoText
                        variant="h2"
                        color={theme.text.primary}
                        numberOfLines={1}
                      >
                        {progressData?.personalRecords.maxE1rmKg !== null &&
                        progressData?.personalRecords.maxE1rmKg !== undefined
                          ? formatWeight(
                              progressData.personalRecords.maxE1rmKg,
                              globalWeightUnit,
                              1,
                            )
                          : '—'}
                      </MonoText>
                    </View>

                    <View
                      style={[
                        styles.prKpiDivider,
                        { backgroundColor: theme.surface.border },
                      ]}
                    />

                    <View style={styles.prKpiCell}>
                      <Text
                        style={[typography.micro, { color: theme.text.muted }]}
                      >
                        VOL. SERIE
                      </Text>
                      <MonoText
                        variant="h2"
                        color={theme.accent.positive}
                        numberOfLines={1}
                      >
                        {progressData?.personalRecords.maxSetVolumeKg !== null &&
                        progressData?.personalRecords.maxSetVolumeKg !==
                          undefined
                          ? formatWeight(
                              progressData.personalRecords.maxSetVolumeKg,
                              globalWeightUnit,
                              0,
                            )
                          : '—'}
                      </MonoText>
                    </View>
                  </View>
                )}
              </SurfaceCard>

              {/* Trend Chart */}
              <ExerciseProgressChart
                trackingMode={exercise.trackingMode}
                trendPoints={progressData?.trendPoints ?? []}
                weightUnit={globalWeightUnit}
                distanceUnit={globalDistanceUnit}
              />

              {/* Execution History */}
              <SurfaceCard>
                <View style={styles.prHeaderRow}>
                  <Text
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    STORICO ESECUZIONI
                  </Text>
                  <MonoText variant="caption" color={theme.text.muted}>
                    {progressData?.history.length ?? 0}{' '}
                    {(progressData?.history.length ?? 0) === 1
                      ? 'sessione'
                      : 'sessioni'}
                  </MonoText>
                </View>

                {progressData && progressData.history.length > 0 ? (
                  <View style={styles.historyList}>
                    {progressData.history.map((entry, idx) => {
                      const entryWeightUnit = resolveExerciseWeightUnit(
                        entry.weightUnitOverride,
                        globalWeightUnit,
                      );

                      return (
                        <Pressable
                          key={entry.sessionId}
                          onPress={() => handleOpenPastSession(entry.sessionId)}
                          accessibilityRole="button"
                          accessibilityLabel={`Apri sessione ${entry.sessionTitle}`}
                          style={({ pressed }) => [
                            styles.historyEntryRow,
                            idx > 0 && {
                              borderTopColor: theme.surface.border,
                              borderTopWidth: theme.surface.borderWidth,
                              paddingTop: spacing.md,
                            },
                            { opacity: pressed ? 0.72 : 1 },
                          ]}
                        >
                          <View style={styles.historyEntryTop}>
                            <View style={styles.historyEntryHeaderInfo}>
                              <Text
                                numberOfLines={1}
                                style={[
                                  typography.body,
                                  styles.historyEntryTitle,
                                  { color: theme.text.primary },
                                ]}
                              >
                                {entry.sessionTitle}
                              </Text>
                              <MonoText
                                variant="caption"
                                color={theme.text.muted}
                              >
                                {formatFullSessionDateTime(entry.startedAtMs)}
                              </MonoText>
                            </View>
                            <AppSymbol
                              name="chevron.right"
                              size={13}
                              color={theme.text.muted}
                              weight="semibold"
                            />
                          </View>

                          <View style={styles.historySetChipsWrap}>
                            {entry.sets.map((s) => {
                              const badgeColors = theme.setBadges[s.setType];
                              const sideBadge = formatSideBadge(s.side);
                              const hasPr =
                                s.isPrWeight || s.isPrE1rm || s.isPrSetVolume;

                              return (
                                <View
                                  key={s.id}
                                  style={[
                                    styles.historySetChip,
                                    {
                                      backgroundColor:
                                        theme.surface.cardSubtle,
                                      borderColor: hasPr
                                        ? theme.accent.pr
                                        : theme.surface.border,
                                      borderWidth: theme.surface.borderWidth,
                                    },
                                  ]}
                                >
                                  {s.setType !== 'N' ? (
                                    <Text
                                      style={[
                                        typography.micro,
                                        { color: badgeColors.text },
                                      ]}
                                    >
                                      {s.setType}
                                    </Text>
                                  ) : null}
                                  {sideBadge ? (
                                    <MonoText
                                      variant="micro"
                                      color={theme.text.muted}
                                    >
                                      {sideBadge}
                                    </MonoText>
                                  ) : null}
                                  <MonoText
                                    variant="caption"
                                    color={theme.text.primary}
                                  >
                                    {formatCompletedSetSummary({
                                      trackingMode: exercise.trackingMode,
                                      weightKg: s.weightKg,
                                      reps: s.reps,
                                      durationSec: s.durationSec,
                                      distanceM: s.distanceM,
                                      weightUnit: entryWeightUnit,
                                      distanceUnit: globalDistanceUnit,
                                    })}
                                  </MonoText>
                                  {s.rir !== null && Number.isFinite(s.rir) ? (
                                    <MonoText
                                      variant="micro"
                                      color={theme.text.muted}
                                    >
                                      @{s.rir}
                                    </MonoText>
                                  ) : null}
                                  {hasPr ? (
                                    <AppSymbol
                                      name="trophy.fill"
                                      size={10}
                                      color={theme.accent.pr}
                                      weight="semibold"
                                    />
                                  ) : null}
                                </View>
                              );
                            })}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.emptyProgressBox}>
                    <AppSymbol
                      name="clock.arrow.circlepath"
                      size={20}
                      color={theme.text.muted}
                      weight="semibold"
                    />
                    <Text
                      style={[
                        typography.caption,
                        styles.emptyProgressText,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Nessuna sessione completata con questo esercizio. Completa
                      un allenamento per registrare PR e progressione.
                    </Text>
                  </View>
                )}
              </SurfaceCard>
            </>
          )}
        </ScrollView>
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: spacing.xl,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  notFoundWrap: {
    flex: 1,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  titleBlock: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  modalTitle: {
    flex: 1,
    fontSize: 24,
    lineHeight: 30,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  favoriteHeaderButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: spacing.lg,
  },
  heroMetaBlock: {
    padding: layoutMetrics.cardPadding,
    gap: spacing.lg,
  },
  heroBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metaPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  restRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  restMetric: {
    flex: 1,
    gap: 4,
  },
  restDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginVertical: 2,
    marginHorizontal: spacing.sm,
  },
  muscleGroupBlock: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  pillsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  musclePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  pillBold: {
    fontWeight: '600',
  },
  stepsList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepText: {
    flex: 1,
  },
  tipsList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  tipIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    ...continuousCurve,
    padding: 4,
    gap: 4,
    marginBottom: spacing.lg,
  },
  segmentedOption: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  segmentedLabel: {
    fontWeight: '700',
  },
  prHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  prKpiRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  prKpiCell: {
    flex: 1,
    gap: 3,
  },
  prKpiDivider: {
    width: 1,
    height: 34,
    marginHorizontal: spacing.sm,
  },
  historyList: {
    marginTop: spacing.md,
    gap: spacing.md,
  },
  historyEntryRow: {
    minHeight: touchTargets.sessionControl,
    gap: spacing.sm,
  },
  historyEntryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  historyEntryHeaderInfo: {
    flex: 1,
    gap: 2,
  },
  historyEntryTitle: {
    fontWeight: '600',
  },
  historySetChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  historySetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.badge + 2,
  },
  emptyProgressBox: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyProgressText: {
    flex: 1,
    lineHeight: 19,
  },
});
