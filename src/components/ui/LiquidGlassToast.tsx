import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

const AUTO_DISMISS_MS = 2800;
const BOTTOM_SAFE_OFFSET = 76;

export function LiquidGlassToast() {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();

  const toast = useUiPreviewStore((state) => state.toast);
  const dismissToast = useUiPreviewStore((state) => state.dismissToast);

  const [reduceMotion, setReduceMotion] = useState(false);

  const translateY = useSharedValue(84);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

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
    if (!toast) {
      translateY.value = reduceMotion ? 84 : withTiming(84, { duration: 160 });
      opacity.value = reduceMotion ? 0 : withTiming(0, { duration: 140 });
      scale.value = 0.94;
      return;
    }

    if (reduceMotion) {
      translateY.value = 0;
      opacity.value = 1;
      scale.value = 1;
    } else {
      translateY.value = 64;
      opacity.value = 0;
      scale.value = 0.92;

      translateY.value = withSpring(0, {
        damping: 18,
        stiffness: 240,
        mass: 0.85,
      });
      scale.value = withSpring(1, {
        damping: 18,
        stiffness: 240,
        mass: 0.85,
      });
      opacity.value = withTiming(1, { duration: 150 });
    }

    const timeout = setTimeout(() => {
      dismissToast();
    }, AUTO_DISMISS_MS);

    return () => {
      clearTimeout(timeout);
    };
  }, [toast, reduceMotion, dismissToast, translateY, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!toast) {
    return null;
  }

  const symbolColor =
    toast.tone === 'positive'
      ? theme.accent.positive
      : toast.tone === 'pr'
        ? theme.accent.pr
        : theme.text.primary;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.container,
        { bottom: Math.max(insets.bottom, spacing.md) + BOTTOM_SAFE_OFFSET },
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={dismissToast}
        accessibilityRole="button"
        accessibilityLabel={`Notifica: ${toast.title}. Tocca per chiudere`}
        style={styles.pressableWrap}
      >
        <LiquidGlassSurface
          isInteractive
          radius={toast.subtitle ? 22 : radii.pill}
          style={[
            styles.pillShadow,
            {
              backgroundColor: theme.isDark
                ? 'rgba(20, 20, 24, 0.92)'
                : 'rgba(255, 255, 255, 0.96)',
            },
          ]}
          contentStyle={styles.pillContent}
        >
          <View
            style={[
              styles.iconWrap,
              {
                backgroundColor:
                  toast.tone === 'positive'
                    ? theme.accent.positiveSoft
                    : toast.tone === 'pr'
                      ? theme.accent.prSoft
                      : theme.surface.cardSubtle,
              },
            ]}
          >
            <AppSymbol
              name={toast.symbol}
              size={16}
              color={symbolColor}
              weight="semibold"
            />
          </View>

          <View style={styles.textWrap}>
            <Text
              numberOfLines={1}
              style={[typography.body, styles.title, { color: theme.text.primary }]}
            >
              {toast.title}
            </Text>
            {toast.subtitle ? (
              <Text
                numberOfLines={2}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                {toast.subtitle}
              </Text>
            ) : null}
          </View>
        </LiquidGlassSurface>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
    zIndex: 100,
  },
  pressableWrap: {
    maxWidth: '100%',
  },
  pillShadow: {
    maxWidth: 380,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 18,
    elevation: 8,
  },
  pillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 18,
    minHeight: 48,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    ...continuousCurve,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flexShrink: 1,
    gap: 1,
  },
  title: {
    fontWeight: '600',
  },
});
