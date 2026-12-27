import {
  createContext,
  type ComponentRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
} from 'react-native';

import { useIsSegmentedInteracting } from '@/store/gestureLockStore';

const DEFAULT_FOCUS_MARGIN_PX = 24;
const SHEET_COMPACT_PADDING_RATIO = 0.25;
const SHEET_COMPACT_PADDING_MIN = 32;
const SHEET_COMPACT_PADDING_MAX = 110;

interface MeasurableNode {
  measureInWindow?: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

type TextInputFocusEvent = Parameters<NonNullable<TextInputProps['onFocus']>>[0];
type TextInputContentSizeEvent = Parameters<
  NonNullable<TextInputProps['onContentSizeChange']>
>[0];

function resolveMeasurableFromInput(
  candidate: unknown,
): MeasurableNode | null {
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof (candidate as MeasurableNode).measureInWindow === 'function'
  ) {
    return candidate as MeasurableNode;
  }
  return null;
}

function getCurrentlyFocusedMeasurable(): MeasurableNode | null {
  try {
    const state = TextInput.State as unknown as {
      currentlyFocusedInput?: () => unknown;
    };
    const focused = state?.currentlyFocusedInput?.();
    return resolveMeasurableFromInput(focused);
  } catch {
    return null;
  }
}

export interface KeyboardFocusScrollContextValue {
  readonly keyboardHeight: number;
  readonly ensureNodeVisible: (
    target?: unknown,
    extraMarginPx?: number,
  ) => void;
  readonly handleInputFocus: (
    eventOrTarget?: TextInputFocusEvent | unknown,
    extraMarginPx?: number,
  ) => void;
  readonly handleInputContentSizeChange: (
    eventOrTarget?: TextInputContentSizeEvent | unknown,
    extraMarginPx?: number,
  ) => void;
}

const NOOP_CONTEXT: KeyboardFocusScrollContextValue = {
  keyboardHeight: 0,
  ensureNodeVisible: () => {},
  handleInputFocus: () => {},
  handleInputContentSizeChange: () => {},
};

const KeyboardFocusScrollContext =
  createContext<KeyboardFocusScrollContextValue>(NOOP_CONTEXT);

/**
 * Consumes the nearest `KeyboardAwareScrollView` controller so any `<TextInput>`
 * can trigger smooth auto-scroll on focus and multiline growth.
 */
export function useKeyboardFocusScroll(): KeyboardFocusScrollContextValue {
  return useContext(KeyboardFocusScrollContext);
}

export interface UseKeyboardScrollControllerOptions {
  readonly scrollViewRef: RefObject<ComponentRef<typeof ScrollView> | null>;
  readonly scrollYRef?: RefObject<number>;
  /** Extra top clearance above the keyboard (e.g. a floating accessory toolbar). */
  readonly accessoryHeight?: number;
  /** Minimum breathing room kept between the bottom of the focused TextInput and the keyboard top. */
  readonly extraFocusMargin?: number;
}

export interface KeyboardScrollController {
  readonly keyboardHeight: number;
  readonly keyboardTopY: number;
  readonly onScrollOffsetChange: (y: number) => void;
  readonly ensureNodeVisible: (
    target?: unknown,
    extraMarginPx?: number,
  ) => void;
  readonly handleInputFocus: (
    eventOrTarget?: TextInputFocusEvent | unknown,
    extraMarginPx?: number,
  ) => void;
  readonly handleInputContentSizeChange: (
    eventOrTarget?: TextInputContentSizeEvent | unknown,
    extraMarginPx?: number,
  ) => void;
}

/**
 * Reusable hook compatible 100% with Expo Go / iOS / Android that listens to
 * `keyboardWillChangeFrame` / `keyboardWillShow` / `keyboardWillHide` (and
 * Android `keyboardDidShow` / `keyboardDidHide`), measures focused inputs via
 * `measureInWindow`, and scrolls the attached `ScrollView` smoothly so the
 * input being edited is never hidden under the keyboard.
 */
export function useKeyboardScrollController({
  scrollViewRef,
  scrollYRef: externalScrollYRef,
  accessoryHeight = 0,
  extraFocusMargin = DEFAULT_FOCUS_MARGIN_PX,
}: UseKeyboardScrollControllerOptions): KeyboardScrollController {
  const { height: windowHeight } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [keyboardTopY, setKeyboardTopY] = useState(windowHeight);

  const internalScrollYRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const keyboardTopYRef = useRef(windowHeight);
  const accessoryHeightRef = useRef(accessoryHeight);
  const extraFocusMarginRef = useRef(extraFocusMargin);
  const windowHeightRef = useRef(windowHeight);
  const focusedNodeRef = useRef<MeasurableNode | null>(null);
  const pendingTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    accessoryHeightRef.current = accessoryHeight;
  }, [accessoryHeight]);

  useEffect(() => {
    extraFocusMarginRef.current = extraFocusMargin;
  }, [extraFocusMargin]);

  useEffect(() => {
    windowHeightRef.current = windowHeight;
    if (keyboardHeightRef.current === 0) {
      keyboardTopYRef.current = windowHeight;
      setKeyboardTopY(windowHeight);
    }
  }, [windowHeight]);

  const clearPendingTimers = useCallback(() => {
    for (const id of pendingTimersRef.current) {
      clearTimeout(id);
    }
    pendingTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTimers();
    };
  }, [clearPendingTimers]);

  const readCurrentScrollY = useCallback(() => {
    return externalScrollYRef
      ? externalScrollYRef.current
      : internalScrollYRef.current;
  }, [externalScrollYRef]);

  const onScrollOffsetChange = useCallback(
    (y: number) => {
      internalScrollYRef.current = y;
      if (externalScrollYRef) {
        externalScrollYRef.current = y;
      }
    },
    [externalScrollYRef],
  );

  const measureAndScrollToNode = useCallback(
    (explicitTarget?: unknown, customMarginPx?: number) => {
      const scrollNode = scrollViewRef.current;
      if (!scrollNode) {
        return;
      }

      const target =
        resolveMeasurableFromInput(explicitTarget) ??
        focusedNodeRef.current ??
        getCurrentlyFocusedMeasurable();

      if (!target || typeof target.measureInWindow !== 'function') {
        return;
      }

      const margin = customMarginPx ?? extraFocusMarginRef.current;
      const kbHeight = keyboardHeightRef.current;
      const kbScreenTop =
        kbHeight > 0
          ? keyboardTopYRef.current - accessoryHeightRef.current
          : windowHeightRef.current;

      target.measureInWindow((_tx, ty, _tw, th) => {
        if (!Number.isFinite(ty) || !Number.isFinite(th) || th <= 0) {
          return;
        }

        const applyScroll = (scrollTopY: number, scrollBottomY: number) => {
          const visibleBottom =
            scrollBottomY > 0 ? Math.min(scrollBottomY, kbScreenTop) : kbScreenTop;
          const safeBottom = visibleBottom - margin;
          const safeTop = scrollTopY > 0 ? scrollTopY + 12 : 12;
          const inputBottom = ty + th;
          const currentScrollY = readCurrentScrollY();

          if (inputBottom > safeBottom) {
            const delta = inputBottom - safeBottom;
            const targetY = Math.max(0, Math.round(currentScrollY + delta));
            scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
          } else if (ty < safeTop && currentScrollY > 0) {
            const delta = safeTop - ty;
            const targetY = Math.max(0, Math.round(currentScrollY - delta));
            scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
          }
        };

        const measurableScroll = scrollViewRef.current as unknown as MeasurableNode;
        if (
          measurableScroll &&
          typeof measurableScroll.measureInWindow === 'function'
        ) {
          measurableScroll.measureInWindow((_sx, sy, _sw, sh) => {
            if (Number.isFinite(sy) && Number.isFinite(sh) && sh > 0) {
              applyScroll(sy, sy + sh);
            } else {
              applyScroll(0, windowHeightRef.current);
            }
          });
        } else {
          applyScroll(0, windowHeightRef.current);
        }
      });
    },
    [scrollViewRef, readCurrentScrollY],
  );

  const scheduleEnsureVisible = useCallback(
    (explicitTarget?: unknown, customMarginPx?: number, delays: readonly number[] = [50, 180]) => {
      clearPendingTimers();
      for (const delay of delays) {
        const timerId = setTimeout(() => {
          measureAndScrollToNode(explicitTarget, customMarginPx);
        }, delay);
        pendingTimersRef.current.push(timerId);
      }
    },
    [clearPendingTimers, measureAndScrollToNode],
  );

  useEffect(() => {
    const updateFromKeyboardEvent = (event: KeyboardEvent) => {
      const end = event.endCoordinates;
      if (!end) {
        return;
      }
      const winH = windowHeightRef.current;
      const computedHeight =
        typeof end.screenY === 'number' && Number.isFinite(end.screenY)
          ? Math.max(0, Math.round(winH - end.screenY))
          : Math.max(0, Math.round(end.height ?? 0));

      const nextHeight =
        computedHeight > 20
          ? Math.max(computedHeight, Math.round(end.height ?? 0))
          : 0;
      const nextTopY =
        nextHeight > 0
          ? Math.min(
              typeof end.screenY === 'number' && Number.isFinite(end.screenY)
                ? end.screenY
                : winH - nextHeight,
              winH - nextHeight,
            )
          : winH;

      keyboardHeightRef.current = nextHeight;
      keyboardTopYRef.current = nextTopY;
      setKeyboardHeight(nextHeight);
      setKeyboardTopY(nextTopY);

      if (nextHeight > 0) {
        scheduleEnsureVisible(undefined, undefined, [60, 210]);
      }
    };

    const handleHide = () => {
      clearPendingTimers();
      keyboardHeightRef.current = 0;
      keyboardTopYRef.current = windowHeightRef.current;
      focusedNodeRef.current = null;
      setKeyboardHeight(0);
      setKeyboardTopY(windowHeightRef.current);
    };

    const subs =
      Platform.OS === 'ios'
        ? [
            Keyboard.addListener('keyboardWillChangeFrame', updateFromKeyboardEvent),
            Keyboard.addListener('keyboardWillShow', updateFromKeyboardEvent),
            Keyboard.addListener('keyboardDidShow', updateFromKeyboardEvent),
            Keyboard.addListener('keyboardWillHide', handleHide),
            Keyboard.addListener('keyboardDidHide', handleHide),
          ]
        : [
            Keyboard.addListener('keyboardDidShow', updateFromKeyboardEvent),
            Keyboard.addListener('keyboardDidHide', handleHide),
          ];

    return () => {
      for (const sub of subs) {
        sub.remove();
      }
    };
  }, [clearPendingTimers, scheduleEnsureVisible]);

  const extractTargetNode = useCallback(
    (eventOrTarget?: unknown): MeasurableNode | null => {
      const direct = resolveMeasurableFromInput(eventOrTarget);
      if (direct) {
        return direct;
      }
      if (eventOrTarget && typeof eventOrTarget === 'object') {
        const maybeEvent = eventOrTarget as {
          currentTarget?: unknown;
          target?: unknown;
        };
        return (
          resolveMeasurableFromInput(maybeEvent.currentTarget) ??
          resolveMeasurableFromInput(maybeEvent.target) ??
          getCurrentlyFocusedMeasurable()
        );
      }
      return getCurrentlyFocusedMeasurable();
    },
    [],
  );

  const handleInputFocus = useCallback(
    (eventOrTarget?: TextInputFocusEvent | unknown, extraMarginPx?: number) => {
      const node = extractTargetNode(eventOrTarget);
      if (node) {
        focusedNodeRef.current = node;
      }
      if (keyboardHeightRef.current > 0) {
        scheduleEnsureVisible(node, extraMarginPx, [30, 140]);
      } else {
        scheduleEnsureVisible(node, extraMarginPx, [120, 280]);
      }
    },
    [extractTargetNode, scheduleEnsureVisible],
  );

  const handleInputContentSizeChange = useCallback(
    (
      eventOrTarget?: TextInputContentSizeEvent | unknown,
      extraMarginPx?: number,
    ) => {
      if (keyboardHeightRef.current <= 0) {
        return;
      }
      const node = extractTargetNode(eventOrTarget) ?? focusedNodeRef.current;
      if (!node) {
        return;
      }
      requestAnimationFrame(() => {
        measureAndScrollToNode(node, extraMarginPx);
      });
    },
    [extractTargetNode, measureAndScrollToNode],
  );

  return {
    keyboardHeight,
    keyboardTopY,
    onScrollOffsetChange,
    ensureNodeVisible: measureAndScrollToNode,
    handleInputFocus,
    handleInputContentSizeChange,
  };
}

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  readonly children: ReactNode;
  readonly scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
  /**
   * `'full'` adds full keyboard height to `contentContainerStyle.paddingBottom`
   * (for standalone screens not wrapped by an `avoidKeyboard` container).
   * `'sheet'` adds compact proportional bottom slack (for sheets already wrapped
   * by `RootSheetPortal avoidKeyboard` or `useFormSheetKeyboardStyles`).
   */
  readonly keyboardPaddingMode?: 'full' | 'sheet';
  /** Extra top clearance above the keyboard (e.g. a floating accessory bar). */
  readonly accessoryHeight?: number;
  /** Minimum margin kept between the focused input's bottom edge and the keyboard top (default 24px). */
  readonly extraFocusMargin?: number;
}

/**
 * Drop-in Expo Go / iOS-safe `ScrollView` that:
 * 1. Dynamically adjusts `contentContainerStyle.paddingBottom` proportionally
 *    to real keyboard height while the keyboard is open and restores normal
 *    padding on close;
 * 2. Measures focused `<TextInput>`s with `measureInWindow` and smoothly scrolls
 *    them above the keyboard with ~24px breathing room (also on multiline growth);
 * 3. Provides `useKeyboardFocusScroll()` context to descendant inputs;
 * 4. Preserves `keyboardShouldPersistTaps="handled"` and background tap dismiss.
 */
export function KeyboardAwareScrollView({
  children,
  scrollRef: externalRef,
  keyboardPaddingMode = 'sheet',
  accessoryHeight = 0,
  extraFocusMargin = DEFAULT_FOCUS_MARGIN_PX,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
  keyboardDismissMode = 'on-drag',
  scrollEventThrottle = 16,
  scrollEnabled,
  onScroll,
  ...rest
}: KeyboardAwareScrollViewProps) {
  const internalRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const activeScrollRef = externalRef ?? internalRef;
  const isSegmentedInteracting = useIsSegmentedInteracting();

  const controller = useKeyboardScrollController({
    scrollViewRef: activeScrollRef,
    accessoryHeight,
    extraFocusMargin,
  });

  const flattened = StyleSheet.flatten(contentContainerStyle);
  const basePaddingBottom =
    typeof flattened?.paddingBottom === 'number' &&
    Number.isFinite(flattened.paddingBottom)
      ? flattened.paddingBottom
      : 0;

  const dynamicExtraBottom =
    controller.keyboardHeight > 0
      ? keyboardPaddingMode === 'full'
        ? controller.keyboardHeight + accessoryHeight + extraFocusMargin
        : Math.round(
            Math.min(
              SHEET_COMPACT_PADDING_MAX,
              Math.max(
                SHEET_COMPACT_PADDING_MIN,
                controller.keyboardHeight * SHEET_COMPACT_PADDING_RATIO,
              ),
            ),
          )
      : 0;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    controller.onScrollOffsetChange(event.nativeEvent.contentOffset.y);
    onScroll?.(event);
  };

  const contextValue: KeyboardFocusScrollContextValue = {
    keyboardHeight: controller.keyboardHeight,
    ensureNodeVisible: controller.ensureNodeVisible,
    handleInputFocus: controller.handleInputFocus,
    handleInputContentSizeChange: controller.handleInputContentSizeChange,
  };

  return (
    <KeyboardFocusScrollContext.Provider value={contextValue}>
      <ScrollView
        ref={activeScrollRef}
        scrollEnabled={scrollEnabled !== false && !isSegmentedInteracting}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode={keyboardDismissMode}
        scrollEventThrottle={scrollEventThrottle}
        onScroll={handleScroll}
        contentContainerStyle={[
          contentContainerStyle,
          dynamicExtraBottom > 0
            ? { paddingBottom: basePaddingBottom + dynamicExtraBottom }
            : null,
        ]}
        {...rest}
      >
        {children}
      </ScrollView>
    </KeyboardFocusScrollContext.Provider>
  );
}

export interface KeyboardAwareTextInputProps extends TextInputProps {
  readonly ref?: RefObject<ComponentRef<typeof TextInput> | null>;
  readonly extraFocusMargin?: number;
}

/**
 * Drop-in `<TextInput>` for use inside `KeyboardAwareScrollView`.
 * Automatically notifies the ancestor scroll controller on focus and (for
 * multiline inputs) on `onContentSizeChange` so the edited text never disappears
 * behind the iOS/Android keyboard.
 */
export function KeyboardAwareTextInput({
  ref,
  extraFocusMargin,
  multiline,
  onFocus,
  onContentSizeChange,
  ...rest
}: KeyboardAwareTextInputProps) {
  const { handleInputFocus, handleInputContentSizeChange } =
    useKeyboardFocusScroll();

  return (
    <TextInput
      ref={ref}
      multiline={multiline}
      onFocus={(event) => {
        handleInputFocus(ref?.current ?? event, extraFocusMargin);
        onFocus?.(event);
      }}
      onContentSizeChange={(event) => {
        if (multiline) {
          handleInputContentSizeChange(ref?.current ?? event, extraFocusMargin);
        }
        onContentSizeChange?.(event);
      }}
      {...rest}
    />
  );
}
