/**
 * Content-Security-Policy (pentest F-08, owner decision 2026-12-19).
 *
 * Every page gets an ENFORCED policy with no 'unsafe-inline' or 'unsafe-eval' scripts: only this
 * site's own script files, the theme script by hash, and the few third parties the app loads on
 * purpose (Paystack checkout, the YouTube and Vimeo players). A future HTML-injection bug therefore
 * cannot run script. Styles keep 'unsafe-inline' (React style attributes, the editor, the email
 * preview frame); that cannot run script.
 *
 * Ads run on public pages only (lib/ads-config.ts isPublicAdPath). Ad networks need inline and
 * changing script hosts, so only when this build has an ad provider configured do those public
 * pages fall back to the previous arrangement: a minimal enforced policy plus the full policy in
 * report-only mode. Signed-in pages never get that fallback. No ad provider is configured today, so
 * every page is enforced.
 *
 * Not allowed on purpose: react-player's HLS/DASH/FLV loaders (cdn.jsdelivr.net, cdnjs). Lessons
 * use YouTube, Vimeo or plain video files only; allowing those CDNs would allow any npm package.
 */
const crypto = require('crypto');
const { THEME_SCRIPT } = require('./theme-script');

const THEME_SCRIPT_HASH = `'sha256-${crypto.createHash('sha256').update(THEME_SCRIPT, 'utf8').digest('base64')}'`;

const PAYSTACK_SCRIPTS = ['https://js.paystack.co', 'https://*.paystack.co'];
const VIDEO_PLAYER_SCRIPTS = ['https://www.youtube.com', 'https://player.vimeo.com'];

/** Public pages that may show ads, as next.config.js header sources (same set as isPublicAdPath). */
const PUBLIC_AD_PAGE_SOURCES = Object.freeze(['/', '/courses', '/courses/:slug', '/courses/:slug/preview', '/about', '/how-it-works', '/pricing', '/help']);

/** The minimal policy that never blocks content (kept for ad pages when ads are configured). */
const MINIMAL_POLICY = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";

function directives({ dev = false, ads = false } = {}) {
  const script = ["'self'", THEME_SCRIPT_HASH, ...PAYSTACK_SCRIPTS, ...VIDEO_PLAYER_SCRIPTS];
  // next dev compiles modules with eval and talks to its hot-reload socket; production never does.
  if (dev) script.push("'unsafe-eval'");
  if (ads) script.push("'unsafe-inline'", 'https://pagead2.googlesyndication.com', 'https:');
  const connect = ["'self'", 'https://api.paystack.co', 'https://*.paystack.co', 'https://*.agora.io', 'wss://*.agora.io', 'https://*.sd-rtn.com', 'wss://*.sd-rtn.com', 'https://api.cloudinary.com', 'https://res.cloudinary.com'];
  if (dev) connect.push('ws:');
  if (ads) connect.push('https:');
  const frame = ["'self'", 'https://*.paystack.co', 'https://checkout.paystack.com', 'https://www.youtube.com', 'https://www.youtube-nocookie.com', 'https://player.vimeo.com'];
  if (ads) frame.push('https:');
  return [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://*.paystack.co",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    `connect-src ${connect.join(' ')}`,
    `frame-src ${frame.join(' ')}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    'report-uri /api/csp-report',
  ];
}

/** The enforced policy for every page (and the only policy on signed-in pages). */
function strictPolicy({ dev = false } = {}) {
  return directives({ dev }).join('; ');
}

/** True when this build has an ad provider configured (same rule as lib/ads-config.ts). */
function adsConfiguredAtBuild(env = process.env) {
  if (env.NEXT_PUBLIC_ADS_ENABLED === 'false') return false;
  const provider = String(env.NEXT_PUBLIC_ADS_PROVIDER || 'none').toLowerCase();
  return provider === 'adsense' || provider === 'admob' || provider === 'propellerads';
}

/**
 * Header rules for next.config.js: the strict policy on every path, then (only when ads are
 * configured) the ad-page fallback on the public pages. Next applies the last matching rule for a
 * header key, so the fallback rules must come after the every-path rule.
 */
function cspHeaderRules({ env = process.env, dev = env.NODE_ENV !== 'production' } = {}) {
  const rules = [{ source: '/:path*', headers: [{ key: 'Content-Security-Policy', value: strictPolicy({ dev }) }] }];
  if (adsConfiguredAtBuild(env)) {
    const report = directives({ dev, ads: true }).join('; ');
    for (const source of PUBLIC_AD_PAGE_SOURCES) {
      rules.push({ source, headers: [{ key: 'Content-Security-Policy', value: MINIMAL_POLICY }, { key: 'Content-Security-Policy-Report-Only', value: report }] });
    }
  }
  return rules;
}

module.exports = { THEME_SCRIPT_HASH, PUBLIC_AD_PAGE_SOURCES, MINIMAL_POLICY, strictPolicy, adsConfiguredAtBuild, cspHeaderRules };
