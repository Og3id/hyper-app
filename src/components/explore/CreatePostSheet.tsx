import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  GYM_INFO_HINT_POINTS,
  GymPickerSheet,
} from '@/components/common/GymPickerSheet';
import {
  formatDurationCompact,
  formatShortDateNumeric,
} from '@/components/history/historyHelpers';
import { ProgressPhotoImage } from '@/components/profile/ProgressPhotoImage';
import { VISIBILITY_INFO_HINT_POINTS } from '@/components/session/FinishSessionModal';
import { AppSymbol } from '@/components/ui/AppSymbol';
import { InfoHintButton } from '@/components/ui/InfoHintButton';
import {
  KeyboardAwareScrollView,
  KeyboardAwareTextInput,
} from '@/components/ui/KeyboardAwareScrollView';
import { MonoText } from '@/components/ui/MonoText';
import {
  RootSheetDragHeader,
  RootSheetPortal,
} from '@/components/ui/RootSheetPortal';
import {
  SlidingSegmentedControl,
  type SlidingSegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import { moderateText } from '@/domain/contentModeration';
import { isHomeGymName } from '@/domain/gymFilter';
import { formatVolumeCompact } from '@/domain/profileStats';
import {
  normalizeGymName,
  SESSION_VISIBILITY_OPTIONS,
  type SessionVisibility,
} from '@/domain/sessionMetadata';
import {
  buildRoutinePayloadFromSelection,
  MAX_SOCIAL_CAPTION_LENGTH,
  resolveAuthorIdentity,
  type SocialWorkoutPayload,
} from '@/domain/socialFeed';
import { getProfileInitials } from '@/domain/userProfile';
import {
  pickSocialPhotoFromSource,
  promptSocialPhotoSource,
} from '@/services/socialPhotoStorage';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useProfileStore } from '@/store/profileStore';
import { useRoutineStore } from '@/store/routineStore';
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
import type { RoutineDetail } from '@/types/domain';

type ComposerMode = 'note' | 'workout' | 'routine';

const COMPOSER_MODE_OPTIONS: readonly SlidingSegmentedOption<ComposerMode>[] = [
  { value: 'note', label: 'Post', accessibilityLabel: 'Tipo Post libero' },
  {
    value: 'workout',
    label: 'Allenamento',
    accessibilityLabel: 'Tipo Allenamento',
  },
  { value: 'routine', label: 'Scheda', accessibilityLabel: 'Tipo Scheda' },
] as const;

const VISIBILITY_OPTIONS: readonly SlidingSegmentedOption<SessionVisibility>[] =
  [
    {
      value: 'public',
      label: 'Pubblica',
      accessibilityLabel: 'Visibilità Pubblica',
    },
    {
      value: 'friends',
      label: 'Amici',
      accessibilityLabel: 'Visibilità Amici',
    },
    {
      value: 'private',
      label: 'Privata',
      accessibilityLabel: 'Visibilità Privata',
    },
  ] as const;

interface ShareableRoutineItem {
  readonly key: string;
  readonly kind: 'folder' | 'routine';
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly routineIds: readonly string[];
}

export interface CreatePostSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly onPublished?: () => void;
}

export function CreatePostSheet({
  visible,
  onClose,
  onPublished,
}: CreatePostSheetProps) {
  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      maxHeight="90%"
      onRequestClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
      backdropAccessibilityLabel="Chiudi nuovo post"
    >
      <CreatePostSheetContent onClose={onClose} onPublished={onPublished} />
    </RootSheetPortal>
  );
}

function CreatePostSheetContent({
  onClose,
  onPublished,
}: {
  readonly onClose: () => void;
  readonly onPublished?: () => void;
}) {
  const { theme, isHighContrast } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const profile = useProfileStore((state) => state.profile);
  const weightUnit = useSettingsStore((state) => state.settings.weight_unit);
  const hapticsEnabled = useSettingsStore(
    (state) => state.settings.haptics_enabled,
  );
  const lastGymName = useSettingsStore((state) => state.settings.last_gym_name);

  const folders = useRoutineStore((state) => state.folders);
  const routines = useRoutineStore((state) => state.routines);
  const loadRoutineDetail = useRoutineStore((state) => state.loadRoutineDetail);

  const recentSessions = useSocialStore(
    (state) => state.recentSessionsForComposer,
  );
  const isLoadingSessions = useSocialStore(
    (state) => state.isLoadingRecentSessions,
  );
  const loadRecentSessionsForComposer = useSocialStore(
    (state) => state.loadRecentSessionsForComposer,
  );
  const createPost = useSocialStore((state) => state.createPost);

  const suggestedGym = profile.homeGym || lastGymName || null;
  const authorIdentity = resolveAuthorIdentity(profile);
  const initials = getProfileInitials(
    authorIdentity.authorName,
    authorIdentity.authorUsername,
  );

  const [mode, setMode] = useState<ComposerMode>('note');
  const [caption, setCaption] = useState('');
  const [gymInput, setGymInput] = useState<string>(
    () => profile.homeGym || lastGymName || '',
  );
  const [visibility, setVisibility] = useState<SessionVisibility>(() =>
    profile.isPrivate ? 'friends' : 'public',
  );
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isPickingPhoto, setIsPickingPhoto] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [selectedRoutineKey, setSelectedRoutineKey] = useState<string | null>(
    null,
  );
  const [gymPickerOpen, setGymPickerOpen] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  // Build selectable schedules (folders with >=1 routine, plus standalone routines)
  const shareableRoutines: ShareableRoutineItem[] = [];
  for (const folder of folders) {
    const folderRoutines = routines.filter((r) => r.folderId === folder.id);
    if (folderRoutines.length > 0) {
      const totalEx = folderRoutines.reduce(
        (acc, r) => acc + r.exerciseCount,
        0,
      );
      shareableRoutines.push({
        key: `folder:${folder.id}`,
        kind: 'folder',
        id: folder.id,
        title: folder.name,
        subtitle: `${folderRoutines.length} ${folderRoutines.length === 1 ? 'seduta' : 'sedute'} · ${totalEx} esercizi`,
        routineIds: folderRoutines.map((r) => r.id),
      });
    }
  }
  for (const routine of routines) {
    if (routine.exerciseCount > 0) {
      shareableRoutines.push({
        key: `routine:${routine.id}`,
        kind: 'routine',
        id: routine.id,
        title: routine.name,
        subtitle: `${routine.exerciseCount} esercizi · ${routine.workingSetsCount} serie allenanti`,
        routineIds: [routine.id],
      });
    }
  }

  useEffect(() => {
    void loadRecentSessionsForComposer(10);
  }, [loadRecentSessionsForComposer]);

  const effectiveSelectedSession =
    recentSessions.find((s) => s.id === selectedSessionId) ??
    recentSessions[0] ??
    null;

  const effectiveSelectedRoutineItem =
    shareableRoutines.find((r) => r.key === selectedRoutineKey) ??
    shareableRoutines[0] ??
    null;

  const handlePickPhoto = () => {
    if (isPickingPhoto || isPublishing) {
      return;
    }
    Keyboard.dismiss();
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setPhotoError(null);

    promptSocialPhotoSource({
      hasPhoto: Boolean(pendingPhotoUri),
      onSelect: (source) => {
        setIsPickingPhoto(true);
        void pickSocialPhotoFromSource(source)
          .then((result) => {
            if (result.status === 'picked') {
              setPendingPhotoUri(result.uri);
              setPhotoError(null);
            } else if (result.status === 'denied' || result.status === 'error') {
              setPhotoError(result.message);
            }
          })
          .finally(() => {
            setIsPickingPhoto(false);
          });
      },
      onRemove: () => {
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        setPendingPhotoUri(null);
        setPhotoError(null);
      },
    });
  };

  const canPublish = (() => {
    if (isPublishing || isPickingPhoto) {
      return false;
    }
    if (mode === 'note') {
      return caption.trim().length > 0 || pendingPhotoUri !== null;
    }
    if (mode === 'workout') {
      return effectiveSelectedSession !== null;
    }
    return effectiveSelectedRoutineItem !== null;
  })();

  const handlePublish = async () => {
    if (!canPublish) {
      return;
    }

    const captionCheck = moderateText(caption, 'post_caption');
    if (!captionCheck.ok) {
      setModerationError(
        captionCheck.message ??
          'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.',
      );
      if (hapticsEnabled && Platform.OS !== 'web') {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
      return;
    }

    if (mode === 'workout' && effectiveSelectedSession) {
      const titleCheck = moderateText(
        effectiveSelectedSession.title,
        'post_title',
      );
      if (!titleCheck.ok) {
        setModerationError(
          titleCheck.message ??
            "Il titolo dell'allenamento contiene termini non consentiti online.",
        );
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          ).catch(() => {});
        }
        return;
      }
    }

    if (mode === 'routine' && effectiveSelectedRoutineItem) {
      const routineTitleCheck = moderateText(
        effectiveSelectedRoutineItem.title,
        'post_title',
      );
      if (!routineTitleCheck.ok) {
        setModerationError(
          routineTitleCheck.message ??
            'Il titolo della scheda contiene termini non consentiti online.',
        );
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(
            Haptics.NotificationFeedbackType.Warning,
          ).catch(() => {});
        }
        return;
      }
    }

    setModerationError(null);
    Keyboard.dismiss();
    if (hapticsEnabled && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    setIsPublishing(true);

    try {
      if (mode === 'note') {
        await createPost({
          postType: 'note',
          visibility,
          caption: caption.trim(),
          gymName: normalizeGymName(gymInput),
          pendingPhotoUri,
        });
      } else if (mode === 'workout' && effectiveSelectedSession) {
        const workoutPayload: SocialWorkoutPayload = {
          kind: 'workout',
          sessionId: effectiveSelectedSession.id,
          title: effectiveSelectedSession.title,
          durationSec: effectiveSelectedSession.durationSec,
          totalVolumeKg: effectiveSelectedSession.totalVolumeKg,
          workingSetsCount: effectiveSelectedSession.workingSetsCount,
          prCount: effectiveSelectedSession.prCount,
          exercises: effectiveSelectedSession.exercises,
        };
        await createPost({
          postType: 'workout',
          visibility,
          caption: caption.trim(),
          gymName:
            effectiveSelectedSession.gymName ?? normalizeGymName(gymInput),
          existingPhotoUri: effectiveSelectedSession.photoUri,
          workoutPayload,
        });
      } else if (mode === 'routine' && effectiveSelectedRoutineItem) {
        const folder =
          effectiveSelectedRoutineItem.kind === 'folder'
            ? (folders.find((f) => f.id === effectiveSelectedRoutineItem.id) ??
              null)
            : null;
        const details: RoutineDetail[] = [];
        for (const rId of effectiveSelectedRoutineItem.routineIds) {
          const loaded = loadRoutineDetail(rId);
          if (loaded) {
            details.push(loaded);
          }
        }
        const routinePayload = buildRoutinePayloadFromSelection({
          folder,
          routines: details,
        });
        if (!routinePayload) {
          Alert.alert(
            'Scheda vuota',
            'La scheda selezionata non contiene esercizi condivisibili.',
          );
          setIsPublishing(false);
          return;
        }
        await createPost({
          postType: 'routine',
          visibility,
          caption: caption.trim(),
          gymName: normalizeGymName(gymInput),
          routinePayload,
        });
      }

      onPublished?.();
      onClose();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile pubblicare il post. Riprova.';
      Alert.alert('Errore', msg);
    } finally {
      setIsPublishing(false);
    }
  };

  const visibilityHint =
    SESSION_VISIBILITY_OPTIONS.find((opt) => opt.value === visibility)
      ?.caption ?? '';

  return (
      <View style={styles.container}>
        <RootSheetDragHeader
          onDismiss={() => {
            if (!isPublishing && !isPickingPhoto) {
              Keyboard.dismiss();
              onClose();
            }
          }}
          enabled={!isPublishing && !isPickingPhoto}
          style={[
            styles.dragHeader,
            { backgroundColor: theme.overlay.sheetSurface },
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
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Nuovo post
            </Text>

            <Pressable
              onPress={() => {
                if (!isPublishing && !isPickingPhoto) {
                  Keyboard.dismiss();
                  onClose();
                }
              }}
              accessibilityRole="button"
              accessibilityLabel="Chiudi compositore post"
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

          <SlidingSegmentedControl
            options={COMPOSER_MODE_OPTIONS}
            value={mode}
            onChange={(next) => {
              Keyboard.dismiss();
              setMode(next);
            }}
            size="md"
            surface="subtle"
            disabled={isPublishing}
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="tablist"
            itemAccessibilityRole="tab"
          />
        </RootSheetDragHeader>

        <KeyboardAwareScrollView
          scrollEnabled={!isSegmentedInteracting}
          keyboardPaddingMode="sheet"
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Author Identity Strip */}
          <Pressable
            accessible={false}
            onPress={Keyboard.dismiss}
            style={styles.authorStrip}
          >
            <View
              style={[
                styles.authorAvatar,
                {
                  backgroundColor: theme.brand.soft,
                  borderColor: theme.brand.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              {authorIdentity.authorAvatarUri ? (
                <Image
                  source={{ uri: authorIdentity.authorAvatarUri }}
                  style={styles.authorAvatarImg}
                  resizeMode="cover"
                />
              ) : (
                <Text
                  style={[
                    styles.authorAvatarText,
                    { color: theme.brand.accentText },
                  ]}
                >
                  {initials || 'AH'}
                </Text>
              )}
            </View>
            <View style={styles.authorTextCol}>
              <Text
                numberOfLines={1}
                style={[
                  typography.body,
                  styles.authorNameText,
                  { color: theme.text.primary },
                ]}
              >
                {authorIdentity.authorName}
              </Text>
              <Text
                numberOfLines={1}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                @{authorIdentity.authorUsername}
              </Text>
            </View>
          </Pressable>

          {/* MODE: WORKOUT SELECTOR */}
          {mode === 'workout' ? (
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.fieldLabel,
                  { color: theme.text.secondary },
                ]}
              >
                Seleziona una seduta completata
              </Text>

              {isLoadingSessions ? (
                <View style={styles.centerMiniState}>
                  <ActivityIndicator size="small" color={theme.brand.primary} />
                </View>
              ) : recentSessions.length === 0 ? (
                <View
                  style={[
                    styles.emptyPickerBox,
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
                      { color: theme.text.secondary },
                    ]}
                  >
                    Nessun allenamento completato salvato ancora. Completa una
                    seduta per condividerla nel Feed.
                  </Text>
                </View>
              ) : (
                <>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.horizontalPickerRow}
                  >
                    {recentSessions.map((session) => {
                      const isSelected =
                        effectiveSelectedSession?.id === session.id;
                      return (
                        <Pressable
                          key={session.id}
                          onPress={() => {
                            Keyboard.dismiss();
                            setSelectedSessionId(session.id);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          style={({ pressed }) => [
                            styles.pickerCardChip,
                            {
                              backgroundColor: isSelected
                                ? theme.brand.soft
                                : theme.surface.cardSubtle,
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
                              styles.pickerChipTitle,
                              {
                                color: isSelected
                                  ? theme.brand.accentText
                                  : theme.text.primary,
                              },
                            ]}
                          >
                            {session.title}
                          </Text>
                          <MonoText
                            variant="microSubtle"
                            color={theme.text.secondary}
                          >
                            {formatShortDateNumeric(session.startedAtMs)} ·{' '}
                            {formatDurationCompact(session.durationSec)}
                          </MonoText>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {effectiveSelectedSession ? (
                    <View
                      style={[
                        styles.previewCard,
                        {
                          backgroundColor: theme.surface.cardSubtle,
                          borderColor: theme.surface.border,
                          borderWidth: theme.surface.borderWidth,
                        },
                      ]}
                    >
                      {effectiveSelectedSession.photoUri ? (
                        <View style={styles.previewPhotoWrap}>
                          <ProgressPhotoImage
                            uri={effectiveSelectedSession.photoUri}
                            resizeMode="cover"
                            style={styles.previewPhoto}
                          />
                        </View>
                      ) : null}

                      <Text
                        numberOfLines={1}
                        style={[
                          typography.body,
                          styles.previewTitle,
                          { color: theme.text.primary },
                        ]}
                      >
                        {effectiveSelectedSession.title}
                      </Text>

                      <View style={styles.previewKpiRow}>
                        <MonoText variant="caption" color={theme.text.secondary}>
                          {formatDurationCompact(
                            effectiveSelectedSession.durationSec,
                          )}
                        </MonoText>
                        <Text style={{ color: theme.text.muted }}>·</Text>
                        <MonoText variant="caption" color={theme.text.secondary}>
                          {formatVolumeCompact(
                            effectiveSelectedSession.totalVolumeKg,
                            weightUnit,
                          )}
                        </MonoText>
                        <Text style={{ color: theme.text.muted }}>·</Text>
                        <MonoText variant="caption" color={theme.text.secondary}>
                          {effectiveSelectedSession.workingSetsCount} serie
                        </MonoText>
                        {effectiveSelectedSession.prCount > 0 ? (
                          <>
                            <Text style={{ color: theme.text.muted }}>·</Text>
                            <MonoText variant="caption" color={theme.accent.pr}>
                              {effectiveSelectedSession.prCount} PR
                            </MonoText>
                          </>
                        ) : null}
                      </View>
                    </View>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {/* MODE: ROUTINE SELECTOR */}
          {mode === 'routine' ? (
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.fieldLabel,
                  { color: theme.text.secondary },
                ]}
              >
                Seleziona una scheda o seduta da condividere
              </Text>

              {shareableRoutines.length === 0 ? (
                <View
                  style={[
                    styles.emptyPickerBox,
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
                      { color: theme.text.secondary },
                    ]}
                  >
                    Crea almeno una seduta con esercizi in Esplora → Schede per
                    poterla condividere nel Feed.
                  </Text>
                </View>
              ) : (
                <View style={styles.routineSelectList}>
                  {shareableRoutines.map((item) => {
                    const isSelected =
                      effectiveSelectedRoutineItem?.key === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => {
                          Keyboard.dismiss();
                          setSelectedRoutineKey(item.key);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        style={({ pressed }) => [
                          styles.routineSelectRow,
                          {
                            backgroundColor: isSelected
                              ? theme.brand.soft
                              : theme.surface.cardSubtle,
                            borderColor: isSelected
                              ? theme.brand.primary
                              : theme.surface.border,
                            borderWidth: theme.surface.borderWidth,
                            opacity: pressed ? 0.8 : 1,
                          },
                        ]}
                      >
                        <AppSymbol
                          name={
                            item.kind === 'folder'
                              ? 'folder.fill'
                              : 'rectangle.stack'
                          }
                          size={16}
                          color={
                            isSelected
                              ? theme.brand.accentText
                              : theme.text.secondary
                          }
                          weight="semibold"
                        />
                        <View style={styles.routineSelectMeta}>
                          <Text
                            numberOfLines={1}
                            style={[
                              typography.body,
                              styles.pickerChipTitle,
                              {
                                color: isSelected
                                  ? theme.brand.accentText
                                  : theme.text.primary,
                              },
                            ]}
                          >
                            {item.title}
                          </Text>
                          <MonoText
                            variant="microSubtle"
                            color={theme.text.secondary}
                          >
                            {item.subtitle}
                          </MonoText>
                        </View>
                        {isSelected ? (
                          <AppSymbol
                            name="checkmark.circle.fill"
                            size={18}
                            color={theme.brand.primary}
                            weight="semibold"
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ) : null}

          {/* Caption Field */}
          <View style={styles.sectionBlock}>
            <View style={styles.labelWithCounter}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.fieldLabel,
                  { color: theme.text.secondary },
                ]}
              >
                {mode === 'note' ? 'Testo del post' : 'Didascalia (opzionale)'}
              </Text>
              <MonoText variant="microSubtle" color={theme.text.muted}>
                {caption.length}/{MAX_SOCIAL_CAPTION_LENGTH}
              </MonoText>
            </View>

            <View
              style={[
                styles.captionInputBox,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              <KeyboardAwareTextInput
                value={caption}
                onChangeText={(text) => {
                  setCaption(text);
                  if (moderationError) {
                    setModerationError(null);
                  }
                }}
                placeholder={
                  mode === 'note'
                    ? 'Condividi un aggiornamento, una progressione o una domanda tecnica...'
                    : mode === 'workout'
                      ? 'Aggiungi una nota su carichi, sensazioni o RIR...'
                      : 'Spiega obiettivo, frequenza o note della scheda...'
                }
                placeholderTextColor={theme.text.muted}
                multiline
                maxLength={MAX_SOCIAL_CAPTION_LENGTH}
                editable={!isPublishing}
                textAlignVertical="top"
                accessibilityLabel="Testo del post"
                style={[
                  typography.body,
                  styles.captionTextInput,
                  { color: theme.text.primary },
                ]}
              />
            </View>

            {moderationError ? (
              <View
                style={[
                  styles.moderationErrorBanner,
                  {
                    backgroundColor: theme.accent.dangerSoft,
                    borderColor: theme.accent.danger,
                    borderWidth: theme.surface.borderWidth,
                  },
                ]}
              >
                <AppSymbol
                  name="exclamationmark.circle.fill"
                  size={15}
                  color={theme.accent.danger}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.moderationErrorText,
                    { color: theme.accent.danger },
                  ]}
                >
                  {moderationError}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Optional Photo (Post mode) */}
          {mode === 'note' ? (
            <View style={styles.sectionBlock}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.fieldLabel,
                  { color: theme.text.secondary },
                ]}
              >
                Foto (opzionale)
              </Text>

              {pendingPhotoUri ? (
                <Pressable
                  onPress={handlePickPhoto}
                  disabled={isPickingPhoto || isPublishing}
                  accessibilityRole="button"
                  accessibilityLabel="Gestisci foto allegata al post"
                  style={({ pressed }) => [
                    styles.photoPreviewRow,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed || isPickingPhoto ? 0.78 : 1,
                    },
                  ]}
                >
                  <View style={styles.photoThumbContainer}>
                    <View style={styles.photoThumbWrap}>
                      <ProgressPhotoImage
                        uri={pendingPhotoUri}
                        resizeMode="cover"
                        fallbackCompact
                        style={styles.photoThumb}
                      />
                    </View>
                    <View
                      style={[
                        styles.photoCornerBadge,
                        {
                          backgroundColor: theme.brand.primary,
                          borderColor: theme.surface.cardSubtle,
                        },
                      ]}
                    >
                      <AppSymbol
                        name="camera.fill"
                        size={10}
                        color={theme.brand.onPrimary}
                        weight="semibold"
                      />
                    </View>
                  </View>

                  <View style={styles.photoMetaCol}>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.caption,
                        styles.pickerChipTitle,
                        { color: theme.text.primary },
                      ]}
                    >
                      Foto allegata
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        typography.microSubtle,
                        { color: theme.text.secondary },
                      ]}
                    >
                      Tocca la foto per sostituirla o rimuoverla
                    </Text>
                  </View>

                  {isPickingPhoto ? (
                    <ActivityIndicator size="small" color={theme.text.primary} />
                  ) : null}
                </Pressable>
              ) : (
                <Pressable
                  onPress={handlePickPhoto}
                  disabled={isPickingPhoto || isPublishing}
                  accessibilityRole="button"
                  accessibilityLabel="Aggiungi foto al post"
                  style={({ pressed }) => [
                    styles.addPhotoBtn,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed || isPickingPhoto ? 0.72 : 1,
                    },
                  ]}
                >
                  {isPickingPhoto ? (
                    <ActivityIndicator size="small" color={theme.text.primary} />
                  ) : (
                    <AppSymbol
                      name="camera.fill"
                      size={15}
                      color={theme.brand.accentText}
                      weight="semibold"
                    />
                  )}
                  <Text
                    style={[
                      typography.caption,
                      styles.pickerChipTitle,
                      { color: theme.text.primary },
                    ]}
                  >
                    {isPickingPhoto ? 'Apertura...' : 'Aggiungi foto'}
                  </Text>
                </Pressable>
              )}

              {photoError ? (
                <Text
                  style={[
                    typography.microSubtle,
                    { color: theme.accent.warning },
                  ]}
                >
                  {photoError}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Optional Gym Picker (Post mode) */}
          {mode === 'note' ? (
            <View style={styles.sectionBlock}>
              <View style={styles.labelWithHelpRow}>
                <Text
                  style={[
                    typography.microSubtle,
                    styles.fieldLabel,
                    { color: theme.text.secondary },
                  ]}
                >
                  Palestra (opzionale)
                </Text>
                <InfoHintButton
                  title="Come funziona la palestra"
                  headerIcon="mappin.and.ellipse"
                  points={GYM_INFO_HINT_POINTS}
                  hapticsEnabled={hapticsEnabled}
                  zIndex={112}
                  accessibilityLabel="Come funziona la palestra"
                />
              </View>

              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setGymPickerOpen(true);
                }}
                disabled={isPublishing}
                accessibilityRole="button"
                accessibilityLabel={
                  normalizeGymName(gymInput)
                    ? `Palestra selezionata ${normalizeGymName(gymInput)}. Tocca per cambiare`
                    : 'Seleziona palestra verificata o Palestra da casa'
                }
                style={({ pressed }) => [
                  styles.gymInputWrap,
                  {
                    backgroundColor: theme.surface.cardSubtle,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name={
                    isHomeGymName(gymInput)
                      ? 'house.fill'
                      : 'mappin.and.ellipse'
                  }
                  size={15}
                  color={
                    normalizeGymName(gymInput)
                      ? theme.brand.accentText
                      : theme.text.secondary
                  }
                  weight="semibold"
                />
                <Text
                  numberOfLines={1}
                  style={[
                    typography.body,
                    styles.gymPickerValue,
                    {
                      color: normalizeGymName(gymInput)
                        ? theme.text.primary
                        : theme.text.muted,
                    },
                  ]}
                >
                  {normalizeGymName(gymInput) ??
                    'Seleziona palestra o Palestra da casa'}
                </Text>
                <AppSymbol
                  name="chevron.right"
                  size={13}
                  color={theme.text.muted}
                  weight="semibold"
                />
              </Pressable>

              {suggestedGym && normalizeGymName(gymInput) === null ? (
                <Pressable
                  onPress={() => setGymInput(suggestedGym)}
                  accessibilityRole="button"
                  accessibilityLabel={`Usa palestra ${suggestedGym}`}
                  style={({ pressed }) => [
                    styles.gymSuggestionChip,
                    {
                      backgroundColor: theme.brand.soft,
                      borderColor: theme.brand.border,
                      borderWidth: theme.surface.borderWidth,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <AppSymbol
                    name={
                      isHomeGymName(suggestedGym) ? 'house.fill' : 'building.2'
                    }
                    size={12}
                    color={theme.brand.accentText}
                    weight="semibold"
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      typography.caption,
                      { color: theme.brand.accentText, fontWeight: '600' },
                    ]}
                  >
                    {suggestedGym}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Visibility Selector */}
          <View style={styles.sectionBlock}>
            <View style={styles.labelWithHelpRow}>
              <Text
                style={[
                  typography.microSubtle,
                  styles.fieldLabel,
                  { color: theme.text.secondary },
                ]}
              >
                Visibilità
              </Text>
              <InfoHintButton
                title="Livelli di visibilità"
                headerIcon="globe"
                points={VISIBILITY_INFO_HINT_POINTS}
                hapticsEnabled={hapticsEnabled}
                size={14}
                zIndex={112}
                accessibilityLabel="Spiegazione livelli di visibilità"
              />
            </View>
            <SlidingSegmentedControl
              options={VISIBILITY_OPTIONS}
              value={visibility}
              onChange={(next) => {
                Keyboard.dismiss();
                setVisibility(next);
              }}
              size="md"
              surface="subtle"
              disabled={isPublishing}
              hapticsEnabled={hapticsEnabled}
              accessibilityRole="radiogroup"
              itemAccessibilityRole="radio"
            />
            {visibilityHint ? (
              <Text
                style={[typography.microSubtle, { color: theme.text.muted }]}
              >
                {visibilityHint}
              </Text>
            ) : null}
          </View>
        </KeyboardAwareScrollView>

        {/* Bottom Primary Publish CTA */}
        <View
          style={[
            styles.footerBar,
            {
              borderTopColor: theme.surface.divider,
              borderTopWidth: theme.surface.borderWidth,
              backgroundColor: theme.overlay.sheetSurface,
            },
          ]}
        >
          <Pressable
            onPress={() => void handlePublish()}
            disabled={!canPublish}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canPublish, busy: isPublishing }}
            accessibilityLabel="Pubblica post nel Feed"
            style={({ pressed }) => [
              styles.publishButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: !canPublish ? 0.4 : pressed ? 0.85 : 1,
                transform: [{ scale: pressed && canPublish ? 0.985 : 1 }],
              },
            ]}
          >
            {isPublishing ? (
              <ActivityIndicator size="small" color={theme.button.primaryText} />
            ) : null}
            <Text
              style={[
                typography.body,
                styles.publishButtonLabel,
                { color: theme.button.primaryText },
              ]}
            >
              {isPublishing ? 'Pubblicazione...' : 'Pubblica'}
            </Text>
          </Pressable>
        </View>

        <GymPickerSheet
          visible={gymPickerOpen}
          selectedGymName={normalizeGymName(gymInput)}
          hapticsEnabled={hapticsEnabled}
          zIndex={96}
          onSelectGym={(nextGym) => {
            setGymInput(nextGym ?? '');
          }}
          onClose={() => setGymPickerOpen(false)}
        />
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
    gap: spacing.md,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm,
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
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  authorStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  authorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    ...continuousCurve,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  authorAvatarImg: {
    width: '100%',
    height: '100%',
  },
  authorAvatarText: {
    fontSize: 13,
    fontWeight: '700',
  },
  authorTextCol: {
    flex: 1,
    minWidth: 0,
  },
  authorNameText: {
    fontWeight: '600',
  },
  sectionBlock: {
    gap: spacing.xs + 2,
  },
  fieldLabel: {
    fontWeight: '600',
  },
  labelWithCounter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  captionInputBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 108,
  },
  captionTextInput: {
    minHeight: 84,
    padding: 0,
  },
  centerMiniState: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  emptyPickerBox: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
  },
  horizontalPickerRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  pickerCardChip: {
    width: 172,
    minHeight: touchTargets.min + 12,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    justifyContent: 'center',
    gap: 2,
  },
  pickerChipTitle: {
    fontWeight: '600',
  },
  previewCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  previewPhotoWrap: {
    width: '100%',
    height: 132,
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
    marginBottom: spacing.xs,
  },
  previewPhoto: {
    width: '100%',
    height: '100%',
  },
  previewTitle: {
    fontWeight: '700',
  },
  previewKpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  routineSelectList: {
    gap: spacing.sm,
  },
  routineSelectRow: {
    minHeight: touchTargets.sessionControl + 8,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  routineSelectMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  photoPreviewRow: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  photoThumbContainer: {
    position: 'relative',
    flexShrink: 0,
  },
  photoThumbWrap: {
    width: 52,
    height: 52,
    borderRadius: radii.input,
    ...continuousCurve,
    overflow: 'hidden',
  },
  photoThumb: {
    width: '100%',
    height: '100%',
  },
  photoCornerBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoMetaCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  addPhotoBtn: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  gymInputWrap: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  gymPickerValue: {
    flex: 1,
  },
  labelWithHelpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  moderationErrorBanner: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  moderationErrorText: {
    flex: 1,
  },
  gymSuggestionChip: {
    alignSelf: 'flex-start',
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerBar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  publishButton: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  publishButtonLabel: {
    fontWeight: '700',
  },
});
