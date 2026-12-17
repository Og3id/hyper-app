/**
 * Entitlements scaffold prepared for Milestone 6B / 7 (StoreKit IAP + AdMob).
 * Keeps 100% Expo Go compatibility while centralizing plan rules and the
 * non-negotiable UX guarantee: zero ads during active workout sessions.
 */

export type PlanTier = 'free' | 'plus';

export interface EntitlementState {
  readonly tier: PlanTier;
  readonly adsRemoved: boolean;
  readonly canShowAdsInActiveSession: false;
  readonly planLabel: string;
  readonly planSummary: string;
  readonly upcomingUpgradeLabel: string;
  readonly purchasesReady: boolean;
}

const DEFAULT_FREE_ENTITLEMENT: EntitlementState = {
  tier: 'free',
  adsRemoved: false,
  canShowAdsInActiveSession: false,
  planLabel: 'Piano Gratuito',
  planSummary: 'Nessuna pubblicità durante l’allenamento. Tutte le funzioni core incluse offline.',
  upcomingUpgradeLabel: 'HYPER+ (Rimuovi pubblicità) in arrivo con la build App Store',
  purchasesReady: false,
};

export function getCurrentEntitlement(): EntitlementState {
  return DEFAULT_FREE_ENTITLEMENT;
}
