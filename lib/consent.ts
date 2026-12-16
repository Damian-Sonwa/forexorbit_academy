/**
 * Cookie and storage consent (Cookie Policy: /cookies; inventory: lib/cookie-inventory.ts).
 *
 * Strictly necessary storage needs no consent and is always on. Everything else is off until the
 * visitor opts in, and stays off if they reject or ignore the banner:
 *   functional   the invite-link cookie (fo_ref) and video resume positions
 *   media        YouTube and Vimeo players in lessons (third parties that can set their own cookies)
 *   advertising  ads, if ads are ever switched on (none run today)
 * There is no analytics category because the platform uses no analytics or tracking tools.
 *
 * The choice is kept in the first-party cookie fo_consent (itself strictly necessary) for about six
 * months, then asked again; the version number lets a change of categories ask again sooner.
 * Withdrawing a category removes what it had stored. Every check runs in the browser; on the server
 * nothing is consented (so nothing optional can render before the browser knows the choice).
 */

export type ConsentCategory = 'functional' | 'media' | 'advertising';
export type Consent = { version: number; functional: boolean; media: boolean; advertising: boolean; at: number };
export type ConsentChoices = Pick<Consent, ConsentCategory>;

export const CONSENT_COOKIE = 'fo_consent';
export const CONSENT_VERSION = 1;
/** About six months, after which the visitor is asked again. */
export const CONSENT_MAX_AGE_SECONDS = 182 * 24 * 60 * 60;
export const CONSENT_EVENT = 'fo:consent-change';
export const OPEN_SETTINGS_EVENT = 'fo:cookie-settings';

const CATEGORIES: ConsentCategory[] = ['functional', 'media', 'advertising'];
const VALUE = /^v(\d+)\.f([01])\.m([01])\.a([01])\.(\d{9,11})$/;

/** "v1.f1.m0.a0.1765843200" -> Consent; anything else (or an older version) -> null. */
export function parseConsent(value: string | null | undefined): Consent | null {
  const m = typeof value === 'string' ? VALUE.exec(decodeURIComponent(value.trim())) : null;
  if (!m || Number(m[1]) !== CONSENT_VERSION) return null;
  return { version: CONSENT_VERSION, functional: m[2] === '1', media: m[3] === '1', advertising: m[4] === '1', at: Number(m[5]) };
}

export function serializeConsent(c: ConsentChoices, at: number = Date.now()): string {
  const b = (x: boolean) => (x ? '1' : '0');
  return `v${CONSENT_VERSION}.f${b(c.functional)}.m${b(c.media)}.a${b(c.advertising)}.${Math.floor(at / 1000)}`;
}

/** The fo_consent value from a Cookie header or document.cookie. */
export function consentFromCookieString(cookies: string | null | undefined): Consent | null {
  if (typeof cookies !== 'string') return null;
  for (const part of cookies.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === CONSENT_COOKIE) return parseConsent(rest.join('='));
  }
  return null;
}

/** The visitor's saved choice; null when they have not chosen yet (or in the server render). */
export function readConsent(): Consent | null {
  if (typeof document === 'undefined') return null;
  try { return consentFromCookieString(document.cookie); } catch { return null; }
}

/** True only when the visitor opted in to this category. */
export function hasConsent(category: ConsentCategory): boolean {
  const c = readConsent();
  return Boolean(c && c[category]);
}

export const ALL_GRANTED: ConsentChoices = Object.freeze({ functional: true, media: true, advertising: true });
export const ALL_DENIED: ConsentChoices = Object.freeze({ functional: false, media: false, advertising: false });

/** Removes what a withdrawn category had stored on this device. */
function forgetWithdrawn(c: ConsentChoices): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  if (!c.functional) {
    document.cookie = `fo_ref=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    try {
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('fo-playback:')) localStorage.removeItem(key);
      }
    } catch { /* storage unavailable */ }
  }
  if (!c.advertising) {
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith('fo-ad-')) sessionStorage.removeItem(key);
      }
    } catch { /* storage unavailable */ }
  }
}

/** Saves the choice, removes what withdrawn categories stored, and tells the page. */
export function saveConsent(choices: ConsentChoices): Consent {
  const c: ConsentChoices = { functional: Boolean(choices.functional), media: Boolean(choices.media), advertising: Boolean(choices.advertising) };
  const value = serializeConsent(c);
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${CONSENT_COOKIE}=${value}; Path=/; Max-Age=${CONSENT_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  forgetWithdrawn(c);
  const saved = parseConsent(value)!;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: saved }));
  return saved;
}

/** Opens the cookie settings dialog (footer link, Cookie Policy page). */
export function openCookieSettings(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

/** Calls back with the current choice now and after every change. Returns an unsubscribe. */
export function onConsentChange(callback: (c: Consent | null) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback(readConsent());
  window.addEventListener(CONSENT_EVENT, handler);
  return () => window.removeEventListener(CONSENT_EVENT, handler);
}

export const CONSENT_CATEGORIES = CATEGORIES;
