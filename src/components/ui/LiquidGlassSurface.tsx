import { BlurView } from 'expo-blur';
import {
  GlassView,
  isLiquidGlassAvailable,
  type GlassStyle,
} from 'expo-glass-effect';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  View,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useAppTheme } from '@/store/themeStore';
import { continuousCurve, radii } from '@/theme/tokens';

export interface LiquidGlassSurfaceProps {
  children: ReactNode;
  glassEffectStyle?: GlassStyle;
  isInteractive?: boolean;
  tintColor?: ColorValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function LiquidGlassSurface({
  children,
  glassEffectStyle = 'regular',
  isInteractive = false,
  tintColor,
  radius = radii.pill,
  style,
  contentStyle,
}: LiquidGlassSurfaceProps) {
  const { theme, isHighContrast } = useAppTheme();
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (active) {
          setReduceTransparency(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      (enabled) => {
        setReduceTransparency(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const canUseNativeLiquidGlass =
    Platform.OS === 'ios' &&
    isLiquidGlassAvailable() &&
    !isHighContrast &&
    !reduceTransparency;

  if (canUseNativeLiquidGlass) {
    return (
      <GlassView
        glassEffectStyle={glassEffectStyle}
        isInteractive={isInteractive}
        tintColor={tintColor ?? theme.glass.tintColor}
        colorScheme={theme.isDark ? 'dark' : 'light'}
        style={[
          styles.nativeGlass,
          {
            borderRadius: radius,
          },
          style,
        ]}
      >
        <View style={contentStyle}>{children}</View>
      </GlassView>
    );
  }

  const useBlurFallback =
    Platform.OS === 'ios' &&
    theme.isDark &&
    !isHighContrast &&
    !reduceTransparency;

  return (
    <View
      style={[
        styles.fallbackContainer,
        {
          borderRadius: radius,
          borderWidth: theme.surface.borderWidth,
          borderColor: theme.glass.border,
          backgroundColor: useBlurFallback
            ? 'transparent'
            : theme.glass.fallbackSurface,
        },
        style,
      ]}
    >
      {useBlurFallback ? (
        <>
          <BlurView
            intensity={theme.glass.blurIntensity}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: theme.glass.fallbackSurface },
            ]}
          />
        </>
      ) : null}

      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  nativeGlass: {
    overflow: 'hidden',
    ...continuousCurve,
  },
  fallbackContainer: {
    overflow: 'hidden',
    ...continuousCurve,
  },
});
