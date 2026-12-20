import { NativeTabs } from 'expo-router/native-tabs';
import { StyleSheet, View } from 'react-native';

import { FloatingSessionPill } from '@/components/FloatingSessionPill';
import { useAppTheme } from '@/store/themeStore';

export default function TabsLayout() {
  const { theme } = useAppTheme();

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }]}>
      <NativeTabs
        minimizeBehavior="never"
        tintColor={theme.brand.primary}
        backgroundColor={theme.bg.canvas}
        blurEffect={
          theme.isDark
            ? 'systemChromeMaterialDark'
            : 'systemChromeMaterialLight'
        }
        iconColor={{
          default: theme.text.secondary,
          selected: theme.brand.primary,
        }}
        labelStyle={{
          default: { color: theme.text.secondary },
          selected: { color: theme.brand.primary },
        }}
      >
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

      <FloatingSessionPill />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
