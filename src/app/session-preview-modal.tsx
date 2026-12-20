import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { LiquidGlassTimerDock } from '@/components/ui/LiquidGlassTimerDock';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import { layoutMetrics, spacing, typography } from '@/theme/tokens';

const PREVIEW_EXERCISES = [
  { name: 'Panca Piana Bilanciere', meta: '4 × 6–8 • Recupero 02:00' },
  { name: 'Trazioni Presa Prona', meta: '4 × 8–10 • Recupero 02:00' },
  { name: 'Spinte Manubri Inclinata', meta: '3 × 10–12 • Recupero 01:30' },
  { name: 'Rematore Bilanciere', meta: '3 × 8–10 • Recupero 01:30' },
] as const;

export default function SessionPreviewModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const openPreviewPill = useUiPreviewStore((state) => state.openPreviewPill);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const handleClose = () => {
    router.back();
  };

  const handleContinue = () => {
    openPreviewPill(90);
    showToast({
      title: 'Seduta pronta',
      subtitle: 'Countdown 01:30 attivo nella pillola',
      symbol: 'checkmark.circle.fill',
      tone: 'positive',
    });
    router.back();
  };

  return (
    <ScreenBackground glowPlacement="modalBottom">
      <View
        style={[
          styles.container,
          {
            paddingTop: spacing.xl,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View style={styles.topBar}>
          <View style={styles.titleBlock}>
            <Text style={[typography.micro, { color: theme.accent.positive }]}>
              ANTEPRIMA MODALE NATIVA
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Upper A
            </Text>
          </View>

          <LiquidGlassButton
            variant="circle"
            tone="neutral"
            icon="xmark"
            iconSize={16}
            iconWeight="bold"
            accessibilityLabel="Chiudi modale"
            onPress={handleClose}
          />
        </View>

        <ScrollView
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          <SurfaceCard>
            <View style={styles.kpiRow}>
              <View style={styles.kpiItem}>
                <MonoText variant="h2" color={theme.text.primary}>
                  6
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Esercizi
                </Text>
              </View>
              <View
                style={[
                  styles.kpiDivider,
                  { backgroundColor: theme.surface.border },
                ]}
              />
              <View style={styles.kpiItem}>
                <MonoText variant="h2" color={theme.text.primary}>
                  18
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Serie
                </Text>
              </View>
              <View
                style={[
                  styles.kpiDivider,
                  { backgroundColor: theme.surface.border },
                ]}
              />
              <View style={styles.kpiItem}>
                <MonoText variant="h2" color={theme.accent.rest}>
                  01:30
                </MonoText>
                <Text
                  style={[typography.caption, { color: theme.text.secondary }]}
                >
                  Recupero
                </Text>
              </View>
            </View>
          </SurfaceCard>

          <SurfaceCard>
            <View style={styles.exerciseList}>
              {PREVIEW_EXERCISES.map((exercise, index) => (
                <View
                  key={exercise.name}
                  style={[
                    styles.exerciseRow,
                    index > 0 && {
                      borderTopWidth: theme.surface.borderWidth,
                      borderTopColor: theme.surface.border,
                      paddingTop: spacing.md,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.orderBadge,
                      { backgroundColor: theme.surface.cardSubtle },
                    ]}
                  >
                    <MonoText variant="caption" color={theme.text.primary}>
                      {index + 1}
                    </MonoText>
                  </View>
                  <View style={styles.exerciseInfo}>
                    <Text
                      style={[typography.body, { color: theme.text.primary }]}
                    >
                      {exercise.name}
                    </Text>
                    <MonoText variant="caption" color={theme.text.secondary}>
                      {exercise.meta}
                    </MonoText>
                  </View>
                  <AppSymbol
                    name="chevron.right"
                    size={13}
                    color={theme.text.muted}
                    weight="semibold"
                  />
                </View>
              ))}
            </View>
          </SurfaceCard>

          <LiquidGlassTimerDock initialTimerSec={10} />
        </ScrollView>

        <View style={styles.footer}>
          <LiquidGlassButton
            variant="pill"
            tone="primary"
            label="Continua"
            fullWidth
            haptic="success"
            accessibilityLabel="Continua e avvia anteprima"
            onPress={handleContinue}
          />
        </View>
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  scrollBody: {
    gap: spacing.lg,
    paddingBottom: spacing.md,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kpiItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  kpiDivider: {
    width: 1,
    height: 30,
  },
  exerciseList: {
    gap: spacing.md,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  orderBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseInfo: {
    flex: 1,
    gap: 2,
  },
  footer: {
    paddingTop: spacing.md,
  },
});
