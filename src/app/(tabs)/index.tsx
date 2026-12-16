import { GlassContainer, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useRouter } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { LiquidGlassTimerDock } from '@/components/ui/LiquidGlassTimerDock';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  layoutMetrics,
  radii,
  spacing,
  typography,
  type SetType,
} from '@/theme/tokens';

interface PreviewExerciseCard {
  readonly id: string;
  readonly name: string;
  readonly muscle: string;
  readonly restLabel: string;
  readonly sets: readonly {
    readonly type: SetType;
    readonly load: string;
    readonly reps: string;
    readonly rir: string;
    readonly done: boolean;
  }[];
}

const PREVIEW_EXERCISES: readonly PreviewExerciseCard[] = [
  {
    id: 'bench',
    name: 'Panca Piana Bilanciere',
    muscle: 'Petto • Bilanciere',
    restLabel: '02:00',
    sets: [
      { type: 'W', load: '50.0 kg', reps: '10', rir: '—', done: true },
      { type: 'N', load: '80.0 kg', reps: '8', rir: 'RIR 2', done: true },
      { type: 'N', load: '80.0 kg', reps: '8', rir: 'RIR 1', done: false },
    ],
  },
  {
    id: 'pullup',
    name: 'Trazioni Presa Prona',
    muscle: 'Dorsali • Corpo libero',
    restLabel: '02:00',
    sets: [
      { type: 'N', load: '+10.0 kg', reps: '8', rir: 'RIR 2', done: true },
      { type: 'N', load: '+10.0 kg', reps: '8', rir: 'RIR 1', done: false },
      { type: 'F', load: 'BW', reps: '11', rir: 'RIR 0', done: false },
    ],
  },
  {
    id: 'incline-db',
    name: 'Spinte Manubri Inclinata',
    muscle: 'Petto alto • Manubri (per mano)',
    restLabel: '01:30',
    sets: [
      { type: 'N', load: '28.0 kg', reps: '10', rir: 'RIR 2', done: false },
      { type: 'N', load: '28.0 kg', reps: '10', rir: 'RIR 1', done: false },
      { type: 'D', load: '20.0 kg', reps: '12', rir: 'RIR 0', done: false },
    ],
  },
  {
    id: 'row',
    name: 'Rematore Bilanciere',
    muscle: 'Dorsali • Bilanciere',
    restLabel: '01:30',
    sets: [
      { type: 'N', load: '70.0 kg', reps: '10', rir: 'RIR 2', done: false },
      { type: 'N', load: '70.0 kg', reps: '10', rir: 'RIR 1', done: false },
    ],
  },
  {
    id: 'lat-raise',
    name: 'Alzate Laterali Manubri',
    muscle: 'Spalle • Myo-reps',
    restLabel: '00:15',
    sets: [
      { type: 'N', load: '12.0 kg', reps: '15', rir: 'RIR 1', done: false },
      { type: 'M', load: '12.0 kg', reps: '5', rir: 'RIR 0', done: false },
      { type: 'M', load: '12.0 kg', reps: '5', rir: 'RIR 0', done: false },
    ],
  },
];

export default function WorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme, toggleMode } = useAppTheme();

  const ambientState = useUiPreviewStore((state) => state.ambientState);
  const pillVisible = useUiPreviewStore((state) => state.pillVisible);
  const setAmbientState = useUiPreviewStore((state) => state.setAmbientState);
  const togglePreviewPill = useUiPreviewStore(
    (state) => state.togglePreviewPill,
  );
  const showToast = useUiPreviewStore((state) => state.showToast);

  const usesNativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const dockBottomOffset =
    Math.max(insets.bottom, 12) + (pillVisible ? 126 : 64);

  const scrollBottomPadding = dockBottomOffset + 150;

  const handleOpenPreviewModal = () => {
    router.push('/session-preview-modal');
  };

  const handleShowToast = () => {
    showToast({
      title: 'Serie completata',
      subtitle: 'Panca Piana • 80.0 kg × 8 @ RIR 2',
      symbol: 'checkmark.circle.fill',
      tone: 'positive',
    });
  };

  const handleCycleAmbient = () => {
    const next =
      ambientState === 'idle'
        ? 'resting'
        : ambientState === 'resting'
          ? 'prUnlocked'
          : 'idle';
    setAmbientState(next);
  };

  const headerButtons = (
    <View style={styles.headerActions}>
      <LiquidGlassButton
        variant="circle"
        tone="neutral"
        icon={mode === 'obsidian' ? 'sun.max' : 'moon.fill'}
        accessibilityLabel="Alterna tema Obsidian e High Contrast"
        onPress={toggleMode}
      />
      <LiquidGlassButton
        variant="circle"
        tone="success"
        icon="plus"
        iconWeight="bold"
        accessibilityLabel="Apri modale avvio seduta"
        onPress={handleOpenPreviewModal}
      />
    </View>
  );

  return (
    <ScreenBackground glowPlacement="hero">
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: scrollBottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              HYPER
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Allenamento
            </Text>
          </View>

          {usesNativeGlass ? (
            <GlassContainer spacing={8}>{headerButtons}</GlassContainer>
          ) : (
            headerButtons
          )}
        </View>

        <SurfaceCard>
          <View style={styles.heroTopRow}>
            <View style={styles.heroTitleGroup}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                SCHEDA ATTIVA • UPPER / LOWER
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Upper A — Spinta & Tirata
              </Text>
            </View>

            <View
              style={[
                styles.statusBadge,
                { backgroundColor: theme.accent.positiveSoft },
              ]}
            >
              <AppSymbol
                name="flame.fill"
                size={12}
                color={theme.accent.positive}
                weight="semibold"
              />
              <MonoText variant="micro" color={theme.accent.positive}>
                5 ESERCIZI
              </MonoText>
            </View>
          </View>

          <View style={styles.heroButtonsStack}>
            <LiquidGlassButton
              variant="pill"
              tone="primary"
              icon="play.fill"
              label="Apri Modale Nativa"
              fullWidth
              accessibilityLabel="Apri modale nativa formSheet"
              onPress={handleOpenPreviewModal}
            />

            <View style={styles.statusButtonsRow}>
              <LiquidGlassButton
                variant="compact"
                tone={pillVisible ? 'danger' : 'rest'}
                icon={pillVisible ? 'xmark' : 'timer'}
                label={pillVisible ? 'Chiudi Pillola' : 'Pillola'}
                accessibilityLabel="Attiva o chiudi pillola BottomAccessory"
                onPress={() => togglePreviewPill(90)}
                style={styles.flexButton}
              />

              <LiquidGlassButton
                variant="compact"
                tone="success"
                icon="bell.badge.fill"
                label="Toast"
                haptic="success"
                accessibilityLabel="Mostra banner toast Liquid Glass"
                onPress={handleShowToast}
                style={styles.flexButton}
              />

              <LiquidGlassButton
                variant="compact"
                tone={
                  ambientState === 'prUnlocked'
                    ? 'pr'
                    : ambientState === 'resting'
                      ? 'rest'
                      : 'neutral'
                }
                icon={
                  ambientState === 'prUnlocked'
                    ? 'trophy.fill'
                    : ambientState === 'resting'
                      ? 'timer'
                      : 'sparkles'
                }
                label={
                  ambientState === 'prUnlocked'
                    ? 'PR'
                    : ambientState === 'resting'
                      ? 'Rest'
                      : 'Idle'
                }
                haptic={ambientState === 'resting' ? 'success' : 'light'}
                accessibilityLabel="Cambia stato bagliore ambientale"
                onPress={handleCycleAmbient}
                style={styles.flexButton}
              />
            </View>
          </View>
        </SurfaceCard>

        <View style={styles.listHeaderRow}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            SCORRI SOTTO IL TIMER DOCK (TEST RIFRAZIONE)
          </Text>
        </View>

        {PREVIEW_EXERCISES.map((exercise) => (
          <SurfaceCard key={exercise.id}>
            <View style={styles.exerciseHeader}>
              <View style={styles.exerciseTitleBlock}>
                <Text style={[typography.h2, { color: theme.text.primary }]}>
                  {exercise.name}
                </Text>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  {exercise.muscle}
                </Text>
              </View>

              <View
                style={[
                  styles.restTag,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <AppSymbol
                  name="timer"
                  size={12}
                  color={theme.accent.rest}
                  weight="semibold"
                />
                <MonoText variant="micro" color={theme.text.secondary}>
                  {exercise.restLabel}
                </MonoText>
              </View>
            </View>

            <View style={styles.setsTable}>
              {exercise.sets.map((setRow, idx) => (
                <View
                  key={`${exercise.id}-${idx}`}
                  style={[
                    styles.setRow,
                    {
                      backgroundColor: setRow.done
                        ? theme.accent.positiveSoft
                        : theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.setTypeBadge,
                      { backgroundColor: theme.setBadges[setRow.type].bg },
                    ]}
                  >
                    <MonoText
                      variant="micro"
                      color={theme.setBadges[setRow.type].text}
                    >
                      {setRow.type}
                    </MonoText>
                  </View>

                  <MonoText
                    variant="body"
                    color={theme.text.primary}
                    style={styles.setLoadCol}
                  >
                    {setRow.load}
                  </MonoText>

                  <MonoText
                    variant="body"
                    color={theme.text.primary}
                    style={styles.setRepsCol}
                  >
                    × {setRow.reps}
                  </MonoText>

                  <MonoText
                    variant="caption"
                    color={theme.text.secondary}
                    style={styles.setRirCol}
                  >
                    {setRow.rir}
                  </MonoText>

                  <AppSymbol
                    name="checkmark.circle.fill"
                    size={18}
                    color={
                      setRow.done ? theme.accent.positive : theme.text.muted
                    }
                    weight="semibold"
                  />
                </View>
              ))}
            </View>
          </SurfaceCard>
        ))}
      </ScrollView>

      <View
        pointerEvents="box-none"
        style={[styles.dockOverlay, { bottom: dockBottomOffset }]}
      >
        <LiquidGlassTimerDock initialTimerSec={90} />
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  headerTextBlock: {
    gap: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroTitleGroup: {
    flex: 1,
    gap: 4,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  heroButtonsStack: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  statusButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  listHeaderRow: {
    paddingHorizontal: spacing.xs,
    marginTop: spacing.xs,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  exerciseTitleBlock: {
    flex: 1,
    gap: 2,
  },
  restTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  setsTable: {
    gap: spacing.sm,
  },
  setRow: {
    minHeight: 44,
    borderRadius: radii.input,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  setTypeBadge: {
    width: 24,
    height: 24,
    borderRadius: radii.badge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setLoadCol: {
    flex: 1.2,
  },
  setRepsCol: {
    flex: 0.7,
  },
  setRirCol: {
    flex: 0.8,
    textAlign: 'right',
  },
  dockOverlay: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 35,
  },
});
