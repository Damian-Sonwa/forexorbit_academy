/**
 * Keeps a student who must finish required onboarding on /onboarding (lib/onboarding-route.ts).
 *
 * The profile comes from GET /api/auth/me (hooks/useAuth.tsx), so a reload, a new tab or signing
 * in again all see the server's answer; nothing in browser storage is consulted. While that
 * answer is being read, or once a redirect is decided, the page is not rendered, so a held
 * student never sees a flash of the dashboard. The server refuses their API requests regardless.
 */

import { ReactNode, useEffect } from 'react';
import { useRouter } from 'next/router';
import LoadingSpinner from '@/components/LoadingSpinner';
import { useAuth } from '@/hooks/useAuth';
import { mustFinishOnboarding, onboardingHref, openDuringOnboarding } from '@/lib/onboarding-route';

export default function OnboardingGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const held = !loading && mustFinishOnboarding(user) && !openDuringOnboarding(router.pathname);

  useEffect(() => {
    if (!held) return;
    void router.replace(onboardingHref(router.asPath));
  }, [held, router]);

  if (held) return <LoadingSpinner message="Opening account setup" fullScreen />;
  return <>{children}</>;
}
