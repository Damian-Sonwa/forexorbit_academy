# Cloudflare DDoS protection: implementation guide

**For:** forexorbit-academy.top (Render web service; DNS at Hostinger)
**Prepared:** 17 December 2026, from the repository at `a975c77` plus read-only DNS and HTTP checks made that day
**Status:** nothing here has been done. Every dashboard, DNS and environment step needs the owner's approval.
**Companion:** [CLOUDFLARE_DDOS_AUDIT_REPORT.md](CLOUDFLARE_DDOS_AUDIT_REPORT.md)
**Revised:** 17 December 2026. Webhooks are no longer exempt from the origin lock and have their own app rate limits; secret rotation now has an overlap window; the direct-origin check works after the DNS move; confirmed webhook URLs and the real `render.yaml` values are recorded.

> Plan limits and menu names are as Cloudflare documents them at the time of writing. Confirm them in the dashboard; Cloudflare renames menus from time to time.

---

## 0. The topology, and why it needs care

```
Today            Visitor ──► Render's edge (Render's own Cloudflare zone) ──► Render service (Next.js + Socket.IO)
After this guide Visitor ──► YOUR Cloudflare zone ──► Render's edge (Render's Cloudflare zone) ──► Render service
```

- **There is one origin.** Pages, API and WebSockets are all served by one Render web service (`server.js`). There is no separate frontend host. `vercel.json` only redirects to the canonical domain.
- **Render already sits behind Cloudflare.** Live responses carry `Server: cloudflare` and `CF-RAY`, so Render's own zone already absorbs network-level floods. Adding your own zone puts **two Cloudflare zones in a chain**. Cloudflare calls this **orange-to-orange (O2O)**:
  - your zone's settings apply first, then Render's
  - O2O only works with a **CNAME**, not the A record the apex uses today
  - in your zone, WebSockets, Always Online and Rocket Loader settings don't apply to O2O traffic, and caching HTML is discouraged
- **What your zone adds:** your own WAF custom rules, a rate-limiting rule, Security Level, Browser Integrity Check, an "I'm Under Attack" switch you control, and Transform Rules.
- **The visitor's IP address isn't documented for this chain.** So the app does **not** trust `CF-Connecting-IP` or `X-Forwarded-For` from your zone. A Transform Rule sends a secret header plus the visitor IP (section 6), and the app trusts that IP only when the secret matches (`lib/client-ip.js`).

## 1. Prerequisites in the repository (already done, not deployed)

| Change | Effect before you set anything | Effect after section 6 |
|---|---|---|
| `lib/client-ip.js`: verified edge header (`x-fo-edge-auth`, `x-fo-client-ip`) | none: behaves exactly as today | rate limits count the real visitor, not Cloudflare's edge |
| `lib/edge-lock.js` + `server.js`: optional origin lock (`EDGE_PROXY_REQUIRED=1`) | off | refuses requests that skipped your zone; only Render's health check (`/api/health`) is exempt. The Paystack and Resend webhooks come through the zone like every other request. |
| `lib/client-ip.js`: `EDGE_PROXY_SECRET_PREVIOUS` | none | accepts the old secret during a rotation, so rotating never refuses traffic (section 6) |
| `lib/webhook-rate-limit.js`: limits on `/api/paystack/webhook` and `/api/webhooks/resend` | active immediately, far above normal delivery | the same, counted per real sender (section 8) |
| `server.js`: 30 s to send request headers, 300 s to send a whole request (section 5a); Socket.IO handshakes limited to 120 per minute per address | active immediately; ordinary users never reach the limit | the same, counted per real visitor |
| `GET /api/edge-check` | answers `{"via":"forwarded","edgeConfigured":false,"lock":false,"secret":null,"rotating":false}` | answers `{"via":"edge",…,"secret":"current"}` through your zone |
| `vercel.json` now redirects to `https://forexorbit-academy.top` | fixes today's redirect to the blocked `onrender.com` host | (same) |

**Deploy these first** (step 1 of section 11). They change nothing visible until the environment variables are set.

## 2. Current DNS (observed 17 December 2026)

These were found by targeted lookups through public resolvers. Lookups cannot list a whole zone, so **before migrating, export or screenshot the full zone in Hostinger (hPanel → Domains → DNS / Nameservers → DNS records)** and compare it with this list. Any record not shown here must be copied too.

| # | Name | Type | Value | TTL | Purpose |
|---|---|---|---|---|---|
| 1 | `forexorbit-academy.top` | NS | `aster.dns-parking.com`, `helios.dns-parking.com` | — | Hostinger nameservers |
| 2 | `forexorbit-academy.top` | A | `216.24.57.1` | 300 | site (Render's apex IP) |
| 3 | `www` | CNAME | `forexorbit-academy.onrender.com` | — | site (Render redirects www to the apex with a 301) |
| 4 | `forexorbit-academy.top` | TXT | `v=spf1 -all` | — | SPF: the apex itself never sends mail |
| 5 | `forexorbit-academy.top` | TXT | `google-site-verification=aWhTBSUGiT-E_925cpfXF6oQ782Va8Kixx2ueyW4CwI` | — | Google Search Console |
| 6 | `_dmarc` | TXT | `v=DMARC1; p=reject` | — | DMARC for the apex |
| 7 | `mail` | MX | `10 receive-euw1.forge.rmta.net` | — | Resend inbound (support@ and feedback@) |
| 8 | `send.mail` | CNAME | `send.forge.rmta.net` | — | Resend sending (return path) |
| 9 | `send.mail` | MX | `10 feedback.forge.rmta.net` | — | Resend bounces (seen through the CNAME at 8; see the note) |
| 10 | `send.mail` | TXT | `v=spf1 include:_spf.forge.rmta.net ~all` | — | SPF for sending (seen through the CNAME at 8; see the note) |
| 11 | `resend._domainkey.mail` | TXT | `p=MIGfMA0GCSq…IDAQAB` (copy the full value from Hostinger) | — | DKIM for Resend |
| 12 | `_dmarc.mail` | TXT | `v=DMARC1; p=none;` | — | DMARC for `mail.` |

**Also observed:**

- **No AAAA records.** That matters, because Render doesn't support IPv6.
- **No apex MX record.**
- **No CAA records.**
- **No DNSSEC:** there is no DS record at `.top`, so the nameserver change carries no DNSSEC risk.
- **Common names checked and not found:** `ftp`, `autodiscover`, `autoconfig`, `webmail`, a wildcard, `api`, `app`, `admin`, `staging`, `dev`, `cdn` and `status`.

**Note on rows 8 to 10.** `send.mail` is a CNAME, and a CNAME cannot sit alongside other records with the same name, so rows 9 and 10 are almost certainly the target's records seen through the CNAME rather than records you hold. Copy **exactly what Hostinger lists** for `send.mail` (normally just the CNAME).

## 3. Target DNS in Cloudflare (before and after)

| Name | Type | Before (Hostinger) | After (Cloudflare) | Proxy | Why |
|---|---|---|---|---|---|
| `@` | A → CNAME | A `216.24.57.1` | **CNAME `forexorbit-academy.onrender.com`** (Cloudflare flattens a CNAME at the apex) | **DNS only first**, then **Proxied** | Render's Cloudflare guide uses a CNAME; O2O needs a CNAME. Remove the A record when you add it. |
| `www` | CNAME | `forexorbit-academy.onrender.com` | same | **DNS only first**, then **Proxied** | site |
| `@` | TXT | SPF `v=spf1 -all` | same | DNS only (TXT is never proxied) | email authenticity |
| `@` | TXT | `google-site-verification=…` | same | DNS only | Search Console |
| `_dmarc` | TXT | `v=DMARC1; p=reject` | same | DNS only | DMARC |
| `mail` | MX | `10 receive-euw1.forge.rmta.net` | same | DNS only (MX is never proxied) | inbound email |
| `send.mail` | CNAME | `send.forge.rmta.net` | same | **DNS only, never proxied** | Resend sending. Proxying it would break bounce handling and SPF. |
| `resend._domainkey.mail` | TXT | DKIM key | same, **full value** | DNS only | DKIM |
| `_dmarc.mail` | TXT | `v=DMARC1; p=none;` | same | DNS only | DMARC |
| anything else from the Hostinger export | as found | copy as is | **DNS only** unless it is a website you serve | preserve |

Only `@` and `www` are ever proxied. Everything to do with email or verification stays **DNS only** (grey cloud).

## 4. Cloudflare account and zone

1. Create a Cloudflare account (or use an existing one) and turn on two-factor authentication: **My Profile → Authentication**.
2. **Add a domain**, enter `forexorbit-academy.top`, choose **Free**.
3. Choose **manual entry** or **import**, then make the list match section 3 exactly. Check every imported record against the Hostinger export, especially the DKIM value and `send.mail`.
4. Set `@` and `www` to **DNS only** for now. Do not proxy anything yet.
5. Cloudflare shows two assigned nameservers (`xxx.ns.cloudflare.com`). **Don't change them at Hostinger yet** (section 11, step 5).

## 5. SSL/TLS

| Setting | Value | Notes |
|---|---|---|
| SSL/TLS → Overview → encryption mode | **Full (strict)** (target). Fallback: **Full**. **Never Flexible.** | Render's Cloudflare guide says *Full*. Full (strict) also checks the certificate, which is better as long as Render's certificate stays valid behind the proxy. One Render community report describes a 526 error at certificate renewal under Full (strict). If a 526 ever appears, switch to Full (still encrypted end to end) and tell Render support. Flexible would send traffic to Render unencrypted and cause redirect loops. |
| Edge Certificates → Always Use HTTPS | **On** | The app also sends HSTS. |
| Edge Certificates → HTTP Strict Transport Security (HSTS) | **Off** in Cloudflare | The app already sends `max-age=31536000; includeSubDomains` (`next.config.js`). One source avoids duplicate or conflicting headers. |
| Minimum TLS Version | **TLS 1.2** | |
| TLS 1.3 | **On** | |
| Automatic HTTPS Rewrites | On | Harmless: every asset is already HTTPS. |
| Opportunistic Encryption | default | |

## 5a. Server timeouts (what they do and don't do)

| Setting (`server.js`) | Value | Meaning |
|---|---|---|
| `server.headersTimeout` | 30 s (`HTTP_HEADERS_TIMEOUT_MS`) | Time a client has to finish sending its **request headers**. Node 22's default is 60 s. Stops slow-header ("slowloris") connections from holding sockets. |
| `server.requestTimeout` | 300 s (`HTTP_REQUEST_TIMEOUT_MS`) | Time a client has to finish sending the **whole request, headers and body**. This is Node's own default, set explicitly; it covers a 16 MB upload on a slow line. When it runs out Node answers **408** and closes the connection. |

Neither setting limits how long the **app takes to respond**, and neither applies to a **WebSocket after the upgrade**: Socket.IO connections stay open for as long as they are used. Behind your zone the response-side limit is Cloudflare's: it waits about **100 seconds** for the origin's response and then shows **error 524**. Any request that legitimately takes longer than that to answer (for example a very long AI lesson generation) will fail through Cloudflare even though Node would keep waiting.

## 6. Visitor IP and the secret header (do this before proxying)

1. **Generate a secret** (64 hex characters), keep it in a password manager, and never commit it:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. **Render** → the web service → **Environment**: add `EDGE_PROXY_SECRET` = that value and save. Render redeploys. Nothing changes yet: requests without the header behave as today.
3. **Cloudflare** → Rules → **Transform Rules → Modify Request Header → Create rule**:
   - **Name:** `ForexOrbit edge identity`
   - **When incoming requests match:** custom filter expression
     `(http.host eq "forexorbit-academy.top") or (http.host eq "www.forexorbit-academy.top")`
   - **Then:**
     - **Set static**, header `x-fo-edge-auth`, value = the secret
     - **Set dynamic**, header `x-fo-client-ip`, value = `ip.src`
   - Deploy.
4. **Don't** enable the "Remove visitor IP headers" Managed Transform; the app doesn't use those headers.
5. **Don't narrow the expression by path.** It matches the host only, so the Paystack and Resend webhooks (both called on `https://forexorbit-academy.top/...`) receive the headers like every other request. That is what lets them pass the origin lock (section 10) and be rate-limited per real sender.

**Why this is safe:**

- The app uses `x-fo-client-ip` only when `x-fo-edge-auth` matches, compared in constant time.
- A visitor can send both headers, but without the secret they are ignored.
- `X-Forwarded-For`, `CF-Connecting-IP`, `True-Client-IP` and `X-Real-IP` written by a client are never trusted.
- **If the secret ever leaks, or once a year,** rotate it with the overlap procedure below.

### Rotating the secret without an outage

Changing `EDGE_PROXY_SECRET` on Render and the Transform Rule in Cloudflare can't happen at the same instant. With the origin lock on, any moment where they disagree would refuse **every** request with 403, webhooks included. Without the lock, visitors would briefly share Cloudflare's addresses for rate limiting. So the app accepts two secrets during a rotation:

| Step | Where | Action | Check |
|---|---|---|---|
| 1 | your machine | Generate the new secret (the command in step 1 above) | stored in the password manager |
| 2 | **Render** → Environment | Add `EDGE_PROXY_SECRET_PREVIOUS` = the **current** value, and set `EDGE_PROXY_SECRET` = the **new** value. Save both in **one** edit, so there is one redeploy. | `/api/edge-check` shows `"secret":"previous","rotating":true` (Cloudflare is still sending the old one, which is still accepted) |
| 3 | **Cloudflare** → Transform Rules → `ForexOrbit edge identity` | Change the `x-fo-edge-auth` value to the **new** secret and deploy | `/api/edge-check` shows `"secret":"current"`. Repeat a few times over a couple of minutes while the change propagates. |
| 4 | **Render** → Environment | Delete `EDGE_PROXY_SECRET_PREVIOUS` | `/api/edge-check` shows `"secret":"current","rotating":false` |

Never do step 4 before step 3 shows `"current"`, and never change only one side. If something goes wrong between steps 2 and 4, put the old value back in the Transform Rule: it is still accepted. `EDGE_PROXY_SECRET_PREVIOUS` is ignored unless `EDGE_PROXY_SECRET` is also set, and the old value is accepted only until step 4.

## 7. DDoS and bot protection (Free plan)

| Area | Setting | Value |
|---|---|---|
| DDoS | HTTP DDoS attack protection (managed ruleset) | **On by default**; leave the default sensitivity. Network-layer DDoS protection is automatic. |
| Security → Settings | **Security Level** | **Medium** (normal). **I'm Under Attack** only during an attack (section 12). |
| Security → Settings | **Browser Integrity Check** | **On** (webhooks are exempted in step 7a) |
| Security → Bots | **Bot Fight Mode** | **Off** at first. On the Free plan it can't be skipped for specific paths, and it can challenge Paystack and Resend webhooks and the PWA's background requests. Reconsider only once logs show bot traffic, and test the webhooks afterwards. |
| Security → Settings | Challenge Passage | 30 minutes (default) |
| Scrape Shield | **Email Address Obfuscation** | **Off**. It rewrites `mailto:` links in the HTML and injects a script. The site's CSP and React hydration would break, and the support pages are made of `mailto:` links. |
| Scrape Shield | Hotlink Protection | Off (Open Graph images must load on other sites) |
| Speed | **Rocket Loader** | **Off** (it rewrites scripts; it conflicts with the CSP and Next.js) |
| Network | **WebSockets** | **On** (Socket.IO falls back to long-polling over normal HTTPS if WebSockets are unavailable) |
| Network | HTTP/2, HTTP/3 | On |

### 7a. Webhooks must not be challenged

Paystack and Resend call `https://forexorbit-academy.top/…` from their servers, so a challenge page would make them fail. Create the rule:

- **Rules → Configuration Rules → Create**
- **Name:** `Webhooks: no challenges`
- **When:** `(http.request.uri.path in {"/api/paystack/webhook" "/api/webhooks/resend"})`
- **Then:**
  - Browser Integrity Check: **Off**
  - Security Level: **Essentially Off**

Both endpoints check their own signatures (HMAC-SHA512 for Paystack, Svix for Resend), so this weakens nothing. The rule only skips challenges: the Transform Rule (section 6) still adds the edge headers to these requests, and the app still rate-limits them (section 8).

### 7b. WAF custom rules (Free: 5 rules)

| Rule | Expression | Action |
|---|---|---|
| `Block non-standard methods` | `not http.request.method in {"GET" "HEAD" "POST" "PUT" "PATCH" "DELETE" "OPTIONS"}` | Block |
| `Scanner paths` | `http.request.uri.path contains "/wp-" or http.request.uri.path contains ".php" or http.request.uri.path contains "/.env" or http.request.uri.path contains "/.git"` | Block (the app has no such paths) |

Keep the remaining three slots free for incidents (for example a temporary country or ASN challenge). **Don't** block countries routinely: the academy serves international students.

## 8. Rate limiting (Free: 1 rule)

**Security → WAF → Rate limiting rules → Create:**

- **Name:** `Auth burst`
- **Expression:** `(starts_with(http.request.uri.path, "/api/auth/") and http.request.method eq "POST")`
- **Counting characteristic:** IP (Free plan)
- **Threshold:** **20 requests per 10 seconds**
- **Action:** Block for **10 seconds**

This only catches bursts. The app's own limits are the real control:

| Area | App limit | Defined in |
|---|---|---|
| Login | 30 per address, 10 per email and address, 50 per email, per 10 minutes | `lib/auth-rate-limit.js` |
| Sign-up | 10 per address, 5 per email | `lib/auth-rate-limit.js` |
| Password reset | 10 per address, 5 per email, 1 per minute per email, 300 service-wide | `lib/auth-rate-limit.js` |
| Content and authoring APIs | per-account limits | `lib/content-rate-limit.js` |
| Socket.IO handshakes | 120 per minute per address | `server.js` |
| Paystack webhook | 120 per minute per sender, 600 per minute in total, and 10 bad signatures per 10 minutes per sender before that sender is refused | `lib/webhook-rate-limit.js` |
| Resend webhook | 1,200 per minute per sender, 3,000 per minute in total, and 10 bad signatures per 10 minutes | `lib/webhook-rate-limit.js` |

The webhook limits run **before** the body is read or the signature is computed. Signature checks, the Svix replay window and idempotent processing are unchanged. They are far above normal delivery: Paystack sends one event per payment or refund, and Resend sends bursts of delivery events after an announcement. A refused delivery gets **429** with `Retry-After`, and both providers retry later, so nothing is lost. Behind your zone each provider address is counted separately through the verified edge header, so senders don't share one budget.

Leave rate limiting of webhooks, Socket.IO (`/api/socket`) and pages to the app. **Don't** add a Cloudflare rate-limit rule for the webhook paths: on the Free plan it counts by Cloudflare's view of the IP and would block a provider's legitimate retry burst without the app's per-sender accounting.

## 9. Caching

The app already marks pages and API responses as `private, no-cache, no-store, must-revalidate` (`next.config.js`, `middleware.ts`), so Cloudflare's **Standard** caching won't store them. Only static files are cached: hashed `/_next/static/*` files (immutable) and images.

| Setting | Value |
|---|---|
| Caching → Configuration → Caching Level | **Standard** |
| Browser Cache TTL | **Respect Existing Headers** |
| **Cache Rule** (explicit safety) | Name `No cache: API and app`. When `starts_with(http.request.uri.path, "/api/")`: **Bypass cache** |
| Never | a "Cache Everything" rule, a Page Rule that caches HTML, or caching of `/api/*`, `/dashboard`, `/admin`, `/payments`, account, lesson or certificate pages |
| Development Mode | use it to bypass the cache while testing a deploy |
| Tiered Cache, Always Online | not applied to O2O traffic; leave the defaults |

## 10. Origin lock (after Cloudflare is proven)

Once traffic has run through your zone for at least 24 to 48 hours without problems (section 11, step 9), **and** both webhooks have been seen arriving through it (below):

1. **Before turning it on:** both webhooks must be delivering to `https://forexorbit-academy.top/...` (section 11, step 2), and both must have succeeded at least once **while proxied**. Check Paystack → Settings → API Keys & Webhooks (a test event, or a real payment's delivery log) and Resend → Webhooks → the endpoint's recent deliveries, and expect **200**. Once the lock is on, a provider that calls any other address, or anything else that skips your zone, gets 403.
2. **Render** → Environment: `EDGE_PROXY_REQUIRED` = `1`. Render redeploys.
3. From then on, any request without your zone's secret gets **403** before the app does any work. That covers pages, API routes, the webhooks **and Socket.IO** (long-polling and WebSocket upgrades: `enforceEdgeLockOnServer` in `server.js` wraps every listener Socket.IO installs). The only exception is `/api/health`, because Render's health check calls the service directly, not through Cloudflare. **The webhooks are not exempt:** they carry the edge headers because they come through the zone.
   - Before enabling, check the Render logs for `{"event":"socketEdge",...}` lines: every one should show `"via":"edge","secret":"current"`. A line with `"secret":null` from a real user means that Socket.IO traffic would be refused once the lock is on.
4. Straight after turning it on, send a Paystack test event and a Resend test event (or watch the next real deliveries). Both must show 200. If either shows 403, delete `EDGE_PROXY_REQUIRED` at once (step 6) and check that provider's URL and the Transform Rule.
5. This closes the remaining bypass: connecting to Render's edge with `Host: forexorbit-academy.top`. The `onrender.com` subdomain itself is already blocked on Render (`x-render-routing: blocked-render-subdomain`).
6. **To turn it off,** delete `EDGE_PROXY_REQUIRED` and Render redeploys.

## 11. Production sequence

| Step | Action | Who | Verify |
|---|---|---|---|
| 1 | Merge and deploy the repository changes (section 1) | owner approval, then push | `curl https://forexorbit-academy.top/api/edge-check` returns `{"via":"forwarded","edgeConfigured":false,"lock":false}` |
| 2 | **Webhook URLs.** Paystack is confirmed by the owner as `https://forexorbit-academy.top/api/paystack/webhook`. **Resend still has to be verified:** Resend → Webhooks → the endpoint URL must be `https://forexorbit-academy.top/api/webhooks/resend`, its signing secret must be the one set on Render as `RESEND_WEBHOOK_SECRET`, and its recent deliveries must show 200. Also check that Render's `APP_BASE_URL` is `https://forexorbit-academy.top` (section 11a). | owner | Paystack test event 200; Resend recent deliveries 200; a password-reset email links to `.top` |
| 3 | Export the Hostinger DNS zone | owner | the list matches section 2 plus anything extra |
| 4 | Cloudflare zone, records (all **DNS only**), SSL/TLS (section 5), Transform Rule (6), protection (7), rate limit (8), cache (9). Set `EDGE_PROXY_SECRET` on Render (6.2). | owner | everything saved; nothing proxied |
| 5 | **Hostinger:** hPanel → Domains → forexorbit-academy.top → **DNS / Nameservers** → **Change nameservers** → enter the two Cloudflare nameservers. **Don't delete the Hostinger zone.** | owner | Cloudflare shows the zone **Active** (minutes to 24 hours) |
| 6 | Check DNS while still DNS-only: the site loads, email arrives at support@ and feedback@, replies send | owner | section 13 commands A to C |
| 7 | **Render** → Custom Domains: both `forexorbit-academy.top` and `www` show the certificate **issued/valid**. Re-verify if Render asks (the apex is now a CNAME). | owner | dashboard green |
| 8 | Proxy `www` first, then `@` (orange cloud) | owner | section 13 commands D to H; `edge-check` shows `via: "edge"` |
| 9 | Watch for 24 to 48 hours: sign-in, Google sign-in, a Paystack test payment, Socket.IO features, the Communication Centre | owner | no rise in 403/429/5xx in Render logs; Cloudflare → Security → Events shows only expected blocks |
| 10 | Turn on the origin lock (section 10) | owner | section 13 command I |

## 11a. `render.yaml` versus production

`render.yaml` in the repository sets:

| Key | Value in `render.yaml` | Production |
|---|---|---|
| `APP_ORIGIN` | `https://forexorbit-academy.onrender.com` | **`https://forexorbit-academy.top`**. Observed 17 Dec 2026: the live API echoes only `https://forexorbit-academy.top` in `Access-Control-Allow-Origin`, and the app echoes nothing but `APP_ORIGIN`. So the dashboard value overrides the file. |
| `APP_BASE_URL` | `https://forexorbit-academy.onrender.com` | **Not observable from outside.** It builds the links in password-reset and verification emails. If the dashboard still holds the file's value, those links point at the blocked host and fail. **Owner check:** Render → Environment shows `https://forexorbit-academy.top`. |

Neither file value was changed here (hosting configuration needs the owner's approval). Align both with `.top` before any Blueprint sync, or a sync would set the blocked host and break sign-in requests (every state-changing request is checked against `APP_ORIGIN`).

## 12. Rollback

| Problem | Fastest fix | Time to take effect |
|---|---|---|
| Anything wrong after proxying | **If the origin lock is on, first delete `EDGE_PROXY_REQUIRED` on Render** (DNS-only traffic skips your zone, carries no edge header and would get 403 everywhere). Then Cloudflare → DNS → set `@` and `www` back to **DNS only** | one redeploy, then about a minute |
| Visitors throttled together, or IP-based limits misbehaving | check `/api/edge-check`: if it isn't `edge`, fix the Transform Rule or the secret; meanwhile set the records back to DNS only | minutes |
| Origin lock blocks something legitimate (including a webhook delivering 403) | Render → delete `EDGE_PROXY_REQUIRED` | one redeploy |
| A secret rotation went wrong | put the previous value back in the Transform Rule; it is accepted while `EDGE_PROXY_SECRET_PREVIOUS` is set (section 6) | about a minute |
| 526 or other TLS errors | SSL/TLS mode **Full**, not strict (never Flexible), then contact Render | about a minute |
| Webhooks failing | check the Configuration Rule (7a) and the Security Events log; as a stopgap, set the records back to DNS only | minutes |
| Return to Hostinger DNS completely | Hostinger → nameservers back to `aster.dns-parking.com` and `helios.dns-parking.com`. The old zone is still there if you didn't delete it. | up to 24 to 48 hours (the registry TTL) |

**During an attack:** Security → Settings → Security Level → **I'm Under Attack**. Webhooks keep working through rule 7a. Switch back to Medium afterwards.

## 13. Verification commands

```bash
# A. Nameservers moved to Cloudflare
nslookup -type=NS forexorbit-academy.top 1.1.1.1

# B. Mail records unchanged (email must keep working)
nslookup -type=MX mail.forexorbit-academy.top 1.1.1.1
nslookup -type=TXT resend._domainkey.mail.forexorbit-academy.top 1.1.1.1
nslookup -type=CNAME send.mail.forexorbit-academy.top 1.1.1.1

# C. Site reachable over HTTPS, HSTS sent once
curl -sI https://forexorbit-academy.top/ | grep -i -E "^HTTP|strict-transport|server|cf-ray"

# D. Proxied: the apex now resolves to Cloudflare anycast addresses (104.x / 172.x), not 216.24.57.1
nslookup forexorbit-academy.top 1.1.1.1

# E. The app sees your real address through the zone
curl -s https://forexorbit-academy.top/api/edge-check        # expect {"via":"edge","edgeConfigured":true,"lock":false}

# F. Pages and API are not cached by Cloudflare
curl -sI https://forexorbit-academy.top/dashboard | grep -i -E "cache-control|cf-cache-status"   # expect private, no-store; DYNAMIC or BYPASS
curl -sI https://forexorbit-academy.top/api/auth/me | grep -i cf-cache-status                     # expect DYNAMIC or BYPASS

# G. Webhooks reach the app and still refuse unsigned requests (no challenge page)
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d '{}' https://forexorbit-academy.top/api/webhooks/resend    # 400
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d '{}' https://forexorbit-academy.top/api/paystack/webhook   # 401

# H. Socket.IO handshake over Cloudflare (open the site signed in; DevTools → Network → WS shows /api/socket 101,
#    or polling requests answering 200)

# I. Origin lock (after step 10).
#    What was found on 17 Dec 2026: Render's edge addresses (216.24.57.x) are Cloudflare too. While @
#    and www are proxied, a request for forexorbit-academy.top sent to a Render address is still run
#    through YOUR zone first (orange-to-orange), so the Transform Rule adds the real secret even to a
#    request that forged it. Connecting to Render's IP is therefore NOT a bypass while proxied, and
#    those requests answer like requests through the zone (200/401/400, not 403). The lock protects
#    against the paths that skip your zone: records set to DNS only, the zone paused or removed, or
#    traffic from inside Render's network.
#    1) Confirm "straight to Render" still runs through your zone (expect "secret":"current"):
#       PowerShell: (Resolve-DnsName forexorbit-academy.onrender.com -Type A -Server 1.1.1.1).IPAddress
#       bash:       dig +short A forexorbit-academy.onrender.com @1.1.1.1
RENDER_IP=216.24.57.16   # replace with an address from the lookup above
curl -s --resolve forexorbit-academy.top:443:$RENDER_IP "https://forexorbit-academy.top/api/edge-check?probe=direct-check"
#    2) The lock itself is proven by the automated tests (tests/cloudflare-edge.test.js: pages, polling,
#       WebSocket upgrades, forged headers, webhooks) and can be seen live only on a path that skips the
#       zone. The safe live check is in the logs: after enabling, any {"event":"edgeLock","result":"refused",...}
#       line shows a refused request (kind http or upgrade, path only, no address).
#    3) Through your zone the webhooks reach the app and fail only on the signature:
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d '{}' https://forexorbit-academy.top/api/paystack/webhook   # 401
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H "Content-Type: application/json" -d '{}' https://forexorbit-academy.top/api/webhooks/resend     # 400
#    4) The blocked onrender.com host stays blocked:
curl -s -o /dev/null -w "%{http_code}\n" https://forexorbit-academy.onrender.com/api/health   # 404

# J. Secret rotation (section 6): edge-check shows which secret your zone is sending
curl -s https://forexorbit-academy.top/api/edge-check   # {"via":"edge",...,"secret":"current","rotating":false,"clientIpHeader":"valid",...}

# K. x-fo-client-ip is your real address, checked without printing it. edge-check returns
#    clientIpCheck = { salt, sha256 } where sha256 = SHA-256("<salt>:<the x-fo-client-ip it received>").
#    Hash your own address as Cloudflare sees it (https://forexorbit-academy.top/cdn-cgi/trace, line ip=)
#    with the same salt and compare. Add ?probe=<label> to find the request in the Render logs as
#    {"event":"edgeCheck","probe":"<label>",...} (no address, no hash, no secret in the log line).
```

## 14. Sources

- Render, *Configuring Cloudflare DNS*: https://render.com/docs/configure-cloudflare-dns
- Render, *Fully Managed TLS Certificates*: https://render.com/docs/tls
- Render community, Cloudflare proxy and O2O: https://community.render.com/t/can-i-proxy-via-cloudflare-to-my-render-app/288/2 , https://community.render.com/t/custom-domains-via-cloudflare/3747
- Cloudflare, *How O2O works*: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/saas-customers/how-it-works/
- Cloudflare, *O2O product compatibility*: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/saas-customers/product-compatibility/
- Cloudflare, *HTTP headers*: https://developers.cloudflare.com/fundamentals/reference/http-headers/
- Cloudflare, *Restoring original visitor IPs*: https://developers.cloudflare.com/support/troubleshooting/restoring-visitor-ips/restoring-original-visitor-ips/
- Cloudflare, *Request Header Transform Rules*: https://developers.cloudflare.com/rules/transform/request-header-modification/
