import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import type { AmbientState } from '@/theme/tokens';

export type GlowPlacement = 'hero' | 'modalBottom' | 'none';

export interface ScreenBackgroundProps {
  children: ReactNode;
  ambientState?: AmbientState;
  glowPlacement?: GlowPlacement;
  style?: StyleProp<ViewStyle>;
}

export function ScreenBackground({
  children,
  ambientState,
  glowPlacement = 'hero',
  style,
}: ScreenBackgroundProps) {
  const { theme } = useAppTheme();
  const previewAmbientState = useUiPreviewStore((state) => state.ambientState);
  const resolvedState = ambientState ?? previewAmbientState;

  const [reduceMotion, setReduceMotion] = useState(false);
  const breath = useSharedValue(0);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {
        if (active) {
          setReduceMotion(false);
        }
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => {
        setReduceMotion(enabled);
      },
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion || glowPlacement === 'none') {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }

    const cycleDurationMs =
      resolvedState === 'prUnlocked'
        ? 4800
        : resolvedState === 'resting'
          ? 8500
          : 12000;

    breath.value = withRepeat(
      withTiming(1, {
        duration: cycleDurationMs,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );

    return () => {
      cancelAnimation(breath);
    };
  }, [reduceMotion, resolvedState, glowPlacement, breath]);

  const baseOpacity = theme.ambient.opacityByState[resolvedState];
  const gradientColors = theme.ambient.colors[resolvedState];

  const orbAnimatedStyle = useAnimatedStyle(() => {
    const progress = breath.value;
    return {
      opacity: baseOpacity * (0.85 + 0.15 * progress),
      transform: [{ scale: 0.98 + 0.05 * progress }],
    };
  });

  return (
    <View style={[styles.root, { backgroundColor: theme.bg.canvas }, style]}>
      {glowPlacement !== 'none' ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[
              styles.glowOrb,
              glowPlacement === 'modalBottom'
                ? styles.modalBottomOrb
                : styles.heroOrb,
              orbAnimatedStyle,
            ]}
          >
            <LinearGradient
              colors={[gradientColors[0], gradientColors[1], 'transparent']}
              locations={[0, 0.45, 1]}
              start={{ x: 0.5, y: glowPlacement === 'modalBottom' ? 1 : 0 }}
              end={{ x: 0.5, y: glowPlacement === 'modalBottom' ? 0 : 1 }}
              style={styles.orbGradient}
            />
          </Animated.View>
        </View>
      ) : null}

      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  content: {
    flex: 1,
  },
  glowOrb: {
    position: 'absolute',
    alignSelf: 'center',
    width: 340,
    height: 260,
    borderRadius: 170,
    overflow: 'hidden',
  },
  heroOrb: {
    top: -100,
  },
  modalBottomOrb: {
    bottom: -110,
  },
  orbGradient: {
    flex: 1,
    borderRadius: 170,
  },
});
