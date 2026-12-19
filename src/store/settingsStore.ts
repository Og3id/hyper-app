import { create } from 'zustand';

import {
  getAllSettings,
  setSetting,
} from '@/db/repositories/settingsRepository';
import { lbToKg, type DistanceUnit, type WeightUnit } from '@/domain/units';
import { validateMyoRepRestSec } from '@/domain/validation';
import { cancelRestTimerNotification } from '@/services/timerFeedback';
import type { ThemeMode } from '@/theme/tokens';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingKey,
  type AppSettingsMap,
} from '@/types/domain';

export type RestWarningThresholdSec = 0 | 3 | 5;

const METRIC_TO_IMPERIAL_TARE_PAIRS: readonly (readonly [number, number])[] = [
  [20, lbToKg(45, 2)],
  [15, lbToKg(35, 2)],
  [10, lbToKg(25, 2)],
  [0, 0],
];

const DEFAULT_IMPERIAL_PLATES_KG: readonly number[] = [
  45, 35, 25, 10, 5, 2.5,
].map((lb) => lbToKg(lb, 2));

function mapBarbellTareForUnit(currentTareKg: number, nextUnit: WeightUnit): number {
  if (nextUnit === 'lb') {
    const match = METRIC_TO_IMPERIAL_TARE_PAIRS.find(
      ([kg]) => Math.abs(currentTareKg - kg) < 0.05,
    );
    return match ? match[1] : currentTareKg;
  }
  const match = METRIC_TO_IMPERIAL_TARE_PAIRS.find(
    ([, imperialKg]) => Math.abs(currentTareKg - imperialKg) < 0.05,
  );
  return match ? match[0] : currentTareKg;
}

interface SettingsStoreState {
  settings: AppSettingsMap;
  distanceUnit: DistanceUnit;
  myoRepRestSeconds: number;
  isHydrated: boolean;

  hydrateSettings: () => AppSettingsMap;
  updateSetting: <K extends AppSettingKey>(
    key: K,
    value: AppSettingsMap[K],
  ) => void;

  setThemeMode: (mode: ThemeMode) => void;
  toggleThemeMode: () => void;
  setWeightUnit: (unit: WeightUnit) => void;
  setDistanceUnit: (unit: DistanceUnit) => void;
  setUserBodyWeightKg: (kg: number | null) => void;
  setBarbellTareKg: (tareKg: number) => void;
  setAvailablePlatesKg: (platesKg: readonly number[]) => void;
  toggleAvailablePlateKg: (plateKg: number) => void;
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
}

function createDefaultSnapshot(): AppSettingsMap {
  return {
    ...DEFAULT_APP_SETTINGS,
    available_plates_kg: [...DEFAULT_APP_SETTINGS.available_plates_kg],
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
      distanceUnit: nextSettings.distance_unit,
      myoRepRestSeconds: nextSettings.myo_rep_rest_sec,
    });
    try {
      setSetting(key, value);
    } catch {
      // Ignore transient write failures prior to DB initialization
    }
  };

  return {
    settings: createDefaultSnapshot(),
    distanceUnit: DEFAULT_APP_SETTINGS.distance_unit,
    myoRepRestSeconds: DEFAULT_APP_SETTINGS.myo_rep_rest_sec,
    isHydrated: false,

    hydrateSettings: () => {
      try {
        const loaded = getAllSettings();
        set({
          settings: loaded,
          distanceUnit: loaded.distance_unit,
          myoRepRestSeconds: loaded.myo_rep_rest_sec,
          isHydrated: true,
        });
        return loaded;
      } catch {
        const fallback = createDefaultSnapshot();
        set({
          settings: fallback,
          distanceUnit: fallback.distance_unit,
          myoRepRestSeconds: fallback.myo_rep_rest_sec,
          isHydrated: true,
        });
        return fallback;
      }
    },

    updateSetting: (key, value) => {
      if (key === 'notifications_enabled' && value === false) {
        void cancelRestTimerNotification();
      }
      persistAndSet(key, value);
    },

    setThemeMode: (mode) => {
      const normalized: ThemeMode =
        mode === 'highContrast' ? 'highContrast' : 'obsidian';
      if (get().settings.theme_mode === normalized) {
        return;
      }
      persistAndSet('theme_mode', normalized);
    },

    toggleThemeMode: () => {
      const next: ThemeMode =
        get().settings.theme_mode === 'obsidian' ? 'highContrast' : 'obsidian';
      persistAndSet('theme_mode', next);
    },

    setWeightUnit: (unit) => {
      const normalized: WeightUnit = unit === 'lb' ? 'lb' : 'kg';
      const current = get().settings;
      if (current.weight_unit === normalized) {
        return;
      }
      const nextTareKg = mapBarbellTareForUnit(
        current.barbell_tare_kg,
        normalized,
      );
      const nextPlatesKg =
        normalized === 'lb'
          ? [...DEFAULT_IMPERIAL_PLATES_KG]
          : [...DEFAULT_APP_SETTINGS.available_plates_kg];

      persistAndSet('weight_unit', normalized);
      if (Math.abs(nextTareKg - current.barbell_tare_kg) >= 0.005) {
        persistAndSet('barbell_tare_kg', nextTareKg);
      }
      persistAndSet('available_plates_kg', nextPlatesKg);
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

    setBarbellTareKg: (tareKg) => {
      const normalized =
        Number.isFinite(tareKg) && tareKg >= 0
          ? Math.round(tareKg * 100) / 100
          : DEFAULT_APP_SETTINGS.barbell_tare_kg;
      if (get().settings.barbell_tare_kg === normalized) {
        return;
      }
      persistAndSet('barbell_tare_kg', normalized);
    },

    setAvailablePlatesKg: (platesKg) => {
      const cleaned = Array.from(
        new Set(
          platesKg.filter(
            (plate) => typeof plate === 'number' && Number.isFinite(plate) && plate > 0,
          ),
        ),
      ).sort((a, b) => b - a);
      persistAndSet('available_plates_kg', cleaned);
    },

    toggleAvailablePlateKg: (plateKg) => {
      if (!Number.isFinite(plateKg) || plateKg <= 0) {
        return;
      }
      const current = get().settings.available_plates_kg;
      const exists = current.some((p) => Math.abs(p - plateKg) < 0.015);
      const next = exists
        ? current.filter((p) => Math.abs(p - plateKg) >= 0.015)
        : [...current, plateKg].sort((a, b) => b - a);
      persistAndSet('available_plates_kg', next);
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
  };
});
