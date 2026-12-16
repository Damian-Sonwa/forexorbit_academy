'use strict';

/**
 * Sign in with Google (OpenID Connect, server-side authorization code flow with PKCE).
 *
 *   POST /api/auth/google/start     (Origin + CSRF checked by middleware) -> sealed state cookie,
 *                                    returns Google's authorization URL
 *   GET  /api/auth/google/callback   Google redirects here with ?code&state (or ?error)
 *
 * Security properties:
 * - state:   256-bit random, kept only in a sealed (AES-256-GCM), HttpOnly, __Host- cookie bound to
 *            this browser, valid 10 minutes, cleared on the first callback. It is compared in
 *            constant time, so a forged or replayed callback is refused (CSRF, login CSRF).
 * - PKCE:    S256 code_verifier kept in the sealed cookie. A stolen code cannot be redeemed
 *            elsewhere, and Google's authorization codes are single-use.
 * - nonce:   random, sealed, and required in the ID token. A token minted for another login
 *            cannot be substituted.
 * - ID token: fetched server-to-server from Google's token endpoint, then still verified locally:
 *            RS256 signature against Google's published keys (JWKS), iss, aud (= our client id),
 *            azp, exp, iat, nonce, sub, email_verified.
 * - redirect_uri: fixed, built from APP_ORIGIN (never from request headers); post-login targets
 *            are internal paths only (lib/login-redirect.ts safeNextPath, applied by the routes).
 * - Accounts: identified by Google's `sub`, never by email. One Google identity maps to one user
 *            (authIdentities _id "google:<sub>", so the database's own _id uniqueness enforces it).
 *            One user holds at most one Google identity (conditional update on
 *            users.authProviders.google). An email match never links an account: linking happens
 *            only from a signed-in session (ownership of the ForexOrbit account) plus a fresh
 *            Google login (ownership of the Google account).
 * - Sessions: the routes start the app's normal cookie session (lib/session-auth.ts startSession)
 *            only when lib/account-access.js admits the account. Google tokens are never stored,
 *            logged or sent to the browser.
 *
 * Settings (server only): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. The redirect URI is
 * `${APP_ORIGIN}/api/auth/google/callback` (development: http://localhost:<PORT>/api/auth/google/callback).
 */

const crypto = require('crypto');
const { appOriginConfig } = require('./request-guard');
const { isValidEmail, normalizeEmail } = require('./email-address');
const { NAME_MAX_CHARS } = require('./signup-input');
const { decideSignupRole } = require('./account-approval');
const { decideAccountAccess } = require('./account-access');
const { normalizeReferralCode } = require('./referrals');

const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = Object.freeze(['https://accounts.google.com', 'accounts.google.com']);
const CALLBACK_PATH = '/api/auth/google/callback';
const STATE_COOKIE = '__Host-fo_oauth';
const STATE_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_S = 60;
const MODES = Object.freeze(['login', 'signup', 'link']);
const IDENTITIES = 'authIdentities';
const HTTP_TIMEOUT_MS = 10_000;

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const randomToken = (bytes = 32) => b64u(crypto.randomBytes(bytes));

// ---------------------------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------------------------

/** { ok, clientId, clientSecret, redirectUri } or { ok: false, reason } (never the secret's value in errors). */
function googleConfig(env = process.env) {
  const clientId = String(env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return { ok: false, reason: 'not_configured' };
  if (!/^[A-Za-z0-9._-]{10,200}\.apps\.googleusercontent\.com$/.test(clientId)) return { ok: false, reason: 'invalid_client_id' };
  const origin = appOriginConfig(env);
  let base = origin.ok && origin.origin ? origin.origin : null;
  if (!base) {
    if (env.NODE_ENV === 'production') return { ok: false, reason: 'no_app_origin' };
    base = `http://localhost:${String(env.PORT || '3000').trim()}`;
  }
  return { ok: true, clientId, clientSecret, redirectUri: `${base}${CALLBACK_PATH}` };
}

// ---------------------------------------------------------------------------------------------
// Sealed state cookie (AES-256-GCM; key derived from the client secret, server-only)
// ---------------------------------------------------------------------------------------------

function sealKey(clientSecret) {
  return Buffer.from(crypto.hkdfSync('sha256', Buffer.from(clientSecret, 'utf8'), Buffer.from('forexorbit-google-oauth-state'), Buffer.from('v1'), 32));
}

function seal(payload, clientSecret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sealKey(clientSecret), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return b64u(Buffer.concat([iv, cipher.getAuthTag(), ct]));
}

function unseal(value, clientSecret) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{40,4000}$/.test(value)) return null;
  try {
    const raw = Buffer.from(value, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', sealKey(clientSecret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    const payload = JSON.parse(text);
    return payload && typeof payload === 'object' ? payload : null;
  } catch {
    return null;
  }
}

const stateCookie = (value) => `${STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(STATE_TTL_MS / 1000)}`;
const clearedStateCookie = () => `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/** The state cookie's value from a Cookie header; null when absent or ambiguous. */
function readStateCookie(cookieHeader) {
  const header = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  if (typeof header !== 'string') return null;
  const values = new Set();
  for (const part of header.split(';')) {
    const at = part.indexOf('=');
    if (at !== -1 && part.slice(0, at).trim() === STATE_COOKIE) values.add(part.slice(at + 1).trim());
  }
  return values.size === 1 ? [...values][0] : null;
}

// ---------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------

/**
 * Begins a flow. `mode` is login | signup | link; `role` only matters for signup (students and
 * instructors, the public signup roles); `next` must already be a safe internal path or null;
 * `userId` is the signed-in account for link. Returns { ok, url, cookie } or { ok: false, ... }.
 */
function startFlow({ mode, role, next, userId, ref }, { env = process.env, now = Date.now() } = {}) {
  const config = googleConfig(env);
  if (!config.ok) return { ok: false, status: 503, code: 'google_unavailable', error: 'Google sign-in is not available right now.' };
  if (!MODES.includes(mode)) return { ok: false, status: 400, code: 'invalid_mode', error: 'Invalid request.' };
  // Sign-up needs an explicitly chosen role. It is sealed into the encrypted state cookie below, so
  // the callback uses this value and nothing the browser can edit on the way back.
  let signupRole = null;
  if (mode === 'signup') {
    const chosen = decideSignupRole(role);
    if (!chosen.ok) return { ok: false, status: 400, code: chosen.code, error: chosen.code === 'role_required' ? 'Choose Student or Instructor before continuing.' : 'Invalid role.' };
    signupRole = chosen.role;
  }
  if (mode === 'link' && !userId) return { ok: false, status: 401, code: 'login_required', error: 'Sign in first.' };
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken(48);
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const sealed = seal({ s: state, n: nonce, v: verifier, m: mode, r: signupRole, x: typeof next === 'string' ? next : null, u: mode === 'link' ? String(userId) : null, f: mode === 'signup' ? normalizeReferralCode(ref) : null, t: now }, config.clientSecret);
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { ok: true, url: `${AUTHORIZATION_ENDPOINT}?${params.toString()}`, cookie: stateCookie(sealed) };
}

/**
 * Checks the callback against the sealed cookie. Returns { ok, flow } (flow: mode, role, next,
 * userId, nonce, verifier) or { ok: false, code } with code state_invalid | state_expired.
 */
function checkCallbackState({ cookieValue, state, iss }, { env = process.env, now = Date.now() } = {}) {
  const config = googleConfig(env);
  if (!config.ok) return { ok: false, code: 'google_unavailable' };
  const flow = unseal(cookieValue, config.clientSecret);
  if (!flow || typeof flow.s !== 'string' || typeof state !== 'string' || !state) return { ok: false, code: 'state_invalid' };
  const a = Buffer.from(flow.s);
  const b = Buffer.from(state);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, code: 'state_invalid', mode: MODES.includes(flow.m) ? flow.m : null };
  if (typeof flow.t !== 'number' || now - flow.t > STATE_TTL_MS || flow.t - now > CLOCK_SKEW_S * 1000) return { ok: false, code: 'state_expired', mode: flow.m };
  // RFC 9207: Google sends `iss` with the response; when present it must be Google.
  if (iss !== undefined && iss !== null && iss !== '' && iss !== 'https://accounts.google.com') return { ok: false, code: 'state_invalid', mode: flow.m };
  if (!MODES.includes(flow.m)) return { ok: false, code: 'state_invalid' };
  return { ok: true, flow: { mode: flow.m, role: flow.r || null, next: flow.x || null, userId: flow.u || null, ref: flow.m === 'signup' ? normalizeReferralCode(flow.f) : null, nonce: flow.n, verifier: flow.v } };
}

// ---------------------------------------------------------------------------------------------
// Token exchange and ID token verification
// ---------------------------------------------------------------------------------------------

async function fetchWithTimeout(fetchImpl, url, init) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'error' });
  } finally {
    clearTimeout(timer);
  }
}

/** Exchanges the code (with the PKCE verifier) for tokens; resolves to { ok, idToken } or { ok: false, code }. */
async function exchangeCode({ code, verifier }, { env = process.env, fetchImpl = null } = {}) {
  const config = googleConfig(env);
  if (!config.ok) return { ok: false, code: 'google_unavailable' };
  if (typeof code !== 'string' || !code || code.length > 2048) return { ok: false, code: 'exchange_failed' };
  try {
    const res = await fetchWithTimeout(fetchImpl || globalThis.fetch, TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: 'authorization_code', code_verifier: verifier }).toString(),
    });
    if (!res.ok) return { ok: false, code: 'exchange_failed' };
    const body = await res.json();
    return body && typeof body.id_token === 'string' ? { ok: true, idToken: body.id_token } : { ok: false, code: 'exchange_failed' };
  } catch {
    return { ok: false, code: 'exchange_failed' };
  }
}

/** Google's signing keys, cached for the Cache-Control max-age (refetched once for an unknown kid). */
function createKeyStore({ fetchImpl = null, now = () => Date.now() } = {}) {
  let keys = new Map();
  let expiresAt = 0;
  let lastFetch = 0;
  async function refresh() {
    lastFetch = now();
    const res = await fetchWithTimeout(fetchImpl || globalThis.fetch, JWKS_URI, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('jwks_unavailable');
    const body = await res.json();
    const next = new Map();
    for (const jwk of Array.isArray(body && body.keys) ? body.keys : []) {
      if (jwk && jwk.kty === 'RSA' && typeof jwk.kid === 'string' && (!jwk.alg || jwk.alg === 'RS256')) {
        try {
          next.set(jwk.kid, crypto.createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' }));
        } catch {
          /* skip malformed key */
        }
      }
    }
    keys = next;
    const cc = res.headers && typeof res.headers.get === 'function' ? res.headers.get('cache-control') || '' : '';
    const maxAge = Number((/max-age=(\d+)/.exec(cc) || [])[1]);
    expiresAt = now() + (Number.isFinite(maxAge) ? Math.min(maxAge, 86400) : 3600) * 1000;
  }
  return {
    async get(kid) {
      if (!keys.size || now() >= expiresAt) await refresh();
      if (!keys.has(kid) && now() - lastFetch > 60_000) await refresh();
      return keys.get(kid) || null;
    },
  };
}

const defaultKeyStore = createKeyStore();

/**
 * Verifies a Google ID token. Returns { ok, claims: { sub, email, emailVerified, name, givenName } }
 * or { ok: false, code } (token_invalid | token_expired | wrong_audience | wrong_issuer |
 * nonce_mismatch | no_subject | email_unverified).
 */
async function verifyIdToken(idToken, { nonce, env = process.env, keyStore = defaultKeyStore, now = Date.now() } = {}) {
  const config = googleConfig(env);
  if (!config.ok) return { ok: false, code: 'google_unavailable' };
  if (typeof idToken !== 'string' || idToken.length > 8192) return { ok: false, code: 'token_invalid' };
  const parts = idToken.split('.');
  if (parts.length !== 3) return { ok: false, code: 'token_invalid' };
  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, code: 'token_invalid' };
  }
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !claims || typeof claims !== 'object') return { ok: false, code: 'token_invalid' };
  let key;
  try {
    key = await keyStore.get(header.kid);
  } catch {
    return { ok: false, code: 'keys_unavailable' };
  }
  if (!key) return { ok: false, code: 'token_invalid' };
  const signed = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
  if (!signed) return { ok: false, code: 'token_invalid' };
  if (!ISSUERS.includes(claims.iss)) return { ok: false, code: 'wrong_issuer' };
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(config.clientId)) return { ok: false, code: 'wrong_audience' };
  if (aud.length > 1 && claims.azp !== config.clientId) return { ok: false, code: 'wrong_audience' };
  if (claims.azp !== undefined && claims.azp !== config.clientId) return { ok: false, code: 'wrong_audience' };
  const nowS = Math.floor(now / 1000);
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S <= nowS) return { ok: false, code: 'token_expired' };
  if (typeof claims.iat !== 'number' || claims.iat - CLOCK_SKEW_S > nowS) return { ok: false, code: 'token_invalid' };
  if (typeof nonce !== 'string' || !nonce || claims.nonce !== nonce) return { ok: false, code: 'nonce_mismatch' };
  if (typeof claims.sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(claims.sub)) return { ok: false, code: 'no_subject' };
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  const email = normalizeEmail(typeof claims.email === 'string' ? claims.email : '');
  if (!email || !isValidEmail(email) || !emailVerified) return { ok: false, code: 'email_unverified' };
  return {
    ok: true,
    claims: {
      sub: claims.sub,
      email,
      emailVerified,
      name: typeof claims.name === 'string' ? claims.name : null,
      givenName: typeof claims.given_name === 'string' ? claims.given_name : null,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------------------------

const identityId = (sub) => `google:${sub}`;
const isDuplicate = (e) => Boolean(e && (e.code === 11000 || e.codeName === 'DuplicateKey'));

/** A display name from the Google profile, under the same rules as signup; null if none usable. */
function profileName(claims) {
  for (const candidate of [claims.name, claims.givenName, claims.email.split('@')[0]]) {
    const text = typeof candidate === 'string' ? candidate.trim().replace(/\s+/g, ' ') : '';
    if (text && [...text].length <= NAME_MAX_CHARS && !/[\u0000-\u001f\u007f<>]/.test(text)) return text;
  }
  return null;
}

/** Refusal for an account lib/account-access.js does not admit (same wording as password login). */
function statusRefusal(user) {
  const status = user.status || 'approved';
  if (status === 'pending') return 'pending';
  if (status === 'rejected') return 'rejected';
  return 'inactive';
}

async function loadLinkedUser(db, claims) {
  const identity = await db.collection('authIdentities').findOne({ _id: identityId(claims.sub) });
  if (!identity) return { identity: null, user: null };
  const { ObjectId } = require('mongodb');
  const user = /^[a-f0-9]{24}$/i.test(String(identity.userId || '')) ? await db.collection('users').findOne({ _id: new ObjectId(String(identity.userId)) }) : null;
  if (!user) {
    // Orphan: the account was deleted outside the app. Nothing to sign in to; drop the mapping
    // (only if it still points at the same missing account) and treat the identity as new.
    await db.collection('authIdentities').deleteOne({ _id: identity._id, userId: identity.userId });
    return { identity: null, user: null };
  }
  // The account no longer names this identity (unlinked outside the app): never sign in with it.
  if (!user.authProviders || !user.authProviders.google || user.authProviders.google.subject !== claims.sub) return { identity, user, revoked: true };
  return { identity, user };
}

/**
 * Applies the account rules after a verified Google login. Never changes an existing user's role,
 * status, password or approval. Returns one of:
 *   { action: 'signed_in', user }             caller starts a session
 *   { action: 'created', user, pending }      new account; session only if !pending
 *   { action: 'linked', user }                link mode: Google added to the signed-in account
 *   { action: 'refused', code }               no session; code says why
 */
async function resolveGoogleAccount(db, { flow, claims, sessionUserId = null, now = new Date(), referrerId = null }) {
  const users = db.collection('users');
  const identities = db.collection('authIdentities');
  const linked = await loadLinkedUser(db, claims);

  if (flow.mode === 'link') {
    if (!sessionUserId || String(sessionUserId) !== String(flow.userId)) return { action: 'refused', code: 'link_session_changed' };
    const sameOwner = linked.user && String(linked.user._id) === String(sessionUserId);
    if (linked.user && !sameOwner) return { action: 'refused', code: 'in_use' };
    if (sameOwner && !linked.revoked) return { action: 'linked', user: linked.user, already: true };
    const { ObjectId } = require('mongodb');
    const owner = await users.findOne({ _id: new ObjectId(String(sessionUserId)) });
    if (!owner) return { action: 'refused', code: 'link_session_changed' };
    if (!decideAccountAccess({ userId: String(owner._id), record: owner }).ok) return { action: 'refused', code: statusRefusal(owner) };
    // Repair: a recorded Google identity whose mapping is gone, or a mapping of this identity that
    // the account no longer names, is stale and is replaced. A live, different identity is not.
    const recorded = owner.authProviders && owner.authProviders.google ? owner.authProviders.google.subject : null;
    if (recorded && recorded !== claims.sub) {
      const live = await identities.findOne({ _id: identityId(recorded) });
      if (live && live.userId === String(owner._id)) return { action: 'refused', code: 'already_linked' };
    }
    if (sameOwner && linked.revoked) await identities.deleteOne({ _id: identityId(claims.sub), userId: String(owner._id) });
    try {
      await identities.insertOne({ _id: identityId(claims.sub), provider: 'google', subject: claims.sub, userId: String(owner._id), email: claims.email, linkedAt: now });
    } catch (error) {
      if (isDuplicate(error)) return { action: 'refused', code: 'in_use' };
      throw error;
    }
    const guard = recorded ? { 'authProviders.google.subject': recorded } : { 'authProviders.google': { $exists: false } };
    const won = await users.updateOne({ _id: owner._id, ...guard }, { $set: { 'authProviders.google': { subject: claims.sub, email: claims.email, linkedAt: now }, updatedAt: now } });
    if (!won.modifiedCount) {
      await identities.deleteOne({ _id: identityId(claims.sub), userId: String(owner._id) });
      return { action: 'refused', code: 'already_linked' };
    }
    return { action: 'linked', user: { ...owner, authProviders: { ...(owner.authProviders || {}), google: { subject: claims.sub } } } };
  }

  // An identity the account no longer names was unlinked outside the app: never sign in with it.
  if (linked.revoked) return { action: 'refused', code: 'identity_revoked' };

  // Login or signup with a known Google identity: that account, whatever the page.
  if (linked.user) {
    const decision = decideAccountAccess({ userId: String(linked.user._id), record: linked.user });
    if (!decision.ok) return { action: 'refused', code: statusRefusal(linked.user) };
    return { action: 'signed_in', user: linked.user };
  }

  // Unknown identity. An existing account with the same email is never linked automatically:
  // its owner signs in with their password and connects Google from their profile.
  const sameEmail = await users.findOne({ email: claims.email }, { projection: { _id: 1 } });
  if (sameEmail) return { action: 'refused', code: 'link_required' };
  if (flow.mode !== 'signup') return { action: 'refused', code: 'no_account' };

  // A new account only with the role chosen before Google (sealed in the state). Never a default.
  const chosen = decideSignupRole(flow.role);
  if (!chosen.ok) return { action: 'refused', code: 'role_required' };
  const role = chosen.role;
  const name = profileName(claims);
  if (!name) return { action: 'refused', code: 'profile_incomplete' };
  const status = role === 'student' ? 'approved' : 'pending';
  const { ObjectId } = require('mongodb');
  const doc = {
    _id: new ObjectId(),
    email: claims.email,
    name,
    role,
    status,
    ...(role === 'student' ? { onboardingRequired: true } : {}),
    // Google asserted the address (email_verified is required above), so no second verification.
    emailVerified: true,
    emailVerifiedAt: now,
    emailVerifiedVia: 'google',
    authProviders: { google: { subject: claims.sub, email: claims.email, linkedAt: now } },
    // Invited by a friend (lib/referrals.js; the callback resolved the invite code).
    ...(referrerId ? require('./referrals').referralFields(referrerId, now) : {}),
    createdAt: now,
    updatedAt: now,
  };
  let insertedId;
  try {
    await users.insertOne(doc);
    insertedId = doc._id;
  } catch (error) {
    if (isDuplicate(error)) return { action: 'refused', code: 'link_required' };
    throw error;
  }
  try {
    await identities.insertOne({ _id: identityId(claims.sub), provider: 'google', subject: claims.sub, userId: String(insertedId), email: claims.email, linkedAt: now });
  } catch (error) {
    // A concurrent first login with the same Google account created its user first: undo ours.
    await users.deleteOne({ _id: insertedId });
    if (isDuplicate(error)) return { action: 'refused', code: 'retry' };
    throw error;
  }
  return { action: 'created', user: doc, pending: status === 'pending' };
}

/** Disconnects Google from an account that can still sign in with a password. */
async function unlinkGoogle(db, userId, { now = new Date() } = {}) {
  const { ObjectId } = require('mongodb');
  if (!/^[a-f0-9]{24}$/i.test(String(userId))) return { ok: false, status: 404, code: 'not_found' };
  const user = await db.collection('users').findOne({ _id: new ObjectId(String(userId)) }, { projection: { password: 1, authProviders: 1 } });
  if (!user || !user.authProviders || !user.authProviders.google) return { ok: false, status: 404, code: 'not_linked', error: 'Google is not connected to this account.' };
  if (!(typeof user.password === 'string' && user.password)) {
    return { ok: false, status: 409, code: 'password_required', error: 'Set a password first (use "Forgot password" on the sign-in page), so you can still sign in after disconnecting Google.' };
  }
  const subject = user.authProviders.google.subject;
  await db.collection('users').updateOne({ _id: user._id }, { $unset: { 'authProviders.google': '' }, $set: { updatedAt: now } });
  await db.collection('authIdentities').deleteOne({ _id: identityId(subject), userId: String(user._id) });
  // Sessions created by that Google identity end now; password sessions continue.
  await require('./account-revocation').revokeIdentitySessions(db, String(user._id), identityId(subject), 'identity_unlinked', { now });
  return { ok: true };
}

/** What the profile page shows: never the Google subject. */
async function googleLinkStatus(db, userId) {
  const { ObjectId } = require('mongodb');
  if (!/^[a-f0-9]{24}$/i.test(String(userId))) return { linked: false, email: null, hasPassword: false };
  const user = await db.collection('users').findOne({ _id: new ObjectId(String(userId)) }, { projection: { password: 1, authProviders: 1 } });
  const google = user && user.authProviders && user.authProviders.google;
  return { linked: Boolean(google), email: google ? google.email || null : null, hasPassword: Boolean(user && typeof user.password === 'string' && user.password) };
}

module.exports = {
  AUTHORIZATION_ENDPOINT,
  CALLBACK_PATH,
  IDENTITIES,
  ISSUERS,
  JWKS_URI,
  STATE_COOKIE,
  STATE_TTL_MS,
  TOKEN_ENDPOINT,
  checkCallbackState,
  clearedStateCookie,
  createKeyStore,
  exchangeCode,
  googleConfig,
  googleLinkStatus,
  identityId,
  profileName,
  readStateCookie,
  resolveGoogleAccount,
  seal,
  startFlow,
  unlinkGoogle,
  unseal,
  verifyIdToken,
};
