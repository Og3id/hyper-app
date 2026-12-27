import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { SurfaceCard } from '@/components/ui/SurfaceCard';
import {
  getProfileInitials,
  getUserProfileGoalIcon,
  getUserProfileGoalLabel,
  type UserProfile,
} from '@/domain/userProfile';
import { useAppTheme } from '@/store/themeStore';
import {
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
} from '@/theme/tokens';

export interface ProfileIdentityCardProps {
  readonly profile: UserProfile;
  readonly postsCount?: number;
  readonly followersCount?: number;
  readonly followingCount?: number;
  readonly onPressEdit: () => void;
}

interface AvatarImageProps {
  readonly uri: string;
  readonly onError: () => void;
}

function AvatarImage({ uri, onError }: AvatarImageProps) {
  return (
    <Image
      source={{ uri }}
      style={styles.avatarImage}
      resizeMode="cover"
      onError={onError}
    />
  );
}

export function ProfileIdentityCard({
  profile,
  postsCount = 0,
  followersCount = 0,
  followingCount = 0,
  onPressEdit,
}: ProfileIdentityCardProps) {
  const { theme } = useAppTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const hasValidAvatar =
    profile.avatarUri !== null &&
    profile.avatarUri.length > 0 &&
    failedUri !== profile.avatarUri;
  const initials = getProfileInitials(profile.displayName, profile.username);
  const displayName =
    profile.displayName.length > 0 ? profile.displayName : 'Il tuo profilo';
  const hasUsername = profile.username.length > 0;
  const hasBio = profile.bio.length > 0;
  const goalLabel = getUserProfileGoalLabel(profile.goal);
  const goalIcon = getUserProfileGoalIcon(profile.goal);

  return (
    <SurfaceCard>
      {/* Top Row: Avatar + Identity + Edit Button */}
      <View style={styles.topRow}>
        <Pressable
          onPress={onPressEdit}
          accessibilityRole="button"
          accessibilityLabel="Modifica foto e dettagli profilo"
          style={({ pressed }) => [
            styles.avatarFrame,
            {
              backgroundColor: theme.brand.soft,
              borderColor: hasValidAvatar
                ? theme.surface.borderHighlight
                : theme.brand.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.84 : 1,
            },
          ]}
        >
          {hasValidAvatar && profile.avatarUri ? (
            <AvatarImage
              key={profile.avatarUri}
              uri={profile.avatarUri}
              onError={() => setFailedUri(profile.avatarUri)}
            />
          ) : initials.length > 0 ? (
            <Text
              style={[
                styles.avatarInitials,
                { color: theme.brand.accentText },
              ]}
            >
              {initials}
            </Text>
          ) : (
            <AppSymbol
              name="person.fill"
              size={26}
              color={theme.brand.accentText}
              weight="semibold"
            />
          )}
        </Pressable>

        <View style={styles.identityBlock}>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[typography.cardTitle, { color: theme.text.primary }]}
          >
            {displayName}
          </Text>

          {hasUsername || profile.isPrivate ? (
            <View style={styles.handleRow}>
              {hasUsername ? (
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[
                    typography.caption,
                    styles.usernameText,
                    { color: theme.text.secondary },
                  ]}
                >
                  @{profile.username}
                </Text>
              ) : null}

              {profile.isPrivate ? (
                <View
                  style={[
                    styles.privatePill,
                    {
                      backgroundColor: theme.surface.cardSubtle,
                      borderColor: theme.surface.border,
                      borderWidth: theme.surface.borderWidth,
                    },
                  ]}
                >
                  <AppSymbol
                    name="lock.fill"
                    size={10}
                    color={theme.text.secondary}
                    weight="semibold"
                  />
                  <Text
                    style={[
                      typography.micro,
                      styles.privatePillText,
                      { color: theme.text.secondary },
                    ]}
                  >
                    Privato
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <Text
              numberOfLines={1}
              style={[typography.caption, { color: theme.text.muted }]}
            >
              Imposta nome, @username e palestra
            </Text>
          )}
        </View>

        <Pressable
          onPress={onPressEdit}
          accessibilityRole="button"
          accessibilityLabel="Modifica profilo"
          style={({ pressed }) => [
            styles.editButton,
            {
              backgroundColor: theme.surface.cardSubtle,
              borderColor: theme.surface.border,
              borderWidth: theme.surface.borderWidth,
              opacity: pressed ? 0.76 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            },
          ]}
        >
          <AppSymbol
            name="pencil"
            size={12}
            color={theme.text.primary}
            weight="semibold"
          />
          <Text
            style={[
              typography.caption,
              styles.editButtonLabel,
              { color: theme.text.primary },
            ]}
          >
            Modifica
          </Text>
        </Pressable>
      </View>

      {/* Optional Bio (max 2 lines) */}
      {hasBio ? (
        <Text
          numberOfLines={2}
          ellipsizeMode="tail"
          style={[
            typography.caption,
            styles.bioText,
            { color: theme.text.secondary },
          ]}
        >
          {profile.bio}
        </Text>
      ) : null}

      {/* Compact Metadata Row: Goal badge + Home Gym */}
      <View style={styles.metaRow}>
        <View
          style={[
            styles.goalBadge,
            {
              backgroundColor: theme.brand.soft,
              borderColor: theme.brand.border,
              borderWidth: theme.surface.borderWidth,
            },
          ]}
        >
          <AppSymbol
            name={goalIcon}
            size={11}
            color={theme.brand.accentText}
            weight="semibold"
          />
          <Text
            numberOfLines={1}
            style={[
              typography.micro,
              styles.goalBadgeLabel,
              { color: theme.brand.accentText },
            ]}
          >
            {goalLabel}
          </Text>
        </View>

        {profile.homeGym ? (
          <View
            style={[
              styles.gymChip,
              {
                backgroundColor: theme.surface.cardSubtle,
                borderColor: theme.surface.border,
                borderWidth: theme.surface.borderWidth,
              },
            ]}
          >
            <AppSymbol
              name="building.2"
              size={11}
              color={theme.text.secondary}
              weight="semibold"
            />
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                typography.micro,
                styles.gymChipLabel,
                { color: theme.text.secondary },
              ]}
            >
              {profile.homeGym}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Social Micro-Counters Row */}
      <View
        style={[
          styles.statsRow,
          {
            borderTopColor: theme.surface.divider,
            borderTopWidth: theme.surface.borderWidth,
          },
        ]}
      >
        <View style={styles.statCell}>
          <MonoText variant="h2" color={theme.text.primary}>
            {postsCount}
          </MonoText>
          <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
            Post
          </Text>
        </View>

        <View
          style={[
            styles.statDivider,
            { backgroundColor: theme.surface.divider },
          ]}
        />

        <View style={styles.statCell}>
          <MonoText variant="h2" color={theme.text.primary}>
            {followersCount}
          </MonoText>
          <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
            Follower
          </Text>
        </View>

        <View
          style={[
            styles.statDivider,
            { backgroundColor: theme.surface.divider },
          ]}
        />

        <View style={styles.statCell}>
          <MonoText variant="h2" color={theme.text.primary}>
            {followingCount}
          </MonoText>
          <Text style={[typography.microSubtle, { color: theme.text.secondary }]}>
            Seguiti
          </Text>
        </View>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatarFrame: {
    width: 60,
    height: 60,
    borderRadius: 30,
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
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  identityBlock: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  handleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  usernameText: {
    flexShrink: 1,
  },
  privatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  privatePillText: {
    letterSpacing: 0.2,
  },
  editButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    flexShrink: 0,
  },
  editButtonLabel: {
    fontWeight: '600',
  },
  bioText: {
    marginTop: spacing.md,
    lineHeight: 19,
  },
  metaRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  goalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
  },
  goalBadgeLabel: {
    letterSpacing: 0.2,
  },
  gymChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    ...continuousCurve,
    flexShrink: 1,
    maxWidth: '100%',
  },
  gymChipLabel: {
    flexShrink: 1,
    letterSpacing: 0.1,
  },
  statsRow: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
});
