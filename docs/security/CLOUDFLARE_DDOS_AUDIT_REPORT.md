# Cloudflare DDoS protection: audit report

**Date:** 17 December 2026
**Code:** `origin/master` at `a975c77`, worktree `forexorbit_academy-cloudflare`, branch `security/cloudflare-ddos`
**Status:** not committed, pushed or deployed. No DNS, Cloudflare, Render, Atlas, payment or OAuth setting was changed.
**Guide:** [CLOUDFLARE_DDOS_IMPLEMENTATION.md](CLOUDFLARE_DDOS_IMPLEMENTATION.md)

## 1. How this was checked

- **The repository**, read in full where security is concerned.
- **Read-only public checks:**
  - DNS lookups through 1.1.1.1 and 8.8.8.8, plus Google DNS-over-HTTPS
  - `curl -I` and unsigned `POST`s to the two webhook URLs. These are harmless: the app refuses them before any work.
- **Not available:** the Render, Hostinger, Cloudflare, Paystack, Resend and Atlas dashboards. Statements about them are marked *unverified*.

## 2. Infrastructure found

| Item | Finding | Evidence |
|---|---|---|
| Frontend hosting | **The same Render web service** as the API. Next.js pages are served by `server.js`; there is no separate frontend host. A Vercel project exists only to redirect. | `server.js`, `render.yaml`, `vercel.json` |
| Backend and API host | Render, Oregon (`render.yaml`); custom domain `forexorbit-academy.top`; one origin for pages, API and Socket.IO | live `x-render-origin-server: Render`, `rndr-id` |
| Production URLs | `https://forexorbit-academy.top` (canonical); `www` 301-redirects there. **`forexorbit-academy.onrender.com` is blocked on Render** (`x-render-routing: blocked-render-subdomain`, 404 on every path) | live headers |
| Render's edge | Render already sits behind **Render's own Cloudflare zone** (`Server: cloudflare`, `CF-RAY`) | live headers |
| DNS | Hostinger (`aster` / `helios.dns-parking.com`); records in the guide, section 2; no DNSSEC; no AAAA; no CAA | DNS lookups |
| Google OAuth | redirect URI `https://forexorbit-academy.top/api/auth/google/callback`, built from `APP_ORIGIN`; sealed single-use state cookie, nonce and issuer checks | `lib/google-oauth.js`, `pages/api/auth/google/*` |
| Payments | Paystack webhook `POST /api/paystack/webhook`, HMAC-SHA512 on the raw body. The browser callback returns to `APP_ORIGIN`. | `pages/api/paystack/webhook.ts` |
| Email | Resend sending (`send.mail`, DKIM `resend._domainkey.mail`); inbound MX `mail` → Resend; webhook `POST /api/webhooks/resend` with a Svix signature | DNS, `pages/api/webhooks/resend.ts` |
| WebSockets | Socket.IO at `/api/socket` (polling plus WebSocket); exact-origin check; session cookie required | `server.js` |
| Uploads and storage | streamed upload routes with their own size caps; course images in MongoDB (`/api/course-images`), Cloudinary or R2 | `pages/api/upload/*`, `lib/course-image-*` |
| Headers, CORS, limits | set by the app (section 4) | `next.config.js`, `middleware.ts`, `lib/*rate-limit*` |
| Sessions | opaque session id in an HttpOnly, Secure `__Host-fo_session` cookie; CSRF header plus Origin check on writes | `lib/session-core.js`, `lib/request-guard.js` |
| MongoDB Atlas network access | **unverified.** Not recorded in the repository. Render's outbound addresses aren't fixed unless you use Render's published outbound ranges. | (none) |

### Public entry points

| Entry point | Who calls it | Protection |
|---|---|---|
| All pages (`/`, courses, previews, dashboards) | browsers, crawlers | Render's Cloudflare edge; no-store on private pages; session checks |
| `/api/*` (about 200 routes) | the browser app | session cookie; CSRF and Origin on writes; per-route and per-account limits; 1 MB body cap by default (16 MB for lesson content) |
| `/api/auth/*` (login, signup, reset, verify-email, Google) | browsers | IP, email and global limits (`lib/auth-rate-limit.js`); optional shared MongoDB counter |
| `/api/socket` | the browser app | exact origin; session; **new:** 120 handshakes per minute per address |
| `/api/paystack/webhook` | Paystack | HMAC-SHA512; idempotent processing |
| `/api/webhooks/resend` | Resend | Svix signature, 5-minute window, 256 KB cap, idempotent |
| `/api/csp-report`, `/api/edge-check`, `/api/health`, SEO routes | anyone | cheap, bounded, no data |

## 3. Assessment of Cloudflare compatibility

| Concern | Finding |
|---|---|
| **Can the hostnames be proxied?** | **Yes, `@` and `www` only.** Render documents Cloudflare in front of a custom domain: CNAMEs to the `onrender.com` host, DNS-only until Render's certificate is valid, then Proxied. That makes a chain of two Cloudflare zones (orange-to-orange): your settings first, then Render's. |
| TLS | **Full (strict)** is the target. Render's guide says Full, and one community report describes a 526 error at renewal under strict. Flexible must never be used. |
| HTTPS enforcement | already done by the app (HSTS) and Render (redirect); Cloudflare "Always Use HTTPS" on, Cloudflare HSTS off (no duplicate) |
| WebSockets | Cloudflare proxies WebSockets on Free. The O2O table lists the WebSocket *setting* as not applicable. **Verify in production;** Socket.IO falls back to HTTPS long-polling anyway. |
| API requests and CORS | same origin (`APP_ORIGIN`), so nothing changes; the CORS echo stays exact |
| Cookies | `__Host-` cookies stay bound to `forexorbit-academy.top` and pass through Cloudflare unchanged |
| OAuth redirects | unchanged URI; the user's browser goes through Cloudflare like any page |
| Payment callbacks | the browser return goes through Cloudflare like any page. **The webhook will also go through Cloudflare** (it is on `.top`), so it must not be challenged (guide, rule 7a). |
| Webhook delivery | the same applies to Resend. Both endpoints verify signatures. |
| **Client IP behind two zones** | **The main risk.** Through your zone, the address Render records is Cloudflare's edge, which is shared by many visitors. The existing advice (`TRUSTED_PROXY_HOPS=2`) would be spoofable. **Fixed:** a secret-verified edge header (section 5). |
| Caching | pages and API responses are already `private, no-store`, so Standard caching only stores static files |
| Records that must not be proxied | MX, `send.mail` CNAME, every TXT (SPF, DKIM, DMARC, Google verification) |

## 4. Existing security posture (before this work)

This was already strong; most items were verified in earlier audits and confirmed by reading the code.

- **Authentication limits:**
  - Login: 30 per address, 10 per email and address, 50 per email, per 10 minutes.
  - Sign-up: 10 per address, 5 per email.
  - Password reset: 10 per address, 5 per email, a 1-minute cooldown per email, and a 300 service-wide cap.
  - No account lockout, so attackers can't lock users out.
  - An optional shared MongoDB counter, so multiple instances share one count.
- **Email verification resend:** rate limited.
- **Client IP:** taken from the platform proxy's entry, counted from the right, so it can't be spoofed today. IPv6 is grouped by /64.
- **CSRF and CORS:** Origin plus a custom header on every write; exact-origin CORS; no platform wildcards.
- **Sessions:** opaque server-side sessions in a `__Host-` cookie that is HttpOnly, Secure and SameSite. Live account status is checked on every request, and sockets are disconnected when a session ends.
- **Headers, from the app only:**
  - HSTS: 1 year, including subdomains
  - an enforced CSP covering `frame-ancestors`, `object-src` and `base-uri`, plus a full CSP in report-only mode
  - `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy`
- **Bodies:** 1 MB by default, larger only where needed; uploads streamed with type and size checks.
- **Webhooks:** signatures, timestamps and idempotency.
- **Errors:** responses never leak stack traces or internal details.

## 5. Vulnerabilities and gaps found

| # | Finding | Severity | Status |
|---|---|---|---|
| V1 | **The client IP would collapse behind Cloudflare.** All visitors would share Cloudflare's edge addresses, so per-address login, sign-up, reset and other limits would act like site-wide limits and **block legitimate users**. The documented workaround (`TRUSTED_PROXY_HOPS=2`) is spoofable by anyone who connects to the origin directly. | High (only once Cloudflare is proxied) | **Fixed:** `EDGE_PROXY_SECRET` plus a Transform Rule; the app trusts the visitor IP only with the secret (`lib/client-ip.js`). |
| V2 | **The origin can be reached around Cloudflare** by connecting to Render's edge (any of its addresses) with `Host: forexorbit-academy.top`. Cloudflare rules would then not apply. (The `onrender.com` host is already blocked.) | Medium | **Fixed, opt-in:** `EDGE_PROXY_REQUIRED=1` origin lock (`lib/edge-lock.js`). Only `/api/health` is exempt (Render calls it directly). **Revised:** the webhooks are no longer exempt. An exemption let anyone hit them around Cloudflare, and they don't need one, since the providers call `.top` and so pass through the zone, where the Transform Rule adds the edge headers. |
| V3 | **The webhook URLs could have pointed at the blocked host.** Older project docs record `https://forexorbit-academy.onrender.com/...`, and that host answers 404 to everything. | High if true | **Paystack: confirmed by the owner** as `https://forexorbit-academy.top/api/paystack/webhook`. **Resend: still to be verified** in Resend → Webhooks: the URL must be `https://forexorbit-academy.top/api/webhooks/resend`, the signing secret must match `RESEND_WEBHOOK_SECRET` on Render, and recent deliveries must show 200. This is required before the origin lock (guide section 10). |
| V3a | **No app-level rate limit on the two webhooks.** Every unsigned or replayed request was read (up to 256 KB) and HMAC-checked; a replayed valid Paystack event also triggered a Paystack API lookup each time. | Medium | **Fixed:** `lib/webhook-rate-limit.js`. Paystack: 120 per minute per sender, 600 in total, 10 bad signatures per 10 minutes. Resend: 1,200 / 3,000 / 10. Checked before the body is read; signatures, the replay window, idempotency and provider retries (429 + `Retry-After`) are preserved. Counted per real sender behind Cloudflare. |
| V4 | **The Vercel redirect points at the blocked host**, so anyone reaching the Vercel deployment lands on a 404. | Low | **Fixed:** `vercel.json` now redirects to `https://forexorbit-academy.top`. |
| V5 | No per-address limit on **Socket.IO handshakes**. Each one costs a session lookup in the database. | Low | **Fixed:** 120 per minute per address (`server.js`). |
| V6 | **Header timeout** left at Node's default (60 s); slow-header connections tie up the server longer than needed. Render's proxy mitigates this partly. | Low | **Fixed:** `headersTimeout` 30 s. `requestTimeout` stays at Node's default of 300 s, now explicit: it is the time a client has to finish **sending** the whole request (headers and body), after which Node answers 408. It does not limit response time or open WebSockets; behind Cloudflare, responses are limited by Cloudflare's ~100 s origin timeout (error 524). Both can be overridden with environment variables. |
| V7 | **Cloudflare's Email Address Obfuscation and Rocket Loader** would rewrite the HTML: the CSP and hydration would break, and the support page's `mailto:` links would be mangled. | Medium (if enabled by default) | **Documented:** both Off (guide, section 7). |
| V8 | **Bot Fight Mode** (Free) can't be skipped per path and can challenge webhooks and PWA requests. | Medium (if enabled) | **Documented:** Off at first (guide, section 7). |
| V9 | `render.yaml` sets **`APP_ORIGIN` = `https://forexorbit-academy.onrender.com`** and **`APP_BASE_URL` = `https://forexorbit-academy.onrender.com`** (the blocked host). | **Medium** | **Not changed** (hosting configuration). **`APP_ORIGIN` in production is `.top`:** observed 17 Dec 2026, because the live API echoes only `https://forexorbit-academy.top` as the allowed origin. **`APP_BASE_URL` in production is not observable:** if it matches the file, reset and verification email links are broken. **Owner check** in Render → Environment, then align `render.yaml` before any Blueprint sync. |
| V11 | **Rotating `EDGE_PROXY_SECRET` could cause an outage.** The old procedure changed Render and Cloudflare one after the other; with the origin lock on, every request in between (webhooks included) would get 403. | Medium (with the lock on) | **Fixed:** `EDGE_PROXY_SECRET_PREVIOUS` is accepted alongside the current secret during a rotation; `/api/edge-check` reports `secret: current/previous` and `rotating`. Four-step procedure in guide section 6. |
| V13 | **Socket.IO bypassed the origin lock.** Engine.IO takes over the HTTP server's `request` listeners and handles WebSocket upgrades on the `upgrade` event, so the lock inside the page handler never saw `/api/socket` (found in the 17 Dec production verification; reproduced locally). | Medium (with the lock on) | **Fixed:** `enforceEdgeLockOnServer` (`lib/edge-lock.js`) wraps every `request` and `upgrade` listener after Socket.IO attaches; the handshake also checks the lock and logs `socketEdge` (no values). Proven on the real `server.js` with a throwaway database: signed-in sockets connect through the edge and are refused without it. |
| V14 | **Rollback could cause an outage.** With the lock on, setting the records to DNS only sends every request around the zone without the edge header, so everything but `/api/health` would get 403. | Medium (procedure) | **Fixed in the guide:** delete `EDGE_PROXY_REQUIRED` first (section 12). |
| V15 | **"Straight to Render" is not a bypass while proxied.** Render's edge is Cloudflare, so requests for the hostname sent to Render's IPs still run through your zone first (orange-to-orange); the Transform Rule even overwrote a forged header. | Info | Guide section 13 command I rewritten. The lock remains a safeguard for paths that skip the zone (DNS-only records, a paused zone, Render-internal traffic). |
| V12 | **The direct-origin check used the pre-migration apex IP.** After the move, `forexorbit-academy.top` resolves to Cloudflare, so a plain request proves nothing, and `216.24.57.1` is no longer referenced by DNS. | Low (procedure) | **Fixed:** guide section 13 command I resolves the CNAME target's current Render addresses at test time and connects to them directly, with webhooks expected to get 403 there and 401/400 through the zone. |
| V10 | Atlas network access unknown | Info | **Owner check:** prefer Render's published outbound ranges over `0.0.0.0/0` if that is what's set. |

No change was needed for:

- login brute-force protection
- password-reset and verification abuse
- registration abuse
- body sizes, uploads, CORS, cookies and OAuth
- webhook signatures
- query bounds: list endpoints are paginated and capped, as covered in earlier audits

## 6. Changes made in the repository

| File | Change |
|---|---|
| `lib/client-ip.js`, `lib/client-ip.d.ts` | `clientAddressInfo` / `isEdgeRequest` / `edgeSecret`. Uses the verified `x-fo-client-ip` only when `x-fo-edge-auth` matches `EDGE_PROXY_SECRET` (at least 32 characters, constant-time compare). Otherwise behaves as before. `CF-Connecting-IP`, `True-Client-IP`, `X-Real-IP` and client-written `X-Forwarded-For` entries are never trusted. |
| `lib/edge-lock.js`, `lib/edge-lock.d.ts` (new) | optional origin lock; the only exempt path is `/api/health`, matched exactly (no prefix or `..` tricks) |
| `lib/client-ip.js` (rotation) | `EDGE_PROXY_SECRET_PREVIOUS`, `edgeSecretMatch`, `previousEdgeSecret`; both secrets are always compared in constant time |
| `lib/webhook-rate-limit.js`, `.d.ts` (new); `pages/api/paystack/webhook.ts`, `pages/api/webhooks/resend.ts` | per-webhook limits before body reading; bad-signature counting; shared MongoDB count when `SHARED_RATE_LIMIT=mongodb` |
| `server.js` | lock before Next.js and Socket.IO; `headersTimeout` 30 s; `requestTimeout` 300 s (Node's default, explicit; time to receive the whole request); Socket.IO handshake limit of 120 per minute per address, after the existing origin check |
| `pages/api/edge-check.ts` (new) | tells the caller `via: edge | forwarded | socket`, whether the secret and the lock are configured, which secret matched (`current`/`previous`) and whether a rotation is open. Never returns an address or a secret; never cached. |
| `vercel.json` | redirect to `https://forexorbit-academy.top` |
| `tests/cloudflare-edge.test.js` (new, 12 tests), `tests/webhook-security.test.js` (new, 15 tests), `tests/paystack-webhook-handler.test.js` (loads the real limiter), `package.json` (registered) | see section 7 |
| `docs/security/*` | this report and the guide |

**New optional environment variables (none required):**

| Variable | Default | Effect |
|---|---|---|
| `EDGE_PROXY_SECRET` | not set | enables the verified edge header |
| `EDGE_PROXY_SECRET_PREVIOUS` | not set | during a rotation only: the old secret, still accepted (ignored without `EDGE_PROXY_SECRET`) |
| `EDGE_PROXY_REQUIRED` | not set | `1` turns the origin lock on (needs the secret) |
| `HTTP_HEADERS_TIMEOUT_MS` | 30 000 | header timeout |
| `HTTP_REQUEST_TIMEOUT_MS` | 300 000 | time to receive the whole request (headers and body); not a response timeout |

## 7. Tests

All tests are local and synthetic: no network, no production, no load testing.

| Area in the brief | Test |
|---|---|
| Rate-limit enforcement | `cloudflare-edge`: per-address login limits with and without the edge header; `auth-rate-limit`, `shared-rate-limit` |
| Login brute-force | `cloudflare-edge`: one address on one account is still stopped after 10 attempts behind Cloudflare; `auth-rate-limit` |
| Spoofed forwarding headers | `cloudflare-edge`: `X-Forwarded-For`, `CF-Connecting-IP`, `True-Client-IP`, `X-Real-IP` and `x-fo-client-ip` without the secret, a wrong secret, a short secret, an oversized value, an invalid address |
| Unauthorised API access | `secure-sessions` (cookie, Origin, CSRF), plus the route authorisation tests across the suite |
| Oversized requests | `error-closure`, `communication-centre` (413), upload routes |
| Malformed payloads | `paystack-webhook-handler`, `communication-centre`, `error-closure` |
| Authentication abuse | `password-reset`, `account-revocation-email-verification`, `account-security` |
| Webhook verification | `paystack-webhook-handler` (HMAC), `communication-centre` (Svix, including the official SDK cross-check) |
| CORS restrictions | `secure-sessions` (exact origin, no platform wildcards) |
| Cloudflare proxy compatibility | `cloudflare-edge`: edge identity, origin lock (only `/api/health` exempt, path tricks, sockets, webhooks refused around the zone and accepted through it), secret rotation, server wiring, no-store caching, single-source security headers, `edge-check`, Vercel redirect |
| Legitimate API functionality | the full suite |
| OAuth login and callback | `google-oauth` |
| Payment callbacks | `paystack-webhook-handler`, course purchase tests |
| WebSockets | `secure-sessions` (socket origin), `cloudflare-edge` (handshake limit and transports) |

**Results:**

- **Security-relevant files (revised run, 17 Dec 2026):** 263 of 263 pass. These are `cloudflare-edge`, `webhook-security`, `auth-rate-limit`, `shared-rate-limit`, `secure-sessions`, `google-oauth`, `paystack-webhook-handler`, `communication-centre`, `password-reset`, `account-revocation-email-verification`, `error-closure`, `webhook-only-forwarder` and `security-remediation`.
- **Full suite: 1,614 of 1,615 pass.** No new failures. The one failure, `phase-11 routes: a request cannot name another student`, already existed: it is date-dependent (its fixture is dated 21 Nov 2026) and fails the same way on `origin/master` and in GitHub CI. It is fixed separately on the `ci/security-pipeline` branch.
- `tsc --noEmit` is clean. ESLint shows 0 errors; the only new warnings are `require()` lines, matching the existing style in `server.js` and the CommonJS libraries.

**Not tested here:**

- real Cloudflare behaviour, including the exact headers through two zones
- certificate issuance and renewal while proxied
- live WebSocket upgrades through your zone

Those are checked in production with the guide's verification commands (section 13), after approval.

## 8. Remaining risks

1. **O2O header behaviour is undocumented.** The design doesn't depend on it, but confirm `via: "edge"` after proxying before relying on the per-address limits.
2. **Certificate renewal while proxied.** Use Full (strict) with Full as the fallback; watch for 526 errors around renewal dates.
3. **Two zones' rules.** A WAF or rate rule in your zone that is too broad blocks visitors before Render ever sees them. Keep the rules narrow (the guide does).
4. **Single origin.** Cloudflare absorbs floods at the edge, but expensive requests that pass (for example signed-in API calls) still reach one Render instance. The app limits remain the main control. Scale the Render plan if needed.
5. **The Resend webhook URL and signing secret** (V3) until verified, and **`APP_BASE_URL`** (V9) until checked in Render.
6. **The edge secret must stay secret.** If it leaks, rotate it with the overlap procedure (guide, section 6), which keeps the old value valid until Cloudflare sends the new one.
7. **The origin lock depends on the webhooks coming through the zone.** If a provider is ever pointed at another address, its deliveries get 403 once the lock is on; providers retry, but turn the lock off quickly (guide section 12).

## 9. Rollout recommendations

Follow the guide's sequence (section 11):

1. Deploy the code.
2. Verify the Resend webhook (URL, signing secret, deliveries) and `APP_BASE_URL` on Render; Paystack is already confirmed on `.top`.
3. Build the zone with everything DNS-only.
4. Set `EDGE_PROXY_SECRET` and the Transform Rule before any proxying.
5. Switch the nameservers.
6. Proxy `www`, then the apex.
7. Watch for 24 to 48 hours.
8. Only then turn on the origin lock, after both webhooks have delivered successfully through the zone, and test them again straight after.

Every step has a fast rollback; the fastest is setting the records back to DNS-only, which takes about a minute.
