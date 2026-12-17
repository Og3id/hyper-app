import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  IOSWheelPicker,
  type WheelPickerOption,
} from '@/components/ui/IOSWheelPicker';
import { MonoText } from '@/components/ui/MonoText';
import { useAppTheme } from '@/store/themeStore';
import { radii, spacing, touchTargets, typography } from '@/theme/tokens';

export interface MultiSelectOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly sfSymbol?: SFSymbol;
}

interface BasePickerDrawerProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  extraBottomPadding?: number;
}

export interface WheelPickerDrawerProps<T extends string | number = string>
  extends BasePickerDrawerProps {
  mode: 'wheel';
  options: readonly WheelPickerOption<T>[];
  selectedValue: T;
  onValueChange: (value: T) => void;
  mono?: boolean;
}

export interface MultiSelectPickerDrawerProps<T extends string = string>
  extends BasePickerDrawerProps {
  mode: 'multiSelect';
  options: readonly MultiSelectOption<T>[];
  selectedValues: readonly T[];
  onToggleValue: (value: T) => void;
  onClearAll: () => void;
}

export type PickerDrawerProps<T extends string | number = string> =
  | WheelPickerDrawerProps<T>
  | MultiSelectPickerDrawerProps<Extract<T, string>>;

function triggerLightHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function triggerSelectionHaptic(): void {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

export function PickerDrawer<T extends string | number = string>(
  props: PickerDrawerProps<T>,
) {
  const { visible, title, onClose, extraBottomPadding = 0 } = props;
  const insets = useSafeAreaInsets();
  const { theme, isHighContrast } = useAppTheme();

  const [reduceMotion, setReduceMotion] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (active) {
          setReduceTransparency(enabled);
        }
      })
      .catch(() => {});

    const motionSub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );
    const transSub = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      (enabled) => {
        setReduceTransparency(enabled);
      },
    );

    return () => {
      active = false;
      motionSub.remove();
      transSub.remove();
    };
  }, []);

  if (!visible) {
    return null;
  }

  const useNativeGlass =
    Platform.OS === 'ios' &&
    isLiquidGlassAvailable() &&
    !isHighContrast &&
    !reduceTransparency;

  const fallbackSheetBg = theme.isDark ? '#161618' : '#FFFFFF';
  const fadeMaskColor = useNativeGlass
    ? 'rgba(18, 18, 22, 0.88)'
    : fallbackSheetBg;

  const handleClose = () => {
    triggerLightHaptic();
    onClose();
  };

  const drawerContent = (
    <View
      style={[
        styles.innerContainer,
        {
          paddingBottom:
            Math.max(insets.bottom, spacing.lg) + extraBottomPadding,
        },
      ]}
    >
      {/* Top Toolbar */}
      <View
        style={[
          styles.toolbar,
          {
            borderBottomWidth: theme.surface.borderWidth,
            borderBottomColor: theme.surface.border,
          },
        ]}
      >
        <View style={styles.toolbarTitleGroup}>
          <Text
            numberOfLines={1}
            style={[typography.h2, styles.toolbarTitle, { color: theme.text.primary }]}
          >
            {title}
          </Text>

          {props.mode === 'multiSelect' && props.selectedValues.length > 0 ? (
            <View
              style={[
                styles.selectedCountPill,
                { backgroundColor: theme.accent.positiveSoft },
              ]}
            >
              <MonoText variant="micro" color={theme.accent.positive}>
                {props.selectedValues.length}
              </MonoText>
            </View>
          ) : null}
        </View>

        <View style={styles.toolbarActions}>
          {props.mode === 'multiSelect' && props.selectedValues.length > 0 ? (
            <Pressable
              onPress={() => {
                triggerLightHaptic();
                props.onClearAll();
              }}
              accessibilityRole="button"
              accessibilityLabel="Azzera selezione"
              style={({ pressed }) => [
                styles.clearActionButton,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <Text style={[typography.caption, { color: theme.accent.danger }]}>
                Azzera
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={handleClose}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel="Conferma e chiudi selettore"
            style={({ pressed }) => [
              styles.doneButton,
              {
                backgroundColor: theme.button.primaryBg,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <Text
              style={[
                typography.caption,
                styles.doneLabel,
                { color: theme.button.primaryText },
              ]}
            >
              Fine
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Body */}
      {props.mode === 'wheel' ? (
        <View style={styles.wheelBody}>
          <IOSWheelPicker
            options={props.options}
            selectedValue={props.selectedValue}
            onValueChange={props.onValueChange}
            mono={props.mono}
            fadeBaseColor={fadeMaskColor}
          />
        </View>
      ) : (
        <FlatList
          data={props.options}
          keyExtractor={(item) => item.value}
          style={styles.multiList}
          contentContainerStyle={styles.multiListContent}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          ItemSeparatorComponent={() => (
            <View
              style={[
                styles.rowSeparator,
                { backgroundColor: theme.surface.border },
              ]}
            />
          )}
          renderItem={({ item }) => {
            const isSelected = props.selectedValues.includes(item.value);
            return (
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  props.onToggleValue(item.value);
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.multiRow,
                  { opacity: pressed ? 0.72 : 1 },
                ]}
              >
                <View style={styles.multiRowLeft}>
                  {item.sfSymbol ? (
                    <AppSymbol
                      name={item.sfSymbol}
                      size={16}
                      color={
                        isSelected ? theme.accent.positive : theme.text.secondary
                      }
                      weight="semibold"
                    />
                  ) : null}
                  <Text
                    style={[
                      typography.body,
                      isSelected && styles.multiRowTextSelected,
                      {
                        color: isSelected
                          ? theme.text.primary
                          : theme.text.secondary,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>

                <AppSymbol
                  name={isSelected ? 'checkmark.circle.fill' : 'circle'}
                  size={20}
                  color={isSelected ? theme.accent.positive : theme.text.muted}
                  weight="semibold"
                />
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <Animated.View
        entering={reduceMotion ? undefined : FadeIn.duration(160)}
        exiting={reduceMotion ? undefined : FadeOut.duration(140)}
        style={styles.backdrop}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel="Chiudi pannello di selezione"
        />
      </Animated.View>

      <Animated.View
        entering={
          reduceMotion
            ? undefined
            : SlideInDown.springify().damping(22).stiffness(260).mass(0.85)
        }
        exiting={reduceMotion ? undefined : SlideOutDown.duration(180)}
        style={styles.sheetPositioner}
      >
        {useNativeGlass ? (
          <GlassView
            glassEffectStyle="regular"
            colorScheme="dark"
            tintColor="rgba(18, 18, 22, 0.78)"
            style={styles.drawerSurface}
          >
            {drawerContent}
          </GlassView>
        ) : (
          <View
            style={[
              styles.drawerSurface,
              {
                backgroundColor: fallbackSheetBg,
                borderTopColor: theme.glass.border,
                borderTopWidth: isHighContrast ? 1 : 0.5,
              },
            ]}
          >
            {drawerContent}
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
  },
  sheetPositioner: {
    width: '100%',
  },
  drawerSurface: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 16,
  },
  innerContainer: {
    width: '100%',
  },
  toolbar: {
    minHeight: 58,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  toolbarTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  toolbarTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  selectedCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  clearActionButton: {
    minHeight: touchTargets.min,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButton: {
    minHeight: 36,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: {
    fontWeight: '700',
  },
  wheelBody: {
    paddingVertical: spacing.sm,
  },
  multiList: {
    maxHeight: 290,
  },
  multiListContent: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  multiRow: {
    minHeight: touchTargets.sessionControl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  multiRowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  multiRowTextSelected: {
    fontWeight: '600',
  },
  rowSeparator: {
    height: 0.5,
  },
});
