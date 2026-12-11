/**
 * Invite links (lib/referrals.js): a visit with ?ref=CODE keeps the code in a first-party cookie
 * for 30 days, so it reaches the server when the visitor creates an account (email or Google),
 * even if they browse other pages first. Only a well-formed code is kept; nothing else is stored.
 */
const COOKIE = 'fo_ref';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

export function captureReferralFromUrl(search: string = typeof window === 'undefined' ? '' : window.location.search): string | null {
  if (typeof document === 'undefined') return null;
  const value = new URLSearchParams(search).get('ref');
  const code = value ? value.trim().toUpperCase() : '';
  if (!CODE.test(code)) return null;
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE}=${code}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  return code;
}
