import { useRouter } from 'expo-router';
import { useEffect } from 'react';

import { useActiveSessionOverlay } from '@/components/session/ActiveSessionHost';
import { useActiveSessionStore } from '@/store/activeSessionStore';

/**
 * Backwards-compatible route shim for `/active-session`.
 * The active workout UI is hosted persistently at root by `ActiveSessionHost`
 * (zero mount lag on reopen). Any legacy navigation or deep link to
 * `/active-session` immediately opens the root host and pops this route so no
 * duplicate session instance can ever exist.
 */
export default function ActiveSessionRouteShim() {
  const router = useRouter();
  const { openSession } = useActiveSessionOverlay();

  useEffect(() => {
    const state = useActiveSessionStore.getState();
    if (state.session !== null || state.lastFinishedSummary !== null) {
      openSession();
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [openSession, router]);

  return null;
}
