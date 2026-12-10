/**
 * Messages for the ?google=<code> outcome the OAuth callback sends people back with
 * (pages/api/auth/google/callback.ts). Only known codes are shown; anything else shows nothing.
 * The wording never reveals internal errors.
 */

export type GoogleOutcome = { tone: 'error' | 'info' | 'success'; text: string };

const OUTCOMES: Record<string, GoogleOutcome> = {
  cancelled: { tone: 'info', text: 'Google sign-in was cancelled. You can try again or use your email and password.' },
  expired: { tone: 'error', text: 'That Google sign-in expired or could not be confirmed. Please try again.' },
  failed: { tone: 'error', text: 'Google sign-in did not complete. Please try again.' },
  retry: { tone: 'error', text: 'Google sign-in did not complete. Please try again.' },
  unverified: { tone: 'error', text: 'The email address on that Google account is not verified, so it cannot be used to sign in.' },
  unavailable: { tone: 'error', text: 'Google sign-in is not available right now. Please use your email and password.' },
  busy: { tone: 'error', text: 'Too many attempts. Please wait a few minutes and try again.' },
  no_account: { tone: 'info', text: 'No ForexOrbit account is connected to that Google account yet. Choose your role below and continue with Google to create one.' },
  link_required: { tone: 'info', text: 'An account with this email already exists. Sign in with your password (no password yet? use "Forgot password"), then connect Google from Profile → Security.' },
  identity_revoked: { tone: 'error', text: 'This Google account is no longer connected to a ForexOrbit account. Sign in with your password (or use "Forgot password"), then reconnect Google from Profile → Security.' },
  role_required: { tone: 'error', text: 'Choose Student or Instructor, then continue with Google.' },
  pending: { tone: 'info', text: 'Your registration is pending approval. Please wait for Super Admin approval before accessing your dashboard.' },
  rejected: { tone: 'error', text: 'Your registration has been rejected. Please contact support for more information.' },
  inactive: { tone: 'error', text: 'This account is not active. Please contact support.' },
  profile_incomplete: { tone: 'error', text: 'Your Google profile has no usable name. Please sign up with the form instead.' },
  pending_approval: { tone: 'success', text: 'Your instructor account was created with Google and is waiting for Super Admin approval. You can sign in once it is approved.' },
  linked: { tone: 'success', text: 'Google is now connected. You can sign in with Google or with your password.' },
  already_linked_here: { tone: 'info', text: 'That Google account is already connected to your account.' },
  in_use: { tone: 'error', text: 'That Google account is connected to a different ForexOrbit account, so it was not connected here.' },
  already_linked: { tone: 'error', text: 'Your account already has a Google account connected. Disconnect it first to connect a different one.' },
  link_session_changed: { tone: 'error', text: 'Your session changed during the Google step. Please sign in again and retry.' },
};

export function googleOutcome(value: unknown): GoogleOutcome | null {
  const code = Array.isArray(value) ? value[0] : value;
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(OUTCOMES, code) ? OUTCOMES[code] : null;
}

export function GoogleOutcomeClass(tone: GoogleOutcome['tone']) {
  return tone === 'error' ? 'notice mb-5 !border-[color-mix(in_srgb,var(--fo-down)_40%,transparent)] !text-down' : tone === 'success' ? 'notice mb-5 !text-up' : 'notice mb-5';
}
