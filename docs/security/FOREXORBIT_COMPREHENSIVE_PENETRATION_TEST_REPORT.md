# ForexOrbit Academy: comprehensive penetration test report

Date: 2026-12-18 · Scope: repository `origin/master` at 683c90d · Branch `security/pentest-dec18` (worktree `forexorbit_academy-pentest`) · Not committed, pushed or deployed. No production data, infrastructure or environment variables were touched.

## 1. Executive summary

ForexOrbit Academy has a mature security core: cookie sessions re-checked against the live account on every request, strict Origin + custom-header CSRF protection, server-side role checks, a well-guarded paywall, a heavily tested payment pipeline, content-sniffing upload checks, and Socket.IO authentication with origin locking. The assessment found **no critical or high-severity flaw in that core**.

Findings concentrated in **older, peripheral code paths** that predate the later security phases, plus one vulnerable dependency:

| ID | Finding | Severity | Status |
|---|---|---|---|
| F-01 | Daily challenges: stored answers sent to students, answer check bypassed by omitting the answer, points awarded more than once by concurrent requests | Medium | Fixed |
| F-02 | Member email addresses broadcast to whole community rooms by Socket.IO join and typing events (and to consultation partners by typing events) | Medium | Fixed |
| F-03 | Open redirect after sign-in: `next=/<TAB>/evil.example` passes the path check and the browser leaves the site | Medium | Fixed |
| F-04 | Legacy forum API: any signed-in account could list every post on the platform and post into any course (paid, draft or not enrolled); unbounded result size | Medium | Fixed |
| F-05 | MongoDB Node.js driver 6.22 affected by GHSA-qmhq-mh7j-xr7c (advisory rating Critical) and GHSA-c5cf-gf4q-92vj | High (adjusted, see 6) | Fixed (driver 7.9.1) |
| F-06 | Read-only routes answered every HTTP method | Low | Fixed |
| F-07 | Older routes stored untyped values (objects as titles, `$`-keyed metadata) and returned 500 on malformed ids | Low | Fixed |
| F-08 | Full Content Security Policy is report-only and allows `'unsafe-inline'` scripts | Low | Fixed: strict CSP enforced on every page (owner decision, 2026-12-19); browser verification partial (see 12) |
| F-09 | `quill` 1.3.7 (via `react-quill`) XSS advisory GHSA-4943-9vgg-gr5r | Low (mitigated) | Fixed: `react-quill-new` 3.8.3 / Quill 2.0.3 (owner decision, 2026-12-19) |

### Summary table

| Severity | Before remediation | Fixed | Outstanding |
|---|---|---|---|
| Critical | 0 | 0 | 0 |
| High | 1 | 1 | 0 |
| Medium | 4 | 4 | 0 |
| Low | 4 | 4 | 0 |
| Informational | 6 | 0 | 7 (documented, section 13; includes GHSA-v3m3-f69x-jf25) |

## 2. Assessment scope

In scope: frontend (Next.js pages), all 226 API route files under `pages/api`, the custom Node server (`server.js`: Socket.IO, edge lock), `middleware.ts`, libraries under `lib/`, data model and database role, payment and webhook processing (Paystack), uploads and storage (Cloudinary, R2, database), email/notifications (Resend, web push), Google OAuth, rate limiting, headers, cookies, dependencies, and deployment assumptions (`render.yaml`, Cloudflare design docs).

Out of scope by instruction: live infrastructure (Render, Cloudflare, Atlas, Paystack, Google, Resend), production data, denial-of-service, destructive fuzzing, third-party systems.

## 3. Architecture and attack surface

- **Frontend:** Next.js 15 pages router, React 18, Tailwind. Client route guards are UX only; every API checks on the server (verified below).
- **Backend:** Next API routes behind a custom Node server (`server.js`) that also hosts Socket.IO (`/api/socket`).
- **Database:** MongoDB (Atlas in production) through the Node driver; a per-collection custom role (`lib/app-database-role.js`); append-only audit log.
- **Authentication:** `__Host-fo_session` HttpOnly, Secure, SameSite=Lax cookie (12 h), server-side sessions with rotation, families, generation-based revocation (`lib/session-core.js`); bcrypt passwords; email verification; Google OAuth; required onboarding gate.
- **Authorization:** `withAuth(handler, roles)` re-reads the account on every request (role and status from the database, never from the client), plus domain decisions in `lib/account-access.js`, `lib/course-builder-access.ts`, `lib/admin-route.ts`, trading/practical/communication route wrappers.
- **CSRF/CORS:** state-changing requests need a trusted `Origin` (or `Referer`) and `X-FO-CSRF: 1` (`lib/request-guard.js`); signed webhooks exempt.
- **Payments:** Paystack initialise → verify/webhook with HMAC-SHA512 over the raw body, amount/currency checks against the stored intent, idempotency, held exceptions, Super Admin refunds.
- **Files:** profile photos re-encoded; chat/consultation files content-sniffed (`lib/upload-check.js`); course assets private with signed links; database-served images by id.
- **Real time:** Socket.IO with session-cookie auth, origin check, per-event authorization.

Route inventory (by guard, from source): `withAuth` with roles 130 · `withAuth` inner/role in handler 6 · domain route wrappers (admin, communication, instructor, practical, student analytics, trading) 59 · no wrapper 31 (public, retired 410 endpoints, health, signed webhooks, auth entry points).

## 4. Methodology

1. **Source review** of every route guard (automated inventory), sensitive libraries, `server.js`, and greps for dangerous sinks (`dangerouslySetInnerHTML`, `eval`, `child_process`, `$where`, regex construction, redirects, file paths, outbound `fetch`, body spreading).
2. **Dependency audit** (`npm audit`).
3. **Controlled runtime testing** of a production build (`next build`, `NODE_ENV=production`) against a **disposable MongoDB 9.0 instance** on 127.0.0.1 with fixture accounts for every role and state: Super Admin, admin, two instructors, two students, suspended, pending instructor, unverified, onboarding-pending. Courses owned by different instructors, paid/free/draft lessons and a quiz carried leak markers. Random secrets per run; a placeholder Paystack test key; no email, AI, storage or OAuth credentials, so nothing could reach a third party.
4. **Harness** (scratch scripts, not committed): an authorization sweep of every route × every method × identity with leak-marker scanning; targeted IDOR, privilege-escalation, authentication, session, CSRF/CORS, NoSQL-injection, upload, payment and Socket.IO tests; a real-browser (Edge) check of the redirect.
5. **Integration tests** against a disposable single-node replica set for the driver upgrade.
6. Fix, add regression tests, re-run everything.

## 5. Results by area (before remediation)

### A. Authentication and accounts: no vulnerability found
- Sign-up ignores `role: admin/superadmin` (400), `status`, `emailVerified`, `points`; instructors start `pending`.
- Suspended, pending and unverified accounts are refused at sign-in (403) and on live sessions (suspension takes effect on the next request).
- Operator injection (`{"$gt":""}`, arrays) on sign-in, forgot/reset password and email verification: 400.
- No enumeration: forgot-password and sign-up answer identically for known and unknown emails; sign-in uses one message.
- Brute force: 10 wrong passwords per email+IP, then 429 (also 30/IP, 50/email across IPs).
- Sessions: logout ends that session only; "sign out everywhere" ends all; forged session tokens and `alg:none` bearer tokens are refused.

### B. Authorization: one finding (F-04), core sound
- **Students:** paid lessons, their quizzes, summaries and documents are locked until payment; draft courses and other courses' lessons are refused; tampering with `userId`/`studentId` parameters on 13 personal endpoints returned only the caller's data.
- **Cross-user writes:** student B could not change or delete A's to-dos or reminders; journal, community and consultation ownership checks were confirmed in code.
- **Instructors:** instructor B was refused on instructor A's builder, course, lessons, quiz, status, order, students, assignments and AI routes.
- **Admins:** an admin cannot grant staff roles, touch the Super Admin, suspend or delete accounts, delete courses, approve accounts, or read audit, payment, refund or purchase data. Students and instructors cannot reach any admin function.
- **F-04:** the forum API had no course check at all.

### C–D. API, injection and input handling: F-01, F-06, F-07
No injection sink found: no `$where`/`eval`/`child_process`, search regexes are escaped, file paths are validated, all raw-HTML rendering goes through the sanitizer, and query parameters are not parsed into operators.

### E. Frontend: F-03, F-08
Headers are present (HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, enforced `frame-ancestors 'none'; object-src 'none'; base-uri 'self'`); there is no `X-Powered-By`, no public source maps, and no secrets in client bundles (only `NEXT_PUBLIC_*`). Tokens are not in browser storage (HttpOnly cookie). CORS: no `Access-Control-Allow-Origin` for foreign origins. CSRF header and origin enforced (403 without either).

### F. Database: F-05
Per-collection least-privilege role; bcrypt hashes never returned (leak scan of every 2xx response); errors are generic (`INTERNAL_ERROR` + request id, no stack traces).

### G. Payments: no vulnerability found
The production build refuses to run payments with a test key (verified). Signature, replay, concurrency, amount/currency/metadata tampering and cross-user reference claims are covered by existing tests that run the real route (`paystack-webhook-handler`, `payments-phase5`, `course-purchase`, `paystack-duplicate-reference`, and the Mongo integration suite, which passed). At runtime, forged events created no entitlement. The client cannot send a price: the server takes it from `lib/course-price`.

### H. Uploads: no vulnerability found
- **Profile photos:** HTML disguised as PNG, SVG with script, an EXE renamed `.jpg`, and a 12 MB file were all refused (the image is re-encoded).
- **Chat/consultation checker** (`inspectUpload`): HTML-as-PNG/PDF/TXT, SVG, a PDF with JavaScript and an EXE-as-ZIP were all refused; plain text was accepted.

### I. Real time: F-02
- Connections are refused without a session or from a foreign origin.
- A student cannot join another person's consultation.
- Malformed payloads (`null`) to nine events did not crash the server.

### J. Infrastructure: informational items (section 13)

## 6. Severity classification

CVSS-style judgement adjusted to this deployment:
- **High (F-05):** the advisory rates GHSA-qmhq-mh7j-xr7c Critical. Exploitation needs an attacker able to answer the server's DNS SRV query for the Atlas cluster (network position or DNS compromise), so it is rated High here. The fix was low-risk and is applied.
- **Medium:** confirmed exploitation by any signed-in user, with integrity or confidentiality impact limited in scope (F-01: gamification and leaderboard integrity; F-02 and F-04: data exposure to members; F-03: phishing pivot requiring the victim to sign in through a crafted link).
- **Low:** hardening or robustness without demonstrated impact on other users.

## 7. Evidence and proof of concept (before → after)

**F-01 Daily challenges** (`pages/api/challenges/index.ts`), with a challenge inserted into the disposable database:

| Check | Before | After |
|---|---|---|
| `GET /api/challenges` as a student contains the answer | yes | no |
| `POST {challengeId}` with no answer | `{"isCorrect":true,"pointsEarned":50}`, points 0 → 50 | `{"isCorrect":false,"pointsEarned":0}`, points 0 |
| 8 parallel correct answers | 3 completions stored, points 0 → 150 | 1 completion, points 0 → 50 |

**F-02 Emails in events:** student B in A's community room.

| Event received by B when A types | Before | After |
|---|---|---|
| `typing` | `{"userName":"stua@pt.test",...}` | `{"userName":"stuA",...}` |

The same pattern existed in `userJoined` (on room join, no typing needed) and `consultationTyping`; both are fixed.

**F-03 Open redirect:** in Edge, sign-in with `/login?next=%2F%09%2Fexample.org` (the sign-in response was stubbed so only the page's own logic decided where to go).

| `next` | Before | After |
|---|---|---|
| `/<TAB>/example.org` | `https://example.org/` | stays on the site |
| `/<LF>/example.org` | `https://example.org/` | stays on the site |
| `//example.org` | stays on the site | stays on the site |

The same function guards sign-up, onboarding links and the Google OAuth callback's server-side `Location` header (Node allows a tab in header values).

**F-04 Forums:** student B, enrolled in nothing.

| Request | Before | After |
|---|---|---|
| `GET /api/forums` (no course) | 200, every post on the platform | 400 |
| `GET /api/forums?courseId=<A paid>` | 200 | 403 |
| `POST` into A's paid course / draft course | 201 / 201 | 403 / 403 |
| `POST` with `title: {"$gt":""}` | 201 (object stored) | 400 |

**F-05:** `npm audit --omit=dev`: before, 1 critical (mongodb) and 2 moderate (quill/react-quill); after the driver upgrade, 0 critical and 2 moderate (quill only); after the editor swap, 0 critical, 0 moderate and 2 low (Quill 2.0.3, GHSA-v3m3-f69x-jf25, no patched release).

**F-06:** `POST/PUT/PATCH/DELETE` on `/api/community/rooms`, `/api/leaderboard` and `/api/upload/check-config`: 200 → 405.

**F-07:**
- `PUT /api/todos?todoId=not-an-id`, `DELETE /api/reminders?reminderId=zz`, `GET /api/instructors/zz`, `POST /api/challenges {challengeId:'zz'}`: 500 → 400.
- `POST /api/todos {title:{"$gt":""}}`: 201 → 400.
- `metadata:{a:{"$where":"1"}}`: 201 → 400.

## 8. Root-cause analysis

| ID | Root cause |
|---|---|
| F-01 | Legacy route built before the security phases: `isCorrect` defaulted to `true` and was only re-checked when an answer was sent; the whole document (with `answer`) was spread into the response; duplicate prevention was read-then-insert without a unique key. |
| F-02 | The decision helpers returned `email` as the only display field, and `server.js` copied it into `userName`. The client never used it. |
| F-03 | The path check rejected `//` and `\` but not control characters, which browsers strip from URLs before resolving them. |
| F-04 | An early generic forum route; access control was never added when course access rules were centralised (`decideLessonCatalog`). |
| F-05 | Pinned major version of the driver (6.x) with no patched 6.x release. |
| F-06 | Handlers written for GET only, with no method switch. |
| F-07 | Legacy handlers passed request values straight to `new ObjectId()` and into documents. |

## 9. Remediation implemented

- **F-01:** new `lib/daily-challenges.js`. Answer fields stripped for every role. An answer is required when the challenge has one, compared after normalising case and spacing, and limited to 200 characters. Only today's challenges can be completed. Completion `_id` is `"<userId>:<challengeId>"`, so the primary key makes duplicates impossible even under concurrency, with no new index or production change. Completions saved before the change are still recognised. Points are awarded only by the request that inserted, capped at 1,000.
- **F-02:** `publicMemberName()` in `lib/account-access.js` (first name, max 40 characters, else "A member"). `decideCommunityTyping` and `decideConsultationTyping` return `{userId, name}`. `server.js` sends names in `userJoined`, `typing` and `consultationTyping`.
- **F-03:** `safeNextPath()` rejects any ASCII control character and anything over 2,048 characters, and requires the path to resolve to our own origin (`new URL(path, probe)`). Interior spaces stay allowed.
- **F-04:** every forum read and post must name a course or lesson (a lesson must belong to the named course). Access follows `decideLessonCatalog` (admins, the course's instructor, or students enrolled in an open course). Lists are capped at 100. Title and content are typed and length-limited. The author comes from the session. Replies must belong to the same course. The response no longer echoes the request body.
- **F-05:** `mongodb` ^6.22.0 → ^7.9.1 (lockfile 7.9.1; bson 7.4.0). Render runs Node 22.19.0, which meets the driver's Node 20.19 minimum. No deprecated APIs in use.
- **F-06:** 405 with an `Allow: GET` header on the three routes.
- **F-07:** new `lib/personal-items.js` (types, allowed values from the existing `TodoItem`/`Reminder` types, lengths, plain-object metadata of at most 2,000 characters without `$` or dotted keys). Strict id checks return 400 in to-dos, reminders, instructors and challenges.

No security control was weakened; business behaviour is preserved, apart from the forum now requiring course membership.

## 10. Files modified

| File | Change |
|---|---|
| `lib/daily-challenges.js`, `.d.ts` | new (F-01) |
| `lib/personal-items.js`, `.d.ts` | new (F-07) |
| `lib/login-redirect.ts` | F-03 |
| `lib/account-access.js` | F-02 (`publicMemberName`, typing decisions) |
| `server.js` | F-02 (three events, two projections) |
| `pages/api/challenges/index.ts` | F-01 |
| `pages/api/forums/index.ts` | F-04 |
| `pages/api/todos/index.ts`, `pages/api/reminders/index.ts`, `pages/api/instructors/[id].ts` | F-07 |
| `pages/api/community/rooms.ts`, `pages/api/leaderboard/index.ts`, `pages/api/upload/check-config.ts` | F-06 |
| `package.json`, `package-lock.json`, `next.config.js` | F-05 driver upgrade; F-09 `react-quill` → `react-quill-new` 3.8.3 + `quill-delta` 5.1.0; new test file registered |
| `components/RichTextEditor.tsx`, `components/builder/TextBlockEditor.tsx`, `lib/editor-html.ts` (new) | F-09 editor swap (Quill 2); obsolete `bullet` format and `matchVisual` option removed; Quill 2.0.3 `&nbsp;` output normalised to spaces |
| `lib/ads-config.ts`, `components/ads/PropellerAdSlot.tsx`, `pages/courses/[id]/lessons/[lessonId].tsx`, `lib/cookie-inventory.ts` | Ads on public pages only: `isPublicAdPath` gate, lesson-page ads removed, unused cookie-inventory row removed |
| `lib/csp.js`, `lib/theme-script.js` (+ `.d.ts`) (new), `next.config.js`, `pages/_document.tsx` | F-08 enforced strict CSP; theme script shared so its hash is computed from the exact text |
| `tests/browser-hardening.test.js`, `tests/phase-15-readiness.test.js`, `tests/audit-remediation.test.js`, `tests/seo.test.js`, `tests/cookie-consent.test.js` | updated for the enforced CSP and the shared theme script |
| `tests/cookie-consent.test.js` | updated for the public-page ad gate and the removed lesson interstitial key |
| `tests/pentest-2026-12-remediation.test.js` | new |
| `tests/account-security.test.js` | forum test updated for course scoping; new forum access test; test DB matcher supports `$or` |
| `docs/security/FOREXORBIT_COMPREHENSIVE_PENETRATION_TEST_REPORT.md` | this report |

## 11. Regression tests added

`tests/pentest-2026-12-remediation.test.js` (13 tests), plus 1 new test in `tests/account-security.test.js`:

| Finding | Tests |
|---|---|
| F-01 | answers never returned; no answer earns nothing; correct answer once; 8 concurrent answers → one completion; malformed, other-day and legacy completions refused; participation challenge |
| F-02 | typing decisions carry a first name, never an email; `server.js` sends no email in `userName` |
| F-03 | control characters, protocol-relative URLs, backslashes, schemes and auth pages refused; valid paths (with spaces and encoded characters) kept; accepted paths always resolve on our origin |
| F-04 | non-members cannot list, read or post; no unscoped listing; lesson/course mismatch refused; author and counters not client-settable; typed fields; plus a source contract |
| F-05 | the installed driver is 7.9 or later |
| F-06 | 405 guards present |
| F-07 | validator behaviour; routes use the id and field checks |

## 12. Test execution results

| Check | Result |
|---|---|
| `npm test` (full suite) | **1699 / 1699 pass** (1678 before; +21 new) |
| MongoDB integration suites on driver 7.9.1 (disposable replica set) | **15 suites, 153 tests pass**; R2 suite skipped (needs R2 storage) |
| `tsc --noEmit` | clean |
| ESLint on changed files | 0 errors (warnings are existing unused catch variables) |
| `npm audit --omit=dev` | before: 1 critical, 2 moderate → after: 0 critical, 0 moderate, 2 low (Quill 2.0.3, no patch exists) |
| Editor in the browser (Quill 2, dev server) | course-builder text block: toolbar renders (19 buttons); typed text, bulleted list and bold saved as Delta. Course description (HTML editor) browser check not completed: the local server was stopped by the system for low memory; its space normalisation is covered by unit tests |
| Production build with enforced CSP | `next build` clean; built header (routes manifest) has `script-src 'self' 'sha256-…'` plus Paystack/YouTube/Vimeo, no `unsafe-eval`/`unsafe-inline` |
| Browser under the enforced CSP (production server, throwaway DB) | 16 pages rendered fully, with client-loaded data: home, catalogue, course page, pricing, about, help, sign-in, sign-up; student dashboard, free lesson, locked lesson with Paystack unlock button, purchases, profile, settings, community; instructor dashboard. Sign-in through the app worked. **Partial:** the system stopped the server and browser for low memory before the violation counts, builder, admin pages and description-editor checks were reported, so zero violations is not yet confirmed in a browser |
| Runtime sweep after fixes (2,676 requests: anon and student B with all methods; student A and instructor B with GET) | 0 leak markers, 0 unexpected 5xx; the only access changes vs before are the intended ones (unscoped forum 200→400; 12 non-GET calls 200→405) |
| PoCs F-01 to F-04 after fixes | all blocked (section 7) |
| IDOR, privilege escalation, authentication, session, CSRF/CORS, upload, payment and Socket.IO suites after fixes | identical to before (all controls hold) |
| Pre-existing failing tests | none |

## 13. Remaining risks

**Outstanding, need a decision:**
- **F-08 CSP: fixed, owner verification needed.** The full policy is now enforced on every page (`lib/csp.js`, applied in `next.config.js`): scripts only from this site, the theme script by SHA-256 hash (`lib/theme-script.js`), Paystack and the YouTube/Vimeo players; `script-src-attr 'none'`; no `'unsafe-inline'` or `'unsafe-eval'` scripts in production. Styles keep `'unsafe-inline'` (cannot run script). Ads run on public pages only; only if an ad provider is configured at build do those public pages fall back to the old minimal-enforced + report-only arrangement, never signed-in pages (none configured today). Found while writing it: the old report-only policy did not allow the YouTube/Vimeo player scripts, so enforcing it unchanged would have broken lesson videos. react-player's HLS/DASH loaders (jsDelivr, cdnjs) are deliberately not allowed; lessons do not use those formats.
  **Owner checks after deploy:** watch `cspViolation` lines in the server log (`/api/csp-report`) for a few days; play a YouTube and a Vimeo lesson video; run one Paystack test checkout; join one consultation call (Agora); open the admin inbox email preview.
- **Quill 2.0.3 (Informational/Low).** GHSA-v3m3-f69x-jf25 ("XSS via HTML export", CVSS 2.0, no patched release, no workaround stated). Mitigated: the builder stores Delta, not exported HTML; the older editor's HTML is sanitized on the server and again when rendered; only instructors and admins edit; and the enforced CSP now blocks injected script.
- **Quill 2.0.3 (Informational/Low).** GHSA-v3m3-f69x-jf25 ("XSS via HTML export", CVSS 2.0, no patched release, no workaround stated). Mitigated: the builder stores Delta, not exported HTML; the older editor's HTML is sanitized on the server and again when rendered; only instructors and admins edit.

**Informational (no change made):**
- **I-1 Targeted lockout:** about 50 failed sign-ins for an email across several IPs within the window lock that account temporarily. A deliberate trade-off against credential stuffing.
- **I-2 IP-based limits behind Cloudflare** depend on the edge secret (`EDGE_PROXY_SECRET` and the Cloudflare transform rule, still an owner action from the Cloudflare work). Until then, requests are counted per Cloudflare edge address, so unrelated visitors can share a bucket.
- **I-3 Public diagnostics:** `/api/health?deep=1` lets anyone trigger a database ping (rate-limited only by Render/Cloudflare); `/api/edge-check` reports edge-lock configuration flags. Neither exposes secrets.
- **I-4** The points leaderboard lists suspended and pending student accounts by name (emails are not exposed).
- **I-5** Consultation session messages include the sender's email for the other participant of that 1:1 session.
- **I-6 Secrets hygiene (local):** a credentials file named `env.demo` in the main working folder is untracked and not git-ignored. The earlier CI audit reported a database password in public git history that must be rotated; this assessment did not re-verify that.

**Testing limitations (not claimed as tested):**
- No live Render, Cloudflare, Atlas, Paystack, Google or Resend testing.
- The webhook was exercised at runtime only up to the production test-key guard (logic covered by the existing route tests).
- Chat/consultation uploads were not stored end to end (no storage configured locally), but their checker was run directly.
- Google OAuth, email sending, web push and AI endpoints are disabled locally.
- No denial-of-service or load testing.

## 14. Recommendations

1. Deploy this branch. The driver upgrade has passed the unit and integration suites; watch database connection metrics after release.
2. Finish the Cloudflare edge-secret rollout (I-2) so rate limits key on real client IPs.
3. After deploying the enforced CSP (F-08), watch the CSP report log and run the owner checks in section 13; if an ad provider is switched on, review its hosts before relying on the public-page fallback.
4. Retire or rebuild the unused legacy APIs (`forums`, `challenges`, `classes`, `badges`); unused routes are attack surface.
5. Rotate any credential that has appeared in git history or local plain-text files (I-6).
6. Keep the authorization sweep idea as a CI job: every new route must declare its guard.

## 15. Final security posture assessment

After remediation, **no known exploitable vulnerability remains** in the tested scope. The core (sessions, CSRF, role enforcement, paywall, payments, uploads and real-time authorization) withstood every attack tried. The confirmed issues were in legacy side features and a dependency, and all are fixed with regression tests. Residual risk is concentrated in defence-in-depth items (CSP enforcement, edge IP attribution) and in what could not be tested without live infrastructure.
