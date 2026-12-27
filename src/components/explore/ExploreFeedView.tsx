import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { CreatePostSheet } from '@/components/explore/CreatePostSheet';
import { PostCommentsSheet } from '@/components/explore/PostCommentsSheet';
import { SocialPostCard } from '@/components/explore/SocialPostCard';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import type { SessionVisibility } from '@/domain/sessionMetadata';
import {
  convertSharedRoutinePayloadToImportPlan,
  extractExerciseLookupEntries,
  filterSocialFeedPosts,
  SOCIAL_FEED_FILTER_OPTIONS,
  type SocialFeedFilter,
  type SocialPost,
  type SocialRoutinePayload,
} from '@/domain/socialFeed';
import { useExerciseStore } from '@/store/exerciseStore';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSocialStore } from '@/store/socialStore';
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
import { generateUuidV4 } from '@/utils/uuid';

export type ExploreFeedFilter = SocialFeedFilter;

export interface ExploreFeedViewProps {
  readonly bottomPadding: number;
  readonly onOpenRoutines: () => void;
  readonly onOpenProfile: () => void;
}

export function ExploreFeedView({
  bottomPadding,
  onOpenRoutines,
}: ExploreFeedViewProps) {
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const exercises = useExerciseStore((state) => state.exercises);
  const createFolder = useRoutineStore((state) => state.createFolder);
  const saveRoutine = useRoutineStore((state) => state.saveRoutine);

  const posts = useSocialStore((state) => state.posts);
  const hiddenAuthorIds = useSocialStore((state) => state.hiddenAuthorIds);
  const importedRoutinePostIds = useSocialStore(
    (state) => state.importedRoutinePostIds,
  );
  const isHydrated = useSocialStore((state) => state.isHydrated);
  const hydrateSocialFeed = useSocialStore((state) => state.hydrateSocialFeed);
  const dismissSamplePosts = useSocialStore(
    (state) => state.dismissSamplePosts,
  );
  const toggleLike = useSocialStore((state) => state.toggleLike);
  const toggleBookmark = useSocialStore((state) => state.toggleBookmark);
  const updatePostVisibility = useSocialStore(
    (state) => state.updatePostVisibility,
  );
  const deletePost = useSocialStore((state) => state.deletePost);
  const hideAuthor = useSocialStore((state) => state.hideAuthor);
  const markRoutinePostImported = useSocialStore(
    (state) => state.markRoutinePostImported,
  );

  const [activeFilter, setActiveFilter] = useState<SocialFeedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [commentsPostId, setCommentsPostId] = useState<string | null>(null);

  useEffect(() => {
    if (!isHydrated) {
      void hydrateSocialFeed();
    }
  }, [isHydrated, hydrateSocialFeed]);

  const visiblePosts = filterSocialFeedPosts(posts, {
    filter: activeFilter,
    query: searchQuery,
    hiddenAuthorIds,
  });

  const hasSamplePosts = posts.some((post) => post.isSample);
  const activeCommentsPost =
    commentsPostId !== null
      ? (posts.find((p) => p.id === commentsPostId) ?? null)
      : null;

  const triggerSelection = () => {
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleSelectFilter = (next: SocialFeedFilter) => {
    if (next === activeFilter) {
      return;
    }
    triggerSelection();
    setActiveFilter(next);
  };

  const handleDismissSamples = async () => {
    triggerSelection();
    await dismissSamplePosts();
    showToast({
      title: 'Esempi rimossi',
      subtitle: 'Il Feed mostra ora solo i tuoi post',
      symbol: 'checkmark.circle.fill',
      tone: 'neutral',
    });
  };

  const handleImportRoutine = (
    post: SocialPost,
    payload: SocialRoutinePayload,
  ) => {
    const plan = convertSharedRoutinePayloadToImportPlan(
      payload,
      extractExerciseLookupEntries(exercises),
      generateUuidV4,
    );

    if (!plan.ok) {
      Alert.alert('Impossibile importare la scheda', plan.error);
      return;
    }

    try {
      let targetFolderId: string | null = null;
      if (plan.shouldCreateFolder) {
        const folder = createFolder(plan.folderName, plan.folderDescription);
        targetFolderId = folder.id;
      }

      for (const routineInput of plan.routines) {
        saveRoutine({
          ...routineInput,
          folderId: targetFolderId,
        });
      }

      markRoutinePostImported(post.id);
      showToast({
        title: 'Scheda salvata',
        subtitle: `${plan.folderName} disponibile in Schede`,
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Errore durante il salvataggio della scheda.';
      Alert.alert('Errore', msg);
    }
  };

  const handleChangeVisibility = (
    postId: string,
    visibility: SessionVisibility,
  ) => {
    void updatePostVisibility(postId, visibility).then(() => {
      showToast({
        title: 'Visibilità aggiornata',
        symbol: 'checkmark.circle.fill',
        tone: 'positive',
      });
    });
  };

  const handleDeletePost = (postId: string) => {
    void deletePost(postId).then(() => {
      showToast({
        title: 'Post eliminato',
        symbol: 'trash',
        tone: 'neutral',
      });
    });
  };

  const handleReportPost = (post: SocialPost) => {
    showToast({
      title: 'Contenuto segnalato',
      subtitle: `Segnalazione registrata per @${post.authorUsername}`,
      symbol: 'flag',
      tone: 'neutral',
    });
  };

  const handleHideAuthor = (post: SocialPost) => {
    void hideAuthor(post.authorId, 'hidden_from_feed').then(() => {
      showToast({
        title: 'Utente nascosto',
        subtitle: `I post di @${post.authorUsername} non appariranno nel Feed`,
        symbol: 'eye.slash',
        tone: 'neutral',
      });
    });
  };

  const emptyStateCopy = (() => {
    if (searchQuery.trim().length > 0) {
      return {
        title: 'Nessun risultato trovato',
        subtitle:
          'Prova con un altro testo, @username, palestra o nome scheda.',
      };
    }
    switch (activeFilter) {
      case 'workout':
        return {
          title: 'Nessun allenamento nel Feed',
          subtitle:
            'Condividi una seduta dal pulsante Nuovo post oppure al termine del prossimo allenamento.',
        };
      case 'routine':
        return {
          title: 'Nessuna scheda nel Feed',
          subtitle:
            'Condividi una delle tue schede per renderla esportabile e importabile in 1 tap.',
        };
      case 'mine':
        return {
          title: 'Nessun tuo post ancora',
          subtitle:
            'Pubblica un aggiornamento, un allenamento completato o una scheda dal pulsante Nuovo post.',
        };
      case 'saved':
        return {
          title: 'Nessun post salvato',
          subtitle:
            'Tocca l’icona segnalibro su un post per ritrovarlo rapidamente qui.',
        };
      case 'all':
      default:
        return {
          title: 'Il tuo Feed è pronto',
          subtitle:
            'Pubblica il tuo primo post o condividi un allenamento al termine della seduta.',
        };
    }
  })();

  return (
    <>
      <ScrollView
        scrollEnabled={!isSegmentedInteracting}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
      >
        {/* Compact Search Bar + Prominent + Nuovo post CTA */}
        <View style={styles.topControlsRow}>
          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.surface.card,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="magnifyingglass"
              size={14}
              color={theme.text.muted}
              weight="semibold"
            />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Cerca @utente, palestra, scheda..."
              placeholderTextColor={theme.text.muted}
              clearButtonMode="while-editing"
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Cerca nel Feed"
              style={[
                typography.caption,
                styles.searchInput,
                { color: theme.text.primary },
              ]}
            />
          </View>

          <Pressable
            onPress={() => {
              triggerSelection();
              setCreateSheetOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Crea nuovo post"
            style={({ pressed }) => [
              styles.newPostButton,
              {
                backgroundColor: theme.brand.primary,
                opacity: pressed ? 0.84 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <AppSymbol
              name="plus"
              size={14}
              color={theme.brand.onPrimary}
              weight="bold"
            />
            <Text
              numberOfLines={1}
              style={[
                typography.caption,
                styles.newPostLabel,
                { color: theme.brand.onPrimary },
              ]}
            >
              Nuovo post
            </Text>
          </Pressable>
        </View>

        {/* Horizontal Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
          accessibilityRole="tablist"
        >
          {SOCIAL_FEED_FILTER_OPTIONS.map((option) => {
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
        </ScrollView>

        {/* Discrete Liquid Glass Sample Feed Banner */}
        {hasSamplePosts ? (
          <LiquidGlassSurface
            radius={radii.cardCompact}
            alwaysShowBorder
            contentStyle={styles.sampleBannerInner}
          >
            <View style={styles.sampleBannerLeft}>
              <AppSymbol
                name="sparkles"
                size={14}
                color={theme.brand.accentText}
                weight="semibold"
              />
              <Text
                numberOfLines={2}
                style={[
                  typography.caption,
                  styles.sampleBannerText,
                  { color: theme.text.primary },
                ]}
              >
                Post di esempio per anteprima Feed
              </Text>
            </View>

            <Pressable
              onPress={() => void handleDismissSamples()}
              accessibilityRole="button"
              accessibilityLabel="Rimuovi post di esempio"
              style={({ pressed }) => [
                styles.removeSampleButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.74 : 1,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.microSubtle,
                  styles.removeSampleLabel,
                  { color: theme.text.primary },
                ]}
              >
                Rimuovi esempi
              </Text>
            </Pressable>
          </LiquidGlassSurface>
        ) : null}

        {/* Posts List or Empty State */}
        {visiblePosts.length === 0 ? (
          <SurfaceCard>
            <View style={styles.emptyInner}>
              <View
                style={[
                  styles.emptyIconCircle,
                  {
                    backgroundColor: theme.brand.soft,
                    borderColor: theme.brand.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <AppSymbol
                  name="safari.fill"
                  size={24}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
              </View>

              <Text
                style={[
                  typography.h2,
                  styles.emptyTitle,
                  { color: theme.text.primary },
                ]}
              >
                {emptyStateCopy.title}
              </Text>

              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                {emptyStateCopy.subtitle}
              </Text>

              <View style={styles.emptyActionsRow}>
                {searchQuery.trim().length > 0 || activeFilter !== 'all' ? (
                  <Pressable
                    onPress={() => {
                      setSearchQuery('');
                      setActiveFilter('all');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Reimposta filtri feed"
                    style={({ pressed }) => [
                      styles.secondaryAction,
                      {
                        backgroundColor: theme.button.secondaryBg,
                        borderColor: theme.button.secondaryBorder,
                        borderWidth: theme.surface.borderWidth,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.caption,
                        styles.secondaryActionLabel,
                        { color: theme.button.secondaryText },
                      ]}
                    >
                      Mostra tutti
                    </Text>
                  </Pressable>
                ) : (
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
                      style={[
                        typography.caption,
                        styles.secondaryActionLabel,
                        { color: theme.button.secondaryText },
                      ]}
                    >
                      Le mie schede
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setCreateSheetOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Crea nuovo post"
                  style={({ pressed }) => [
                    styles.primaryAction,
                    {
                      backgroundColor: theme.button.primaryBg,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name="plus"
                    size={14}
                    color={theme.button.primaryText}
                    weight="bold"
                  />
                  <Text
                    style={[
                      typography.caption,
                      styles.primaryActionLabel,
                      { color: theme.button.primaryText },
                    ]}
                  >
                    Nuovo post
                  </Text>
                </Pressable>
              </View>
            </View>
          </SurfaceCard>
        ) : (
          <View style={styles.feedList}>
            {visiblePosts.map((post) => (
              <SocialPostCard
                key={post.id}
                post={post}
                weightUnit={weightUnit}
                hapticsEnabled={hapticsEnabled}
                isRoutineImported={Boolean(importedRoutinePostIds[post.id])}
                onToggleLike={(id) => {
                  void toggleLike(id);
                }}
                onOpenComments={(targetPost) =>
                  setCommentsPostId(targetPost.id)
                }
                onToggleBookmark={(id) => {
                  void toggleBookmark(id);
                }}
                onImportRoutine={handleImportRoutine}
                onChangeVisibility={handleChangeVisibility}
                onDeletePost={handleDeletePost}
                onReportPost={handleReportPost}
                onHideAuthor={handleHideAuthor}
              />
            ))}
          </View>
        )}
      </ScrollView>

      <CreatePostSheet
        visible={createSheetOpen}
        onClose={() => setCreateSheetOpen(false)}
        onPublished={() => {
          showToast({
            title: 'Post pubblicato',
            subtitle: 'Ora visibile nel Feed di Esplora',
            symbol: 'checkmark.circle.fill',
            tone: 'positive',
          });
        }}
      />

      <PostCommentsSheet
        visible={activeCommentsPost !== null}
        post={activeCommentsPost}
        onClose={() => setCommentsPostId(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: layoutMetrics.screenPaddingHorizontal,
    gap: spacing.md,
  },
  topControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchBar: {
    flex: 1,
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minHeight: touchTargets.min - 4,
    paddingVertical: 0,
  },
  newPostButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 0,
  },
  newPostLabel: {
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: spacing.xs,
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
  sampleBannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  sampleBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 0,
  },
  sampleBannerText: {
    flex: 1,
    fontWeight: '500',
  },
  removeSampleButton: {
    minHeight: 36,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  removeSampleLabel: {
    fontWeight: '700',
  },
  feedList: {
    gap: spacing.md,
  },
  emptyInner: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 19,
  },
  emptyActionsRow: {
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
