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
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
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
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  createRootSheetPortalStore,
  shouldClosePortalOnRouteChange,
  type RootSheetPortalStore,
} from '@/domain/rootSheetPortalStore';
import {
  computeSheetKeyboardOffset,
  resolveRootSheetSurfaceSpec,
  ROOT_SHEET_ANIMATION_BY_VARIANT,
  ROOT_SHEET_DEFAULTS,
  type RootSheetBackdropStrength,
  type RootSheetVariant,
} from '@/domain/rootSheetPresentation';
import { useAppTheme } from '@/store/themeStore';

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
        ? measuredHeight.value + 24
        : fallbackSlideDistance;
    const slideY = (1 - progress.value) * distance;
    const opacity =
      isClosing.value === 1
        ? 1
        : interpolate(progress.value, [0, 0.08, 1], [0, 1, 1], Extrapolation.CLAMP);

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
  const keyboardVerticalOffset =
    variant === 'sheet' && Platform.OS === 'ios'
      ? computeSheetKeyboardOffset(insets.bottom, 12)
      : 0;

  if (variant === 'center') {
    const centerCard = (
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
    );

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

        {avoidKeyboard ? (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.centerKeyboardWrap}
            pointerEvents="box-none"
          >
            {centerCard}
          </KeyboardAvoidingView>
        ) : (
          centerCard
        )}
      </View>
    );
  }

  const sheetCard = (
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
  );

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
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={keyboardVerticalOffset}
          style={styles.sheetKeyboardWrap}
          pointerEvents="box-none"
        >
          {sheetCard}
        </KeyboardAvoidingView>
      ) : (
        sheetCard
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
  overlayRootCenter: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: ROOT_SHEET_DEFAULTS.centerHorizontalMargin,
  },
  centerKeyboardWrap: {
    width: '100%',
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
