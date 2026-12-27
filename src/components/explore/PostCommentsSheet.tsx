import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import { moderateText } from '@/domain/contentModeration';
import {
  formatRelativePostTime,
  MAX_SOCIAL_COMMENT_LENGTH,
  type SocialComment,
  type SocialPost,
} from '@/domain/socialFeed';
import { getProfileInitials } from '@/domain/userProfile';
import { useSettingsStore } from '@/store/settingsStore';
import { useSocialStore } from '@/store/socialStore';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface PostCommentsSheetProps {
  readonly visible: boolean;
  readonly post: SocialPost | null;
  readonly onClose: () => void;
}

const EMPTY_COMMENTS: readonly SocialComment[] = [];

export function PostCommentsSheet({
  visible,
  post,
  onClose,
}: PostCommentsSheetProps) {
  return (
    <RootSheetPortal
      visible={visible && post !== null}
      variant="sheet"
      avoidKeyboard
      maxHeight="84%"
      onRequestClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
      backdropAccessibilityLabel="Chiudi commenti"
    >
      {post ? (
        <PostCommentsSheetContent
          key={post.id}
          post={post}
          onClose={onClose}
        />
      ) : null}
    </RootSheetPortal>
  );
}

function PostCommentsSheetContent({
  post,
  onClose,
}: {
  readonly post: SocialPost;
  readonly onClose: () => void;
}) {
  const { theme, isHighContrast } = useAppTheme();
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );

  const postId = post.id;
  const comments = useSocialStore(
    (state) => state.commentsByPostId[postId] ?? EMPTY_COMMENTS,
  );
  const isLoading = useSocialStore((state) =>
    Boolean(state.loadingCommentsByPostId[postId]),
  );
  const loadComments = useSocialStore((state) => state.loadComments);
  const addComment = useSocialStore((state) => state.addComment);

  const [draft, setDraft] = useState('');
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    void loadComments(postId);
  }, [postId, loadComments]);

  const trimmedDraft = draft.trim();
  const canSend = trimmedDraft.length > 0 && !isSending;

  const handleSend = async () => {
    if (!canSend) {
      return;
    }

    const moderation = moderateText(trimmedDraft, 'comment');
    if (!moderation.ok) {
      setModerationError(
        moderation.message ??
          'Il commento contiene termini non consentiti online. Modificalo prima di inviare.',
      );
      if (hapticsEnabled && Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
      return;
    }

    setModerationError(null);
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setIsSending(true);
    try {
      await addComment(postId, trimmedDraft);
      setDraft('');
      Keyboard.dismiss();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <View style={styles.container}>
        <RootSheetDragHeader
          onDismiss={() => {
            Keyboard.dismiss();
            onClose();
          }}
          style={[
            styles.dragHeader,
            {
              backgroundColor: theme.overlay.sheetSurface,
              borderBottomColor: theme.surface.divider,
              borderBottomWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <View style={styles.grabberWrap}>
            <View
              style={[
                styles.grabber,
                {
                  backgroundColor: isHighContrast
                    ? 'rgba(0, 0, 0, 0.28)'
                    : 'rgba(255, 255, 255, 0.36)',
                },
              ]}
            />
          </View>

          <Pressable
            accessible={false}
            onPress={Keyboard.dismiss}
            style={styles.headerRow}
          >
            <View style={styles.headerTitleGroup}>
              <Text style={[typography.h2, { color: theme.text.primary }]}>
                Commenti
              </Text>
              <MonoText variant="caption" color={theme.text.secondary}>
                {comments.length}
              </MonoText>
            </View>

            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel="Chiudi foglio commenti"
              style={({ pressed }) => [
                styles.closeButton,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <AppSymbol
                name="xmark"
                size={14}
                color={theme.text.secondary}
                weight="bold"
              />
            </Pressable>
          </Pressable>
        </RootSheetDragHeader>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {isLoading && comments.length === 0 ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="small" color={theme.brand.primary} />
            </View>
          ) : comments.length === 0 ? (
            <Pressable
              accessible={false}
              onPress={Keyboard.dismiss}
              style={styles.emptyBox}
            >
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: theme.surface.cardSubtle },
                ]}
              >
                <AppSymbol
                  name="text.bubble"
                  size={20}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </View>
              <Text style={[typography.body, { color: theme.text.primary }]}>
                Nessun commento ancora
              </Text>
              <Text
                style={[
                  typography.caption,
                  styles.emptySubtitle,
                  { color: theme.text.secondary },
                ]}
              >
                Scrivi una nota tecnica o una domanda per aprire la discussione.
              </Text>
            </Pressable>
          ) : (
            comments.map((comment, idx) => {
              const initials = getProfileInitials(
                comment.authorName,
                comment.authorUsername,
              );
              return (
                <View
                  key={comment.id}
                  style={[
                    styles.commentRow,
                    idx > 0 && {
                      borderTopColor: theme.surface.divider,
                      borderTopWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.commentAvatar,
                      {
                        backgroundColor: comment.isOwn
                          ? theme.brand.soft
                          : theme.surface.cardSubtle,
                        borderColor: comment.isOwn
                          ? theme.brand.border
                          : theme.surface.border,
                        borderWidth: theme.surface.borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.commentAvatarText,
                        {
                          color: comment.isOwn
                            ? theme.brand.accentText
                            : theme.text.secondary,
                        },
                      ]}
                    >
                      {initials || 'AH'}
                    </Text>
                  </View>

                  <View style={styles.commentBodyCol}>
                    <View style={styles.commentMetaRow}>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          styles.commentAuthor,
                          { color: theme.text.primary },
                        ]}
                      >
                        {comment.authorName}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          typography.microSubtle,
                          { color: theme.text.muted },
                        ]}
                      >
                        @{comment.authorUsername}
                      </Text>
                      <Text
                        style={[
                          typography.microSubtle,
                          { color: theme.text.muted },
                        ]}
                      >
                        ·
                      </Text>
                      <MonoText variant="microSubtle" color={theme.text.muted}>
                        {formatRelativePostTime(comment.createdAt)}
                      </MonoText>
                    </View>

                    <Text
                      style={[
                        typography.body,
                        styles.commentBodyText,
                        { color: theme.text.primary },
                      ]}
                    >
                      {comment.body}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Inline Moderation Feedback (preserves draft text so user can edit) */}
        {moderationError ? (
          <View
            style={[
              styles.moderationBanner,
              {
                backgroundColor: theme.accent.dangerSoft,
                borderTopColor: theme.accent.danger,
                borderTopWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="exclamationmark.circle.fill"
              size={14}
              color={theme.accent.danger}
              weight="semibold"
            />
            <Text
              style={[
                typography.microSubtle,
                styles.moderationBannerText,
                { color: theme.accent.danger },
              ]}
            >
              {moderationError}
            </Text>
          </View>
        ) : null}

        {/* Docked Comment Input Bar */}
        <View
          style={[
            styles.composerBar,
            {
              borderTopColor: theme.surface.divider,
              borderTopWidth: theme.surface.borderWidth,
              backgroundColor: theme.overlay.sheetSurface,
            },
          ]}
        >
          <View
            style={[
              styles.inputPill,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: moderationError
                  ? theme.accent.danger
                  : theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <TextInput
              value={draft}
              onChangeText={(text) => {
                setDraft(text);
                if (moderationError) {
                  setModerationError(null);
                }
              }}
              placeholder="Scrivi un commento..."
              placeholderTextColor={theme.text.muted}
              multiline
              maxLength={MAX_SOCIAL_COMMENT_LENGTH}
              editable={!isSending}
              accessibilityLabel="Scrivi un commento"
              style={[
                typography.body,
                styles.commentInput,
                { color: theme.text.primary },
              ]}
            />
          </View>

          <Pressable
            onPress={() => void handleSend()}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSend, busy: isSending }}
            accessibilityLabel="Invia commento"
            style={({ pressed }) => [
              styles.sendButton,
              {
                opacity: !canSend ? 0.35 : pressed ? 0.72 : 1,
                transform: [{ scale: pressed && canSend ? 0.94 : 1 }],
              },
            ]}
          >
            {isSending ? (
              <ActivityIndicator size="small" color={theme.brand.primary} />
            ) : (
              <AppSymbol
                name="arrow.up.circle.fill"
                size={34}
                color={theme.brand.primary}
                weight="semibold"
              />
            )}
          </Pressable>
        </View>
      </View>
  );
}

const styles = StyleSheet.create({
  container: {
    maxHeight: '100%',
    flexShrink: 1,
  },
  dragHeader: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  closeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    minHeight: 110,
    maxHeight: 420,
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    gap: spacing.sm,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    maxWidth: 260,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + 2,
    paddingVertical: spacing.md,
  },
  commentAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  commentAvatarText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
  },
  commentBodyCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  commentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  commentAuthor: {
    fontWeight: '600',
  },
  commentBodyText: {
    lineHeight: 20,
  },
  moderationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  moderationBannerText: {
    flex: 1,
    lineHeight: 16,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.xs,
  },
  inputPill: {
    flex: 1,
    minHeight: touchTargets.min,
    maxHeight: 108,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 10 : 6,
    justifyContent: 'center',
  },
  commentInput: {
    padding: 0,
    maxHeight: 84,
  },
  sendButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
