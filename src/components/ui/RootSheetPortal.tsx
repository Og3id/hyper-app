import { usePathname } from 'expo-router';
import {
  createContext,
  Fragment,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { StyleSheet, View } from 'react-native';

import {
  createRootSheetPortalStore,
  shouldClosePortalOnRouteChange,
  type RootSheetPortalStore,
} from '@/domain/rootSheetPortalStore';

type ReactPortalStore = RootSheetPortalStore<ReactNode>;

const RootSheetPortalContext = createContext<ReactPortalStore | null>(null);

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

export interface RootSheetPortalProps {
  readonly visible: boolean;
  readonly onRequestClose?: () => void;
  readonly children: ReactNode;
}

/**
 * Renders `children` into the nearest `RootSheetPortalProvider` host while `visible` is true.
 * Automatically invokes `onRequestClose` ONLY when the active route `pathname` changes
 * while `visible === true` (never on initial mount), and always cleans up on unmount.
 */
export function RootSheetPortal({
  visible,
  onRequestClose,
  children,
}: RootSheetPortalProps) {
  const store = useContext(RootSheetPortalContext);
  const id = useId();
  const pathname = usePathname();
  const prevPathnameRef = useRef<string>(pathname);
  const onRequestCloseRef = useRef(onRequestClose);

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

  useLayoutEffect(() => {
    if (!store) {
      return;
    }
    if (visible) {
      store.upsert(id, children);
    } else {
      store.remove(id);
    }
  }, [store, id, visible, children]);

  useLayoutEffect(() => {
    if (!store) {
      return;
    }
    return () => {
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
});

