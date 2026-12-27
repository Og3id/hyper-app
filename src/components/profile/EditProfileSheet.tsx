import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  GymHelpButton,
  GymInfoDialog,
  GymPickerSheet,
} from '@/components/common/GymPickerSheet';
import { AppSymbol } from '@/components/ui/AppSymbol';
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
import {
  getProfileInitials,
  hasUnsavedUserProfileChanges,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_HOME_GYM_LENGTH,
  MAX_USERNAME_LENGTH,
  normalizeUsername,
  USER_PROFILE_GOAL_OPTIONS,
  validateUserProfile,
  type UserProfile,
  type UserProfileDraft,
  type UserProfileGoal,
} from '@/domain/userProfile';
import {
  pickAvatarFromSource,
  promptAvatarActionSheet,
} from '@/services/avatarStorage';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useProfileStore } from '@/store/profileStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

const GOAL_SEGMENT_OPTIONS: readonly SlidingSegmentedOption<UserProfileGoal>[] =
  USER_PROFILE_GOAL_OPTIONS.map((item) => ({
    value: item.value,
    label: item.shortLabel,
    accessibilityLabel: `Obiettivo ${item.label}`,
  }));

function triggerLightHaptic(enabled: boolean): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

function triggerNotificationHaptic(
  enabled: boolean,
  type: Haptics.NotificationFeedbackType,
): void {
  if (!enabled || Platform.OS === 'web') {
    return;
  }
  Haptics.notificationAsync(type).catch(() => {});
}

export interface EditProfileSheetProps {
  readonly visible: boolean;
  readonly profile: UserProfile;
  readonly hapticsEnabled: boolean;
  readonly onClose: () => void;
}

interface EditProfileSheetContentProps {
  readonly profile: UserProfile;
  readonly hapticsEnabled: boolean;
  readonly onClose: () => void;
  readonly onRegisterDismissAttempt: (handler: (() => void) | null) => void;
}

function EditProfileSheetContent({
  profile,
  hapticsEnabled,
  onClose,
  onRegisterDismissAttempt,
}: EditProfileSheetContentProps) {
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const saveProfile = useProfileStore((state) => state.saveProfile);
  const showToast = useUiPreviewStore((state) => state.showToast);

  const [initialDraft] = useState<UserProfileDraft>(() => ({
    displayName: profile.displayName,
    username: profile.username,
    bio: profile.bio,
    avatarUri: profile.avatarUri,
    homeGym: profile.homeGym,
    goal: profile.goal,
    isPrivate: profile.isPrivate,
    showWeightInPosts: profile.showWeightInPosts,
  }));

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUri, setAvatarUri] = useState<string | null>(profile.avatarUri);
  const [avatarFailedUri, setAvatarFailedUri] = useState<string | null>(null);
  const [homeGym, setHomeGym] = useState(profile.homeGym ?? '');
  const [goal, setGoal] = useState<UserProfileGoal>(profile.goal);
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate);
  const [showWeightInPosts, setShowWeightInPosts] = useState(
    profile.showWeightInPosts,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'displayName' | 'username' | 'bio', string>>
  >({});
  const [gymPickerOpen, setGymPickerOpen] = useState(false);
  const [gymInfoOpen, setGymInfoOpen] = useState(false);
  const [isPickingAvatar, setIsPickingAvatar] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const currentDraft: UserProfileDraft = {
    displayName,
    username,
    bio,
    avatarUri,
    homeGym: homeGym.trim().length > 0 ? homeGym : null,
    goal,
    isPrivate,
    showWeightInPosts,
  };

  const isDirty = hasUnsavedUserProfileChanges(initialDraft, currentDraft);
  const isDirtyRef = useRef(isDirty);
  const isSavingRef = useRef(isSaving);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    isSavingRef.current = isSaving;
  }, [isSaving]);

  const handleRequestDismiss = useCallback(() => {
    if (isSavingRef.current) {
      return;
    }
    Keyboard.dismiss();
    if (!isDirtyRef.current) {
      triggerLightHaptic(hapticsEnabled);
      onClose();
      return;
    }
    Alert.alert(
      'Modifiche non salvate',
      'Vuoi scartare le modifiche al tuo profilo?',
      [
        { text: 'Continua a modificare', style: 'cancel' },
        {
          text: 'Scarta',
          style: 'destructive',
          onPress: () => {
            triggerLightHaptic(hapticsEnabled);
            onClose();
          },
        },
      ],
    );
  }, [hapticsEnabled, onClose]);

  useEffect(() => {
    onRegisterDismissAttempt(handleRequestDismiss);
    return () => {
      onRegisterDismissAttempt(null);
    };
  }, [handleRequestDismiss, onRegisterDismissAttempt]);

  const handlePickFromSource = async (source: 'camera' | 'library') => {
    if (isPickingAvatar || isSaving) {
      return;
    }
    Keyboard.dismiss();
    setIsPickingAvatar(true);
    try {
      const result = await pickAvatarFromSource(source);
      if (result.status === 'picked') {
        setAvatarUri(result.uri);
        setAvatarFailedUri(null);
        setErrorMessage(null);
        triggerLightHaptic(hapticsEnabled);
      } else if (result.status === 'denied' || result.status === 'error') {
        Alert.alert('Foto profilo', result.message);
      }
    } finally {
      setIsPickingAvatar(false);
    }
  };

  const handlePressAvatarActions = () => {
    if (isPickingAvatar || isSaving) {
      return;
    }
    Keyboard.dismiss();
    triggerLightHaptic(hapticsEnabled);
    promptAvatarActionSheet({
      hasAvatar: avatarUri !== null && avatarUri.length > 0,
      onSelectSource: (source) => {
        void handlePickFromSource(source);
      },
      onRemoveAvatar: () => {
        triggerLightHaptic(hapticsEnabled);
        setAvatarUri(null);
        setAvatarFailedUri(null);
      },
    });
  };

  const handleSave = async () => {
    if (isSaving) {
      return;
    }

    const nextFieldErrors: Partial<
      Record<'displayName' | 'username' | 'bio', string>
    > = {};

    const nameMod = moderateText(displayName, 'display_name');
    if (!nameMod.ok) {
      nextFieldErrors.displayName =
        nameMod.message ??
        'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.';
    }

    const strippedUsername = username.trim().replace(/^@+/, '');
    if (strippedUsername.length > 0) {
      const userMod = moderateText(strippedUsername, 'username');
      if (!userMod.ok) {
        nextFieldErrors.username =
          userMod.message ?? 'Questo username è riservato o non consentito.';
      }
    }

    const bioMod = moderateText(bio, 'bio');
    if (!bioMod.ok) {
      nextFieldErrors.bio =
        bioMod.message ??
        'Il testo contiene termini non consentiti online. Modificalo prima di pubblicare.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorMessage(
        nextFieldErrors.displayName ??
          nextFieldErrors.username ??
          nextFieldErrors.bio ??
          'Controlla i campi evidenziati prima di salvare.',
      );
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Warning,
      );
      return;
    }

    const validation = validateUserProfile(currentDraft);
    if (!validation.ok) {
      if (
        validation.field === 'displayName' ||
        validation.field === 'username' ||
        validation.field === 'bio'
      ) {
        setFieldErrors({ [validation.field]: validation.error });
      }
      setErrorMessage(validation.error);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Warning,
      );
      return;
    }

    Keyboard.dismiss();
    setFieldErrors({});
    setErrorMessage(null);
    setIsSaving(true);

    try {
      await saveProfile(currentDraft);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Success,
      );
      showToast({
        title: 'Profilo aggiornato',
        subtitle:
          validation.value.username.length > 0
            ? `@${validation.value.username}`
            : validation.value.displayName || 'Preferenze salvate',
        symbol: 'person.crop.circle.fill',
        tone: 'positive',
      });
      onClose();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Impossibile salvare il profilo.';
      setErrorMessage(msg);
      triggerNotificationHaptic(
        hapticsEnabled,
        Haptics.NotificationFeedbackType.Error,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const hasVisibleAvatar =
    avatarUri !== null &&
    avatarUri.length > 0 &&
    avatarFailedUri !== avatarUri;
  const liveInitials = getProfileInitials(displayName, username);
  const normalizedPreview = normalizeUsername(username);
  const strippedUsernameLen = username.trim().replace(/^@+/, '').length;

  const inputSurfaceStyle = {
    backgroundColor: theme.surface.cardSubtle,
    borderColor: theme.surface.border,
    borderWidth: theme.surface.borderWidth,
    color: theme.text.primary,
  };

  return (
    <View style={styles.sheetInner}>
      {/* Drag Header */}
      <RootSheetDragHeader
        onDismiss={handleRequestDismiss}
        snapBackOnDismiss={isDirty}
        style={styles.dragHeader}
      >
        <View style={styles.grabberWrap}>
          <View
            style={[
              styles.grabber,
              { backgroundColor: theme.surface.borderHighlight },
            ]}
          />
        </View>

        <View style={styles.headerRow}>
          <View style={styles.headerTextBlock}>
            <Text style={[typography.h2, { color: theme.text.primary }]}>
              Modifica profilo
            </Text>
            <Text style={[typography.caption, { color: theme.text.secondary }]}>
              Identità, obiettivo e privacy locale
            </Text>
          </View>

          <Pressable
            onPress={handleRequestDismiss}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel="Chiudi modifica profilo"
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: theme.surface.cardSubtle,
                opacity: isSaving ? 0.45 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <AppSymbol
              name="xmark"
              size={15}
              color={theme.text.primary}
              weight="semibold"
            />
          </Pressable>
        </View>
      </RootSheetDragHeader>

      {/* Scrollable Body */}
      <ScrollView
        scrollEnabled={!isSegmentedInteracting}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Avatar Section */}
        <View style={styles.avatarSection}>
          <Pressable
            onPress={handlePressAvatarActions}
            disabled={isPickingAvatar || isSaving}
            accessibilityRole="button"
            accessibilityLabel="Cambia foto profilo"
            style={({ pressed }) => [
              styles.avatarPickerWrap,
              { opacity: pressed ? 0.84 : 1 },
            ]}
          >
            <View
              style={[
                styles.avatarCircleLarge,
                {
                  backgroundColor: theme.brand.soft,
                  borderColor: hasVisibleAvatar
                    ? theme.surface.borderHighlight
                    : theme.brand.border,
                  borderWidth: theme.surface.borderWidth,
                },
              ]}
            >
              {isPickingAvatar ? (
                <ActivityIndicator size="small" color={theme.brand.primary} />
              ) : hasVisibleAvatar && avatarUri ? (
                <Image
                  key={avatarUri}
                  source={{ uri: avatarUri }}
                  style={styles.avatarImage}
                  resizeMode="cover"
                  onError={() => setAvatarFailedUri(avatarUri)}
                />
              ) : liveInitials.length > 0 ? (
                <Text
                  style={[
                    styles.avatarInitialsLarge,
                    { color: theme.brand.accentText },
                  ]}
                >
                  {liveInitials}
                </Text>
              ) : (
                <AppSymbol
                  name="person.fill"
                  size={34}
                  color={theme.brand.accentText}
                  weight="semibold"
                />
              )}
            </View>

            <View
              style={[
                styles.avatarCameraBadge,
                {
                  backgroundColor: theme.brand.primary,
                  borderColor: theme.overlay.sheetSurface,
                },
              ]}
            >
              <AppSymbol
                name="camera.fill"
                size={13}
                color={theme.brand.onPrimary}
                weight="semibold"
              />
            </View>
          </Pressable>

          <View style={styles.avatarActionsRow}>
            <Pressable
              onPress={handlePressAvatarActions}
              disabled={isPickingAvatar || isSaving}
              accessibilityRole="button"
              accessibilityLabel="Cambia foto profilo"
              style={({ pressed }) => [
                styles.avatarActionPill,
                {
                  backgroundColor: theme.surface.cardSubtle,
                  borderColor: theme.surface.border,
                  borderWidth: theme.surface.borderWidth,
                  opacity: pressed ? 0.76 : 1,
                },
              ]}
            >
              <AppSymbol
                name="photo.on.rectangle"
                size={13}
                color={theme.brand.accentText}
                weight="semibold"
              />
              <Text
                style={[
                  typography.caption,
                  styles.avatarActionLabel,
                  { color: theme.brand.accentText },
                ]}
              >
                {hasVisibleAvatar ? 'Cambia foto' : 'Aggiungi foto'}
              </Text>
            </Pressable>

            {hasVisibleAvatar ? (
              <Pressable
                onPress={() => {
                  triggerLightHaptic(hapticsEnabled);
                  setAvatarUri(null);
                  setAvatarFailedUri(null);
                }}
                disabled={isPickingAvatar || isSaving}
                accessibilityRole="button"
                accessibilityLabel="Rimuovi foto profilo"
                style={({ pressed }) => [
                  styles.avatarActionPill,
                  {
                    backgroundColor: theme.accent.dangerSoft,
                    borderColor: theme.surface.border,
                    borderWidth: theme.surface.borderWidth,
                    opacity: pressed ? 0.76 : 1,
                  },
                ]}
              >
                <AppSymbol
                  name="trash"
                  size={13}
                  color={theme.accent.danger}
                  weight="semibold"
                />
                <Text
                  style={[
                    typography.caption,
                    styles.avatarActionLabel,
                    { color: theme.accent.danger },
                  ]}
                >
                  Rimuovi foto
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Nome */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldLabelRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              NOME
            </Text>
            <MonoText variant="microSubtle" color={theme.text.muted}>
              {displayName.trim().length}/{MAX_DISPLAY_NAME_LENGTH}
            </MonoText>
          </View>
          <TextInput
            value={displayName}
            onChangeText={(text) => {
              setDisplayName(text);
              if (fieldErrors.displayName) {
                setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
              }
              if (errorMessage) {
                setErrorMessage(null);
              }
            }}
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            placeholder="Es. Marco Rossi"
            placeholderTextColor={theme.text.muted}
            autoCapitalize="words"
            accessibilityLabel="Nome visualizzato"
            style={[
              styles.textInput,
              inputSurfaceStyle,
              fieldErrors.displayName && { borderColor: theme.accent.danger },
            ]}
          />
          {fieldErrors.displayName ? (
            <Text
              style={[
                typography.microSubtle,
                styles.inlineFieldError,
                { color: theme.accent.danger },
              ]}
            >
              {fieldErrors.displayName}
            </Text>
          ) : null}
        </View>

        {/* Username */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldLabelRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              USERNAME
            </Text>
            <MonoText variant="microSubtle" color={theme.text.muted}>
              {strippedUsernameLen}/{MAX_USERNAME_LENGTH}
            </MonoText>
          </View>

          <View
            style={[
              styles.usernameInputWrap,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: fieldErrors.username
                  ? theme.accent.danger
                  : theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                styles.atPrefix,
                { color: theme.text.muted },
              ]}
            >
              @
            </Text>
            <TextInput
              value={username}
              onChangeText={(text) => {
                setUsername(text.replace(/^@+/, ''));
                if (fieldErrors.username) {
                  setFieldErrors((prev) => ({ ...prev, username: undefined }));
                }
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              maxLength={MAX_USERNAME_LENGTH}
              placeholder="marco.rossi"
              placeholderTextColor={theme.text.muted}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Username"
              style={[styles.usernameInput, { color: theme.text.primary }]}
            />
          </View>

          {fieldErrors.username ? (
            <Text
              style={[
                typography.microSubtle,
                styles.inlineFieldError,
                { color: theme.accent.danger },
              ]}
            >
              {fieldErrors.username}
            </Text>
          ) : normalizedPreview.length > 0 ? (
            <Text
              numberOfLines={1}
              style={[typography.microSubtle, { color: theme.text.secondary }]}
            >
              Anteprima: @{normalizedPreview}
            </Text>
          ) : (
            <Text style={[typography.microSubtle, { color: theme.text.muted }]}>
              3–24 caratteri · lettere minuscole, numeri, . o _
            </Text>
          )}
        </View>

        {/* Bio */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldLabelRow}>
            <Text style={[typography.micro, { color: theme.text.secondary }]}>
              BIO
            </Text>
            <MonoText variant="microSubtle" color={theme.text.muted}>
              {bio.trim().length}/{MAX_BIO_LENGTH}
            </MonoText>
          </View>
          <TextInput
            value={bio}
            onChangeText={(text) => {
              setBio(text);
              if (fieldErrors.bio) {
                setFieldErrors((prev) => ({ ...prev, bio: undefined }));
              }
              if (errorMessage) {
                setErrorMessage(null);
              }
            }}
            maxLength={MAX_BIO_LENGTH}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            placeholder="Racconta il tuo stile di allenamento o i tuoi obiettivi..."
            placeholderTextColor={theme.text.muted}
            accessibilityLabel="Bio profilo"
            style={[
              styles.bioInput,
              inputSurfaceStyle,
              fieldErrors.bio && { borderColor: theme.accent.danger },
            ]}
          />
          {fieldErrors.bio ? (
            <Text
              style={[
                typography.microSubtle,
                styles.inlineFieldError,
                { color: theme.accent.danger },
              ]}
            >
              {fieldErrors.bio}
            </Text>
          ) : null}
        </View>

        {/* Palestra abituale */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldLabelRow}>
            <View style={styles.labelWithHelp}>
              <Text style={[typography.micro, { color: theme.text.secondary }]}>
                PALESTRA ABITUALE
              </Text>
              <GymHelpButton
                onPress={() => {
                  Keyboard.dismiss();
                  triggerLightHaptic(hapticsEnabled);
                  setGymInfoOpen(true);
                }}
              />
            </View>
          </View>

          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              triggerLightHaptic(hapticsEnabled);
              setGymPickerOpen(true);
            }}
            disabled={isSaving}
            accessibilityRole="button"
            accessibilityLabel={
              homeGym.trim().length > 0
                ? `Palestra abituale ${homeGym}. Tocca per cambiare`
                : 'Seleziona palestra abituale o Palestra da casa'
            }
            style={({ pressed }) => [
              styles.gymPickerTrigger,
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
                isHomeGymName(homeGym) ? 'house.fill' : 'mappin.and.ellipse'
              }
              size={16}
              color={
                homeGym.trim().length > 0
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
                  color:
                    homeGym.trim().length > 0
                      ? theme.text.primary
                      : theme.text.muted,
                },
              ]}
            >
              {homeGym.trim().length > 0
                ? homeGym.trim()
                : 'Seleziona palestra o Palestra da casa'}
            </Text>
            <AppSymbol
              name="chevron.right"
              size={14}
              color={theme.text.muted}
              weight="semibold"
            />
          </Pressable>
          <Text style={[typography.microSubtle, { color: theme.text.muted }]}>
            Solo palestre verificate o Palestra da casa · proposta nel riepilogo
            fine allenamento.
          </Text>
        </View>

        {/* Obiettivo */}
        <View style={styles.fieldGroup}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            OBIETTIVO
          </Text>
          <SlidingSegmentedControl
            options={GOAL_SEGMENT_OPTIONS}
            value={goal}
            onChange={setGoal}
            size="md"
            surface="subtle"
            hapticsEnabled={hapticsEnabled}
            accessibilityRole="radiogroup"
            itemAccessibilityRole="radio"
          />
        </View>

        {/* Privacy online */}
        <View style={styles.fieldGroup}>
          <Text style={[typography.micro, { color: theme.text.secondary }]}>
            PRIVACY ONLINE
          </Text>

          <View
            style={[
              styles.privacyCard,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={styles.switchTextBlock}>
                <View style={styles.switchTitleLine}>
                  <AppSymbol
                    name="lock.fill"
                    size={13}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Profilo privato
                  </Text>
                </View>
                <Text
                  style={[
                    typography.microSubtle,
                    styles.switchCaption,
                    { color: theme.text.secondary },
                  ]}
                >
                  Solo gli amici approvati vedranno i tuoi post quando sarà
                  attivo l&apos;online.
                </Text>
              </View>

              <Switch
                value={isPrivate}
                onValueChange={(next) => {
                  triggerLightHaptic(hapticsEnabled);
                  setIsPrivate(next);
                }}
                trackColor={{
                  false: theme.surface.borderHighlight,
                  true: theme.brand.primary,
                }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Profilo privato"
              />
            </View>

            <View
              style={[
                styles.switchDivider,
                { backgroundColor: theme.surface.divider },
              ]}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchTextBlock}>
                <View style={styles.switchTitleLine}>
                  <AppSymbol
                    name="scalemass"
                    size={13}
                    color={theme.text.primary}
                    weight="semibold"
                  />
                  <Text style={[typography.body, { color: theme.text.primary }]}>
                    Mostra peso corporeo nei post
                  </Text>
                </View>
                <Text
                  style={[
                    typography.microSubtle,
                    styles.switchCaption,
                    { color: theme.text.secondary },
                  ]}
                >
                  Disattivato per default a tutela della tua privacy.
                </Text>
              </View>

              <Switch
                value={showWeightInPosts}
                onValueChange={(next) => {
                  triggerLightHaptic(hapticsEnabled);
                  setShowWeightInPosts(next);
                }}
                trackColor={{
                  false: theme.surface.borderHighlight,
                  true: theme.brand.primary,
                }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Mostra peso corporeo nei post"
              />
            </View>
          </View>
        </View>

        {/* Inline Validation Error */}
        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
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
                styles.errorText,
                { color: theme.accent.danger },
              ]}
            >
              {errorMessage}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Primary Save Footer */}
      <View
        style={[
          styles.footer,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            void handleSave();
          }}
          disabled={isSaving || isPickingAvatar}
          accessibilityRole="button"
          accessibilityLabel="Salva profilo"
          style={({ pressed }) => [
            styles.saveButton,
            {
              backgroundColor: theme.button.primaryBg,
              opacity:
                isSaving || isPickingAvatar ? 0.6 : pressed ? 0.86 : 1,
              transform: [{ scale: pressed ? 0.985 : 1 }],
            },
          ]}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color={theme.button.primaryText} />
          ) : (
            <Text
              style={[
                typography.body,
                styles.saveButtonLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Salva profilo
            </Text>
          )}
        </Pressable>
      </View>

      <GymPickerSheet
        visible={gymPickerOpen}
        selectedGymName={homeGym.trim().length > 0 ? homeGym.trim() : null}
        hapticsEnabled={hapticsEnabled}
        zIndex={96}
        onSelectGym={(nextGym) => {
          setHomeGym(
            nextGym ? nextGym.trim().slice(0, MAX_HOME_GYM_LENGTH) : '',
          );
          if (errorMessage) {
            setErrorMessage(null);
          }
        }}
        onClose={() => setGymPickerOpen(false)}
      />

      <GymInfoDialog
        visible={gymInfoOpen}
        zIndex={112}
        onClose={() => setGymInfoOpen(false)}
      />
    </View>
  );
}

export function EditProfileSheet({
  visible,
  profile,
  hapticsEnabled,
  onClose,
}: EditProfileSheetProps) {
  const dismissAttemptRef = useRef<(() => void) | null>(null);

  const registerDismissAttempt = useCallback((handler: (() => void) | null) => {
    dismissAttemptRef.current = handler;
  }, []);

  const handlePortalRequestClose = useCallback(() => {
    if (dismissAttemptRef.current) {
      dismissAttemptRef.current();
      return;
    }
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  return (
    <RootSheetPortal
      visible={visible}
      variant="sheet"
      avoidKeyboard
      onRequestClose={handlePortalRequestClose}
      backdropAccessibilityLabel="Chiudi modifica profilo"
      zIndex={65}
      maxHeight="92%"
    >
      {visible ? (
        <EditProfileSheetContent
          key={profile.updatedAt}
          profile={profile}
          hapticsEnabled={hapticsEnabled}
          onClose={onClose}
          onRegisterDismissAttempt={registerDismissAttempt}
        />
      ) : null}
    </RootSheetPortal>
  );
}

const styles = StyleSheet.create({
  sheetInner: {
    width: '100%',
    maxHeight: '100%',
  },
  dragHeader: {
    width: '100%',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.sm,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerTextBlock: {
    flex: 1,
    gap: 2,
  },
  closeButton: {
    width: touchTargets.min,
    height: touchTargets.min,
    borderRadius: touchTargets.min / 2,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  avatarSection: {
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarPickerWrap: {
    position: 'relative',
  },
  avatarCircleLarge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    ...continuousCurve,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitialsLarge: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  avatarCameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  avatarActionPill: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  avatarActionLabel: {
    fontWeight: '600',
  },
  fieldGroup: {
    gap: spacing.xs + 2,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  labelWithHelp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  inlineFieldError: {
    lineHeight: 17,
  },
  gymPickerTrigger: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  gymPickerValue: {
    flex: 1,
    fontWeight: '500',
  },
  textInput: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  },
  usernameInputWrap: {
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  atPrefix: {
    fontWeight: '700',
  },
  usernameInput: {
    flex: 1,
    minHeight: touchTargets.min,
    paddingVertical: spacing.sm + 2,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  },
  bioInput: {
    minHeight: 88,
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  },
  privacyCard: {
    borderRadius: radii.cardCompact,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  switchRow: {
    minHeight: touchTargets.sessionControl + 12,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  switchTextBlock: {
    flex: 1,
    gap: 3,
  },
  switchTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  switchCaption: {
    lineHeight: 16,
  },
  switchDivider: {
    height: StyleSheet.hairlineWidth,
  },
  errorBanner: {
    borderRadius: radii.input,
    ...continuousCurve,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  errorText: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  saveButton: {
    width: '100%',
    minHeight: touchTargets.sessionControl,
    borderRadius: radii.pill,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  saveButtonLabel: {
    fontWeight: '700',
  },
});
