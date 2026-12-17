import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { ExerciseCatalogView } from '@/components/exercises/ExerciseCatalogView';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassButton } from '@/components/ui/LiquidGlassButton';
import { MonoText } from '@/components/ui/MonoText';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
import { useAppTheme } from '@/store/themeStore';
import {
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

type RoutinesSegment = 'routines' | 'catalog';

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
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const totalCount = useExerciseStore((state) => state.totalCount);
  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );

  const [segment, setSegment] = useState<RoutinesSegment>('catalog');

  const bottomPadding =
    insets.bottom +
    layoutMetrics.nativeTabBarClearance +
    (pillVisible ? layoutMetrics.accessoryClearance : spacing.lg);

  const handleSegmentChange = (next: RoutinesSegment) => {
    if (next === segment) {
      return;
    }
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setSegment(next);
  };

  const handleOpenCreateExercise = () => {
    router.push('/exercise-form-modal');
  };

  const handleOpenExerciseDetail = (id: string) => {
    router.push({
      pathname: '/exercise-detail-modal',
      params: { id },
    });
  };

  return (
    <ScreenBackground glowPlacement="none">
      <View
        style={[
          styles.topArea,
          {
            paddingTop: insets.top + spacing.md,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              {segment === 'catalog' ? 'DATABASE LOCALE' : 'PROGRAMMAZIONE'}
            </Text>
            <Text style={[typography.h1, { color: theme.text.primary }]}>
              {segment === 'catalog' ? 'Catalogo' : 'Schede'}
            </Text>
          </View>

          <LiquidGlassButton
            variant="circle"
            tone="success"
            icon="plus"
            iconWeight="bold"
            accessibilityLabel="Crea nuovo esercizio personalizzato"
            onPress={handleOpenCreateExercise}
          />
        </View>

        <View
          style={[
            styles.segmentedControl,
            {
              backgroundColor: theme.surface.card,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <Pressable
            onPress={() => handleSegmentChange('routines')}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'routines' }}
            style={[
              styles.segmentTab,
              segment === 'routines' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentLabel,
                {
                  color:
                    segment === 'routines'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Le mie Schede
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleSegmentChange('catalog')}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'catalog' }}
            style={[
              styles.segmentTab,
              segment === 'catalog' && {
                backgroundColor: theme.button.primaryBg,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.segmentLabel,
                {
                  color:
                    segment === 'catalog'
                      ? theme.button.primaryText
                      : theme.text.secondary,
                },
              ]}
            >
              Catalogo Esercizi
            </Text>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor:
                    segment === 'catalog'
                      ? theme.isDark
                        ? 'rgba(0, 0, 0, 0.14)'
                        : 'rgba(255, 255, 255, 0.22)'
                      : theme.surface.cardSubtle,
                },
              ]}
            >
              <MonoText
                variant="micro"
                color={
                  segment === 'catalog'
                    ? theme.button.primaryText
                    : theme.text.secondary
                }
              >
                {totalCount}
              </MonoText>
            </View>
          </Pressable>
        </View>
      </View>

      {segment === 'catalog' ? (
        <ExerciseCatalogView
          onSelectExercise={handleOpenExerciseDetail}
          onCreateCustom={handleOpenCreateExercise}
          bottomPadding={bottomPadding}
        />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: bottomPadding },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <SurfaceCard>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              IN ARRIVO • MILESTONE 5
            </Text>
            <Text
              style={[
                typography.h2,
                styles.sectionTitle,
                { color: theme.text.primary },
              ]}
            >
              Le mie Schede & Preset
            </Text>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              L&apos;editor schede e i 5 programmi pronti per l&apos;onboarding
              saranno attivati nella Milestone 5. Intanto il catalogo SQLite da{' '}
              {totalCount} esercizi è già operativo.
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
                </View>
              ))}
            </View>

            <Pressable
              onPress={() => handleSegmentChange('catalog')}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.openCatalogButton,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                },
              ]}
            >
              <AppSymbol
                name="books.vertical.fill"
                size={15}
                color={theme.button.primaryText}
                weight="semibold"
              />
              <Text
                style={[
                  typography.body,
                  styles.openCatalogLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                Esplora Catalogo ({totalCount})
              </Text>
            </Pressable>
          </SurfaceCard>
        </ScrollView>
      )}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  topArea: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextBlock: {
    gap: 2,
  },
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    padding: 4,
    gap: 4,
  },
  segmentTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  segmentLabel: {
    fontWeight: '600',
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.lg,
  },
  sectionTitle: {
    marginTop: 4,
    marginBottom: spacing.xs,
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
  openCatalogButton: {
    marginTop: spacing.xl,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  openCatalogLabel: {
    fontWeight: '700',
  },
});
