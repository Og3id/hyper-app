import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import type { SymbolWeight } from 'expo-symbols';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { MonoText } from '@/components/ui/MonoText';
import { useReduceTransparency } from '@/components/ui/RootSheetPortal';
import { useAppTheme } from '@/store/themeStore';
import {
  borderWidths,
  continuousCurve,
  radii,
  spacing,
  touchTargets,
  typography,
  type SemanticTone,
  type ThemeTokens,
} from '@/theme/tokens';

export type LiquidGlassButtonVariant = 'circle' | 'pill' | 'compact';

export type ButtonHapticStyle =
  | 'light'
  | 'medium'
  | 'rigid'
  | 'success'
  | 'none';

export interface LiquidGlassButtonProps {
  variant?: LiquidGlassButtonVariant;
  tone?: SemanticTone;
  icon?: SFSymbol;
  iconSize?: number;
  iconWeight?: SymbolWeight;
  label?: string;
  monoLabel?: boolean;
  size?: 'md' | 'lg';
  haptic?: ButtonHapticStyle;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

function triggerHaptic(haptic: ButtonHapticStyle): void {
  if (Platform.OS === 'web' || haptic === 'none') {
    return;
  }

  if (haptic === 'success') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    return;
  }

  const impactMap: Record<
    'light' | 'medium' | 'rigid',
    Haptics.ImpactFeedbackStyle
  > = {
    light: Haptics.ImpactFeedbackStyle.Light,
    medium: Haptics.ImpactFeedbackStyle.Medium,
    rigid: Haptics.ImpactFeedbackStyle.Rigid,
  };

  Haptics.impactAsync(impactMap[haptic]).catch(() => {});
}

function getForegroundColor(theme: ThemeTokens, tone: SemanticTone): string {
  if (tone === 'primary') {
    return theme.brand.accentText;
  }
  if (tone === 'rest') {
    return theme.accent.rest;
  }
  if (tone === 'success') {
    return theme.accent.positive;
  }
  if (tone === 'warning') {
    return theme.accent.warning;
  }
  if (tone === 'pr') {
    return theme.accent.pr;
  }
  if (tone === 'danger') {
    return theme.accent.danger;
  }
  return theme.text.primary;
}

function getFallbackSurfaceColors(
  theme: ThemeTokens,
  tone: SemanticTone,
): { bg: string; border: string } {
  if (tone === 'primary') {
    return { bg: theme.brand.soft, border: theme.brand.border };
  }
  if (tone === 'rest') {
    return { bg: theme.accent.restSoft, border: theme.accent.rest };
  }
  if (tone === 'success') {
    return { bg: theme.accent.positiveSoft, border: theme.accent.positive };
  }
  if (tone === 'warning') {
    return { bg: theme.accent.warningSoft, border: theme.accent.warning };
  }
  if (tone === 'pr') {
    return { bg: theme.accent.prSoft, border: theme.accent.pr };
  }
  if (tone === 'danger') {
    return { bg: theme.accent.dangerSoft, border: theme.accent.danger };
  }
  return {
    bg: theme.glass.fallbackSurface,
    border: theme.glass.border,
  };
}

export function LiquidGlassButton({
  variant = 'pill',
  tone = 'neutral',
  icon,
  iconSize,
  iconWeight = 'semibold',
  label,
  monoLabel = false,
  size,
  haptic = 'light',
  disabled = false,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  style,
}: LiquidGlassButtonProps) {
  const { theme } = useAppTheme();
  const reduceTransparency = useReduceTransparency();

  const useNativeGlass =
    Platform.OS === 'ios' && isLiquidGlassAvailable() && !reduceTransparency;
  const useBlurFallback = Platform.OS === 'ios' && !reduceTransparency;

  const resolvedSize = size ?? (variant === 'compact' ? 'md' : 'lg');
  const circleDim =
    resolvedSize === 'lg' ? touchTargets.sessionControl : touchTargets.min;
  const resolvedIconSize =
    iconSize ??
    (variant === 'circle' ? 19 : variant === 'compact' ? 15 : 17);

  const foregroundColor = getForegroundColor(theme, tone);
  const tintColor = theme.glass.semanticTints[tone];
  const fallbackColors = getFallbackSurfaceColors(theme, tone);

  const shapeStyle: ViewStyle =
    variant === 'circle'
      ? {
          width: circleDim,
          height: circleDim,
          minWidth: touchTargets.min,
          minHeight: touchTargets.min,
          borderRadius: circleDim / 2,
        }
      : variant === 'compact'
        ? {
            minWidth: 56,
            minHeight: touchTargets.min,
            borderRadius: radii.pill,
          }
        : {
            minWidth: touchTargets.min,
            minHeight: touchTargets.sessionControl,
            borderRadius: radii.pill,
            width: fullWidth ? '100%' : undefined,
          };

  const innerPaddingStyle: ViewStyle =
    variant === 'circle'
      ? styles.innerCircle
      : variant === 'compact'
        ? styles.innerCompact
        : styles.innerPill;

  const handlePress = () => {
    if (disabled) {
      return;
    }
    triggerHaptic(haptic);
    onPress?.();
  };

  const content = (
    <View style={[styles.innerBase, innerPaddingStyle]}>
      {icon ? (
        <AppSymbol
          name={icon}
          size={resolvedIconSize}
          color={foregroundColor}
          weight={iconWeight}
        />
      ) : null}
      {label ? (
        monoLabel ? (
          <MonoText
            variant={variant === 'compact' ? 'caption' : 'body'}
            color={foregroundColor}
            style={styles.labelStrong}
            numberOfLines={1}
          >
            {label}
          </MonoText>
        ) : (
          <Text
            style={[
              variant === 'compact' ? typography.caption : typography.body,
              styles.labelStrong,
              { color: foregroundColor },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        )
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        fullWidth && styles.fullWidth,
        {
          opacity: disabled ? 0.45 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed && !disabled ? 0.96 : 1 }],
        },
        style,
      ]}
    >
      {useNativeGlass ? (
        <GlassView
          glassEffectStyle="regular"
          isInteractive={!disabled}
          tintColor={tintColor}
          colorScheme={theme.isDark ? 'dark' : 'light'}
          style={[styles.glassSurface, shapeStyle]}
        >
          {content}
          {!theme.isDark || tone === 'primary' ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.fallbackBorderOverlay,
                {
                  borderRadius: shapeStyle.borderRadius,
                  borderColor: fallbackColors.border,
                  borderWidth: borderWidths.glass,
                },
              ]}
            />
          ) : null}
        </GlassView>
      ) : (
        <View
          style={[
            styles.fallbackSurface,
            shapeStyle,
            {
              backgroundColor: useBlurFallback
                ? 'transparent'
                : fallbackColors.bg,
            },
          ]}
        >
          {useBlurFallback ? (
            <>
              <BlurView
                intensity={theme.glass.blurIntensity}
                tint={theme.isDark ? 'dark' : 'light'}
                style={StyleSheet.absoluteFill}
              />
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor:
                      tone === 'neutral'
                        ? theme.isDark
                          ? 'rgba(26, 26, 30, 0.42)'
                          : 'rgba(244, 245, 248, 0.42)'
                        : fallbackColors.bg,
                  },
                ]}
              />
            </>
          ) : null}
          {content}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.fallbackBorderOverlay,
              {
                borderRadius: shapeStyle.borderRadius,
                borderColor: fallbackColors.border,
                borderWidth: borderWidths.glass,
              },
            ]}
          />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fullWidth: {
    width: '100%',
  },
  glassSurface: {
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    ...continuousCurve,
  },
  fallbackSurface: {
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    ...continuousCurve,
  },
  fallbackBorderOverlay: {
    ...continuousCurve,
  },
  innerBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  innerCircle: {
    flex: 1,
  },
  innerCompact: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  innerPill: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  labelStrong: {
    fontWeight: '600',
  },
});
