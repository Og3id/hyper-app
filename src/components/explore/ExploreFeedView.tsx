import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  layoutMetrics,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export type ExploreFeedFilter = 'all' | 'following' | 'prs';

interface FeedFilterOption {
  readonly id: ExploreFeedFilter;
  readonly label: string;
}

const FEED_FILTER_OPTIONS: readonly FeedFilterOption[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'following', label: 'Seguiti' },
  { id: 'prs', label: 'PR & Traguardi' },
] as const;

export interface ExploreFeedViewProps {
  readonly bottomPadding: number;
  readonly onOpenRoutines: () => void;
  readonly onOpenProfile: () => void;
}

export function ExploreFeedView({
  bottomPadding,
  onOpenRoutines,
  onOpenProfile,
}: ExploreFeedViewProps) {
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const profile = useProfileStore((state) => state.profile);

  const [activeFilter, setActiveFilter] = useState<ExploreFeedFilter>('all');

  const handleSelectFilter = (next: ExploreFeedFilter) => {
    if (next === activeFilter) {
      return;
    }
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setActiveFilter(next);
  };

  const hasProfileIdentity =
    profile.displayName.length > 0 || profile.username.length > 0;

  return (
    <ScrollView
      scrollEnabled={!isSegmentedInteracting}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: bottomPadding },
      ]}
    >
      {/* Ready-to-use Feed Filter Bar */}
      <View style={styles.filterRow} accessibilityRole="tablist">
        {FEED_FILTER_OPTIONS.map((option) => {
          const isSelected = option.id === activeFilter;
          return (
            <Pressable
              key={option.id}
              onPress={() => handleSelectFilter(option.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Filtra feed: ${option.label}`}
              style={({ pressed }) => [
                styles.filterChip,
                {
                  backgroundColor: isSelected
                    ? theme.brand.primary
                    : theme.surface.card,
                  borderColor: isSelected
                    ? theme.brand.primary
                    : theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.filterChipLabel,
                  {
                    color: isSelected
                      ? theme.brand.onPrimary
                      : theme.text.secondary,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Clean Base Feed Container (populated with full social engine in R32B) */}
      <SurfaceCard>
        <View style={styles.heroInner}>
          <View
            style={[
              styles.heroIconCircle,
              {
                backgroundColor: theme.brand.soft,
                borderColor: theme.brand.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="safari.fill"
              size={26}
              color={theme.brand.accentText}
              weight="semibold"
            />
          </View>

          <Text
            style={[
              typography.h2,
              styles.heroTitle,
              { color: theme.text.primary },
            ]}
          >
            Feed allenamenti pronto
          </Text>

          <Text
            style={[
              typography.caption,
              styles.heroSubtitle,
              { color: theme.text.secondary },
            ]}
          >
            {activeFilter === 'following'
              ? 'Qui vedrai le sedute, i PR e gli aggiornamenti degli atleti che segui.'
              : activeFilter === 'prs'
                ? 'Qui verranno raccolti i nuovi record personali e i traguardi condivisi.'
                : 'Qui appariranno le sedute condivise, i nuovi PR e le schede dalla community.'}
          </Text>

          {/* Compact local profile readiness bar */}
          <View
            style={[
              styles.profileStatusBar,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name={profile.isPrivate ? 'lock.fill' : 'person.crop.circle.fill'}
              size={16}
              color={theme.brand.accentText}
              weight="semibold"
            />
            <View style={styles.profileStatusText}>
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.profileStatusTitle,
                  { color: theme.text.primary },
                ]}
              >
                {hasProfileIdentity
                  ? profile.username
                    ? `@${profile.username}`
                    : profile.displayName
                  : 'Completa il tuo profilo atleta'}
              </Text>
              <MonoText variant="microSubtle" color={theme.text.secondary}>
                {profile.isPrivate
                  ? 'Profilo privato · solo amici approvati'
                  : 'Profilo locale configurato'}
              </MonoText>
            </View>
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onOpenProfile}
              accessibilityRole="button"
              accessibilityLabel="Apri profilo"
              style={({ pressed }) => [
                styles.primaryAction,
                {
                  backgroundColor: theme.button.primaryBg,
                  opacity: pressed ? 0.86 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="person.crop.circle"
                size={15}
                color={theme.button.primaryText}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.primaryActionLabel,
                  { color: theme.button.primaryText },
                ]}
              >
                {hasProfileIdentity ? 'Vedi profilo' : 'Imposta profilo'}
              </Text>
            </Pressable>

            <Pressable
              onPress={onOpenRoutines}
              accessibilityRole="button"
              accessibilityLabel="Vai alle tue schede"
              style={({ pressed }) => [
                styles.secondaryAction,
                {
                  backgroundColor: theme.button.secondaryBg,
                  borderColor: theme.button.secondaryBorder,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.78 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
            >
              <AppSymbol
                name="rectangle.stack"
                size={14}
                color={theme.button.secondaryText}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                style={[
                  typography.caption,
                  styles.secondaryActionLabel,
                  { color: theme.button.secondaryText },
                ]}
              >
                Le mie schede
              </Text>
            </Pressable>
          </View>
        </View>
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.md,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipLabel: {
    fontWeight: '600',
  },
  heroInner: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  heroIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    textAlign: 'center',
  },
  heroSubtitle: {
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 19,
  },
  profileStatusBar: {
    width: '100%',
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  profileStatusText: {
    flex: 1,
    gap: 2,
  },
  profileStatusTitle: {
    fontWeight: '600',
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  primaryAction: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  primaryActionLabel: {
    fontWeight: '700',
  },
  secondaryAction: {
    flex: 1,
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
  },
  secondaryActionLabel: {
    fontWeight: '600',
  },
});
