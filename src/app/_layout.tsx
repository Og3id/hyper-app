import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Appearance,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ActiveClockWatcher } from '@/components/ActiveClockWatcher';
import {
  ActiveSessionHost,
  ActiveSessionOverlayProvider,
} from '@/components/session/ActiveSessionHost';
import { LiquidGlassToast } from '@/components/ui/LiquidGlassToast';
import { RootSheetPortalProvider } from '@/components/ui/RootSheetPortal';
import { initializeDatabase } from '@/db/seed';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useExerciseStore } from '@/store/exerciseStore';
import { useIsSegmentedInteracting } from '@/store/gestureLockStore';
import { useMesocycleStore } from '@/store/mesocycleStore';
import { useProfileStore } from '@/store/profileStore';
import { useProgressPhotoStore } from '@/store/progressPhotoStore';
import { useRoutineStore } from '@/store/routineStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useSocialStore } from '@/store/socialStore';
import { useAppTheme } from '@/store/themeStore';
import { spacing, themes, typography } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { theme } = useAppTheme();
  const isSegmentedInteracting = useIsSegmentedInteracting();
  const [dbReady, setDbReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  // Keep native iOS 26 UIKit chromes (NativeTabs Liquid Glass Tab Bar,
  // native formSheet grabbers/shadows, and system glass materials) synced
  // with the active in-app theme (`obsidian`/`cobalt` -> dark, `highContrast` -> light).
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }
    Appearance.setColorScheme(theme.isDark ? 'dark' : 'light');
    SystemUI.setBackgroundColorAsync(theme.bg.canvas).catch(() => {});
  }, [theme.isDark, theme.bg.canvas]);

  useEffect(() => {
    try {
      initializeDatabase();
      useSettingsStore.getState().hydrateSettings();
      useExerciseStore.getState().refreshExercises();
      useRoutineStore.getState().hydrateRoutines();
      useMesocycleStore.getState().loadMesocycles();
      useProgressPhotoStore.getState().loadProgressPhotos();
      void useProfileStore.getState().hydrateProfile();
      void useSocialStore.getState().hydrateSocialFeed();
      useActiveSessionStore.getState().hydrateActiveSession();
      setDbReady(true);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Errore durante inizializzazione database locale.';
      setBootError(message);
    } finally {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  if (bootError) {
    return (
      <View style={styles.bootContainer}>
        <StatusBar style="light" />
        <Text style={[typography.h2, styles.bootErrorTitle]}>
          Errore avvio database
        </Text>
        <Text style={[typography.caption, styles.bootErrorBody]}>
          {bootError}
        </Text>
      </View>
    );
  }

  if (!dbReady) {
    return (
      <View style={styles.bootContainer}>
        <StatusBar style="light" />
        <ActivityIndicator size="small" color="#FFFFFF" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView
      style={[styles.root, { backgroundColor: theme.bg.canvas }]}
    >
      <SafeAreaProvider>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <RootSheetPortalProvider>
          <ActiveSessionOverlayProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                gestureEnabled: !isSegmentedInteracting,
                contentStyle: { backgroundColor: theme.bg.canvas },
              }}
            >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="history"
            options={{
              headerShown: false,
              gestureEnabled: !isSegmentedInteracting,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="settings"
            options={{
              headerShown: false,
              animation: 'slide_from_right',
              gestureEnabled: !isSegmentedInteracting,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="session-detail"
            options={{
              headerShown: false,
              gestureEnabled: !isSegmentedInteracting,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="active-session"
            options={{
              headerShown: false,
              animation: 'none',
              gestureEnabled: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="routine-editor"
            options={{
              headerShown: false,
              animation: 'slide_from_bottom',
              gestureEnabled: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="exercise-picker-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.9, 1.0],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="session-preview-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.68, 1.0],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="exercise-detail-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.86, 1.0],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="exercise-form-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.92, 1.0],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
          <Stack.Screen
            name="plate-calculator-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.88, 1.0],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.overlay.sheetSurface },
            }}
          />
          <Stack.Screen
            name="warmup-generator-modal"
            options={{
              presentation: 'formSheet',
              gestureEnabled: !isSegmentedInteracting,
              sheetAllowedDetents: [0.84, 1.0],
              sheetGrabberVisible: false,
              sheetExpandsWhenScrolledToEdge: false,
              sheetCornerRadius: 32,
              headerShown: false,
              // R21.1: native sheet background matches the single opaque window surface
              contentStyle: { backgroundColor: theme.overlay.sheetSurface },
            }}
          />
            </Stack>
            <ActiveSessionHost />
          </ActiveSessionOverlayProvider>
        </RootSheetPortalProvider>
        <ActiveClockWatcher />
        <LiquidGlassToast />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bootContainer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  bootErrorTitle: {
    color: '#FFFFFF',
    textAlign: 'center',
  },
  bootErrorBody: {
    color: themes.obsidian.text.secondary,
    textAlign: 'center',
  },
});
