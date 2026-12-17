'use strict';

/**
 * Dedicated rate limits for the provider webhooks (docs/security/GITHUB_CI_CD_IMPLEMENTATION_REPORT.md).
 *
 * The webhooks are Next.js API routes behind the custom Node server (server.js), not Express, so
 * this uses the project's own fixed-window limiter (lib/rate-limit.js) and, when
 * SHARED_RATE_LIMIT=mongodb is set, the shared MongoDB counter every instance sees
 * (lib/shared-rate-limit.js). No Redis or other paid store is needed.
 *
 * Three limits per webhook, checked before the body is read or the signature is computed:
 *   perIp      every request from one client address (a replay flood of one captured payload)
 *   global     every request to the endpoint from anywhere (protects the processing behind it)
 *   failures   requests with a bad or missing signature from one address. Only failures count;
 *              once over the limit, that address gets 429 for the rest of the window, valid or not.
 *              A genuine provider never fails the signature unless the secret is wrong, in which
 *              case nothing could be processed anyway.
 *
 * Thresholds are far above legitimate delivery and leave room for provider retries:
 *   Paystack  one event per transaction or refund; ForexOrbit sells single courses, so even a busy
 *             day is a few events a minute. Paystack delivers from a small set of addresses and
 *             retries failed deliveries spaced out over hours. perIp 120/min, global 600/min.
 *   Resend    one event per sent email per state (sent, delivered, bounced...) plus inbound mail.
 *             An announcement to every student produces a burst of delivered events from Resend's
 *             few sending addresses within minutes. perIp 1200/min, global 3000/min.
 *   Both      failures 10 per 10 minutes per address.
 *
 * A refused request gets 429 with Retry-After and a fixed body; providers treat any non-2xx as
 * "deliver again later", so nothing is lost. Addresses come from lib/client-ip.js, which never
 * trusts client-written X-Forwarded-For entries.
 *
 * If the shared store is enabled but cannot be reached, the webhook falls back to the
 * per-process count (it fails open to the local limit, not to no limit): the signature check
 * still guards the endpoint, and refusing every delivery would only make the provider retry.
 */

const { createRateLimiter } = require('./rate-limit');
const { consumeSharedLimit, sharedLimitEnabled } = require('./shared-rate-limit');
const { clientAddress } = require('./client-ip');

/** The address a limit counts. clientAddress already groups IPv6 by /64 (one host owns a whole /64). */
function limitKey(req, env) {
  return clientAddress(req, env);
}

const MINUTE = 60_000;

const WEBHOOK_LIMITS = Object.freeze({
  paystack: Object.freeze({
    perIp: Object.freeze({ windowMs: MINUTE, max: 120 }),
    global: Object.freeze({ windowMs: MINUTE, max: 600 }),
    failures: Object.freeze({ windowMs: 10 * MINUTE, max: 10 }),
  }),
  resend: Object.freeze({
    perIp: Object.freeze({ windowMs: MINUTE, max: 1200 }),
    global: Object.freeze({ windowMs: MINUTE, max: 3000 }),
    failures: Object.freeze({ windowMs: 10 * MINUTE, max: 10 }),
  }),
});

const local = new Map();
function limiter(name, kind) {
  const key = `${name}:${kind}`;
  if (!local.has(key)) {
    const { windowMs, max } = WEBHOOK_LIMITS[name][kind];
    local.set(key, createRateLimiter({ windowMs, max, maxKeys: 20_000 }));
  }
  return local.get(key);
}

/** Peek at the failure count without adding to it: is this address currently over the limit? */
const failureState = new Map();
function failuresBlocked(name, address, now) {
  if (!address) return 0;
  const entry = failureState.get(`${name}:${address}`);
  if (!entry || now >= entry.resetAt) return 0;
  return entry.count >= WEBHOOK_LIMITS[name].failures.max ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;
}

async function sharedCheck(name, kind, key, { env, getDb, now }) {
  if (!sharedLimitEnabled(env) || typeof getDb !== 'function') return { allowed: true };
  try {
    const { windowMs, max } = WEBHOOK_LIMITS[name][kind];
    return await consumeSharedLimit(await getDb(), { scope: `webhook-${name}-${kind}`, key, windowMs, max, now });
  } catch {
    console.warn(JSON.stringify({ event: 'webhookRateLimit', webhook: name, result: 'shared_store_unavailable' }));
    return { allowed: true, fallback: true };
  }
}

/**
 * Checks one incoming webhook request. Resolves to { allowed: true } or
 * { allowed: false, retryAfterSec, reason } where reason is failures | perIp | global.
 */
async function webhookGate(name, req, { env = process.env, getDb = null, now = Date.now() } = {}) {
  if (!WEBHOOK_LIMITS[name]) throw new Error(`unknown webhook ${name}`);
  const address = limitKey(req, env);
  const blocked = failuresBlocked(name, address, now);
  if (blocked) return { allowed: false, retryAfterSec: blocked, reason: 'failures' };
  const checks = [['global', 'all']];
  if (address) checks.unshift(['perIp', address]);
  for (const [kind, key] of checks) {
    const d = limiter(name, kind).check(key, now);
    if (!d.allowed) return { allowed: false, retryAfterSec: d.retryAfterSec, reason: kind };
    const shared = await sharedCheck(name, kind, key, { env, getDb, now });
    if (!shared.allowed) return { allowed: false, retryAfterSec: shared.retryAfterSec || 60, reason: kind };
  }
  return { allowed: true };
}

/** Records a request with a missing or invalid signature from this address. */
function recordWebhookFailure(name, req, { env = process.env, now = Date.now() } = {}) {
  const address = limitKey(req, env);
  if (!address || !WEBHOOK_LIMITS[name]) return;
  const key = `${name}:${address}`;
  const entry = failureState.get(key);
  if (!entry || now >= entry.resetAt) failureState.set(key, { count: 1, resetAt: now + WEBHOOK_LIMITS[name].failures.windowMs });
  else entry.count += 1;
  if (failureState.size > 20_000) {
    for (const [k, v] of failureState) if (now >= v.resetAt) failureState.delete(k);
  }
}

/** The refusal: 429, Retry-After, a fixed body that says nothing about limits or internals. */
function sendWebhookLimited(res, decision) {
  res.setHeader('Retry-After', String(decision.retryAfterSec || 60));
  res.setHeader('Cache-Control', 'no-store');
  return res.status(429).json({ error: 'Too many requests' });
}

/** Tests only: forget every count. */
function resetWebhookLimits() {
  local.clear();
  failureState.clear();
}

module.exports = { WEBHOOK_LIMITS, recordWebhookFailure, resetWebhookLimits, sendWebhookLimited, webhookGate };
