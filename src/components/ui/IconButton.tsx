import * as Haptics from 'expo-haptics';
import type { SymbolWeight } from 'expo-symbols';
import {
  Platform,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii, touchTargets } from '@/theme/tokens';

export interface IconButtonProps {
  icon: SFSymbol;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: () => void;
  size?: 'md' | 'lg';
  iconSize?: number;
  iconWeight?: SymbolWeight;
  iconColor?: string;
  variant?: 'glass' | 'primary' | 'secondary' | 'positive' | 'ghost';
  haptic?: 'light' | 'medium' | 'rigid' | 'none';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

function triggerHaptic(haptic: NonNullable<IconButtonProps['haptic']>): void {
  if (Platform.OS === 'web' || haptic === 'none') {
    return;
  }

  const styleMap: Record<
    'light' | 'medium' | 'rigid',
    Haptics.ImpactFeedbackStyle
  > = {
    light: Haptics.ImpactFeedbackStyle.Light,
    medium: Haptics.ImpactFeedbackStyle.Medium,
    rigid: Haptics.ImpactFeedbackStyle.Rigid,
  };

  Haptics.impactAsync(styleMap[haptic]).catch(() => {});
}

export function IconButton({
  icon,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  size = 'md',
  iconSize,
  iconWeight = 'semibold',
  iconColor,
  variant = 'glass',
  haptic = 'light',
  disabled = false,
  style,
}: IconButtonProps) {
  const { theme } = useAppTheme();

  const dimension =
    size === 'lg' ? touchTargets.sessionControl : touchTargets.min;
  const resolvedIconSize = iconSize ?? (size === 'lg' ? 20 : 18);

  const resolvedIconColor =
    iconColor ??
    (variant === 'primary'
      ? theme.button.primaryText
      : variant === 'positive'
        ? theme.accent.positive
        : theme.text.primary);

  const handlePress = () => {
    if (disabled) {
      return;
    }
    triggerHaptic(haptic);
    onPress?.();
  };

  if (variant === 'glass') {
    return (
      <Pressable
        onPress={handlePress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          {
            width: dimension,
            height: dimension,
            opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
            transform: [{ scale: pressed && !disabled ? 0.94 : 1 }],
          },
          style,
        ]}
      >
        <LiquidGlassSurface
          isInteractive={!disabled}
          radius={radii.pill}
          style={{ width: dimension, height: dimension }}
          contentStyle={styles.centeredFill}
        >
          <AppSymbol
            name={icon}
            size={resolvedIconSize}
            color={resolvedIconColor}
            weight={iconWeight}
          />
        </LiquidGlassSurface>
      </Pressable>
    );
  }

  const backgroundColor =
    variant === 'primary'
      ? theme.button.primaryBg
      : variant === 'secondary'
        ? theme.button.secondaryBg
        : variant === 'positive'
          ? theme.accent.positiveSoft
          : 'transparent';

  const borderColor =
    variant === 'secondary'
      ? theme.button.secondaryBorder
      : variant === 'positive'
        ? theme.accent.positive
        : 'transparent';

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        {
          minWidth: dimension,
          minHeight: dimension,
          width: dimension,
          height: dimension,
          borderRadius: radii.pill,
          backgroundColor:
            variant === 'primary' && pressed
              ? theme.button.primaryPressedBg
              : backgroundColor,
          borderColor,
          borderWidth:
            variant === 'secondary' || variant === 'positive'
              ? theme.surface.borderWidth
              : 0,
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
          transform: [{ scale: pressed && !disabled ? 0.94 : 1 }],
        },
        style,
      ]}
    >
      <AppSymbol
        name={icon}
        size={resolvedIconSize}
        color={resolvedIconColor}
        weight={iconWeight}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    ...continuousCurve,
  },
  centeredFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
