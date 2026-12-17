import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform, StyleSheet, View } from 'react-native';

import {
  FloatingSessionPillFallback,
  SessionBottomAccessoryContent,
} from '@/components/FloatingSessionPill';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';

export default function TabsLayout() {
  const { theme } = useAppTheme();
  const pillVisible = useActiveSessionStore(
    (state) => state.session !== null && !state.isSessionScreenOpen,
  );

  const supportsNativeBottomAccessory =
    Platform.OS === 'ios' && isLiquidGlassAvailable();

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }]}>
      <NativeTabs
        minimizeBehavior="never"
        tintColor={theme.text.primary}
        backgroundColor={theme.bg.canvas}
        blurEffect={
          theme.isDark
            ? 'systemChromeMaterialDark'
            : 'systemChromeMaterialLight'
        }
        iconColor={{
          default: theme.text.secondary,
          selected: theme.text.primary,
        }}
        labelStyle={{
          default: { color: theme.text.secondary },
          selected: { color: theme.text.primary },
        }}
      >
        {pillVisible && supportsNativeBottomAccessory ? (
          <NativeTabs.BottomAccessory>
            <SessionBottomAccessoryContent />
          </NativeTabs.BottomAccessory>
        ) : null}

        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon
            sf={{
              default: 'dumbbell',
              selected: 'dumbbell.fill',
            }}
          />
          <NativeTabs.Trigger.Label>Allenamento</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="routines">
          <NativeTabs.Trigger.Icon
            sf={{
              default: 'square.grid.2x2',
              selected: 'square.grid.2x2.fill',
            }}
          />
          <NativeTabs.Trigger.Label>Schede</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>

        <NativeTabs.Trigger name="profile">
          <NativeTabs.Trigger.Icon
            sf={{
              default: 'person.crop.circle',
              selected: 'person.crop.circle.fill',
            }}
          />
          <NativeTabs.Trigger.Label>Profilo</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>

      {pillVisible && !supportsNativeBottomAccessory ? (
        <FloatingSessionPillFallback />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
