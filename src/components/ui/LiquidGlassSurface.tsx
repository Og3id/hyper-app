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
import { borderWidths, continuousCurve, radii } from '@/theme/tokens';

export interface LiquidGlassSurfaceProps {
  children: ReactNode;
  glassEffectStyle?: GlassStyle;
  isInteractive?: boolean;
  alwaysShowBorder?: boolean;
  tintColor?: ColorValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}

export function LiquidGlassSurface({
  children,
  glassEffectStyle = 'regular',
  isInteractive = false,
  alwaysShowBorder = false,
  tintColor,
  radius = radii.pill,
  style,
  contentStyle,
}: LiquidGlassSurfaceProps) {
  const { theme } = useAppTheme();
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
    Platform.OS === 'ios' && isLiquidGlassAvailable() && !reduceTransparency;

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
        {!theme.isDark || alwaysShowBorder ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              styles.fallbackBorderOverlay,
              {
                borderRadius: radius,
                borderWidth: borderWidths.glass,
                borderColor: theme.glass.border,
              },
            ]}
          />
        ) : null}
      </GlassView>
    );
  }

  const useBlurFallback = Platform.OS === 'ios' && !reduceTransparency;

  return (
    <View
      style={[
        styles.fallbackContainer,
        {
          borderRadius: radius,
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
            tint={theme.isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: theme.isDark
                  ? theme.glass.fallbackSurface
                  : 'rgba(255, 255, 255, 0.72)',
              },
            ]}
          />
        </>
      ) : null}

      <View style={contentStyle}>{children}</View>

      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.fallbackBorderOverlay,
          {
            borderRadius: radius,
            borderWidth: borderWidths.glass,
            borderColor: theme.glass.border,
          },
        ]}
      />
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
  fallbackBorderOverlay: {
    ...continuousCurve,
  },
});
