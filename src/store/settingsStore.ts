import { create } from 'zustand';

import {
  getAllSettings,
  setSetting,
} from '@/db/repositories/settingsRepository';
import {
  setBarbellTareForUnit,
  setPlatesForUnit,
  togglePlateForUnit,
} from '@/domain/plates';
import { normalizeGymName } from '@/domain/sessionMetadata';
import type { DistanceUnit, WeightUnit } from '@/domain/units';
import { validateMyoRepRestSec } from '@/domain/validation';
import { cancelRestTimerNotification } from '@/services/timerFeedback';
import {
  normalizeColorBlindMode,
  type ColorBlindMode,
} from '@/theme/colorBlind';
import {
  isDarkThemeMode,
  normalizeThemeMode,
  type ThemeMode,
} from '@/theme/tokens';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingKey,
  type AppSettingsMap,
  type TrainingFocus,
} from '@/types/domain';

export type RestWarningThresholdSec = 0 | 3 | 5;

interface SettingsStoreState {
  settings: AppSettingsMap;
  colorBlindMode: ColorBlindMode;
  distanceUnit: DistanceUnit;
  myoRepRestSeconds: number;
  sampleFeedDismissed: boolean;
  isHydrated: boolean;

  hydrateSettings: () => AppSettingsMap;
  updateSetting: <K extends AppSettingKey>(
    key: K,
    value: AppSettingsMap[K],
  ) => void;

  setThemeMode: (mode: ThemeMode) => void;
  toggleThemeMode: () => void;
  setColorBlindMode: (mode: ColorBlindMode) => void;
  setWeightUnit: (unit: WeightUnit) => void;
  setDistanceUnit: (unit: DistanceUnit) => void;
  setUserBodyWeightKg: (kg: number | null) => void;
  setWeeklyWorkoutGoal: (daysPerWeek: number) => void;
  setTrainingFocus: (focus: TrainingFocus) => void;
  setBarbellTareKg: (tareKg: number) => void;
  setBarbellTareForUnit: (unit: WeightUnit, tareValue: number) => void;
  setAvailablePlatesKg: (platesKg: readonly number[]) => void;
  toggleAvailablePlateKg: (plateKg: number) => void;
  setAvailablePlatesForUnit: (
    unit: WeightUnit,
    plates: readonly number[],
  ) => void;
  toggleAvailablePlateForUnit: (unit: WeightUnit, plateValue: number) => void;
  setDefaultRestSec: (sec: number) => void;
  setDefaultWarmupRestSec: (sec: number) => void;
  setMyoRepRestSeconds: (sec: number) => void;
  setRestWarningSec: (sec: RestWarningThresholdSec) => void;
  setAutoStartRest: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setAudioDuckingEnabled: (enabled: boolean) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setKeepAwakeEnabled: (enabled: boolean) => void;
  setLastGymName: (gymName: string | null) => void;
  setSampleFeedDismissed: (dismissed: boolean) => void;
}

function createDefaultSnapshot(): AppSettingsMap {
  return {
    ...DEFAULT_APP_SETTINGS,
    available_plates_kg: [...DEFAULT_APP_SETTINGS.available_plates_kg],
    available_plates_lb: [...DEFAULT_APP_SETTINGS.available_plates_lb],
    routine_folder_order: [...DEFAULT_APP_SETTINGS.routine_folder_order],
    routine_day_notes: { ...DEFAULT_APP_SETTINGS.routine_day_notes },
  };
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => {
  const persistAndSet = <K extends AppSettingKey>(
    key: K,
    value: AppSettingsMap[K],
  ) => {
    const nextSettings: AppSettingsMap = {
      ...get().settings,
      [key]: value,
    };
    set({
      settings: nextSettings,
      colorBlindMode: nextSettings.color_blind_mode,
      distanceUnit: nextSettings.distance_unit,
      myoRepRestSeconds: nextSettings.myo_rep_rest_sec,
      sampleFeedDismissed: nextSettings.sample_feed_dismissed,
    });
    try {
      setSetting(key, value);
    } catch {
      // Ignore transient write failures prior to DB initialization
    }
  };

  return {
    settings: createDefaultSnapshot(),
    colorBlindMode: DEFAULT_APP_SETTINGS.color_blind_mode,
    distanceUnit: DEFAULT_APP_SETTINGS.distance_unit,
    myoRepRestSeconds: DEFAULT_APP_SETTINGS.myo_rep_rest_sec,
    sampleFeedDismissed: DEFAULT_APP_SETTINGS.sample_feed_dismissed,
    isHydrated: false,

    hydrateSettings: () => {
      try {
        const loaded = getAllSettings();
        const normalizedColorBlind = normalizeColorBlindMode(
          loaded.color_blind_mode,
        );
        const sanitizedLoaded: AppSettingsMap = {
          ...loaded,
          color_blind_mode: normalizedColorBlind,
        };
        set({
          settings: sanitizedLoaded,
          colorBlindMode: normalizedColorBlind,
          distanceUnit: sanitizedLoaded.distance_unit,
          myoRepRestSeconds: sanitizedLoaded.myo_rep_rest_sec,
          sampleFeedDismissed: sanitizedLoaded.sample_feed_dismissed,
          isHydrated: true,
        });
        return sanitizedLoaded;
      } catch {
        const fallback = createDefaultSnapshot();
        set({
          settings: fallback,
          colorBlindMode: fallback.color_blind_mode,
          distanceUnit: fallback.distance_unit,
          myoRepRestSeconds: fallback.myo_rep_rest_sec,
          sampleFeedDismissed: fallback.sample_feed_dismissed,
          isHydrated: true,
        });
        return fallback;
      }
    },

    updateSetting: (key, value) => {
      if (key === 'notifications_enabled' && value === false) {
        void cancelRestTimerNotification();
      }
      if (key === 'theme_mode') {
        persistAndSet(
          'theme_mode',
          normalizeThemeMode(value) as AppSettingsMap['theme_mode'],
        );
        return;
      }
      if (key === 'color_blind_mode') {
        persistAndSet(
          'color_blind_mode',
          normalizeColorBlindMode(value) as AppSettingsMap['color_blind_mode'],
        );
        return;
      }
      persistAndSet(key, value);
    },

    setThemeMode: (mode) => {
      const normalized = normalizeThemeMode(mode);
      if (get().settings.theme_mode === normalized) {
        return;
      }
      persistAndSet('theme_mode', normalized);
    },

    toggleThemeMode: () => {
      const next: ThemeMode = isDarkThemeMode(get().settings.theme_mode)
        ? 'highContrast'
        : 'obsidian';
      persistAndSet('theme_mode', next);
    },

    setColorBlindMode: (mode) => {
      const normalized = normalizeColorBlindMode(mode);
      if (get().settings.color_blind_mode === normalized) {
        return;
      }
      persistAndSet('color_blind_mode', normalized);
    },

    setWeightUnit: (unit) => {
      const normalized: WeightUnit = unit === 'lb' ? 'lb' : 'kg';
      const current = get().settings;
      if (current.weight_unit === normalized) {
        return;
      }
      // Separate persistent plate & barbell tare inventories per unit:
      // switching kg <-> lb never resets or overwrites either profile.
      persistAndSet('weight_unit', normalized);
    },

    setDistanceUnit: (unit) => {
      const normalized: DistanceUnit = unit === 'mi' ? 'mi' : 'km';
      if (get().settings.distance_unit === normalized) {
        return;
      }
      persistAndSet('distance_unit', normalized);
    },

    setUserBodyWeightKg: (kg) => {
      const normalized =
        kg !== null && Number.isFinite(kg) && kg > 0
          ? Math.round(kg * 100) / 100
          : null;
      if (get().settings.user_bodyweight_kg === normalized) {
        return;
      }
      persistAndSet('user_bodyweight_kg', normalized);
    },

    setWeeklyWorkoutGoal: (daysPerWeek) => {
      const normalized =
        Number.isFinite(daysPerWeek)
          ? Math.max(1, Math.min(7, Math.round(daysPerWeek)))
          : DEFAULT_APP_SETTINGS.weekly_workout_goal;
      if (get().settings.weekly_workout_goal === normalized) {
        return;
      }
      persistAndSet('weekly_workout_goal', normalized);
    },

    setTrainingFocus: (focus) => {
      const normalized: TrainingFocus =
        focus === 'hypertrophy' ||
        focus === 'strength' ||
        focus === 'conditioning' ||
        focus === 'general'
          ? focus
          : DEFAULT_APP_SETTINGS.training_focus;
      if (get().settings.training_focus === normalized) {
        return;
      }
      persistAndSet('training_focus', normalized);
    },

    setBarbellTareKg: (tareKg) => {
      get().setBarbellTareForUnit('kg', tareKg);
    },

    setBarbellTareForUnit: (unit, tareValue) => {
      const current = get().settings;
      const nextTares = setBarbellTareForUnit(
        { kg: current.barbell_tare_kg, lb: current.barbell_tare_lb },
        unit,
        tareValue,
      );
      if (unit === 'lb') {
        if (current.barbell_tare_lb === nextTares.lb) {
          return;
        }
        persistAndSet('barbell_tare_lb', nextTares.lb);
        return;
      }
      if (current.barbell_tare_kg === nextTares.kg) {
        return;
      }
      persistAndSet('barbell_tare_kg', nextTares.kg);
    },

    setAvailablePlatesKg: (platesKg) => {
      get().setAvailablePlatesForUnit('kg', platesKg);
    },

    toggleAvailablePlateKg: (plateKg) => {
      get().toggleAvailablePlateForUnit('kg', plateKg);
    },

    setAvailablePlatesForUnit: (unit, plates) => {
      const current = get().settings;
      const nextInventory = setPlatesForUnit(
        {
          kg: current.available_plates_kg,
          lb: current.available_plates_lb,
        },
        unit,
        plates,
      );
      if (unit === 'lb') {
        persistAndSet('available_plates_lb', nextInventory.lb);
      } else {
        persistAndSet('available_plates_kg', nextInventory.kg);
      }
    },

    toggleAvailablePlateForUnit: (unit, plateValue) => {
      if (!Number.isFinite(plateValue) || plateValue <= 0) {
        return;
      }
      const current = get().settings;
      const nextInventory = togglePlateForUnit(
        {
          kg: current.available_plates_kg,
          lb: current.available_plates_lb,
        },
        unit,
        plateValue,
      );
      if (unit === 'lb') {
        persistAndSet('available_plates_lb', nextInventory.lb);
      } else {
        persistAndSet('available_plates_kg', nextInventory.kg);
      }
    },

    setDefaultRestSec: (sec) => {
      const normalized =
        Number.isFinite(sec) && sec >= 5
          ? Math.round(sec)
          : DEFAULT_APP_SETTINGS.default_rest_sec;
      if (get().settings.default_rest_sec === normalized) {
        return;
      }
      persistAndSet('default_rest_sec', normalized);
    },

    setDefaultWarmupRestSec: (sec) => {
      const normalized =
        Number.isFinite(sec) && sec >= 0
          ? Math.round(sec)
          : DEFAULT_APP_SETTINGS.default_warmup_rest_sec;
      if (get().settings.default_warmup_rest_sec === normalized) {
        return;
      }
      persistAndSet('default_warmup_rest_sec', normalized);
    },

    setMyoRepRestSeconds: (sec) => {
      const check = validateMyoRepRestSec(sec);
      const normalized = check.ok
        ? check.value
        : DEFAULT_APP_SETTINGS.myo_rep_rest_sec;
      if (get().settings.myo_rep_rest_sec === normalized) {
        return;
      }
      persistAndSet('myo_rep_rest_sec', normalized);
    },

    setRestWarningSec: (sec) => {
      const normalized: RestWarningThresholdSec =
        sec === 0 || sec === 3 || sec === 5 ? sec : 3;
      if (get().settings.rest_countdown_warning_sec === normalized) {
        return;
      }
      persistAndSet('rest_countdown_warning_sec', normalized);
    },

    setAutoStartRest: (enabled) => {
      if (get().settings.auto_start_rest === enabled) {
        return;
      }
      persistAndSet('auto_start_rest', enabled);
    },

    setHapticsEnabled: (enabled) => {
      if (get().settings.haptics_enabled === enabled) {
        return;
      }
      persistAndSet('haptics_enabled', enabled);
    },

    setSoundEnabled: (enabled) => {
      if (get().settings.sound_enabled === enabled) {
        return;
      }
      persistAndSet('sound_enabled', enabled);
    },

    setAudioDuckingEnabled: (enabled) => {
      if (get().settings.audio_ducking_enabled === enabled) {
        return;
      }
      persistAndSet('audio_ducking_enabled', enabled);
    },

    setNotificationsEnabled: (enabled) => {
      if (!enabled) {
        void cancelRestTimerNotification();
      }
      if (get().settings.notifications_enabled === enabled) {
        return;
      }
      persistAndSet('notifications_enabled', enabled);
    },

    setKeepAwakeEnabled: (enabled) => {
      if (get().settings.keep_awake_enabled === enabled) {
        return;
      }
      persistAndSet('keep_awake_enabled', enabled);
    },

    setLastGymName: (gymName) => {
      const normalized = normalizeGymName(gymName);
      if (get().settings.last_gym_name === normalized) {
        return;
      }
      persistAndSet('last_gym_name', normalized);
    },

    setSampleFeedDismissed: (dismissed) => {
      const normalized = Boolean(dismissed);
      if (get().settings.sample_feed_dismissed === normalized) {
        return;
      }
      persistAndSet('sample_feed_dismissed', normalized);
    },
  };
});
