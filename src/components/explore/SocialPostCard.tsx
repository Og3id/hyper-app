import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { formatDurationCompact } from '@/components/history/historyHelpers';
import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import {
  showNativeActionMenu,
  type ActionSheetOption,
} from '@/components/routines/routineHelpers';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import { formatVolumeCompact } from '@/domain/profileStats';
import {
  getSessionVisibilityIcon,
  getSessionVisibilityLabel,
  SESSION_VISIBILITY_OPTIONS,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  formatRelativePostTime,
  formatRepRangeLabel,
  parseProgressPayload,
  parseRoutinePayload,
  parseWorkoutPayload,
  type SocialPost,
  type SocialRoutinePayload,
} from '@/domain/socialFeed';
import { formatWeight, type WeightUnit } from '@/domain/units';
import { getProfileInitials } from '@/domain/userProfile';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface SocialPostCardProps {
  readonly post: SocialPost;
  readonly weightUnit: WeightUnit;
  readonly hapticsEnabled: boolean;
  readonly isRoutineImported: boolean;
  readonly onToggleLike: (postId: string) => void;
  readonly onOpenComments: (post: SocialPost) => void;
  readonly onToggleBookmark: (postId: string) => void;
  readonly onImportRoutine: (
    post: SocialPost,
    payload: SocialRoutinePayload,
  ) => void;
  readonly onChangeVisibility: (
    postId: string,
    visibility: SessionVisibility,
  ) => void;
  readonly onDeletePost: (postId: string) => void;
  readonly onReportPost: (post: SocialPost) => void;
  readonly onHideAuthor: (post: SocialPost) => void;
}

function triggerHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function SocialPostCard({
  post,
  weightUnit,
  hapticsEnabled,
  isRoutineImported,
  onToggleLike,
  onOpenComments,
  onToggleBookmark,
  onImportRoutine,
  onChangeVisibility,
  onDeletePost,
  onReportPost,
  onHideAuthor,
}: SocialPostCardProps) {
  const { theme } = useAppTheme();
  const [exercisesExpanded, setExercisesExpanded] = useState(false);
  const [avatarFailedUri, setAvatarFailedUri] = useState<string | null>(null);

  const workoutPayload =
    post.postType === 'workout' ? parseWorkoutPayload(post.payloadJson) : null;
  const routinePayload =
    post.postType === 'routine' ? parseRoutinePayload(post.payloadJson) : null;
  const progressPayload =
    post.postType === 'progress'
      ? parseProgressPayload(post.payloadJson)
      : null;

  const hasValidAvatar =
    post.authorAvatarUri !== null &&
    post.authorAvatarUri.length > 0 &&
    avatarFailedUri !== post.authorAvatarUri;
  const initials = getProfileInitials(post.authorName, post.authorUsername);
  const relativeTime = formatRelativePostTime(post.createdAt);

  const handleOpenPostMenu = () => {
    triggerHaptic(hapticsEnabled);

    if (post.isOwn) {
      const options: ActionSheetOption[] = [
        {
          label: 'Cambia visibilità',
          onPress: () => {
            const visibilityOptions: ActionSheetOption[] =
              SESSION_VISIBILITY_OPTIONS.map((opt) => ({
                label:
                  opt.value === post.visibility
                    ? `${opt.label} (Attuale)`
                    : opt.label,
                onPress: () => {
                  if (opt.value !== post.visibility) {
                    onChangeVisibility(post.id, opt.value);
                  }
                },
              }));

            showNativeActionMenu({
              title: 'Visibilità post',
              options: visibilityOptions,
            });
          },
        },
        {
          label: 'Elimina post',
          destructive: true,
          onPress: () => {
            Alert.alert(
              'Elimina post',
              'Vuoi eliminare definitivamente questo post dal Feed? Le tue sedute nello storico resteranno intatte.',
              [
                { text: 'Annulla', style: 'cancel' },
                {
                  text: 'Elimina',
                  style: 'destructive',
                  onPress: () => onDeletePost(post.id),
                },
              ],
            );
          },
        },
      ];

      showNativeActionMenu({
        title: 'Opzioni post',
        options,
      });
      return;
    }

    const otherOptions: ActionSheetOption[] = [
      {
        label: 'Segnala contenuto',
        onPress: () => onReportPost(post),
      },
      {
        label: `Nascondi @${post.authorUsername}`,
        destructive: true,
        onPress: () => {
          Alert.alert(
            'Nascondi utente',
            `Non vedrai più i post di @${post.authorUsername} nel tuo Feed.`,
            [
              { text: 'Annulla', style: 'cancel' },
              {
                text: 'Nascondi',
                style: 'destructive',
                onPress: () => onHideAuthor(post),
              },
            ],
          );
        },
      },
    ];

    showNativeActionMenu({
      title: `@${post.authorUsername}`,
      options: otherOptions,
    });
  };

  return (
    <SurfaceCard style={styles.card}>
      {/* Author Header */}
      <View style={styles.headerRow}>
        <View
          style={[
            styles.avatarCircle,
            {
              backgroundColor: theme.brand.soft,
              borderColor: theme.brand.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          {hasValidAvatar && post.authorAvatarUri ? (
            <Image
              source={{ uri: post.authorAvatarUri }}
              style={styles.avatarImage}
              resizeMode="cover"
              onError={() => setAvatarFailedUri(post.authorAvatarUri)}
            />
          ) : (
            <Text
              style={[
                styles.avatarInitials,
                { color: theme.brand.accentText },
              ]}
            >
              {initials || 'AH'}
            </Text>
          )}
        </View>

        <View style={styles.authorMetaCol}>
          <View style={styles.authorTopLine}>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                typography.body,
                styles.authorName,
                { color: theme.text.primary },
              ]}
            >
              {post.authorName}
            </Text>

            {post.isOwn ? (
              <View
                style={[
                  styles.visibilityBadge,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <AppSymbol
                  name={getSessionVisibilityIcon(post.visibility)}
                  size={10}
                  color={theme.text.secondary}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.microSubtle,
                    styles.visibilityBadgeText,
                    { color: theme.text.secondary },
                  ]}
                >
                  {getSessionVisibilityLabel(post.visibility)}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.authorSubLine}>
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.secondary }]}
            >
              @{post.authorUsername}
            </Text>
            <Text style={[typography.caption, { color: theme.text.muted }]}>
              ·
            </Text>
            <MonoText variant="caption" color={theme.text.muted}>
              {relativeTime}
            </MonoText>
          </View>

          {post.gymName ? (
            <View style={styles.gymLine}>
              <AppSymbol
                name="mappin.and.ellipse"
                size={11}
                color={theme.text.muted}
                weight="semibold"
              />
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  typography.microSubtle,
                  styles.gymText,
                  { color: theme.text.muted },
                ]}
              >
                {post.gymName}
              </Text>
            </View>
          ) : null}
        </View>

        <Pressable
          onPress={handleOpenPostMenu}
          accessibilityRole="button"
          accessibilityLabel={`Opzioni post di ${post.authorName}`}
          style={({ pressed }) => [
            styles.menuButton,
            {
              backgroundColor: theme.surface.cardSubtle,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <AppSymbol
            name="ellipsis"
            size={15}
            color={theme.text.secondary}
            weight="semibold"
          />
        </Pressable>
      </View>

      {/* Post Body — Workout */}
      {post.postType === 'workout' && workoutPayload ? (
        <View style={styles.bodyStack}>
          {post.photoUri ? (
            <View
              style={[
                styles.postPhotoFrame,
                {
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <ProgressPhotoImage
                uri={post.photoUri}
                resizeMode="cover"
                allowDownscaling={false}
                style={styles.postPhoto}
              />
            </View>
          ) : null}

          <Text
            style={[
              typography.cardTitle,
              styles.workoutTitle,
              { color: theme.text.primary },
            ]}
          >
            {workoutPayload.title}
          </Text>

          {post.caption.length > 0 ? (
            <Text
              style={[
                typography.body,
                styles.captionText,
                { color: theme.text.secondary },
              ]}
            >
              {post.caption}
            </Text>
          ) : null}

          {/* 4-KPI Compact Grid */}
          <View
            style={[
              styles.kpiStrip,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.kpiCell}>
              <Text
                numberOfLines={1}
                style={[typography.microSubtle, { color: theme.text.muted }]}
              >
                Durata
              </Text>
              <MonoText
                variant="caption"
                color={theme.text.primary}
                style={styles.kpiValue}
                numberOfLines={1}
              >
                {formatDurationCompact(workoutPayload.durationSec)}
              </MonoText>
            </View>

            <View
              style={[
                styles.kpiDivider,
                { backgroundColor: theme.surface.divider },
              ]}
            />

            <View style={styles.kpiCell}>
              <Text
                numberOfLines={1}
                style={[typography.microSubtle, { color: theme.text.muted }]}
              >
                Volume
              </Text>
              <MonoText
                variant="caption"
                color={theme.text.primary}
                style={styles.kpiValue}
                numberOfLines={1}
              >
                {formatVolumeCompact(workoutPayload.totalVolumeKg, weightUnit)}
              </MonoText>
            </View>

            <View
              style={[
                styles.kpiDivider,
                { backgroundColor: theme.surface.divider },
              ]}
            />

            <View style={styles.kpiCell}>
              <Text
                numberOfLines={1}
                style={[typography.microSubtle, { color: theme.text.muted }]}
              >
                Serie
              </Text>
              <MonoText
                variant="caption"
                color={theme.text.primary}
                style={styles.kpiValue}
                numberOfLines={1}
              >
                {workoutPayload.workingSetsCount}
              </MonoText>
            </View>

            <View
              style={[
                styles.kpiDivider,
                { backgroundColor: theme.surface.divider },
              ]}
            />

            <View style={styles.kpiCell}>
              <Text
                numberOfLines={1}
                style={[typography.microSubtle, { color: theme.text.muted }]}
              >
                PR
              </Text>
              <MonoText
                variant="caption"
                color={
                  workoutPayload.prCount > 0
                    ? theme.accent.pr
                    : theme.text.primary
                }
                style={styles.kpiValue}
                numberOfLines={1}
              >
                {workoutPayload.prCount}
              </MonoText>
            </View>
          </View>

          {/* Expandable Exercises */}
          {workoutPayload.exercises.length > 0 ? (
            <View style={styles.exercisesWrap}>
              <Pressable
                onPress={() => {
                  triggerHaptic(hapticsEnabled);
                  setExercisesExpanded((prev) => !prev);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: exercisesExpanded }}
                accessibilityLabel={
                  exercisesExpanded
                    ? 'Nascondi esercizi della seduta'
                    : `Mostra ${workoutPayload.exercises.length} esercizi della seduta`
                }
                style={({ pressed }) => [
                  styles.expandExercisesBtn,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    styles.expandExercisesLabel,
                    { color: theme.brand.accentText },
                  ]}
                >
                  {exercisesExpanded
                    ? 'Nascondi esercizi'
                    : `Mostra esercizi (${workoutPayload.exercises.length})`}
                </Text>
                <AppSymbol
                  name={exercisesExpanded ? 'chevron.up' : 'chevron.down'}
                  size={12}
                  color={theme.brand.accentText}
                  weight="bold"
                />
              </Pressable>

              {exercisesExpanded ? (
                <View
                  style={[
                    styles.exercisesListBox,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  {workoutPayload.exercises.map((ex, idx) => {
                    const topSetText =
                      ex.topWeightKg !== null && ex.topReps !== null
                        ? `${formatWeight(ex.topWeightKg, weightUnit)} × ${ex.topReps}`
                        : ex.topReps !== null
                          ? `${ex.topReps} rip`
                          : null;
                    return (
                      <View
                        key={`${post.id}_ex_${idx}`}
                        style={[
                          styles.exerciseRow,
                          idx > 0 && {
                            borderTopColor: theme.surface.divider,
                            borderTopWidth: theme.surface.borderWidth,
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          ellipsizeMode="tail"
                          style={[
                            typography.caption,
                            styles.exerciseRowName,
                            { color: theme.text.primary },
                          ]}
                        >
                          {ex.name}
                        </Text>
                        <MonoText variant="microSubtle" color={theme.text.secondary}>
                          {ex.workingSetsCount} serie
                          {topSetText ? ` · ${topSetText}` : ''}
                        </MonoText>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Post Body — Routine */}
      {post.postType === 'routine' && routinePayload ? (
        <View style={styles.bodyStack}>
          {post.caption.length > 0 ? (
            <Text
              style={[
                typography.body,
                styles.captionText,
                { color: theme.text.secondary },
              ]}
            >
              {post.caption}
            </Text>
          ) : null}

          <View
            style={[
              styles.routineBox,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.brand.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.routineBoxHeader}>
              <View
                style={[
                  styles.routineIconCircle,
                  { backgroundColor: theme.brand.soft },
                ]}
              >
                <AppSymbol
                  name="rectangle.stack"
                  size={15}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
              </View>

              <View style={styles.routineTitleCol}>
                <Text
                  style={[
                    typography.cardTitle,
                    styles.routineNameText,
                    { color: theme.text.primary },
                  ]}
                >
                  {routinePayload.name}
                </Text>
                <MonoText variant="microSubtle" color={theme.brand.accentText}>
                  {routinePayload.daysPerWeek} gg/sett ·{' '}
                  {routinePayload.days.length}{' '}
                  {routinePayload.days.length === 1 ? 'seduta' : 'sedute'}
                </MonoText>
              </View>
            </View>

            {routinePayload.description ? (
              <Text
                numberOfLines={2}
                style={[
                  typography.caption,
                  styles.routineDescription,
                  { color: theme.text.secondary },
                ]}
              >
                {routinePayload.description}
              </Text>
            ) : null}

            <View style={styles.routineDaysList}>
              {routinePayload.days.slice(0, 4).map((day, idx) => {
                const firstExercises = day.exercises
                  .slice(0, 3)
                  .map(
                    (ex) =>
                      `${ex.name} ${ex.setsCount}×${formatRepRangeLabel(ex.repsMin, ex.repsMax)}`,
                  )
                  .join(' · ');
                return (
                  <View
                    key={`${post.id}_day_${idx}`}
                    style={[
                      styles.routineDayRow,
                      idx > 0 && {
                        borderTopColor: theme.surface.divider,
                        borderTopWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        styles.routineDayName,
                        { color: theme.text.primary },
                      ]}
                    >
                      {day.name}
                    </Text>
                    <Text
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      {firstExercises}
                    </Text>
                  </View>
                );
              })}
            </View>

            <Pressable
              onPress={() => {
                if (isRoutineImported) {
                  return;
                }
                triggerHaptic(hapticsEnabled);
                onImportRoutine(post, routinePayload);
              }}
              disabled={isRoutineImported}
              accessibilityRole="button"
              accessibilityState={{ disabled: isRoutineImported }}
              accessibilityLabel={
                isRoutineImported
                  ? `Scheda ${routinePayload.name} già salvata`
                  : `Salva scheda ${routinePayload.name} in Schede`
              }
              style={({ pressed }) => [
                styles.importRoutineBtn,
                isRoutineImported
                  ? {
                      backgroundColor: theme.accent.positiveSoft,
                      borderColor: theme.accent.positive,
                      borderWidth: theme.surface.borderWidth,
                    }
                  : {
                      backgroundColor: theme.button.primaryBg,
                      opacity: pressed ? 0.85 : 1,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
              ]}
            >
              <AppSymbol
                name={
                  isRoutineImported
                    ? 'checkmark.circle.fill'
                    : 'square.and.arrow.down'
                }
                size={15}
                color={
                  isRoutineImported
                    ? theme.accent.positive
                    : theme.button.primaryText
                }
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.importRoutineLabel,
                  {
                    color: isRoutineImported
                      ? theme.accent.positive
                      : theme.button.primaryText,
                  },
                ]}
              >
                {isRoutineImported ? 'Salvata' : 'Salva in Schede'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Post Body — Progress / PR */}
      {post.postType === 'progress' && progressPayload ? (
        <View style={styles.bodyStack}>
          <View
            style={[
              styles.progressBanner,
              {
                backgroundColor: theme.accent.prSoft,
                borderColor: theme.accent.pr,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.progressTopRow}>
              <AppSymbol
                name="trophy.fill"
                size={16}
                color={theme.accent.pr}
                weight="semibold"
              />
              <Text
                numberOfLines={2}
                style={[
                  typography.body,
                  styles.progressHeadline,
                  { color: theme.text.primary },
                ]}
              >
                {progressPayload.headline}
              </Text>
            </View>

            <View style={styles.progressMetricsRow}>
              <View
                style={[
                  styles.progressMetricPill,
                  {
                    backgroundColor: theme.surface.card,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <Text
                  style={[typography.microSubtle, { color: theme.text.muted }]}
                >
                  {progressPayload.metricLabel}
                </Text>
                <MonoText
                  variant="body"
                  color={theme.accent.pr}
                  style={styles.progressMetricVal}
                >
                  {progressPayload.metricValue}
                </MonoText>
              </View>

              {progressPayload.secondaryValue ? (
                <View
                  style={[
                    styles.progressMetricPill,
                    {
                      backgroundColor: theme.surface.card,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.microSubtle,
                      { color: theme.text.muted },
                    ]}
                  >
                    {progressPayload.secondaryLabel ?? 'STIMA'}
                  </Text>
                  <MonoText
                    variant="body"
                    color={theme.text.primary}
                    style={styles.progressMetricVal}
                  >
                    {progressPayload.secondaryValue}
                  </MonoText>
                </View>
              ) : null}
            </View>
          </View>

          {post.photoUri ? (
            <View
              style={[
                styles.postPhotoFrame,
                {
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <ProgressPhotoImage
                uri={post.photoUri}
                resizeMode="cover"
                allowDownscaling={false}
                style={styles.postPhoto}
              />
            </View>
          ) : null}

          {post.caption.length > 0 ? (
            <Text
              style={[
                typography.body,
                styles.captionText,
                { color: theme.text.secondary },
              ]}
            >
              {post.caption}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Post Body — Note / Discussion */}
      {post.postType === 'note' ? (
        <View style={styles.bodyStack}>
          {post.caption.length > 0 ? (
            <Text
              style={[
                typography.body,
                styles.noteText,
                { color: theme.text.primary },
              ]}
            >
              {post.caption}
            </Text>
          ) : null}

          {post.photoUri ? (
            <View
              style={[
                styles.postPhotoFrame,
                {
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <ProgressPhotoImage
                uri={post.photoUri}
                resizeMode="cover"
                allowDownscaling={false}
                style={styles.postPhoto}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Footer Actions */}
      <View
        style={[
          styles.footerRow,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <View style={styles.footerLeftGroup}>
          <Pressable
            onPress={() => {
              triggerHaptic(hapticsEnabled);
              onToggleLike(post.id);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: post.likedByMe }}
            accessibilityLabel={`Spinta, ${post.likesCount}`}
            style={({ pressed }) => [
              styles.footerActionBtn,
              post.likedByMe && { backgroundColor: theme.brand.soft },
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <AppSymbol
              name={post.likedByMe ? 'bolt.fill' : 'bolt'}
              size={16}
              color={
                post.likedByMe ? theme.brand.primary : theme.text.secondary
              }
              weight="semibold"
            />
            <MonoText
              variant="caption"
              color={
                post.likedByMe ? theme.brand.accentText : theme.text.secondary
              }
              style={styles.footerCountLabel}
            >
              {post.likesCount}
            </MonoText>
          </Pressable>

          <Pressable
            onPress={() => {
              triggerHaptic(hapticsEnabled);
              onOpenComments(post);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Commenti, ${post.commentsCount}`}
            style={({ pressed }) => [
              styles.footerActionBtn,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <AppSymbol
              name="bubble.left"
              size={15}
              color={theme.text.secondary}
              weight="semibold"
            />
            <MonoText
              variant="caption"
              color={theme.text.secondary}
              style={styles.footerCountLabel}
            >
              {post.commentsCount}
            </MonoText>
          </Pressable>
        </View>

        <Pressable
          onPress={() => {
            triggerHaptic(hapticsEnabled);
            onToggleBookmark(post.id);
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: post.bookmarkedByMe }}
          accessibilityLabel={
            post.bookmarkedByMe ? 'Rimuovi dai salvati' : 'Salva nei segnalibri'
          }
          style={({ pressed }) => [
            styles.bookmarkBtn,
            post.bookmarkedByMe && { backgroundColor: theme.brand.soft },
            { opacity: pressed ? 0.72 : 1 },
          ]}
        >
          <AppSymbol
            name={post.bookmarkedByMe ? 'bookmark.fill' : 'bookmark'}
            size={15}
            color={
              post.bookmarkedByMe ? theme.brand.primary : theme.text.secondary
            }
            weight="semibold"
          />
        </Pressable>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    ...continuousCurve,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  authorMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  authorTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  authorName: {
    fontWeight: '600',
    flexShrink: 1,
  },
  visibilityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  visibilityBadgeText: {
    fontWeight: '600',
  },
  authorSubLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  gymLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  gymText: {
    flexShrink: 1,
  },
  menuButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bodyStack: {
    gap: spacing.sm + 2,
  },
  postPhotoFrame: {
    width: '100%',
    height: 208,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    overflow: 'hidden',
  },
  postPhoto: {
    width: '100%',
    height: '100%',
  },
  workoutTitle: {
    letterSpacing: -0.2,
  },
  captionText: {
    lineHeight: 21,
  },
  noteText: {
    lineHeight: 22,
  },
  kpiStrip: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
  },
  kpiCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  kpiValue: {
    fontWeight: '700',
  },
  kpiDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  exercisesWrap: {
    gap: spacing.sm,
  },
  expandExercisesBtn: {
    minHeight: touchTargets.min,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  expandExercisesLabel: {
    fontWeight: '600',
  },
  exercisesListBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  exerciseRow: {
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exerciseRowName: {
    flex: 1,
    fontWeight: '500',
  },
  routineBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  routineBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  routineIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  routineTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  routineNameText: {
    fontSize: 16,
    lineHeight: 21,
  },
  routineDescription: {
    lineHeight: 19,
  },
  routineDaysList: {
    gap: 2,
  },
  routineDayRow: {
    paddingVertical: spacing.xs + 3,
    gap: 2,
  },
  routineDayName: {
    fontWeight: '600',
  },
  importRoutineBtn: {
    minHeight: touchTargets.min,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: spacing.md,
    marginTop: spacing.xs,
  },
  importRoutineLabel: {
    fontWeight: '700',
  },
  progressBanner: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressHeadline: {
    flex: 1,
    fontWeight: '700',
  },
  progressMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressMetricPill: {
    flex: 1,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  progressMetricVal: {
    fontWeight: '700',
  },
  footerRow: {
    paddingTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  footerActionBtn: {
    minHeight: touchTargets.min,
    minWidth: 64,
    paddingHorizontal: spacing.sm + 4,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerCountLabel: {
    fontWeight: '600',
  },
  bookmarkBtn: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
