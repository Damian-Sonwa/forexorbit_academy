/**
 * Client-side ad configuration (NEXT_PUBLIC_* only).
 *
 * Ads need two things: the deployment must configure a provider, AND the visitor must have opted in
 * to advertising cookies (lib/consent.ts). Without consent every ad component renders nothing and
 * no ad script is requested. No provider is configured in production today (December 2026).
 */

import { isPropellerAdsConfigured } from '@/lib/propeller-ads-placements';
import { hasConsent } from '@/lib/consent';

export type AdsProvider = 'adsense' | 'admob' | 'propellerads' | 'none';

type AdsConfig = {
  enabled: boolean;
  provider: AdsProvider;
  adsenseClient?: string;
  adsenseBannerSlot?: string;
  admobBannerSlot?: string;
};

const OFF: AdsConfig = { enabled: false, provider: 'none' };

/** What this deployment configures, ignoring consent (cookie settings use it to show the category). */
export function getConfiguredAdsConfig(): AdsConfig {
  if (process.env.NEXT_PUBLIC_ADS_ENABLED === 'false') return OFF;

  const raw = (process.env.NEXT_PUBLIC_ADS_PROVIDER || 'none').toLowerCase();
  const provider = raw as AdsProvider;
  const safeProvider: AdsProvider =
    provider === 'adsense' || provider === 'admob' || provider === 'propellerads' ? provider : 'none';

  if (safeProvider === 'none') return OFF;

  if (safeProvider === 'propellerads') {
    return isPropellerAdsConfigured() ? { enabled: true, provider: 'propellerads' } : OFF;
  }

  return {
    enabled: true,
    provider: safeProvider,
    adsenseClient: process.env.NEXT_PUBLIC_ADSENSE_CLIENT || undefined,
    adsenseBannerSlot: process.env.NEXT_PUBLIC_ADSENSE_BANNER_SLOT || undefined,
    admobBannerSlot: process.env.NEXT_PUBLIC_ADMOB_WEB_BANNER_SLOT || undefined,
  };
}

/** True when this deployment has an ad provider configured. */
export function adsConfigured(): boolean {
  return getConfiguredAdsConfig().enabled;
}

/**
 * Public pages that may show ads (owner decision, 2026-12-18): the home page, the course catalogue,
 * public course pages and previews, and the marketing pages. Never a page that needs an account
 * (lessons, dashboards, builder, admin, payments, profile): third-party ad scripts run with full
 * access to the page, so they stay off every signed-in surface. Matched on the browser path.
 */
const PUBLIC_AD_PATHS: readonly RegExp[] = Object.freeze([
  /^\/$/,
  /^\/courses\/?$/,
  /^\/courses\/[^/]+\/?$/,
  /^\/courses\/[^/]+\/preview\/?$/,
  /^\/(about|how-it-works|pricing|help)\/?$/,
]);

export function isPublicAdPath(pathname: string): boolean {
  const path = typeof pathname === 'string' ? pathname.split(/[?#]/)[0] : '';
  return PUBLIC_AD_PATHS.some((re) => re.test(path));
}

/**
 * The ad configuration to use now: off on the server, until the visitor consents to advertising,
 * and on every page that is not a public page (isPublicAdPath).
 */
export function getClientAdsConfig(): AdsConfig {
  if (typeof window === 'undefined') return OFF;
  if (!isPublicAdPath(window.location.pathname)) return OFF;
  if (!hasConsent('advertising')) return OFF;
  return getConfiguredAdsConfig();
}
