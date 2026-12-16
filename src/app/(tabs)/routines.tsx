import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { IconButton } from '@/components/ui/IconButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import { layoutMetrics, spacing, typography } from '@/theme/tokens';

const PRESET_PREVIEW: readonly {
  title: string;
  meta: string;
  symbol: SFSymbol;
}[] = [
  {
    title: 'Full Body 3gg Neofita',
    meta: '3 sedute/sett • Guida attiva',
    symbol: 'sparkles',
  },
  {
    title: 'Upper / Lower 4gg',
    meta: '4 sedute/sett • Ipertrofia',
    symbol: 'dumbbell.fill',
  },
  {
    title: 'Push / Pull / Legs',
    meta: '6 sedute/sett • Volume medio-alto',
    symbol: 'bolt.fill',
  },
];

export default function RoutinesScreen() {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const pillVisible = useUiPreviewStore((state) => state.pillVisible);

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
              PROGRAMMAZIONE
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              Schede
            </Text>
          </View>

          <IconButton
            icon="plus"
            accessibilityLabel="Nuova scheda (disponibile dalla Milestone 5)"
            variant="glass"
            size="md"
            iconColor={theme.accent.positive}
            disabled
          />
        </View>

        <SurfaceCard>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            SCHEDE PRONTE
          </Text>
          <Text
            style={[
              typography.caption,
              styles.sectionSubtitle,
              { color: theme.text.secondary },
            ]}
          >
            Scheletro Milestone 1. Database locale, editor schede e catalogo
            esercizi arriveranno nelle Milestone 2 e 5.
          </Text>

          <View style={styles.listStack}>
            {PRESET_PREVIEW.map((item, index) => (
              <View
                key={item.title}
                style={[
                  styles.previewItem,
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
                <View style={styles.itemText}>
                  <Text
                    style={[typography.body, { color: theme.text.primary }]}
                  >
                    {item.title}
                  </Text>
                  <MonoText variant="caption" color={theme.text.secondary}>
                    {item.meta}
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

        <SurfaceCard>
          <View style={styles.catalogHeader}>
            <View
              style={[
                styles.itemIcon,
                { backgroundColor: theme.accent.positiveSoft },
              ]}
            >
              <AppSymbol
                name="books.vertical.fill"
                size={16}
                color={theme.accent.positive}
                weight="semibold"
              />
            </View>
            <View style={styles.itemText}>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Catalogo Esercizi
              </Text>
              <Text
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                Milestone 2: 150–200 esercizi offline con filtri combinabili ed
                esercizi personalizzati.
              </Text>
            </View>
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
  sectionSubtitle: {
    marginTop: spacing.xs,
  },
  listStack: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  previewItem: {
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
  itemText: {
    flex: 1,
    gap: 2,
  },
  catalogHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
});
