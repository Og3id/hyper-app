import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { layoutMetrics, spacing, typography } from '@/theme/tokens';

const UPCOMING_SECTIONS: readonly {
  title: string;
  subtitle: string;
  symbol: SFSymbol;
}[] = [
  {
    title: 'Storico & Calendario',
    subtitle: 'Sessioni completate e serie settimanali per muscolo',
    symbol: 'calendar',
  },
  {
    title: 'Misurazioni Corporee',
    subtitle: 'Peso corporeo, trend e circonferenze',
    symbol: 'figure.arms.open',
  },
  {
    title: 'Impostazioni Generali',
    subtitle: 'Unità kg/lb, inventario dischi e Modalità Neofita',
    symbol: 'gearshape',
  },
];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { mode, theme, toggleMode } = useAppTheme();
  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );
  const weeklySummary = useActiveSessionStore((state) => state.weeklySummary);

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  return (
    <ScreenBackground glowPlacement="none">
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.md,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              STATISTICHE & PREFERENZE
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Profilo
            </Text>
          </View>

          <IconButton
            icon={mode === 'obsidian' ? 'sun.max' : 'moon.fill'}
            accessibilityLabel="Alterna tema"
            onPress={toggleMode}
            variant="glass"
            size="md"
          />
        </View>

        <SurfaceCard>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            PANORAMICA SETTIMANA
          </Text>

          <View style={styles.metricsRow}>
            <View style={styles.metricCell}>
              <MonoText variant="h1" color={theme.text.primary}>
                {weeklySummary.sessionsCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Sessioni
              </Text>
            </View>

            <View
              style={[
                styles.metricDivider,
                { backgroundColor: theme.surface.border },
              ]}
            />

            <View style={styles.metricCell}>
              <MonoText variant="h1" color={theme.accent.positive}>
                {weeklySummary.workingSetsCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Serie
              </Text>
            </View>

            <View
              style={[
                styles.metricDivider,
                { backgroundColor: theme.surface.border },
              ]}
            />

            <View style={styles.metricCell}>
              <MonoText variant="h1" color={theme.accent.pr}>
                {weeklySummary.prCount}
              </MonoText>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Nuovi PR
              </Text>
            </View>
          </View>
        </SurfaceCard>

        <SurfaceCard>
          <View style={styles.themeStatusRow}>
            <View style={styles.themeStatusText}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                TEMA ATTIVO
              </Text>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                {mode === 'obsidian'
                  ? 'Obsidian (Pure Black OLED)'
                  : 'High Contrast (Daylight)'}
              </Text>
            </View>
            <IconButton
              icon="circle.lefthalf.filled"
              accessibilityLabel="Alterna tema Obsidian e High Contrast"
              onPress={toggleMode}
              variant="primary"
              size="md"
            />
          </View>
        </SurfaceCard>

        <SurfaceCard>
          <View style={styles.sectionsList}>
            {UPCOMING_SECTIONS.map((item, index) => (
              <View
                key={item.title}
                style={[
                  styles.sectionItem,
                  index > 0 && {
                    borderTopWidth: theme.surface.borderWidth,
                    borderTopColor: theme.surface.border,
                    paddingTop: spacing.md,
                  },
                ]}
              >
                <View
                  style={[
                    styles.itemIcon,
                    { backgroundColor: theme.surface.cardSubtle },
                  ]}
                >
                  <AppSymbol
                    name={item.symbol}
                    size={16}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                </View>
                <View style={styles.sectionItemText}>
                  <Text
                    style={[typography.body, { color: theme.text.primary }]}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.text.secondary },
                    ]}
                  >
                    {item.subtitle}
                  </Text>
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
      </ScrollView>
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
  metricsRow: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricDivider: {
    width: 1,
    height: 36,
  },
  themeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  themeStatusText: {
    flex: 1,
    gap: 4,
  },
  sectionsList: {
    gap: spacing.md,
  },
  sectionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionItemText: {
    flex: 1,
    gap: 2,
  },
});
