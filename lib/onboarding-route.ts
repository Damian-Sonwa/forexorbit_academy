/**
 * Where a student who still has to finish required onboarding may be (lib/onboarding-gate.js).
 *
 * The browser side of the gate: components/OnboardingGate.tsx sends such a student to
 * /onboarding from any other page, keeping where they were going in ?next=. The server refuses
 * their API requests on its own, so this list only decides what the person sees; it is not a
 * security boundary. Public information pages stay open: they work without an account anyway.
 */

import { safeNextPath } from '@/lib/login-redirect';

export const ONBOARDING_PATH = '/onboarding';

/** Exact public paths that stay open during required onboarding. */
const OPEN_PATHS = new Set([
  '/',
  ONBOARDING_PATH,
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/about',
  '/how-it-works',
  '/pricing',
  '/help',
  '/terms',
  '/privacy',
]);
/** Public sections (every page under them). */
const OPEN_PREFIXES = ['/legal/'];

interface OnboardingState {
  role?: string;
  onboardingRequired?: boolean;
  onboardingCompleted?: boolean;
}

/** Same rule as the server's onboardingPending, applied to the profile from /api/auth/me. */
export function mustFinishOnboarding(user: OnboardingState | null | undefined): boolean {
  return Boolean(user && user.role === 'student' && user.onboardingRequired === true && user.onboardingCompleted !== true);
}

/** `pathname` is the Next.js route pattern or a plain path, without query. */
export function openDuringOnboarding(pathname: string): boolean {
  const path = pathname.split('?')[0] || '/';
  return OPEN_PATHS.has(path) || OPEN_PREFIXES.some((prefix) => path.startsWith(prefix));
}

/** Where to go after onboarding: a safe internal path that is not onboarding itself. */
export function afterOnboardingPath(value: unknown): string | null {
  const path = safeNextPath(value);
  if (!path) return null;
  if (path === ONBOARDING_PATH || path.startsWith(`${ONBOARDING_PATH}?`) || path.startsWith(`${ONBOARDING_PATH}/`)) return null;
  return path;
}

export function onboardingHref(next?: unknown): string {
  const safe = afterOnboardingPath(next);
  return safe && safe !== '/dashboard' ? `${ONBOARDING_PATH}?next=${encodeURIComponent(safe)}` : ONBOARDING_PATH;
}
