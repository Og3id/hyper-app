import * as Haptics from 'expo-haptics';
import { usePathname } from 'expo-router';
import {
  createContext,
  Fragment,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/ui/AppSymbol';
import {
  createRootSheetPortalStore,
  shouldClosePortalOnRouteChange,
  type RootSheetPortalStore,
} from '@/domain/rootSheetPortalStore';
import {
  resolveRootSheetSurfaceSpec,
  ROOT_SHEET_ANIMATION_BY_VARIANT,
  ROOT_SHEET_DEFAULTS,
  ROOT_SHEET_KEYBOARD_METRICS,
  type RootSheetBackdropStrength,
  type RootSheetVariant,
} from '@/domain/rootSheetPresentation';
import { useAppTheme } from '@/store/themeStore';
import {
  borderWidths,
  continuousCurve,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

export type { RootSheetBackdropStrength, RootSheetVariant };

const SHEET_SWIPE_DISMISS_DISTANCE_PT = 60;
const SHEET_SWIPE_DISMISS_VELOCITY = 600;

type ReactPortalStore = RootSheetPortalStore<ReactNode>;

const RootSheetPortalContext = createContext<ReactPortalStore | null>(null);
const RootSheetDragYContext = createContext<SharedValue<number> | null>(null);

// Module-level cached reduceMotion store so opening any sheet NEVER triggers an
// async AccessibilityInfo bridge call + mid-animation setState re-render.
let cachedReduceMotion = false;
let reduceMotionSubscribed = false;
const reduceMotionListeners = new Set<() => void>();

function subscribeReduceMotion(listener: () => void): () => void {
  reduceMotionListeners.add(listener);
  if (!reduceMotionSubscribed) {
    reduceMotionSubscribed = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (cachedReduceMotion !== enabled) {
          cachedReduceMotion = enabled;
          reduceMotionListeners.forEach((fn) => fn());
        }
      })
      .catch(() => {});

    AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      if (cachedReduceMotion !== enabled) {
        cachedReduceMotion = enabled;
        reduceMotionListeners.forEach((fn) => fn());
      }
    });
  }
  return () => {
    reduceMotionListeners.delete(listener);
  };
}

function getReduceMotionSnapshot(): boolean {
  return cachedReduceMotion;
}

export function useReduceMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduceMotion,
    getReduceMotionSnapshot,
    getReduceMotionSnapshot,
  );
}

/**
 * Lightweight keyboard visibility hook synchronized with native show/hide events
 * (`keyboardWillShow` / `keyboardWillHide` on iOS, `keyboardDidShow` / `keyboardDidHide` on Android).
 */
export function useKeyboardVisible(): boolean {
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setKeyboardVisible(true);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return keyboardVisible;
}

const emptyPortalEntries: readonly unknown[] = [];
const noopPortalSubscribe = () => () => {};
const getEmptyPortalSnapshot = () => emptyPortalEntries;

/**
 * Returns true while at least one `RootSheetPortal` window is currently mounted
 * in the nearest `RootSheetPortalProvider`. Used by `active-session.tsx` to
 * guarantee `SessionKeyboardAccessory` never appears over secondary sheets.
 */
export function useHasOpenRootSheet(): boolean {
  const store = useContext(RootSheetPortalContext);
  const entries = useSyncExternalStore(
    store ? store.subscribe : noopPortalSubscribe,
    store ? store.getSnapshot : getEmptyPortalSnapshot,
    store ? store.getSnapshot : getEmptyPortalSnapshot,
  );
  return entries.length > 0;
}

/**
 * Centralized Reanimated keyboard styling for native iOS `formSheet` modals
 * with `<TextInput>` (e.g. exercise form, plate calculator, warmup generator).
 * Eliminates `<KeyboardAvoidingView>` gaps and collapses `insets.bottom` to 0
 * while the keyboard is open, leaving only compact internal footer padding.
 */
export function useFormSheetKeyboardStyles(
  insetsBottom: number,
  minBottomPadding: number = ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding,
) {
  const animatedKeyboard = useAnimatedKeyboard();
  const isKeyboardOpen = useKeyboardVisible();
  const isIOS = Platform.OS === 'ios';

  const androidKbOpenSv = useSharedValue(isKeyboardOpen ? 1 : 0);
  useEffect(() => {
    androidKbOpenSv.value = isKeyboardOpen ? 1 : 0;
  }, [isKeyboardOpen, androidKbOpenSv]);

  const openBottomPad = Math.max(0, minBottomPadding);
  const closedBottomPad = Math.max(insetsBottom, openBottomPad);
  const extraBottomPad = Math.max(0, closedBottomPad - openBottomPad);

  const containerStyle = useAnimatedStyle(() => {
    if (!isIOS) {
      return { paddingBottom: 0 };
    }
    return {
      paddingBottom: Math.max(0, animatedKeyboard.height.value),
    };
  });

  const footerStyle = useAnimatedStyle(() => {
    if (isIOS) {
      const kb = Math.max(0, animatedKeyboard.height.value);
      return {
        paddingBottom: openBottomPad + Math.max(0, extraBottomPad - kb),
      };
    }
    return {
      paddingBottom:
        androidKbOpenSv.value === 1 ? openBottomPad : closedBottomPad,
    };
  });

  return {
    isKeyboardOpen,
    containerStyle,
    footerStyle,
  };
}

export interface SheetKeyboardDismissPillProps {
  readonly onPress?: () => void;
  readonly label?: string;
}

/**
 * Compact opaque "Fine" pill anchored ABOVE secondary input windows (never
 * between the keyboard and the bottom edge of the sheet), letting users dismiss
 * iOS numeric/decimal pads with 1 tap while keeping 0px gap above the keyboard.
 */
export function SheetKeyboardDismissPill({
  onPress,
  label = 'Fine',
}: SheetKeyboardDismissPillProps) {
  const { theme } = useAppTheme();

  const handlePress = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (onPress) {
      onPress();
    } else {
      Keyboard.dismiss();
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Chiudi tastiera"
      style={({ pressed }) => [
        styles.keyboardDonePill,
        {
          backgroundColor: theme.overlay.keyboardAccessorySurface,
          borderColor: theme.brand.border,
          opacity: pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      <AppSymbol
        name="keyboard.chevron.compact.down"
        size={14}
        color={theme.brand.primary}
        weight="semibold"
      />
      <Text
        style={[
          typography.caption,
          styles.keyboardDoneLabel,
          { color: theme.text.primary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function resolveNumericMaxHeightPx(
  maxHeight: ViewStyle['maxHeight'],
  windowHeight: number,
  fallbackPercent: number,
): number {
  if (typeof maxHeight === 'number' && Number.isFinite(maxHeight) && maxHeight > 0) {
    return maxHeight;
  }
  if (typeof maxHeight === 'string' && maxHeight.endsWith('%')) {
    const parsed = Number.parseFloat(maxHeight);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round((windowHeight * parsed) / 100);
    }
  }
  return Math.round((windowHeight * fallbackPercent) / 100);
}

/**
 * Returns a header-only swipe-down PanGesture bound directly to the parent
 * `RootSheetPortal` surface container so dragging moves the entire bordered sheet
 * seamlessly and hands off to the smooth slide-down exit animation.
 */
export function useRootSheetSwipeDismiss(
  onDismiss: () => void,
  enabled = true,
) {
  const dragY = useContext(RootSheetDragYContext);
  const fallbackDragY = useSharedValue(0);
  const activeDragY = dragY ?? fallbackDragY;

  return Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY(10)
    .onUpdate((event) => {
      activeDragY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (
        event.translationY >= SHEET_SWIPE_DISMISS_DISTANCE_PT ||
        event.velocityY >= SHEET_SWIPE_DISMISS_VELOCITY
      ) {
        runOnJS(onDismiss)();
      } else {
        activeDragY.value = withTiming(0, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
      }
    })
    .onFinalize((_, success) => {
      if (!success) {
        activeDragY.value = withTiming(0, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        });
      }
    });
}

export interface RootSheetDragHeaderProps {
  readonly onDismiss: () => void;
  readonly enabled?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

/**
 * Header-only swipe-down strip bound to the nearest `RootSheetPortal` surface.
 */
export function RootSheetDragHeader({
  onDismiss,
  enabled = true,
  style,
  children,
}: RootSheetDragHeaderProps) {
  const panGesture = useRootSheetSwipeDismiss(onDismiss, enabled);
  return (
    <GestureDetector gesture={panGesture}>
      <View collapsable={false} style={style}>
        {children}
      </View>
    </GestureDetector>
  );
}

function RootSheetPortalHost({ store }: { readonly store: ReactPortalStore }) {
  const entries = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  if (entries.length === 0) {
    return null;
  }

  return (
    <View style={styles.hostOverlay} pointerEvents="box-none">
      {entries.map((entry) => (
        <Fragment key={entry.id}>{entry.node}</Fragment>
      ))}
    </View>
  );
}

export interface RootSheetPortalProviderProps {
  readonly children: ReactNode;
}

/**
 * Provides an in-tree portal host mounted above its children.
 * - Mounted once in `src/app/_layout.tsx` around `<Stack />` so sheets opened from
 *   `(tabs)` screens render ABOVE `NativeTabs` and `FloatingSessionPill` (and below
 *   `LiquidGlassToast`).
 * - Can also be mounted locally inside native iOS `formSheet` modals (`exercise-picker-modal`,
 *   `exercise-form-modal`) so nested sheets stay above the UIKit-presented modal.
 */
export function RootSheetPortalProvider({
  children,
}: RootSheetPortalProviderProps) {
  const [store] = useState<ReactPortalStore>(() =>
    createRootSheetPortalStore<ReactNode>(),
  );

  return (
    <RootSheetPortalContext.Provider value={store}>
      <View style={styles.providerRoot} pointerEvents="box-none">
        {children}
        <RootSheetPortalHost store={store} />
      </View>
    </RootSheetPortalContext.Provider>
  );
}

interface KeyboardAwareSheetBodyProps {
  readonly visible: boolean;
  readonly maxHeight: ViewStyle['maxHeight'];
  readonly windowHeight: number;
  readonly insetsTop: number;
  readonly insetsBottom: number;
  readonly reduceMotionSv: SharedValue<number>;
  readonly sheetAnimatedStyle: ReturnType<typeof useAnimatedStyle>;
  readonly dragY: SharedValue<number>;
  readonly surfaceSpec: ReturnType<typeof resolveRootSheetSurfaceSpec>;
  readonly surfaceStyle?: StyleProp<ViewStyle>;
  readonly onSurfaceLayout: (event: LayoutChangeEvent) => void;
  readonly children: ReactNode;
}

/**
 * Centralized Reanimated keyboard dock for `variant="sheet"` windows with `<TextInput>`.
 * - Keeps the opaque sheet surface (`theme.overlay.sheetSurface` + left/right borders) permanently
 *   anchored to `bottom: 0` behind the keyboard — never detaching it into mid-air — so zero dark gap
 *   or rounded-corner seam can ever appear in any frame.
 * - Applies `useAnimatedKeyboard().height` directly as `paddingBottom` inside the opaque sheet
 *   surface while simultaneously collapsing `insets.bottom` to `0`, keeping sheet content flush above
 *   the keyboard with compact internal breathing room.
 * - Anchors a single compact "Fine" pill ABOVE the top-right edge of the sheet while the keyboard is
 *   open, strictly respecting `insets.top` (never overlapping the status bar / Dynamic Island).
 */
function KeyboardAwareSheetBody({
  visible,
  maxHeight,
  windowHeight,
  insetsTop,
  insetsBottom,
  reduceMotionSv,
  sheetAnimatedStyle,
  dragY,
  surfaceSpec,
  surfaceStyle,
  onSurfaceLayout,
  children,
}: KeyboardAwareSheetBodyProps) {
  const animatedKeyboard = useAnimatedKeyboard();
  const isKeyboardOpen = useKeyboardVisible();
  const isIOS = Platform.OS === 'ios';

  const androidKbOpenSv = useSharedValue(isKeyboardOpen ? 1 : 0);
  useEffect(() => {
    androidKbOpenSv.value = isKeyboardOpen ? 1 : 0;
  }, [isKeyboardOpen, androidKbOpenSv]);

  const topSafePadding = Math.max(
    insetsTop,
    ROOT_SHEET_KEYBOARD_METRICS.topSafeMinPadding,
  );
  const closedMaxHeightPx = resolveNumericMaxHeightPx(
    maxHeight,
    windowHeight,
    90,
  );
  const openBottomPad = ROOT_SHEET_KEYBOARD_METRICS.sheetMinBottomPadding;
  const closedBottomPad = Math.max(insetsBottom, openBottomPad);
  const extraBottomPad = Math.max(0, closedBottomPad - openBottomPad);

  const positionerMaxHeightStyle = useAnimatedStyle(() => {
    const viewportAvailable = Math.max(160, windowHeight - topSafePadding);
    if (!isIOS) {
      return {
        maxHeight: Math.min(closedMaxHeightPx, viewportAvailable),
      };
    }
    const kb = Math.max(0, animatedKeyboard.height.value);
    return {
      maxHeight: Math.min(closedMaxHeightPx + kb, viewportAvailable),
    };
  });

  const surfaceBottomPaddingStyle = useAnimatedStyle(() => {
    if (isIOS) {
      const kb = Math.max(0, animatedKeyboard.height.value);
      const contentPad = openBottomPad + Math.max(0, extraBottomPad - kb);
      return { paddingBottom: kb + contentPad };
    }
    return {
      paddingBottom:
        androidKbOpenSv.value === 1 ? openBottomPad : closedBottomPad,
    };
  });

  const doneBarAnimatedStyle = useAnimatedStyle(() => {
    if (isIOS) {
      const kb = Math.max(0, animatedKeyboard.height.value);
      const openProgress = kb <= 0 ? 0 : Math.min(1, kb / 120);
      return {
        height: openProgress * ROOT_SHEET_KEYBOARD_METRICS.doneBarHeight,
        opacity: openProgress,
        transform:
          reduceMotionSv.value === 1
            ? []
            : [{ translateY: (1 - openProgress) * 6 }],
      };
    }
    const open = androidKbOpenSv.value;
    return {
      height: open * ROOT_SHEET_KEYBOARD_METRICS.doneBarHeight,
      opacity: open,
    };
  });

  return (
    <View
      style={[
        styles.sheetKeyboardWrap,
        { paddingTop: topSafePadding },
      ]}
      pointerEvents="box-none"
    >
      <Animated.View
        style={[
          styles.sheetPositioner,
          positionerMaxHeightStyle,
          sheetAnimatedStyle,
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.sheetDoneBar, doneBarAnimatedStyle]}
          pointerEvents={visible && isKeyboardOpen ? 'box-none' : 'none'}
        >
          <SheetKeyboardDismissPill />
        </Animated.View>

        <Animated.View
          onLayout={onSurfaceLayout}
          style={[
            styles.sheetSurfaceBase,
            styles.sheetSurfaceFlexShrink,
            surfaceSpec,
            surfaceStyle,
            surfaceBottomPaddingStyle,
          ]}
        >
          <RootSheetDragYContext.Provider value={dragY}>
            {children}
          </RootSheetDragYContext.Provider>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

interface KeyboardAwareCenterFrameProps {
  readonly visible: boolean;
  readonly zIndex: number;
  readonly maxWidth: number;
  readonly maxHeight: ViewStyle['maxHeight'];
  readonly windowHeight: number;
  readonly insetsTop: number;
  readonly insetsBottom: number;
  readonly reduceMotionSv: SharedValue<number>;
  readonly backdropColor: string;
  readonly backdropDismissible: boolean;
  readonly backdropAccessibilityLabel: string;
  readonly backdropAnimatedStyle: ReturnType<typeof useAnimatedStyle>;
  readonly centerAnimatedStyle: ReturnType<typeof useAnimatedStyle>;
  readonly surfaceSpec: ReturnType<typeof resolveRootSheetSurfaceSpec>;
  readonly surfaceStyle?: StyleProp<ViewStyle>;
  readonly onBackdropPress: () => void;
  readonly children: ReactNode;
}

/**
 * Centralized Reanimated keyboard layout for `variant="center"` dialogs with `<TextInput>`.
 * Smoothly repositions the centered card inside the visible area above the keyboard,
 * zeros out bottom safe-area padding while keyboard is visible, and anchors a compact
 * "Fine" pill cleanly above the card's top-right edge.
 */
function KeyboardAwareCenterFrame({
  visible,
  zIndex,
  maxWidth,
  maxHeight,
  windowHeight,
  insetsTop,
  insetsBottom,
  reduceMotionSv,
  backdropColor,
  backdropDismissible,
  backdropAccessibilityLabel,
  backdropAnimatedStyle,
  centerAnimatedStyle,
  surfaceSpec,
  surfaceStyle,
  onBackdropPress,
  children,
}: KeyboardAwareCenterFrameProps) {
  const animatedKeyboard = useAnimatedKeyboard();
  const isKeyboardOpen = useKeyboardVisible();
  const isIOS = Platform.OS === 'ios';

  const androidKbOpenSv = useSharedValue(isKeyboardOpen ? 1 : 0);
  useEffect(() => {
    androidKbOpenSv.value = isKeyboardOpen ? 1 : 0;
  }, [isKeyboardOpen, androidKbOpenSv]);

  const topPad = Math.max(insetsTop, 20);
  const closedBottomPad = Math.max(insetsBottom, 20);
  const closedMaxHeightPx = resolveNumericMaxHeightPx(
    maxHeight,
    windowHeight,
    84,
  );

  const rootKeyboardPaddingStyle = useAnimatedStyle(() => {
    if (!isIOS) {
      return {
        paddingBottom:
          androidKbOpenSv.value === 1
            ? ROOT_SHEET_KEYBOARD_METRICS.centerKeyboardClearance
            : closedBottomPad,
      };
    }
    const kb = Math.max(0, animatedKeyboard.height.value);
    const kbBottom =
      kb + Math.min(kb, ROOT_SHEET_KEYBOARD_METRICS.centerKeyboardClearance);
    return {
      paddingBottom: Math.max(closedBottomPad, kbBottom),
    };
  });

  const positionerMaxHeightStyle = useAnimatedStyle(() => {
    if (!isIOS) {
      return {
        maxHeight: Math.min(
          closedMaxHeightPx,
          Math.max(160, windowHeight - topPad - closedBottomPad),
        ),
      };
    }
    const kb = Math.max(0, animatedKeyboard.height.value);
    const effectiveBottom = Math.max(
      closedBottomPad,
      kb + Math.min(kb, ROOT_SHEET_KEYBOARD_METRICS.centerKeyboardClearance),
    );
    const availableHeight = Math.max(160, windowHeight - topPad - effectiveBottom);
    return {
      maxHeight: Math.min(closedMaxHeightPx, availableHeight),
    };
  });

  const doneBarAnimatedStyle = useAnimatedStyle(() => {
    if (isIOS) {
      const kb = Math.max(0, animatedKeyboard.height.value);
      const openProgress = kb <= 0 ? 0 : Math.min(1, kb / 120);
      return {
        height: openProgress * ROOT_SHEET_KEYBOARD_METRICS.doneBarHeight,
        opacity: openProgress,
        transform:
          reduceMotionSv.value === 1
            ? []
            : [{ translateY: (1 - openProgress) * 6 }],
      };
    }
    const open = androidKbOpenSv.value;
    return {
      height: open * ROOT_SHEET_KEYBOARD_METRICS.doneBarHeight,
      opacity: open,
    };
  });

  return (
    <Animated.View
      style={[
        styles.overlayRootCenter,
        {
          zIndex,
          paddingTop: topPad,
        },
        rootKeyboardPaddingStyle,
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityViewIsModal={visible}
    >
      <Animated.View
        style={[
          styles.backdrop,
          { backgroundColor: backdropColor },
          backdropAnimatedStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={!backdropDismissible || !visible}
          onPress={onBackdropPress}
          accessibilityRole="button"
          accessibilityLabel={backdropAccessibilityLabel}
        />
      </Animated.View>

      <Animated.View
        style={[
          styles.centerPositioner,
          { maxWidth },
          positionerMaxHeightStyle,
          centerAnimatedStyle,
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.centerDoneBar, doneBarAnimatedStyle]}
          pointerEvents={visible && isKeyboardOpen ? 'box-none' : 'none'}
        >
          <SheetKeyboardDismissPill />
        </Animated.View>

        <View
          style={[
            styles.centerSurfaceBase,
            styles.sheetSurfaceFlexShrink,
            surfaceSpec,
            surfaceStyle,
          ]}
        >
          {children}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

interface RootSheetOverlayFrameProps {
  readonly visible: boolean;
  readonly variant: RootSheetVariant;
  readonly backdropDismissible: boolean;
  readonly backdropStrength: RootSheetBackdropStrength;
  readonly backdropAccessibilityLabel: string;
  readonly avoidKeyboard: boolean;
  readonly maxWidth: number;
  readonly maxHeight: ViewStyle['maxHeight'];
  readonly zIndex: number;
  readonly surfaceStyle?: StyleProp<ViewStyle>;
  readonly onBackdropPress: () => void;
  readonly onExitComplete: () => void;
  readonly children: ReactNode;
}

function RootSheetOverlayFrame({
  visible,
  variant,
  backdropDismissible,
  backdropStrength,
  backdropAccessibilityLabel,
  avoidKeyboard,
  maxWidth,
  maxHeight,
  zIndex,
  surfaceStyle,
  onBackdropPress,
  onExitComplete,
  children,
}: RootSheetOverlayFrameProps) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const measuredHeight = useSharedValue(0);
  const isClosing = useSharedValue(0);
  const reduceMotionSv = useSharedValue(reduceMotion ? 1 : 0);

  const animSpec = ROOT_SHEET_ANIMATION_BY_VARIANT[variant];
  const fallbackSlideDistance = Math.max(
    320,
    Math.round(windowHeight * 0.55),
  );

  const onExitCompleteRef = useRef(onExitComplete);
  const onBackdropPressRef = useRef(onBackdropPress);

  useEffect(() => {
    onExitCompleteRef.current = onExitComplete;
    onBackdropPressRef.current = onBackdropPress;
  }, [onExitComplete, onBackdropPress]);

  const invokeExitComplete = () => {
    onExitCompleteRef.current();
  };

  useEffect(() => {
    reduceMotionSv.value = reduceMotion ? 1 : 0;
  }, [reduceMotion, reduceMotionSv]);

  useEffect(() => {
    if (visible) {
      isClosing.value = 0;
      dragY.value = 0;
      progress.value = withTiming(1, {
        duration: reduceMotion
          ? animSpec.reduceMotionDurationMs
          : animSpec.openDurationMs,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      isClosing.value = 1;
      progress.value = withTiming(
        0,
        {
          duration: reduceMotion
            ? animSpec.reduceMotionDurationMs
            : animSpec.closeDurationMs,
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (finished) {
            runOnJS(invokeExitComplete)();
          }
        },
      );
    }
  }, [
    visible,
    reduceMotion,
    animSpec.openDurationMs,
    animSpec.closeDurationMs,
    animSpec.reduceMotionDurationMs,
    progress,
    dragY,
    isClosing,
  ]);

  useEffect(() => {
    if (!visible || !backdropDismissible) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackdropPressRef.current();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [visible, backdropDismissible]);

  const handleSurfaceLayout = (event: LayoutChangeEvent) => {
    const h = Math.ceil(event.nativeEvent.layout.height);
    if (h > 0) {
      measuredHeight.value = h;
    }
  };

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotionSv.value === 1) {
      return {
        opacity: progress.value,
        transform: [{ translateY: dragY.value }],
      };
    }

    const distance =
      measuredHeight.value > 0
        ? measuredHeight.value + 40
        : fallbackSlideDistance;
    const slideY = (1 - progress.value) * distance;
    const opacity =
      isClosing.value === 1
        ? 1
        : interpolate(
            progress.value,
            [0, 0.08, 1],
            [0, 1, 1],
            Extrapolation.CLAMP,
          );

    return {
      opacity,
      transform: [{ translateY: slideY + dragY.value }],
    };
  });

  const centerAnimatedStyle = useAnimatedStyle(() => {
    if (reduceMotionSv.value === 1) {
      return {
        opacity: progress.value,
      };
    }

    const minScale =
      isClosing.value === 1
        ? animSpec.centerCloseEndScale
        : animSpec.centerOpenStartScale;
    const scale = interpolate(
      progress.value,
      [0, 1],
      [minScale, 1],
      Extrapolation.CLAMP,
    );
    const translateY = interpolate(
      progress.value,
      [0, 1],
      [animSpec.centerOffsetY, 0],
      Extrapolation.CLAMP,
    );
    const opacity =
      isClosing.value === 1
        ? progress.value
        : interpolate(
            progress.value,
            [0, 0.45, 1],
            [0, 1, 1],
            Extrapolation.CLAMP,
          );

    return {
      opacity,
      transform: [{ translateY }, { scale }],
    };
  });

  const backdropColor =
    backdropStrength === 'strong'
      ? theme.overlay.scrimStrong
      : theme.overlay.scrim;

  const surfaceSpec = resolveRootSheetSurfaceSpec(variant, theme);

  if (variant === 'center') {
    if (avoidKeyboard) {
      return (
        <KeyboardAwareCenterFrame
          visible={visible}
          zIndex={zIndex}
          maxWidth={maxWidth}
          maxHeight={maxHeight}
          windowHeight={windowHeight}
          insetsTop={insets.top}
          insetsBottom={insets.bottom}
          reduceMotionSv={reduceMotionSv}
          backdropColor={backdropColor}
          backdropDismissible={backdropDismissible}
          backdropAccessibilityLabel={backdropAccessibilityLabel}
          backdropAnimatedStyle={backdropAnimatedStyle}
          centerAnimatedStyle={centerAnimatedStyle}
          surfaceSpec={surfaceSpec}
          surfaceStyle={surfaceStyle}
          onBackdropPress={onBackdropPress}
        >
          {children}
        </KeyboardAwareCenterFrame>
      );
    }

    return (
      <View
        style={[
          styles.overlayRootCenter,
          {
            zIndex,
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
        pointerEvents={visible ? 'box-none' : 'none'}
        accessibilityViewIsModal={visible}
      >
        <Animated.View
          style={[
            styles.backdrop,
            { backgroundColor: backdropColor },
            backdropAnimatedStyle,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={!backdropDismissible || !visible}
            onPress={onBackdropPress}
            accessibilityRole="button"
            accessibilityLabel={backdropAccessibilityLabel}
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.centerPositioner,
            { maxWidth, maxHeight },
            centerAnimatedStyle,
          ]}
        >
          <View
            style={[
              styles.centerSurfaceBase,
              surfaceSpec,
              surfaceStyle,
            ]}
          >
            {children}
          </View>
        </Animated.View>
      </View>
    );
  }

  return (
    <View
      style={[styles.overlayRootSheet, { zIndex }]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityViewIsModal={visible}
    >
      <Animated.View
        style={[
          styles.backdrop,
          { backgroundColor: backdropColor },
          backdropAnimatedStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={!backdropDismissible || !visible}
          onPress={onBackdropPress}
          accessibilityRole="button"
          accessibilityLabel={backdropAccessibilityLabel}
        />
      </Animated.View>

      {avoidKeyboard ? (
        <KeyboardAwareSheetBody
          visible={visible}
          maxHeight={maxHeight}
          windowHeight={windowHeight}
          insetsTop={insets.top}
          insetsBottom={insets.bottom}
          reduceMotionSv={reduceMotionSv}
          sheetAnimatedStyle={sheetAnimatedStyle}
          dragY={dragY}
          surfaceSpec={surfaceSpec}
          surfaceStyle={surfaceStyle}
          onSurfaceLayout={handleSurfaceLayout}
        >
          {children}
        </KeyboardAwareSheetBody>
      ) : (
        <Animated.View
          style={[
            styles.sheetPositioner,
            { maxHeight },
            sheetAnimatedStyle,
          ]}
        >
          <View
            onLayout={handleSurfaceLayout}
            style={[
              styles.sheetSurfaceBase,
              surfaceSpec,
              surfaceStyle,
            ]}
          >
            <RootSheetDragYContext.Provider value={dragY}>
              {children}
            </RootSheetDragYContext.Provider>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

export interface RootSheetPortalProps {
  readonly visible: boolean;
  readonly variant?: RootSheetVariant;
  readonly onRequestClose?: () => void;
  readonly backdropDismissible?: boolean;
  readonly backdropStrength?: RootSheetBackdropStrength;
  readonly backdropAccessibilityLabel?: string;
  readonly avoidKeyboard?: boolean;
  readonly maxWidth?: number;
  readonly maxHeight?: ViewStyle['maxHeight'];
  readonly zIndex?: number;
  readonly surfaceStyle?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

/**
 * Universal in-tree secondary window portal with:
 * - Real native-driver open AND close animations (`isRendered` stays mounted until
 *   the exit animation finishes, never snapping away abruptly).
 * - Centralized `useAnimatedKeyboard()` positioning with 0px keyboard gap: the opaque
 *   sheet surface stays anchored to `bottom: 0` behind the keyboard, absorbing keyboard height
 *   as internal `paddingBottom` while collapsing `insets.bottom` to `0`, paired with a single
 *   compact "Fine" pill anchored ABOVE the window (never between sheet & keyboard).
 * - Two presentation variants:
 *   - `variant="sheet"` (default): smooth bottom slide + crisp top/left/right 1pt border.
 *   - `variant="center"`: centered compact modal card with scale (0.94->1 / 1->0.95) +
 *     subtle translateY (12->0) + crisp 4-sided 1pt border + uniform continuous radius.
 * - Automatic route-change dismissal when active pathname changes while visible.
 */
export function RootSheetPortal({
  visible,
  variant = 'sheet',
  onRequestClose,
  backdropDismissible = true,
  backdropStrength = 'normal',
  backdropAccessibilityLabel = 'Chiudi finestra',
  avoidKeyboard = false,
  maxWidth = ROOT_SHEET_DEFAULTS.centerMaxWidth,
  maxHeight,
  zIndex = ROOT_SHEET_DEFAULTS.baseZIndex,
  surfaceStyle,
  children,
}: RootSheetPortalProps) {
  const store = useContext(RootSheetPortalContext);
  const id = useId();
  const pathname = usePathname();

  const [isRendered, setIsRendered] = useState(visible);
  const prevPathnameRef = useRef<string>(pathname);
  const visibleRef = useRef(visible);
  const cachedChildrenRef = useRef<ReactNode>(null);
  const onRequestCloseRef = useRef(onRequestClose);

  // Synchronously flip mounted flag on open so the opening animation starts on frame 0.
  if (visible && !isRendered) {
    setIsRendered(true);
  }

  useEffect(() => {
    onRequestCloseRef.current = onRequestClose;
  }, [onRequestClose]);

  useEffect(() => {
    const previousPathname = prevPathnameRef.current;
    prevPathnameRef.current = pathname;
    if (
      shouldClosePortalOnRouteChange({
        visible,
        previousPathname,
        currentPathname: pathname,
      })
    ) {
      onRequestCloseRef.current?.();
    }
  }, [pathname, visible]);

  const handleBackdropPress = useCallback(() => {
    if (backdropDismissible) {
      onRequestCloseRef.current?.();
    }
  }, [backdropDismissible]);

  const handleExitComplete = useCallback(() => {
    if (!visibleRef.current) {
      setIsRendered(false);
    }
  }, []);

  const resolvedMaxHeight: ViewStyle['maxHeight'] =
    maxHeight ??
    (variant === 'center'
      ? ROOT_SHEET_DEFAULTS.centerMaxHeightPercent
      : ROOT_SHEET_DEFAULTS.sheetMaxHeightPercent);

  useLayoutEffect(() => {
    visibleRef.current = visible;
    if (visible && children !== null && children !== undefined) {
      cachedChildrenRef.current = children;
    }

    if (!store) {
      return;
    }

    if (!isRendered) {
      cachedChildrenRef.current = null;
      store.remove(id);
      return;
    }

    const contentToRender = visible ? children : cachedChildrenRef.current;
    if (contentToRender === null || contentToRender === undefined) {
      if (!visible) {
        store.remove(id);
      }
      return;
    }

    store.upsert(
      id,
      <RootSheetOverlayFrame
        visible={visible}
        variant={variant}
        backdropDismissible={backdropDismissible}
        backdropStrength={backdropStrength}
        backdropAccessibilityLabel={backdropAccessibilityLabel}
        avoidKeyboard={avoidKeyboard}
        maxWidth={maxWidth}
        maxHeight={resolvedMaxHeight}
        zIndex={zIndex}
        surfaceStyle={surfaceStyle}
        onBackdropPress={handleBackdropPress}
        onExitComplete={handleExitComplete}
      >
        {contentToRender}
      </RootSheetOverlayFrame>,
    );
  }, [
    store,
    id,
    isRendered,
    visible,
    variant,
    backdropDismissible,
    backdropStrength,
    backdropAccessibilityLabel,
    avoidKeyboard,
    maxWidth,
    resolvedMaxHeight,
    zIndex,
    surfaceStyle,
    handleBackdropPress,
    handleExitComplete,
    children,
  ]);

  useLayoutEffect(() => {
    if (!store) {
      return;
    }
    return () => {
      cachedChildrenRef.current = null;
      store.remove(id);
    };
  }, [store, id]);

  // Graceful fallback if rendered outside any provider (e.g. isolated preview).
  if (!store) {
    return visible ? <>{children}</> : null;
  }

  return null;
}

const styles = StyleSheet.create({
  providerRoot: {
    flex: 1,
  },
  hostOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 85,
    elevation: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  overlayRootSheet: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  sheetKeyboardWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetPositioner: {
    width: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
  },
  sheetDoneBar: {
    width: '100%',
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    paddingBottom: ROOT_SHEET_KEYBOARD_METRICS.doneBarBottomGap,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    overflow: 'hidden',
  },
  centerDoneBar: {
    width: '100%',
    flexShrink: 0,
    paddingBottom: ROOT_SHEET_KEYBOARD_METRICS.doneBarBottomGap,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    overflow: 'hidden',
  },
  keyboardDonePill: {
    height: ROOT_SHEET_KEYBOARD_METRICS.donePillHeight,
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    ...continuousCurve,
    borderWidth: borderWidths.sheet,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 8,
  },
  keyboardDoneLabel: {
    fontWeight: '700',
  },
  sheetSurfaceBase: {
    width: '100%',
    maxHeight: '100%',
    marginHorizontal: 0,
    marginBottom: 0,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.36,
    shadowRadius: 20,
    elevation: 18,
  },
  sheetSurfaceFlexShrink: {
    flexShrink: 1,
  },
  overlayRootCenter: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: ROOT_SHEET_DEFAULTS.centerHorizontalMargin,
  },
  centerPositioner: {
    width: '100%',
    alignSelf: 'center',
  },
  centerSurfaceBase: {
    width: '100%',
    maxHeight: '100%',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.42,
    shadowRadius: 28,
    elevation: 20,
  },
});
