# GitHub CI/CD, security scanning and webhook protection: implementation report

**Date:** 17 December 2026
**Branch:** `ci/security-pipeline` off `origin/master` `a975c77`, worktree `forexorbit_academy-ci`. **Not committed, not pushed, not deployed.**
**Findings this answers:** [GITHUB_CI_CD_SECURITY_AUDIT.md](GITHUB_CI_CD_SECURITY_AUDIT.md)

Nothing on GitHub, Render, Atlas, Paystack, Resend or Google was changed. Everything below that needs a dashboard is listed as an owner action (§9–§10).

---

## 1. Workflows

| File | Runs on | Jobs | Blocks merges? |
|---|---|---|---|
| `.github/workflows/ci.yml` (rewritten) | PRs to `master`; pushes to `master`, `feat/**`, `fix/**`, `security/**`, `ci/**`, `review/**`; manual | `secrets`, `typecheck-lint`, `unit`, `webhooks`, `build`, `dependencies`, `mongo`, in parallel | **Yes**, once required (§9) |
| `.github/workflows/codeql.yml` (new) | PRs, pushes to `master`, Mondays, manual | CodeQL `security-extended` for JavaScript/TypeScript | Informational until "code scanning" is made required |
| `.github/workflows/dependency-review.yml` (new) | PRs to `master` | Fails on new **runtime** dependencies with high/critical advisories or GPL/AGPL licences | Yes, once required |
| `.github/workflows/secret-history.yml` (new) | Mondays, manual | Gitleaks over **every** commit | No (a weekly report; it stays red until S1 is rotated) |
| `.github/dependabot.yml` (new) | Weekly | npm (no major versions, 7-day cooldown, grouped) and GitHub Actions | n/a |

### What each CI job does

| Job | Steps | Catches |
|---|---|---|
| Secret scan | Gitleaks 8.30.1 (sha256 verified) over the commits in the PR or push, then the working tree; `--redact` | Credentials in new commits or files; values never printed |
| Install, type-check and lint | `npm ci` (fails if lockfile and `package.json` disagree), `tsc --noEmit`, `next lint` | Missing or inconsistent dependencies, type errors, lint errors |
| Backend, route and UI tests | `npm test` (now 119 files) | Behaviour regressions in API routes, payments, auth, roles, UI |
| Webhook security and rate-limit tests | `npm run test:webhooks`, `npm run test:access` | Signature, replay, idempotency, limits, route access |
| Production build | `npm run build` | Broken imports, missing modules, page type errors, build failures |
| Dependency gate | `scripts/audit-gate.js`, then a report-only full audit | High/critical advisories in production dependencies |
| Real-MongoDB integration | 15 suites against a replica-set container bound to `127.0.0.1`, then the backup/restore drill | Transactions, indexes, payments, trading, sessions against a real server |

### Hardening applied to every workflow

- **Permissions:** `permissions: {}` at the top and an explicit `permissions:` on every job. All jobs are `contents: read`; the only write anywhere is CodeQL's `security-events: write`, which GitHub downgrades to read for forks.
- **Pinning:** every action is pinned to a full commit SHA with its version noted. Each is a release at least two weeks old: checkout v4.4.0, setup-node v4.4.0, codeql-action v3.39.5, dependency-review-action v4.9.0. Dependabot keeps them current.
- **Token:** `persist-credentials: false` on every checkout, so the job token is not left in `.git/config`.
- **Triggers:** no `pull_request_target` or `workflow_run`. Fork PRs run with no secrets, and CI needs none.
- **Script injection:** event fields (`base_ref`, `event.before`) reach scripts only through `env:`, never inside `run:` text.
- **Downloads:** downloaded tools are checksum-verified.
- **Runtime:** Node `22.19.0`, the version Render runs.
- **Limits:** every job has a timeout; superseded PR runs are cancelled; pushes to `master` always finish.
- **Guarded by a test:** `tests/ci-pipeline.test.js` enforces all of the above, so a later edit that weakens them fails CI.

## 2. Tests

### Fixed (why CI was red)

| File | Change |
|---|---|
| `tests/phase-11-student-analytics.test.js` | Pins the clock to the fixture date (it failed from 28 Nov on) |
| `tests/integration/r2-uploads-mongo.test.js` | Real decodable PNGs; refusals expected as 415 `content_mismatch`; stored size is the re-encoded image |
| `lib/course-assets.ts`, `pages/api/courses/[id]/asset-file.ts` | **Product fix:** downloads use the uploader's file name, not the random storage name |
| `scripts/install-git-hooks.js` | Skips in git worktrees instead of failing `npm ci` |

### New

| File | Tests | What it proves (by executing the real code) |
|---|---|---|
| `tests/webhook-security.test.js` | 15 | See the list below |
| `tests/api-access-matrix.test.js` | 6 | All 227 API route files executed: anonymous callers refused everywhere except 33 listed public routes, and no database writes; role matrix for student, instructor, admin and Super Admin, including the 14 Super Admin-only routes |
| `tests/portal-guards-ui.test.js` | 7 | Admin and instructor portal shells mounted in jsdom with React 18: redirects per role, Super Admin-only pages, navigation per role, nothing private drawn while loading, every admin/instructor page guarded, no open redirect after login |
| `tests/ci-pipeline.test.js` | 11 | The workflow rules in §1, every test file and every `test:mongo` script wired into CI, the dependency gate's logic |

What `webhook-security.test.js` covers:

1. Valid deliveries are accepted.
2. Invalid and missing signatures are refused.
3. A re-serialised body fails the raw-body HMAC.
4. Duplicate Resend event ids are accepted as retries.
5. Svix replays outside ±5 minutes are refused.
6. The 121st Paystack request in a minute from one address gets 429 before its body is read.
7. After 10 bad signatures an address is cut off.
8. A delivery that failed temporarily (500) succeeds when retried, and processing failures never count as signature failures.
9. A forged `X-Forwarded-For`, or `CF-Connecting-IP` / `True-Client-IP` / `X-Real-IP`, cannot dodge the limit; neither can rotating IPv6 addresses inside one /64.
10. The global limit applies, and its window resets.
11. The shared store's counts are honoured; when the store is down, the per-process limit still applies.
12. Malformed and oversized payloads are refused.
13. A misconfiguration on our side (503) never locks the provider out.
14. The limits cover only the two webhook routes and run before body reading and verification.
15. The thresholds are documented.

Also wired in: `tests/acceptance-guard.test.js` (was never run), and the `test:mongo:revocation` and `test:mongo:session-read` suites (never in CI). New scripts: `npm run test:webhooks`, `npm run test:access`.

Existing coverage the brief asks about is already present and runs in CI:

| Area | Covered in |
|---|---|
| Registration, login, reset, email verification | `account-access`, `security-remediation`, `secure-sessions`, `account-revocation-email-verification`, `email-password-reset`, `signup-onboarding` |
| OAuth | `google-oauth` |
| Course access | `phase-6-enrollment`, `course-purchase` |
| Assessments | `phase-9-assessments` + Mongo suite |
| Practice trading | `phase-10-*` + 4 Mongo suites |
| Payments, refunds, webhook idempotency | `payments-phase5`, `paystack-webhook-handler` (27 tests), `payment-refunds` |
| Referrals | `referrals` |
| Rate limits | `auth-rate-limit` + Mongo suite |
| Data isolation | `phase-11-student-analytics`, `phase-12/13` |

No real email is sent and no real payment is made: providers are stubbed or signed with per-run test secrets.

## 3. Secret scanning

- **Configuration:** `.gitleaks.toml` keeps Gitleaks' built-in rules and adds project rules for MongoDB URIs with passwords, Paystack, Resend, Svix, Google OAuth, Render, and values assigned to this app's secret settings. Placeholders (`test-`, `your-`, `process.env.`) are excluded on that last rule only.
- **Ignore list:** `.gitleaksignore` lists **47 reviewed harmless findings by exact fingerprint**, each with its reason. There is no path- or rule-wide allowlist. The real credential (S1) is deliberately **not** ignored.
- **Per change (blocking):** the commits in the PR or push, plus the working tree. Output is redacted and no report is uploaded.
- **Weekly (report):** the full history.
- **Results:**
  - Working tree: clean.
  - Full history: **9 findings, all the same leaked Atlas credential (S1)**. Rotation is the owner's action; see the audit, §3.

## 4. Dependencies

Updated within the current major versions, only to releases at least two weeks old, with `npm ci` reinstalled and every suite rerun:

| Package | From | To | Fixes |
|---|---|---|---|
| mongodb | 6.21.0 | 6.22.0 | High GHSA-77w5-j825-v4qm |
| dompurify | 3.4.17 | 3.5.1 | High SAFE_FOR_TEMPLATES bypass |
| engine.io (override) | 6.6.11 | 6.6.13 | 2 × High DoS |
| ws (override) | 8.22.0 | 8.23.0 | High DoS |
| socket.io-adapter | 2.5.5 | 2.5.9 | High |
| next, eslint-config-next | 15.5.28 | 15.5.29 | 3 × Moderate (15.5.31 is 2 days old; not taken) |
| cross-spawn, semver, @typescript-eslint/* | | in-range | dev-only advisories |

**Gate policy (`scripts/audit-gate.js`):**

- A high or critical advisory in a production dependency fails CI.
- The only escape is an entry in `security/audit-exceptions.json` with a reason and an expiry date. An expired entry fails again, and stale entries are reported.
- Moderate and development-only advisories are reported but do not block.

**One exception, pending owner approval:** mongodb GHSA-qmhq-mh7j-xr7c (critical, SRV redirect). It is fixed only in driver 7.8+, a major upgrade. It expires 31 Jan 2027.

**Remaining after the update:**

- Production: 1 critical (the exception above) and 2 moderate (mongodb OIDC, which is not used here; quill XSS, which has no fixed release).
- Development: the ESLint 8 tree (needs ESLint 9+).

## 5. Static analysis

- **CodeQL `security-extended` covers:** injection, XSS, path traversal, SSRF, insecure crypto, hard-coded credentials, unsafe deserialisation and similar.
- **Semgrep:** not added. It overlaps CodeQL for JavaScript/TypeScript and would need its own container or token.
- **`eslint-plugin-security`:** not added. Its rules are mostly pattern warnings (`detect-object-injection` fires on every `obj[key]`) that would bury real findings.
- **Not yet run:** CodeQL runs on GitHub, so its first results appear after the first push; it has not run.

## 6. Webhook rate limiting

`lib/webhook-rate-limit.js` (configuration in one frozen object, `WEBHOOK_LIMITS`) is wired into both routes **before the body is read or any signature is computed**:

| Webhook | Per address | All senders | Failed signatures per address |
|---|---|---|---|
| Paystack | 120 / min | 600 / min | 10 / 10 min, then 429 for the rest of the window |
| Resend | 1,200 / min | 3,000 / min | 10 / 10 min |

**Why these numbers:**

- **Paystack** sends one event per transaction or refund. ForexOrbit sells single courses, so legitimate traffic is a few events a minute, from a few Paystack addresses, with retries spread over hours. 120/min per address is more than 100× normal.
- **Resend** sends one event per email per state, plus inbound mail. An announcement to every student produces a burst of `delivered` events from Resend's few addresses; 1,200/min per address absorbs it.
- **Failed signatures:** a real provider fails only if the secret is wrong, in which case nothing could be processed anyway.

**Refusals:** 429, `Retry-After`, `Cache-Control: no-store`, a fixed body `{"error":"Too many requests"}`. Providers treat any non-2xx as "deliver later", so nothing is lost.

**Order of checks:** rate limit, then raw body, then signature, then parse, then idempotent processing.

**Client address:** `lib/client-ip.js`, rightmost `X-Forwarded-For` by `TRUSTED_PROXY_HOPS` (Render: 1), IPv6 grouped by /64. Forged headers are tested.

**Distributed limiting:**

- Render runs **one instance**, so per-process counts are exact.
- With `SHARED_RATE_LIMIT=mongodb` (already supported, needs the Atlas TTL index R1) the webhook counts are shared across instances through the existing MongoDB counter. If MongoDB is unreachable, each process falls back to its own limit, never to none (tested).
- **No Redis or Render Key Value is needed.**

**What Render provides vs the app:**

- Render's edge (Cloudflare) gives network-level DDoS absorption and TLS.
- Render has no per-route rate limits, so the webhook limits, signatures, replay windows and idempotency are all in the app.
- Cloudflare on the owner's own zone is **not** in the production path today (see `docs/security/CLOUDFLARE_DDOS_AUDIT_REPORT.md`).

**Background processing:** not added. The app has no queue, and the Paystack path is bounded: one verification lookup, idempotent writes, 500 on uncertainty so Paystack retries. A queue would add infrastructure for little gain at this volume.

## 7. What was actually executed

Everything in §11 was run locally on 17 December 2026 (Windows, Node 22.19.0, after a clean `npm ci` of the updated lockfile). **The GitHub workflows themselves have not run yet**: they run on the first push, which is the owner's decision.

## 8. Remaining webhook gaps

1. Paystack sends no timestamp, so a signed delivery can be replayed. It is harmless because of re-verification and idempotency, and now rate limited.
2. Paystack publishes its webhook source IPs. An allowlist was **not** added: behind Render (and possibly Cloudflare later) it depends on correct proxy hops, and a wrong list silently drops payments. It can be revisited once the request path is final.
3. Webhook URLs may still point at the blocked `onrender.com` host (audit W2), which is an owner check.

## 9. GitHub settings for the owner (none changed)

**Branch protection on `master`** (Settings → Branches → Add rule, or a ruleset):

- Require a pull request before merging. Solo owner: 0 approvals, but PRs make the checks run first.
- Require status checks to pass, and require branches to be up to date. Required checks:
  - `Secret scan (Gitleaks)`
  - `Install, type-check and lint`
  - `Backend, route and UI tests`
  - `Webhook security and rate-limit tests`
  - `Production build`
  - `Dependency vulnerability gate`
  - `Real-MongoDB integration tests`
  - `Dependency review`
- Block force pushes and deletions.
- Optionally, once the first CodeQL run is clean, require "Code scanning results" (high+).

**Code security** (Settings → Code security):

- Turn on Dependabot alerts and Dependabot security updates.
- Turn on secret scanning and **push protection**. Free for public repositories; it blocks a credential at `git push`, before Gitleaks even sees it.
- Turn on code scanning; it is used by `codeql.yml`.
- Confirm the dependency graph is on (needed by `dependency-review.yml`).

**Actions:**

- Workflow permissions: read repository contents.
- Leave "Allow GitHub Actions to create and approve pull requests" off.
- Require approval for workflows from first-time contributors' forks.

**GitHub secrets: none are needed.** CI uses no repository secrets; webhooks are signed with per-run test secrets and MongoDB is a local container.

## 10. Render and provider actions for the owner (none changed)

| # | Action | Why |
|---|---|---|
| R1 | **Rotate or delete Atlas user `Damian25`** and update `MONGO_URI` on Render (audit S1) | Credential public for about a year |
| R2 | Check the Paystack and Resend webhook URLs use `https://forexorbit-academy.top/...` (audit W2) | The onrender host is blocked |
| R3 | Render → Settings → Build & Deploy → **Auto-Deploy: "After CI Checks Pass"** (Blueprint: `autoDeployTrigger: checksPass`) | Today every push to `master` deploys even with red CI. This change needs a GitHub-connected service and keeps rollback (Render "Rollback" to any previous deploy) unchanged. |
| R4 | Build command `npm ci && npm run build` instead of `npm install && ...` | Deploy exactly the lockfile CI tested |
| R5 | Decide the `mongodb` 7.x upgrade before 31 Jan 2027, when the audit exception expires | Critical SRV advisory |
| R6 | Optional: `SHARED_RATE_LIMIT=mongodb` before ever running more than one instance | Shared limits |
| R7 | TinyMCE: remove the old key in the Tiny account if it still exists (audit S2) | Hygiene |

Deployment stays where it is: Render pulls from GitHub. No deploy workflow was added, so nothing can double-deploy.

## 11. Results

| Check | Command | Result |
|---|---|---|
| Install from lockfile | `npm ci` | Passed (after the worktree hook fix) |
| TypeScript | `npx tsc --noEmit -p .` | Passed, 0 errors |
| ESLint | `npm run lint` | Passed, 0 errors (existing warnings only) |
| Unit, route, access and UI tests | `npm test` (119 files) | **1631 / 1631 passed** |
| Webhook tests | `npm run test:webhooks` | 51 / 51 passed |
| Access matrix and portal guards | `npm run test:access` | 13 / 13 passed |
| Real-MongoDB suites (15) | `npm run test:mongo:*` on a throwaway local replica set | **152 / 152 passed** on driver 6.22.0 |
| Backup and restore drill | `node scripts/restore-drill.js` | Passed |
| Production build | `npm run build` | Passed (Next 15.5.29, 81 pages) |
| Dependency gate | `node scripts/audit-gate.js` | Passed: 1 accepted critical (expires 31 Jan 2027), 2 moderate reported |
| Secret scan, working tree | `gitleaks dir` | Clean on the source tree. A local `.next/` build output holds Next's per-build preview keys; it is git-ignored and not present in CI |
| Secret scan, CI commit range | `gitleaks git --log-opts=origin/master..HEAD` and `HEAD~30..HEAD` | Clean |
| Secret scan, full history | `gitleaks git` | **9 findings, all audit S1 (owner must rotate)** |
| Dummy secret fixture | a synthetic `sk_live_` key and a fake Mongo URI in a temporary file | Detected (exit 1), printed as `REDACTED`, file deleted |
| Controlled failure 1 | signature-failure lockout disabled in `lib/webhook-rate-limit.js` | Webhook test 7 failed and `npm` exited 1; restored byte-for-byte (hash checked), 51/51 again |
| Controlled failure 2 | students allowed in `lib/admin-route.ts` | Access matrix failed and named the route; restored with `git checkout` |
| Workflow syntax | `js-yaml` parse plus structure check | All 5 files parse. **actionlint was not run** (the local sandbox refused the download) |
| CodeQL, dependency review | | **Not run**: they run only on GitHub |

**No production credentials were needed.** No test used `MONGO_URI`, a real provider key, the network or production data.
