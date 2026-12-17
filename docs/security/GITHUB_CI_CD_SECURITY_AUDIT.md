# GitHub CI/CD and webhook security audit

**Date:** 17 December 2026
**Scope:** repository `Damian-Sonwa/forexorbit_academy` (public), branch `master` at `a975c77`.
**Method:** I read the repository, the public GitHub Actions run history, `render.yaml` and the live webhook routes, and I ran every suite and scanner locally. I changed nothing on GitHub, Render, Atlas or any provider dashboard.

What was built in response is in [GITHUB_CI_CD_IMPLEMENTATION_REPORT.md](GITHUB_CI_CD_IMPLEMENTATION_REPORT.md).

---

## 1. What the repository actually is

| Item | Finding |
|---|---|
| Stack | Next.js 15 (pages router) + a custom Node server (`server.js`: Next, API routes, Socket.IO) + MongoDB driver 6. The API is **Next.js API routes, not Express**: there is no Express app or `trust proxy` setting. |
| Package manager | npm, `package-lock.json` (lockfile v3), with `overrides` pinning several transitive packages |
| Tests | 115 `node:test` files in `tests/` (`npm test`), 17 real-MongoDB suites in `tests/integration/` (`npm run test:mongo:*`), a backup/restore drill (`scripts/restore-drill.js`). No Jest, Vitest or Playwright; `jsdom` is a dev dependency. |
| Lint / types | `next lint` (ESLint 8 + `eslint-config-next`), `tsc --noEmit` |
| Hosting | One Render web service (`render.yaml`: `autoDeploy: true`, `buildCommand: npm install && npm run build`, no `numInstances`, so **one instance**). A Vercel project only redirects. |
| Webhooks | `POST /api/paystack/webhook`, `POST /api/webhooks/resend` |
| Other external callbacks | `GET /api/auth/google/callback` (OAuth), `POST /api/csp-report` (browser reports) |

## 2. Existing pipeline (`.github/workflows/ci.yml`)

There was one workflow with two jobs. *Checks* ran tsc, lint, `npm test`, `npm audit --omit=dev --audit-level=high` and `next build`. *Mongo* ran 13 integration suites and the restore drill. Workflow permissions were `contents: read`, there was a concurrency group, and both jobs had timeouts.

### Findings

| # | Severity | Finding |
|---|---|---|
| P1 | **High** | **CI has been red on every push since 24 Nov 2026.** The last green run was `c1d0244`; all 8 pushes on 17 Dec failed. The *Checks* job failed at `npm test`, so the **dependency audit and the production build never ran**. The *Mongo* job failed at the integration suites, so the **restore drill never ran**. |
| P2 | High | Cause 1: `tests/phase-11-student-analytics.test.js` uses a fixed date (21 Nov 2026) for its data but the route reads the real clock (range = last 7 days), so it started failing on 28 Nov. |
| P3 | High | Cause 2: `tests/integration/r2-uploads-mongo.test.js` still expected the pre-hardening behaviour: a bare PNG signature accepted, refusals as 400, the random storage name as the download name. Uploads are now decoded in full and refused with 415. The test also exposed a real defect: course files downloaded under the random storage name instead of the uploader's file name (fixed; §8). |
| P4 | High | Because the audit step never ran, nobody saw that production dependencies had **1 critical and 6 high advisories** (§5). |
| P5 | High | Render deploys every push to `master` (`autoDeploy: true`) whatever CI says. Three weeks of red CI shipped to production unnoticed. |
| P6 | Medium | Tests not run anywhere: `tests/acceptance-guard.test.js` (not in `npm test`), and the `test:mongo:revocation` and `test:mongo:session-read` suites (not in CI). |
| P7 | Medium | No secret scanning, no CodeQL/SAST, no dependency review for pull requests, no Dependabot configuration. |
| P8 | Medium | Actions pinned to moving tags (`actions/checkout@v4`, `actions/setup-node@v4`), not commit SHAs. `checkout` persisted the job token in `.git/config`. |
| P9 | Low | Node version `'22'` in CI against `22.19.0` on Render. |
| P10 | Low | `npm ci` fails in a git worktree: `scripts/install-git-hooks.js` (the `prepare` script) assumed `.git` is a directory. |
| P11 | Low | Render builds with `npm install`, not `npm ci`, so production can resolve different versions than the lockfile CI tests. |
| P12 | Info | No `pull_request_target`, no secrets used, and no untrusted event data inside scripts. These were already correct. |

## 3. Secret exposure

Gitleaks 8.30.1 (checksum verified) was run over **all 461 commits** and the working tree, with the default rules plus project rules (MongoDB URI with password, Paystack, Resend, Svix, Google OAuth, Render, and values assigned to this app's secret settings). Every finding was reviewed. Values are not reproduced here.

### S1 — Critical: a real MongoDB Atlas credential is in the public history

| | |
|---|---|
| What | A `mongodb+srv://` connection string with the password of database user **`Damian25`** on cluster host **`cluster0.tcjhicx.mongodb.net`** |
| Where (history only; not in the current tree) | `.env.local` (committed in `bb01f54` and `03b0c13`, untracked in `aaf6bf9`), `README.md`, `MONGODB_SETUP.md`, `TROUBLESHOOTING.md`, `QUICK_FIX.md`, `pages/api/migrate-lessons.ts`, `scripts/migrate-lesson-content.js` |
| When | First committed 8 Dec 2025 (`cb0bd72`); last present 29 Mar 2026 (`aaf6bf9`) |
| Exposure | The repository is public, so this has been readable by anyone for about a year and is in every fork and clone. Deleting files does not remove it. |
| Status | **Not verified** whether this user still exists or whether this cluster is production. I did not connect with it. |

**Remediation (owner, needs approval):**

1. In Atlas, Database Access: if `Damian25` exists, **change its password now or delete the user**. Then update `MONGO_URI` on Render; that environment change is the owner's.
2. Atlas Activity Feed and Database Access history: look for connections or changes you do not recognise since December 2025.
3. Atlas Network Access: if `0.0.0.0/0` is allowed, the leaked password alone was enough to connect. Consider restricting it (Render has no fixed outbound IPs on the free plan; see the Cloudflare report, V10).
4. After rotation, add the nine fingerprints to `.gitleaksignore` with a "rotated on <date>" comment, so the weekly history scan goes green.
5. Rewriting history (`git filter-repo`) is optional and **not done**. Rotation is what makes the leaked value useless. A rewrite only hides it from future clones, and it breaks every existing clone and fork.

### S2 — Low: TinyMCE Cloud API key in history

`components/RichTextEditor.tsx` (`34fd606`, removed in `b289f49`). TinyMCE Cloud keys are public browser identifiers tied to approved domains, not secrets. If the Tiny account still exists, remove the key or restrict its approved domains.

### S3 — Harmless (reviewed, listed by fingerprint in `.gitleaksignore`)

| Kind | Where |
|---|---|
| Documentation placeholders (`YOUR_TOKEN`, `a1b2c3...`, `your-super-secret...`) | `BROKER_API_SETUP.md`, `ENV_SETUP_GUIDE.md`, `TROUBLESHOOTING_NETWORK_ERROR.md` and older docs |
| Synthetic test values (`sk_test_phase13_...`, `GOCSPX-test-...`, `not-a-real-...`, a fake `sk_live_` in a masking test, a truncated JWT) | tests and `scripts/acceptance/` |
| Published RFC 8291 Web Push test vector | `tests/phase-14-communication.test.js` |

`.env.example` contains no values. It still named the blocked `forexorbit-academy.onrender.com` as the Paystack webhook URL; corrected to `.top`.

## 4. Webhook endpoints

| Endpoint | Class | Authentication | Replay / idempotency | Rate limit (before) |
|---|---|---|---|---|
| `POST /api/paystack/webhook` | Payment provider | HMAC-SHA512 of the **raw body** (`bodyParser: false`), constant-time compare, no bypass; 256 KB cap; 503 without a key | Paystack sends no timestamp. Replay is neutralised by (a) re-verifying every `charge.success` with Paystack's API before granting and (b) idempotency keyed on the reference and event id. Duplicate, concurrent and late deliveries are tested (`tests/paystack-webhook-handler.test.js` 3–3d, 6b, 7e–7g). Uncertain outcomes answer 500 so Paystack retries. | **None** |
| `POST /api/webhooks/resend` | Email provider (delivery events + inbound mail) | Svix signature over the raw body with `RESEND_WEBHOOK_SECRET`, constant-time; 256 KB cap | Svix timestamp ±5 min; each event id applied once (duplicates answer 200 without changes) | **None** |
| `GET /api/auth/google/callback` | OAuth callback | Sealed, single-use state cookie + nonce | Single-use state | 30 per IP (shared store optional) |
| `POST /api/csp-report` | Browser reports | None needed (stores nothing sensitive) | n/a | Per-IP limit, 8 KB cap |

**W1 (Medium): the two provider webhooks had no rate limit.** A flood of unsigned or replayed requests was answered only after reading up to 256 KB and computing an HMAC each time. A replayed valid Paystack payload also triggered a Paystack API lookup each time. Fixed (§6).

**W2 (High, owner check, from the Cloudflare audit):** the docs record both webhooks on `forexorbit-academy.onrender.com`, which Render now **blocks** (404 on every path). If Paystack still points there, payment confirmations are not arriving and only the browser-side confirmation and the reconciliation sweep grant access. Check Paystack → Settings → API Keys & Webhooks and Resend → Webhooks; both should use `https://forexorbit-academy.top/...`.

## 5. Dependencies (`npm audit`, before)

| Package | Installed | Vulnerable range | Severity | Production? | Remediation |
|---|---|---|---|---|---|
| mongodb | 6.21.0 | `>=3.3.3 <7.8.0` (SRV redirect, GHSA-qmhq-mh7j-xr7c) | Critical | Yes | Major upgrade to 7.8+, **needs approval** |
| mongodb | 6.21.0 | `>=6.11.0 <6.22.0` (timeout can expose other replies, GHSA-77w5-j825-v4qm) | High | Yes | 6.22.0 (in range) |
| dompurify | 3.4.17 | `<3.5.0` (SAFE_FOR_TEMPLATES bypass) | High | Yes | 3.5.1 |
| engine.io | 6.6.11 | `<6.6.13` (two DoS advisories) | High | Yes (Socket.IO) | 6.6.13 (it was pinned in `overrides`) |
| ws | 8.22.0 | `<8.23.0` (pong memory exhaustion) | High | Yes (Socket.IO) | 8.23.0 (it was pinned in `overrides`) |
| socket.io-adapter | 2.5.5 | `2.5.2 - 2.5.8` | High | Yes | 2.5.9 |
| next | 15.5.28 | `<=15.5.28` (three moderate advisories) | Moderate | Yes | 15.5.29 (patch) |
| quill (via react-quill 2.0.0) | 1.3.7 | `<=1.3.7` (XSS) | Moderate | Yes (editor) | No fixed release. Lesson HTML is sanitised server-side (DOMPurify). Replacement needs planning. |
| cross-spawn, minimatch, semver, @typescript-eslint/*, eslint 8 tree | various | various | 1 critical, rest moderate | **Dev only** | cross-spawn fixed in range; the eslint 8 tree needs ESLint 9/10 (major) |

## 6. Rate limiting and client IP

| Topic | Finding |
|---|---|
| Implementation | Fixed-window limiters (`lib/rate-limit.js`) per route, plus an optional shared MongoDB counter (`lib/shared-rate-limit.js`, `SHARED_RATE_LIMIT=mongodb`) for auth and others. |
| Client IP | `lib/client-ip.js` reads `X-Forwarded-For` **from the right** by `TRUSTED_PROXY_HOPS` (default 1, Render's proxy) and falls back to the socket. It never reads `CF-Connecting-IP`, `True-Client-IP` or `X-Real-IP`, and groups IPv6 by /64. A client-written leftmost entry cannot change the key. This is correct; `trust proxy = true` does not exist here (not Express). |
| Instances | One Render instance: in-memory counts are complete. With more instances each process counts separately; the shared MongoDB counter (already built, Atlas TTL index R1) is the migration path. **No Redis or Render Key Value is needed.** |
| Behind Cloudflare | If the owner enables Cloudflare proxying, all clients share Cloudflare's edge addresses. See `docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md` (separate, uncommitted branch `security/cloudflare-ddos`) for the verified edge-header fix. |

## 7. Access control (measured)

`tests/api-access-matrix.test.js` executes every one of the **227 API route files**:

- **Without a session:** 194 refuse GET and POST. The 33 that answer are public by design, each listed with its reason (login/signup/reset, the two webhooks, catalogue, previews, media, health, retired 410s).
- **With a session of each role:**
  - students never succeed on admin or instructor routes;
  - instructors never succeed on admin routes;
  - staff never succeed on student-only dashboard, analytics and practice-trading routes;
  - admins get 403 on all **14 Super Admin-only routes** (payments, refunds, purchases, reconciliation, approvals, audit);
  - none of these refusals writes to the database.

`GET /api/ai/check-config` and `/api/ai/health` are public and reveal only a boolean (Info).

## 8. Defects found and fixed while auditing

1. Course files downloaded under the random storage name (`51403a...pdf`) instead of the uploader's cleaned file name (`lib/course-assets.ts`, `pages/api/courses/[id]/asset-file.ts`).
2. `npm ci` failed in git worktrees (`scripts/install-git-hooks.js`).
3. A bug in the new code was caught by its own tests before shipping: applying the IPv6 /64 grouping twice produced `null`, which would have exempted IPv6 senders from the per-address webhook limit.

## 9. Branch protection and repository settings

The public GitHub API (17 Dec 2026) reports `master` as **not protected**, with required status checks `enforcement_level: off`. That is why red CI never blocked a merge or a push. Whether secret scanning, push protection, Dependabot alerts and code scanning are switched on is not visible without owner access. The recommended settings are in the implementation report, section 9.
