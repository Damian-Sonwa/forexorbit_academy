/**
 * Every cookie and browser-storage item ForexOrbit Academy uses, and the third parties that can set
 * their own. The Cookie Policy (/cookies) and the cookie settings dialog are built from this list,
 * and tests/cookie-consent.test.js fails if the code uses a cookie or storage key missing from it.
 *
 * Audited against the code in December 2026: there are no analytics, tracking or social-media
 * cookies or scripts. Fonts are served from this site (styles/fonts.css), not Google Fonts.
 */

export type CookieCategoryId = 'necessary' | 'functional' | 'media' | 'advertising';

export type CookieCategory = {
  id: CookieCategoryId;
  label: string;
  summary: string;
  /** Always on; cannot be switched off (strictly necessary). */
  required: boolean;
};

export const COOKIE_CATEGORIES: CookieCategory[] = [
  {
    id: 'necessary',
    label: 'Strictly necessary',
    summary: 'Keep you signed in securely, protect sign-in and payments, remember your cookie choices, and make features you choose (such as offline lessons or the dark theme) work. Always on.',
    required: true,
  },
  {
    id: 'functional',
    label: 'Functional',
    summary: 'Remember a friend’s invite link for 30 days so the invite is credited if you sign up later, and remember where you stopped in a lesson video.',
    required: false,
  },
  {
    id: 'media',
    label: 'Video embeds',
    summary: 'Load lesson videos hosted on YouTube or Vimeo. Their players may set their own cookies and receive your IP address.',
    required: false,
  },
  {
    id: 'advertising',
    label: 'Advertising',
    summary: 'Ads in some free lessons, from an advertising network that may set its own cookies. Shown only if ads are switched on.',
    required: false,
  },
];

export type StorageItem = {
  name: string;
  /** Who sets it. */
  provider: string;
  type: 'Cookie' | 'Local storage' | 'Session storage' | 'IndexedDB' | 'Cache storage';
  category: CookieCategoryId;
  purpose: string;
  duration: string;
};

/** First-party cookies and storage, set by ForexOrbit Academy. */
export const FIRST_PARTY: StorageItem[] = [
  { name: '__Host-fo_session', provider: 'ForexOrbit Academy', type: 'Cookie', category: 'necessary', purpose: 'Keeps you signed in. Secure, HTTP-only and unreadable by scripts.', duration: 'Up to 12 hours; ends after 30 minutes without activity or when you sign out' },
  { name: '__Host-fo_oauth', provider: 'ForexOrbit Academy', type: 'Cookie', category: 'necessary', purpose: 'Protects “Continue with Google” against forgery and carries your sign-up choices (role, and an invite code if you have one) through it. Encrypted, HTTP-only.', duration: '10 minutes' },
  { name: 'fo_consent', provider: 'ForexOrbit Academy', type: 'Cookie', category: 'necessary', purpose: 'Remembers your cookie choices so we do not ask on every page.', duration: '6 months' },
  { name: 'theme', provider: 'ForexOrbit Academy', type: 'Local storage', category: 'necessary', purpose: 'Remembers the light or dark theme, only after you switch it.', duration: 'Until you clear it' },
  { name: 'forexorbit-pwa-ios-hint-dismissed', provider: 'ForexOrbit Academy', type: 'Local storage', category: 'necessary', purpose: 'Remembers that you closed the “install the app” hint.', duration: 'Until you clear it' },
  { name: 'forexorbit-offline', provider: 'ForexOrbit Academy', type: 'IndexedDB', category: 'necessary', purpose: 'The text of lessons you choose to save for offline reading.', duration: 'Until you remove them or sign out' },
  { name: 'forexorbit-offline-media', provider: 'ForexOrbit Academy', type: 'Cache storage', category: 'necessary', purpose: 'Images in lessons you saved for offline reading.', duration: 'Until you remove them or sign out' },
  { name: 'forexorbit-offline-user', provider: 'ForexOrbit Academy', type: 'Local storage', category: 'necessary', purpose: 'Which account saved the offline lessons on this device, so another account never sees them.', duration: 'Until you sign out' },
  { name: 'forexorbit-static-*, forexorbit-runtime-*', provider: 'ForexOrbit Academy', type: 'Cache storage', category: 'necessary', purpose: 'App files kept by the service worker so pages load quickly and work offline. No personal data.', duration: 'Until the next app update' },
  { name: 'fo-builder-lesson:<lesson>', provider: 'ForexOrbit Academy', type: 'Local storage', category: 'necessary', purpose: 'Instructors only: a backup of a lesson being edited, so unsaved work is not lost.', duration: 'Until the lesson is saved' },
  { name: 'fo_ref', provider: 'ForexOrbit Academy', type: 'Cookie', category: 'functional', purpose: 'The invite code from a friend’s invite link, so the invite is credited if you sign up on a later visit.', duration: '30 days, or until you sign up' },
  { name: 'fo-playback:v1:<account>:<lesson>', provider: 'ForexOrbit Academy', type: 'Local storage', category: 'functional', purpose: 'Where you stopped in a lesson video, so it can resume there.', duration: 'Until the video ends; ignored after 90 days' },
  { name: 'fo-ad-int-lesson-<lesson>', provider: 'ForexOrbit Academy', type: 'Session storage', category: 'advertising', purpose: 'Only if ads are switched on: shows a full-screen ad at most once per lesson per visit.', duration: 'Until you close the tab' },
];

/** Third parties that can set their own cookies or storage, and when. */
export const THIRD_PARTY: Array<{ provider: string; category: CookieCategoryId; when: string; policy: string }> = [
  { provider: 'Paystack', category: 'necessary', when: 'Only on Paystack’s checkout, when you choose to pay for a course. Paystack may use cookies and device data for security and fraud prevention.', policy: 'https://paystack.com/privacy' },
  { provider: 'Google (sign-in)', category: 'necessary', when: 'Only on Google’s own pages, if you choose “Continue with Google”. These are Google’s cookies on Google’s domain.', policy: 'https://policies.google.com/privacy' },
  { provider: 'YouTube (Google)', category: 'media', when: 'Only when a lesson video hosted on YouTube is loaded, after you allow it. We use YouTube’s privacy-enhanced (no-cookie) player, which can still store data on your device once you play.', policy: 'https://policies.google.com/privacy' },
  { provider: 'Vimeo', category: 'media', when: 'Only when a lesson video hosted on Vimeo is loaded, after you allow it. We ask Vimeo not to track (Do Not Track).', policy: 'https://vimeo.com/privacy' },
];
