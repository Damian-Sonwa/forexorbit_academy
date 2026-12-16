// pages/_app.tsx
import { useEffect } from 'react';
import type { AppProps } from 'next/app';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { RegisterPwa } from '@/components/RegisterPwa';
import { PwaInstallModal } from '@/components/PwaInstallModal';
import CookieConsent from '@/components/CookieConsent';
import { RouteProgress } from '@/components/loading/RouteProgress';
import { PwaInstallProvider } from '@/contexts/PwaInstallContext';
import { AuthProvider } from '@/hooks/useAuth';
import OnboardingGate from '@/components/OnboardingGate';
import { SocketProvider } from '@/hooks/useSocket';
import { ThemeProvider } from '@/hooks/useTheme';
import { surfaceFor } from '@/lib/design-surface';
import { captureReferralFromUrl } from '@/lib/referral-capture';
import '@/styles/fonts.css';
import '@/styles/globals.css';
import '@/styles/studio.css';
import '@/styles/landing.css';

export default function App({ Component, pageProps }: AppProps) {
  const { pathname, asPath } = useRouter();

  // The area's background composition (styles/globals.css, body[data-surface]). Visual only.
  useEffect(() => {
    document.body.dataset.surface = surfaceFor(pathname);
  }, [pathname]);

  // An invite link (?ref=CODE) is kept for the visitor's sign-up (lib/referral-capture.ts).
  useEffect(() => {
    captureReferralFromUrl();
  }, [asPath]);

  return (
    <ThemeProvider>
      {/* Phase 15: defaults; a page with its own <Head> title or description replaces them (same key). */}
      <Head>
        <title key="title">ForexOrbit Academy: learn forex trading with a simulated market</title>
        <meta key="description" name="description" content="Structured forex courses, assessments and a simulated trading desk with instructor feedback. Practise with virtual funds before risking real money." />
      </Head>
      <PwaInstallProvider>
        <AuthProvider>
          <SocketProvider>
            <RouteProgress />
            <RegisterPwa />
            <PwaInstallModal />
            {/* Cookie banner and settings (lib/consent.ts); nothing optional runs before a choice. */}
            <CookieConsent />
            {/* New students finish required onboarding first (lib/onboarding-route.ts). */}
            <OnboardingGate>
              <Component {...pageProps} />
            </OnboardingGate>
          </SocketProvider>
        </AuthProvider>
      </PwaInstallProvider>
    </ThemeProvider>
  );
}
