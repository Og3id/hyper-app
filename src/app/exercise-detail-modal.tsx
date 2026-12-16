import { GlassContainer, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActionSheetIOS,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useExerciseStore } from '@/store/exerciseStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import { layoutMetrics, radii, spacing, typography } from '@/theme/tokens';
import {
  getDisciplineMeta,
  getEquipmentMeta,
  getMuscleLabel,
  getTrackingModeMeta,
} from '@/types/domain';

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
  const params = useLocalSearchParams<{ id?: string }>();

  const exerciseId = typeof params.id === 'string' ? params.id : '';

  // Subscribe to store updates so editing immediately reflects here
  useExerciseStore((state) => state.exercises);
  const getById = useExerciseStore((state) => state.getById);
  const deleteCustom = useExerciseStore((state) => state.deleteCustom);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const exercise = exerciseId ? getById(exerciseId) : null;
  const usesNativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

  const handleClose = () => {
    router.back();
  };

  if (!exercise) {
    return (
      <ScreenBackground glowPlacement="none">
        <View
          style={[
            styles.notFoundWrap,
            {
              paddingTop: spacing.xl,
              paddingBottom: Math.max(insets.bottom, spacing.xl),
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

  const disciplineMeta = getDisciplineMeta(exercise.discipline);
  const equipmentMeta = getEquipmentMeta(exercise.equipment);
  const trackingMeta = getTrackingModeMeta(exercise.trackingMode);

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
                'Questo esercizio è collegato a una scheda o a una sessione registrata e non può essere eliminato.',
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
              {disciplineMeta.label.toUpperCase()}
              {exercise.isCustom ? ' • PERSONALIZZATO' : ''}
            </Text>
            <Text
              numberOfLines={2}
              style={[typography.h1, styles.modalTitle, { color: theme.text.primary }]}
            >
              {exercise.name}
            </Text>
          </View>

          {usesNativeGlass ? (
            <GlassContainer spacing={8}>{headerButtons}</GlassContainer>
          ) : (
            headerButtons
          )}
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Visual Media Placeholder + Tracking/Rest KPIs */}
          <SurfaceCard padded={false}>
            <View
              style={[
                styles.mediaPlaceholder,
                {
                  backgroundColor: theme.isDark ? '#0B0B0D' : '#E8EBEF',
                  borderBottomColor: theme.surface.border,
                  borderBottomWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <View
                style={[
                  styles.mediaIconCircle,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.borderHighlight,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <AppSymbol
                  name={equipmentMeta.sfSymbol}
                  size={34}
                  color={theme.text.primary}
                  weight="medium"
                />
              </View>
              <View style={styles.mediaCaptionRow}>
                <AppSymbol
                  name="play.rectangle.fill"
                  size={14}
                  color={theme.text.muted}
                  weight="semibold"
                />
                <Text style={[typography.caption, { color: theme.text.muted }]}>
                  Clip esecuzione disponibile in Milestone 6
                </Text>
              </View>
            </View>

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
                    style={[typography.micro, { color: theme.text.secondary }]}
                  >
                    ATTREZZO
                  </Text>
                  <Text
                    numberOfLines={1}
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
  modalTitle: {
    fontSize: 24,
    lineHeight: 30,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  scrollBody: {
    gap: spacing.lg,
  },
  mediaPlaceholder: {
    height: 152,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  mediaIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  restMetric: {
    flex: 1,
    gap: 3,
  },
  restDivider: {
    width: 1,
    height: 32,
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
});
