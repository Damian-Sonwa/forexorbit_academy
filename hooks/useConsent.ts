import { useEffect, useState } from 'react';
import { type Consent, type ConsentCategory, onConsentChange, readConsent } from '@/lib/consent';

/**
 * The visitor's cookie choice, kept current (lib/consent.ts). `ready` is false during the server
 * render and the first client render, so optional content never flashes in before the choice is known.
 */
export function useConsent(): { ready: boolean; consent: Consent | null; allows: (category: ConsentCategory) => boolean } {
  const [state, setState] = useState<{ ready: boolean; consent: Consent | null }>({ ready: false, consent: null });
  useEffect(() => {
    setState({ ready: true, consent: readConsent() });
    return onConsentChange((consent) => setState({ ready: true, consent }));
  }, []);
  return { ...state, allows: (category) => Boolean(state.ready && state.consent && state.consent[category]) };
}
