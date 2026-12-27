import { create } from 'zustand';

import {
  getUserProfileAsync,
  upsertUserProfileAsync,
} from '@/db/repositories/userProfileRepository';
import {
  createDefaultUserProfile,
  validateUserProfile,
  type UserProfile,
  type UserProfileDraft,
} from '@/domain/userProfile';
import {
  deleteStoredAvatar,
  persistAvatarFile,
} from '@/services/avatarStorage';
import { useSettingsStore } from '@/store/settingsStore';

interface ProfileStoreState {
  profile: UserProfile;
  isHydrated: boolean;
  isLoading: boolean;

  hydrateProfile: () => Promise<UserProfile>;
  saveProfile: (draft: UserProfileDraft) => Promise<UserProfile>;
  clearAvatar: () => Promise<UserProfile>;
}

export const useProfileStore = create<ProfileStoreState>((set, get) => ({
  profile: createDefaultUserProfile(),
  isHydrated: false,
  isLoading: false,

  hydrateProfile: async () => {
    set({ isLoading: true });
    try {
      const loaded = await getUserProfileAsync();
      set({
        profile: loaded,
        isHydrated: true,
        isLoading: false,
      });

      // Keep settingsStore.last_gym_name pre-populated when a home gym is configured
      if (loaded.homeGym) {
        const settingsState = useSettingsStore.getState();
        if (!settingsState.settings.last_gym_name) {
          settingsState.setLastGymName(loaded.homeGym);
        }
      }

      return loaded;
    } catch {
      const fallback = createDefaultUserProfile();
      set({
        profile: fallback,
        isHydrated: true,
        isLoading: false,
      });
      return fallback;
    }
  },

  saveProfile: async (draft: UserProfileDraft) => {
    const validation = validateUserProfile(draft);
    if (!validation.ok) {
      throw new Error(validation.error);
    }

    const previousProfile = get().profile;
    const prevAvatarUri = previousProfile.avatarUri;
    let resolvedAvatarUri = validation.value.avatarUri;
    let newlyPersistedAvatarUri: string | null = null;

    if (resolvedAvatarUri && resolvedAvatarUri !== prevAvatarUri) {
      // Copy new picked avatar into persistent `profile/avatar_<ts>.jpg`
      // without deleting the old one until SQLite commit succeeds.
      resolvedAvatarUri = await persistAvatarFile(resolvedAvatarUri, null);
      newlyPersistedAvatarUri = resolvedAvatarUri;
    }

    try {
      const saved = await upsertUserProfileAsync({
        ...validation.value,
        avatarUri: resolvedAvatarUri,
      });

      // Clean up superseded or removed local avatar file after DB write succeeds
      if (prevAvatarUri && prevAvatarUri !== saved.avatarUri) {
        deleteStoredAvatar(prevAvatarUri);
      }

      set({
        profile: saved,
        isHydrated: true,
        isLoading: false,
      });

      // Keep `homeGym` synchronized with `settingsStore.last_gym_name` for R31 finish modal
      const settingsState = useSettingsStore.getState();
      if (saved.homeGym) {
        settingsState.setLastGymName(saved.homeGym);
      } else if (
        previousProfile.homeGym &&
        settingsState.settings.last_gym_name === previousProfile.homeGym
      ) {
        settingsState.setLastGymName(null);
      }

      return saved;
    } catch (error) {
      if (newlyPersistedAvatarUri) {
        deleteStoredAvatar(newlyPersistedAvatarUri);
      }
      throw error;
    }
  },

  clearAvatar: async () => {
    const current = get().profile;
    return get().saveProfile({
      displayName: current.displayName,
      username: current.username,
      bio: current.bio,
      avatarUri: null,
      homeGym: current.homeGym,
      goal: current.goal,
      isPrivate: current.isPrivate,
      showWeightInPosts: current.showWeightInPosts,
    });
  },
}));
