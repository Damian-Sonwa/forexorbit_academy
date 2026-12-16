/**
 * Invite links (lib/referrals.js): a visit with ?ref=CODE remembers the code so the invite can be
 * credited if the visitor creates an account. Only a well-formed code is kept; nothing else.
 *
 * Consent (lib/consent.ts, Cookie Policy /cookies): the code is always kept in memory for this
 * visit and sent with sign-up (email: the request body; Google: sealed into the sign-in state).
 * The first-party cookie fo_ref, which keeps it for 30 days across visits, is written only when the
 * visitor has accepted functional cookies, including if they accept after arriving.
 */
import { CONSENT_EVENT, hasConsent } from '@/lib/consent';

const COOKIE = 'fo_ref';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

let pending: string | null = null;
let listening = false;

function writeCookie(code: string): void {
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE}=${code}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function captureReferralFromUrl(search: string = typeof window === 'undefined' ? '' : window.location.search): string | null {
  if (typeof document === 'undefined') return null;
  const value = new URLSearchParams(search).get('ref');
  const code = value ? value.trim().toUpperCase() : '';
  if (!CODE.test(code)) return null;
  pending = code;
  if (hasConsent('functional')) {
    writeCookie(code);
  } else if (!listening && typeof window !== 'undefined') {
    // Accepting functional cookies later in this visit keeps the invite across visits too.
    listening = true;
    window.addEventListener(CONSENT_EVENT, () => {
      if (pending && hasConsent('functional')) writeCookie(pending);
    });
  }
  return code;
}

/** The invite code from this visit, if any (sent with sign-up). */
export function pendingReferralCode(): string | null {
  return pending;
}
