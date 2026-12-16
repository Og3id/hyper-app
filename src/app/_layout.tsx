import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LiquidGlassToast } from '@/components/ui/LiquidGlassToast';
import { useAppTheme } from '@/store/themeStore';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { theme } = useAppTheme();

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView
      style={[styles.root, { backgroundColor: theme.bg.canvas }]}
    >
      <SafeAreaProvider>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg.canvas },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="session-preview-modal"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.68, 1.0],
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg.canvas },
            }}
          />
        </Stack>
        <LiquidGlassToast />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
