'use strict';

/**
 * Cookie consent and the Cookie Policy (December 2026).
 *
 * Guards: nothing optional runs before consent; rejecting or withdrawing turns it off and deletes
 * what it stored; the banner offers reject as plainly as accept; the policy's inventory
 * (lib/cookie-inventory.ts) lists every cookie and storage key the code uses; no analytics, ad or
 * Google Fonts request happens without consent.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadModule } = require('./helpers/ts-loader');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** A minimal browser: document.cookie jar, local/session storage, window events. */
function fakeBrowser(cookies = {}) {
  const jar = new Map(Object.entries(cookies));
  const storage = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; }, _m: m };
  };
  const listeners = new Map();
  const document = {
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(line) {
      const [pair, ...attrs] = line.split(';').map((s) => s.trim());
      const [name, ...rest] = pair.split('=');
      const maxAge = attrs.find((a) => /^Max-Age=/i.test(a));
      if (maxAge && Number(maxAge.split('=')[1]) <= 0) jar.delete(name); else jar.set(name, rest.join('='));
      document.lastSet = line;
    },
  };
  const window = {
    location: { protocol: 'https:', search: '', pathname: '/' },
    addEventListener: (t, fn) => listeners.set(t, [...(listeners.get(t) || []), fn]),
    removeEventListener: (t, fn) => listeners.set(t, (listeners.get(t) || []).filter((x) => x !== fn)),
    dispatchEvent: (e) => { for (const fn of listeners.get(e.type) || []) fn(e); return true; },
  };
  const localStorage = storage();
  const sessionStorage = storage();
  Object.assign(window, { localStorage, sessionStorage });
  return { document, window, localStorage, sessionStorage, jar };
}

/** Runs fn with the fake browser installed as globals. */
function inBrowser(browser, fn) {
  const saved = {};
  const globals = { document: browser.document, window: browser.window, localStorage: browser.localStorage, sessionStorage: browser.sessionStorage, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }, Event: class { constructor(type) { this.type = type; } } };
  for (const [k, v] of Object.entries(globals)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); }
  try { return fn(); } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
}

// ---------------------------------------------------------------------------------------------
// The consent record
// ---------------------------------------------------------------------------------------------

test('consent: compact versioned value; unknown, old or malformed values mean "not chosen"', () => {
  const C = loadModule('lib/consent.ts');
  const v = C.serializeConsent({ functional: true, media: false, advertising: false }, 1_765_843_200_000);
  assert.equal(v, 'v1.f1.m0.a0.1765843200');
  assert.deepEqual(C.parseConsent(v), { version: 1, functional: true, media: false, advertising: false, at: 1765843200 });
  for (const bad of [null, '', 'yes', 'v0.f1.m1.a1.1765843200', 'v2.f1.m1.a1.1765843200', 'v1.f1.m1.1765843200', 'v1.f2.m0.a0.1765843200']) {
    assert.equal(C.parseConsent(bad), null, String(bad));
  }
  assert.equal(C.consentFromCookieString(`a=b; fo_consent=${v}; c=d`).functional, true);
  assert.equal(C.CONSENT_MAX_AGE_SECONDS, 182 * 24 * 60 * 60);
  // Nothing optional is pre-selected, and nothing is consented on the server.
  assert.deepEqual({ ...C.ALL_DENIED }, { functional: false, media: false, advertising: false });
  assert.equal(C.hasConsent('functional'), false, 'no document: never consented');
});

test('consent: saving writes a first-party cookie, tells the page, and withdrawing deletes what was stored', () => {
  const C = loadModule('lib/consent.ts');
  const b = fakeBrowser({ fo_ref: 'ABCDEFGH' });
  b.localStorage.setItem('fo-playback:v1:u1:l1', '{"t":42,"at":1}');
  b.localStorage.setItem('theme', 'dark');
  b.sessionStorage.setItem('fo-ad-int-lesson-1', '1');
  const events = [];
  inBrowser(b, () => {
    b.window.addEventListener(C.CONSENT_EVENT, (e) => events.push(e.detail));
    assert.equal(C.hasConsent('media'), false, 'before a choice nothing optional is allowed');
    C.saveConsent({ functional: true, media: true, advertising: false });
    assert.match(b.document.lastSet, /^fo_consent=v1\.f1\.m1\.a0\.\d+; Path=\/; Max-Age=15724800; SameSite=Lax; Secure$/);
    assert.equal(C.hasConsent('functional'), true);
    assert.equal(C.hasConsent('media'), true);
    assert.equal(C.hasConsent('advertising'), false);
    assert.equal(b.jar.get('fo_ref'), 'ABCDEFGH', 'functional kept');
    assert.equal(b.sessionStorage.getItem('fo-ad-int-lesson-1'), null, 'advertising storage removed');
    // Withdraw functional: the invite cookie and video positions go; necessary storage stays.
    C.saveConsent({ functional: false, media: true, advertising: false });
    assert.equal(b.jar.has('fo_ref'), false);
    assert.equal(b.localStorage.getItem('fo-playback:v1:u1:l1'), null);
    assert.equal(b.localStorage.getItem('theme'), 'dark');
  });
  assert.equal(events.length, 2);
  assert.equal(events[1].functional, false);
});

// ---------------------------------------------------------------------------------------------
// Every optional technology waits for consent
// ---------------------------------------------------------------------------------------------

test('invite links: kept in memory without consent (no cookie); cookie written with consent or when granted later', () => {
  // No consent: nothing stored, but the code still reaches sign-up.
  let b = fakeBrowser();
  let R = loadModule('lib/referral-capture.ts');
  inBrowser(b, () => {
    assert.equal(R.captureReferralFromUrl('?ref=abcdefgh'), 'ABCDEFGH');
    assert.equal(b.jar.has('fo_ref'), false, 'no cookie without functional consent');
    assert.equal(R.pendingReferralCode(), 'ABCDEFGH');
    // Accepting later keeps it across visits.
    const C = loadModule('lib/consent.ts');
    C.saveConsent({ functional: true, media: false, advertising: false });
    assert.equal(b.jar.get('fo_ref'), 'ABCDEFGH');
  });
  // Consent already given: the cookie is written at once, for 30 days.
  b = fakeBrowser({ fo_consent: 'v1.f1.m0.a0.1765843200' });
  R = loadModule('lib/referral-capture.ts');
  inBrowser(b, () => {
    R.captureReferralFromUrl('?ref=ABCDEFGH');
    assert.match(b.document.lastSet, /^fo_ref=ABCDEFGH; Path=\/; Max-Age=2592000; SameSite=Lax; Secure$/);
    assert.equal(R.captureReferralFromUrl('?ref=bad'), null);
  });
  // Sign-up sends the code itself (email: body; Google: sealed into the sign-in state).
  assert.match(read('hooks/useAuth.tsx'), /\.\.\.\(pendingReferralCode\(\) \? \{ ref: pendingReferralCode\(\) \} : \{\}\)/);
  assert.match(read('components/auth/GoogleButton.tsx'), /const ref = mode === 'signup' \? pendingReferralCode\(\) : null;/);
  assert.match(read('pages/api/auth/google/start.ts'), /ref: body\.ref \}\);/);
  assert.match(read('pages/api/auth/google/callback.ts'), /resolveReferrer\(db, flow\.ref \|\| referralCodeFromCookie\(req\.headers\.cookie\)\)/);
});

test('invite links through Google sign-up: the code is sealed into the 10-minute state, signup mode only', () => {
  const G = require('../lib/google-oauth');
  const env = { NODE_ENV: 'production', APP_ORIGIN: 'https://forexorbit-academy.top', GOOGLE_CLIENT_ID: '1234567890-testclient.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'GOCSPX-test-secret-not-real-0123456789' };
  const open = (s) => G.unseal(s.cookie.split(';')[0].split('=')[1], env.GOOGLE_CLIENT_SECRET);
  assert.equal(open(G.startFlow({ mode: 'signup', role: 'student', next: null, ref: 'abcdefgh' }, { env })).f, 'ABCDEFGH');
  assert.equal(open(G.startFlow({ mode: 'signup', role: 'student', next: null, ref: 'not a code' }, { env })).f, null);
  assert.equal(open(G.startFlow({ mode: 'login', next: null, ref: 'ABCDEFGH' }, { env })).f, null, 'never outside sign-up');
  const s = G.startFlow({ mode: 'signup', role: 'student', next: null, ref: 'ABCDEFGH' }, { env, now: 1_000_000 });
  const state = new URL(s.url).searchParams.get('state');
  const checked = G.checkCallbackState({ cookieValue: s.cookie.split(';')[0].split('=')[1], state }, { env, now: 1_000_500 });
  assert.equal(checked.ok, true);
  assert.equal(checked.flow.ref, 'ABCDEFGH');
});

test('video resume: nothing read or written without functional consent', () => {
  const b = fakeBrowser();
  inBrowser(b, () => {
    assert.equal(loadModule('lib/playback-position.ts').browserStorage(), null);
  });
  const ok = fakeBrowser({ fo_consent: 'v1.f1.m0.a0.1765843200' });
  inBrowser(ok, () => {
    assert.equal(loadModule('lib/playback-position.ts').browserStorage(), ok.localStorage);
  });
});

test('ads: never load without advertising consent, even when a provider is configured', () => {
  const saved = { ...process.env };
  try {
    process.env.NEXT_PUBLIC_ADS_PROVIDER = 'adsense';
    process.env.NEXT_PUBLIC_ADSENSE_CLIENT = 'ca-pub-0';
    let b = fakeBrowser();
    inBrowser(b, () => {
      const A = loadModule('lib/ads-config.ts');
      assert.equal(A.adsConfigured(), true);
      assert.deepEqual(A.getClientAdsConfig(), { enabled: false, provider: 'none' });
    });
    b = fakeBrowser({ fo_consent: 'v1.f0.m0.a1.1765843200' });
    inBrowser(b, () => {
      assert.equal(loadModule('lib/ads-config.ts').getClientAdsConfig().provider, 'adsense');
    });
    // Public pages only (2026-12-18): consent and a provider are not enough on a signed-in page.
    b = fakeBrowser({ fo_consent: 'v1.f0.m0.a1.1765843200' });
    b.window.location.pathname = '/courses/abc/lessons/def';
    inBrowser(b, () => {
      assert.deepEqual(loadModule('lib/ads-config.ts').getClientAdsConfig(), { enabled: false, provider: 'none' });
    });
    delete process.env.NEXT_PUBLIC_ADS_PROVIDER;
    inBrowser(fakeBrowser(), () => assert.equal(loadModule('lib/ads-config.ts').adsConfigured(), false, 'no provider in production today'));
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved);
  }
  // Every ad component goes through getClientAdsConfig; nothing else loads an ad script.
  for (const f of ['components/ads/ContentAdBanner.tsx', 'components/ads/ContentAdInterstitial.tsx']) assert.match(read(f), /getClientAdsConfig\(\)/);
  assert.match(read('components/ads/ContentAdBanner.tsx'), /return <PropellerAdSlot/);
});

test('video embeds: YouTube and Vimeo wait for media consent or a click; privacy-enhanced players', () => {
  const V = read('components/VideoPlayer.tsx');
  assert.match(V, /const needsConsent = Boolean\(host\) && !allows\('media'\) && !allowedOnce;/);
  assert.match(V, /if \(needsConsent\) \{/);
  assert.ok(V.indexOf('if (needsConsent) {') < V.indexOf('<ReactPlayer'), 'the player is never rendered before consent');
  assert.match(V, /host: 'https:\/\/www\.youtube-nocookie\.com'/);
  assert.match(V, /playerOptions: \{ dnt: true \}/);
  assert.match(V, /Load this video/);
  assert.match(V, /setAllowedOnce\(false\);/, 'a one-off permission does not carry to the next video');
  assert.ok(V.includes("import { thirdPartyVideoHost } from '@/lib/video-host';"));
  const host = loadModule('lib/video-host.ts').thirdPartyVideoHost;
  assert.equal(host('https://www.youtube.com/watch?v=x'), 'YouTube');
  assert.equal(host('https://youtu.be/x'), 'YouTube');
  assert.equal(host('https://vimeo.com/1'), 'Vimeo');
  assert.equal(host('https://res.cloudinary.com/x/video.mp4'), null);
  assert.equal(host('https://evil.example/youtube.com'), null);
});

test('no third-party requests just to render a page: fonts self-hosted, no analytics', () => {
  const doc = read('pages/_document.tsx');
  assert.doesNotMatch(doc, /fonts\.googleapis|fonts\.gstatic/);
  assert.match(doc, /<link rel="preload" href="\/fonts\/inter-latin\.woff2" as="font" type="font\/woff2" crossOrigin="anonymous" \/>/);
  const fonts = read('styles/fonts.css');
  for (const m of fonts.matchAll(/url\(([^)]+)\)/g)) {
    assert.match(m[1], /^\/fonts\/[a-z0-9-]+\.woff2$/);
    assert.ok(fs.existsSync(path.join(ROOT, 'public', m[1])), `${m[1]} exists`);
  }
  assert.match(fonts, /font-family: 'Poppins'/);
  assert.match(fonts, /U\+20A0-20AB/, 'the naira sign is covered');
  assert.match(read('pages/_app.tsx'), /import '@\/styles\/fonts\.css';\nimport '@\/styles\/globals\.css';/);
  assert.match(read('lib/csp.js'), /"font-src 'self' data:",/);
  const scan = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (dir === 'pages' && e.name === 'api' ? [] : scan(`${dir}/${e.name}`)) : /\.(tsx?|js)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  for (const f of [...scan('pages'), ...scan('components'), ...scan('hooks')]) {
    assert.doesNotMatch(read(f), /googletagmanager|google-analytics|gtag\(|fbq\(|connect\.facebook\.net|hotjar|clarity\.ms|@vercel\/analytics|posthog|mixpanel/i, f);
  }
});

// ---------------------------------------------------------------------------------------------
// The banner and settings
// ---------------------------------------------------------------------------------------------

test('banner: reject as easy as accept; customise; nothing pre-ticked; reachable at any time', () => {
  const B = read('components/CookieConsent.tsx');
  assert.match(B, /className=\{solid\} onClick=\{\(\) => decide\(ALL_DENIED\)\} data-testid="cookie-reject">Reject non-essential</);
  assert.match(B, /className=\{solid\} onClick=\{\(\) => decide\(ALL_GRANTED\)\} data-testid="cookie-accept">Accept all</);
  assert.match(B, /data-testid="cookie-customise">Customise</);
  assert.match(B, /\{!consent && !open && \(/, 'shown until a choice is made');
  assert.match(B, /role="dialog"\n\s+aria-modal="true"/);
  assert.match(B, /role="switch"\n\s+aria-checked=\{on\}/);
  assert.match(B, /if \(e\.key === 'Escape'\)/);
  assert.match(B, /setDraft\(consent \? \{ functional: consent\.functional, media: consent\.media, advertising: consent\.advertising \} : ALL_DENIED\)/, 'unchosen categories start off');
  assert.match(B, /saveConsent\(showAds \? choices : \{ \.\.\.choices, advertising: false \}\)/, 'no advertising consent while there are no ads');
  // Mounted on every page; reachable from both footers, the Cookie Policy and account settings.
  assert.match(read('pages/_app.tsx'), /<CookieConsent \/>/);
  for (const f of ['components/Footer.tsx', 'pages/index.tsx', 'pages/cookies.tsx', 'pages/privacy.tsx']) assert.match(read(f), /<CookieSettingsButton/, f);
  assert.match(read('components/settings/AppearanceSettings.tsx'), /onClick=\{openCookieSettings\}/);
  // The install prompt waits for the cookie choice so the two never overlap.
  assert.match(read('components/PwaInstallModal.tsx'), /if \(!canShowInstallUi \|\| consentPending\) return null;/);
});

// ---------------------------------------------------------------------------------------------
// The Cookie Policy matches the code
// ---------------------------------------------------------------------------------------------

test('cookie policy inventory: every cookie and storage key the code writes is listed, with a category', () => {
  const inv = read('lib/cookie-inventory.ts');
  const names = [...inv.matchAll(/\{ name: '([^']+)', provider: '[^']+', type: '([^']+)', category: '([a-z]+)'/g)].map((m) => ({ name: m[1], type: m[2], category: m[3] }));
  const listed = (key) => names.some((n) => n.name.split(/,\s*/).some((part) => part === key || part.replace(/<[^>]+>|\*/g, '') === key || key.startsWith(part.replace(/<[^>]+>.*$|\*.*$/, '')) && /[<*]/.test(part)));

  // What the code writes, found by reading it.
  const expected = [
    ['__Host-fo_session', 'lib/session-core.js', /const COOKIE_NAME = '__Host-fo_session';/],
    ['__Host-fo_oauth', 'lib/google-oauth.js', /const STATE_COOKIE = '__Host-fo_oauth';/],
    ['fo_consent', 'lib/consent.ts', /export const CONSENT_COOKIE = 'fo_consent';/],
    ['fo_ref', 'lib/referral-capture.ts', /const COOKIE = 'fo_ref';/],
    ['theme', 'hooks/useTheme.tsx', /localStorage\.setItem\('theme'/],
    ['forexorbit-pwa-ios-hint-dismissed', 'components/PwaInstallModal.tsx', /forexorbit-pwa-ios-hint-dismissed/],
    ['forexorbit-offline', 'lib/offline-lessons.ts', /const DB_NAME = 'forexorbit-offline';/],
    ['forexorbit-offline-media', 'lib/offline-lessons.ts', /const MEDIA_CACHE = 'forexorbit-offline-media';/],
    ['forexorbit-offline-user', 'lib/offline-lessons.ts', /const LAST_USER_KEY = 'forexorbit-offline-user';/],
    ['forexorbit-static-', 'public/service-worker.js', /forexorbit-static-\$\{CACHE_VERSION\}/],
    ['forexorbit-runtime-', 'public/service-worker.js', /forexorbit-runtime-\$\{CACHE_VERSION\}/],
    ['fo-builder-lesson:', 'components/builder/useLessonAutosave.ts', /`fo-builder-lesson:\$\{lessonId\}`/],
    ['fo-playback:v1:', 'lib/playback-position.ts', /PLAYBACK_KEY_PREFIX = 'fo-playback:v1:'/],
  ];
  for (const [key, file, pattern] of expected) {
    assert.match(read(file), pattern, `${file} still writes ${key}`);
    assert.ok(listed(key), `${key} is in the Cookie Policy inventory`);
  }
  const category = (n) => names.find((x) => x.name.split(/,\s*/).some((p) => p.startsWith(n))).category;
  assert.equal(category('fo_ref'), 'functional');
  assert.equal(category('fo-playback'), 'functional');
  // Lesson pages no longer show ads (public pages only), so the per-lesson interstitial key is gone.
  assert.equal(listed('fo-ad-int-lesson'), false);
  assert.equal(category('__Host-fo_session'), 'necessary');

  // No other cookie is written anywhere: every cookie name the code sets is one of the above.
  const scan = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? scan(`${dir}/${e.name}`) : /\.(tsx?|js)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const code = [...scan('lib'), ...scan('pages'), ...scan('components'), ...scan('hooks')].filter((f) => !f.endsWith('.d.ts'));
  for (const f of code) {
    const src = read(f);
    for (const m of src.matchAll(/document\.cookie = `([^=`$]+)=/g)) assert.ok(listed(m[1]), `${f} writes cookie ${m[1]}`);
    for (const m of src.matchAll(/(?:local|session)Storage\.setItem\('([^']+)'/g)) assert.ok(listed(m[1]), `${f} stores ${m[1]}`);
  }
  // The only other storage helper in the code base is unused (no page imports it).
  for (const f of code) if (f !== 'lib/demo-access-helper.ts') assert.doesNotMatch(read(f), /demo-access-helper/, f);
});

test('cookie policy page: built from the inventory; honest about ads and analytics; public and indexed', () => {
  const page = read('pages/cookies.tsx');
  assert.match(page, /FIRST_PARTY\.filter\(\(i\) => i\.category === category\)/);
  for (const id of ['necessary', 'functional', 'media', 'advertising', 'not-used', 'choices']) assert.match(page, new RegExp(`id="${id}"`));
  assert.match(page, /No ads run on ForexOrbit Academy, and we use no advertising cookies\./);
  assert.match(page, /No analytics or statistics tools/);
  const seo = require('../lib/seo');
  assert.ok(seo.PUBLIC_PAGES.includes('/cookies'));
  assert.ok(seo.sitemapXml('https://forexorbit-academy.top', []).includes('<loc>https://forexorbit-academy.top/cookies</loc>'));
  const privacy = read('pages/privacy.tsx');
  assert.match(privacy, /<Link href="\/cookies">Cookie Policy<\/Link>/);
  assert.doesNotMatch(privacy, /Google Fonts|loads the site fonts/, 'fonts are self-hosted now');
  assert.match(privacy, /\['YouTube \(Google\) \/ Vimeo', 'Lesson videos, only if you allow'/);
  assert.match(privacy, /const BASES: Array<\[string, string\]>/, 'a legal basis for each use');
  assert.match(privacy, /withdraw consent<\/strong> at any time/);
});

test('refund policy: case by case, the four circumstances, and Paystack fees never passed on', () => {
  const r = read('pages/refunds.tsx');
  assert.match(r, /We do not use a fixed refund window/);
  for (const t of ['Duplicate payments', 'Charged for a failed payment', 'Technical problems we cannot fix', 'If you are not satisfied with a course']) assert.ok(r.includes(t), t);
  assert.match(r, /When a request may be declined/);
  assert.match(r, /Paystack does not return its processing fee to us when a payment is refunded\. <strong>We do not pass that cost on to you\.<\/strong>/);
  assert.match(r, /A <strong>full refund<\/strong> returns the full amount you paid, including the processing fee you paid at checkout\. Nothing is deducted\./);
  assert.doesNotMatch(r, /\b7[- ]day|within 7 days|seven days/i, 'no blanket window');
  assert.match(r, /we honour that right whatever this policy says/);
  // The code refunds the full amount charged by default (course price plus the Paystack fee).
  const refunds = read('lib/payment-refunds.js');
  assert.match(refunds, /const amount = amountKobo == null \|\| amountKobo === '' \? remaining : Number\(amountKobo\);/);
  assert.match(read('lib/course-payment.js'), /amountKobo: data\.amount,/);
});
