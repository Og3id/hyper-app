import { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type KeyboardEvent,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import { LiquidGlassSurface } from '@/components/ui/LiquidGlassSurface';
import { resolveToastBottomOffset } from '@/domain/toastLayout';
import { useActiveSessionStore } from '@/store/activeSessionStore';
import { useAppTheme } from '@/store/themeStore';
import { useUiPreviewStore } from '@/store/uiPreviewStore';
import { continuousCurve, radii, spacing, typography } from '@/theme/tokens';

const AUTO_DISMISS_MS = 2800;
const ENTER_TRANSLATE_Y = 64;
const EXIT_TRANSLATE_Y = 120;
const EXIT_DURATION_MS = 220;

export { resolveToastBottomOffset } from '@/domain/toastLayout';

export function LiquidGlassToast() {
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const reduceMotion = useReducedMotion();

  const toast = useUiPreviewStore((state) => state.toast);
  const dismissToast = useUiPreviewStore((state) => state.dismissToast);
  const isSessionTimerDockVisible = useUiPreviewStore(
    (state) => state.isSessionTimerDockVisible,
  );
  const previewPillVisible = useUiPreviewStore((state) => state.pillVisible);
  const hasActiveSession = useActiveSessionStore(
    (state) => state.session !== null,
  );
  const isMinimized = useActiveSessionStore((state) => state.isMinimized);
  const isSessionExiting = useActiveSessionStore(
    (state) => state.isSessionExiting,
  );
  type ToastPayload = NonNullable<typeof toast>;

  const [renderedToast, setRenderedToast] = useState<ToastPayload | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const reduceMotionRef = useRef(reduceMotion);
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const animTokenRef = useRef(0);
  const isExitingRef = useRef(false);
  const activeToastRef = useRef<ToastPayload | null>(null);

  const translateY = useSharedValue(EXIT_TRANSLATE_Y);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  useEffect(() => {
    const handleShow = (event: KeyboardEvent) => {
      const nextHeight = Math.max(
        0,
        Math.round(event.endCoordinates?.height ?? 0),
      );
      if (nextHeight <= 0) {
        setKeyboardVisible(false);
        setKeyboardHeight(0);
        return;
      }
      setKeyboardVisible(true);
      setKeyboardHeight(nextHeight);
    };

    const handleFrameChange = (event: KeyboardEvent) => {
      const endCoordinates = event.endCoordinates;
      const nextHeight = Math.max(
        0,
        Math.round(endCoordinates?.height ?? 0),
      );
      const windowHeight = Dimensions.get('window').height;
      const isOffscreen =
        typeof endCoordinates?.screenY === 'number' &&
        endCoordinates.screenY >= windowHeight - 1;
      if (isOffscreen || nextHeight <= 0) {
        setKeyboardVisible(false);
        setKeyboardHeight(0);
        return;
      }
      setKeyboardVisible(true);
      setKeyboardHeight(nextHeight);
    };

    const handleHide = () => {
      setKeyboardVisible(false);
      setKeyboardHeight(0);
    };

    if (Platform.OS === 'ios') {
      const willShowSub = Keyboard.addListener('keyboardWillShow', handleShow);
      const didShowSub = Keyboard.addListener('keyboardDidShow', handleShow);
      const willChangeSub = Keyboard.addListener(
        'keyboardWillChangeFrame',
        handleFrameChange,
      );
      const willHideSub = Keyboard.addListener('keyboardWillHide', handleHide);
      const didHideSub = Keyboard.addListener('keyboardDidHide', handleHide);

      return () => {
        willShowSub.remove();
        didShowSub.remove();
        willChangeSub.remove();
        willHideSub.remove();
        didHideSub.remove();
      };
    }

    const didShowSub = Keyboard.addListener('keyboardDidShow', handleShow);
    const didHideSub = Keyboard.addListener('keyboardDidHide', handleHide);

    return () => {
      didShowSub.remove();
      didHideSub.remove();
    };
  }, []);

  const clearAutoDismissTimer = () => {
    if (autoDismissTimerRef.current !== null) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
  };

  const finishExit = (expectedToken: number) => {
    if (animTokenRef.current !== expectedToken) {
      return;
    }
    isExitingRef.current = false;
    const finishedToast = activeToastRef.current;
    activeToastRef.current = null;
    setRenderedToast(null);
    if (finishedToast && useUiPreviewStore.getState().toast === finishedToast) {
      dismissToast();
    }
  };

  const startExit = (expectedToken: number) => {
    if (animTokenRef.current !== expectedToken || isExitingRef.current) {
      return;
    }
    clearAutoDismissTimer();
    isExitingRef.current = true;

    if (reduceMotionRef.current) {
      translateY.value = EXIT_TRANSLATE_Y;
      opacity.value = 0;
      scale.value = 0.96;
      finishExit(expectedToken);
      return;
    }

    opacity.value = withTiming(0, {
      duration: 200,
      easing: Easing.in(Easing.quad),
    });
    scale.value = withTiming(0.96, {
      duration: EXIT_DURATION_MS,
      easing: Easing.in(Easing.cubic),
    });
    translateY.value = withTiming(
      EXIT_TRANSLATE_Y,
      {
        duration: EXIT_DURATION_MS,
        easing: Easing.in(Easing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(finishExit)(expectedToken);
        }
      },
    );
  };

  useEffect(() => {
    if (!toast) {
      if (activeToastRef.current !== null && !isExitingRef.current) {
        startExit(animTokenRef.current);
      }
      return;
    }

    clearAutoDismissTimer();
    animTokenRef.current += 1;
    const token = animTokenRef.current;
    isExitingRef.current = false;
    activeToastRef.current = toast;
    setRenderedToast(toast);

    cancelAnimation(translateY);
    cancelAnimation(opacity);
    cancelAnimation(scale);

    if (reduceMotionRef.current) {
      translateY.value = 0;
      opacity.value = 1;
      scale.value = 1;
    } else {
      translateY.value = ENTER_TRANSLATE_Y;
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

    autoDismissTimerRef.current = setTimeout(() => {
      autoDismissTimerRef.current = null;
      startExit(token);
    }, AUTO_DISMISS_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  useEffect(() => {
    return () => {
      clearAutoDismissTimer();
      animTokenRef.current += 1;
      cancelAnimation(translateY);
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [translateY, opacity, scale]);

  const handlePressDismiss = () => {
    startExit(animTokenRef.current);
  };

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!renderedToast) {
    return null;
  }

  const isFloatingSessionPillVisible =
    (hasActiveSession && isMinimized && !isSessionExiting) ||
    previewPillVisible;

  const toastBottomOffset = resolveToastBottomOffset({
    bottomInset: insets.bottom,
    minBottomPadding: spacing.md,
    isSessionTimerDockVisible:
      hasActiveSession && !isMinimized && !isSessionExiting && isSessionTimerDockVisible,
    isFloatingSessionPillVisible,
    isKeyboardVisible: keyboardVisible,
    keyboardHeight,
  });

  const symbolColor =
    renderedToast.tone === 'positive'
      ? theme.accent.positive
      : renderedToast.tone === 'pr'
        ? theme.accent.pr
        : renderedToast.tone === 'warning'
          ? theme.accent.warning
          : renderedToast.tone === 'danger'
            ? theme.accent.danger
            : theme.text.primary;

  const iconWrapBg =
    renderedToast.tone === 'positive'
      ? theme.accent.positiveSoft
      : renderedToast.tone === 'pr'
        ? theme.accent.prSoft
        : renderedToast.tone === 'warning'
          ? theme.accent.warningSoft
          : renderedToast.tone === 'danger'
            ? theme.accent.dangerSoft
            : theme.surface.cardSubtle;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.container,
        { bottom: toastBottomOffset },
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={handlePressDismiss}
        accessibilityRole="button"
        accessibilityLabel={`Notifica: ${renderedToast.title}. Tocca per chiudere`}
        style={styles.pressableWrap}
      >
        <LiquidGlassSurface
          isInteractive
          radius={renderedToast.subtitle ? 22 : radii.pill}
          style={[
            styles.pillShadow,
            { shadowOpacity: theme.isDark ? 0.32 : 0.14 },
          ]}
          contentStyle={styles.pillContent}
        >
          <View
            style={[
              styles.iconWrap,
              {
                backgroundColor: iconWrapBg,
              },
            ]}
          >
            <AppSymbol
              name={renderedToast.symbol}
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
              {renderedToast.title}
            </Text>
            {renderedToast.subtitle ? (
              <Text
                numberOfLines={2}
                style={[typography.caption, { color: theme.text.secondary }]}
              >
                {renderedToast.subtitle}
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
