# ForexOrbit Academy: deep performance audit and optimization

Date: 2026-12-10/11. Worktree `forexorbit_academy-perf`, branch `perf/deep-audit`, from `origin/master` `d1eafab`. **Nothing is committed, pushed or deployed.** No production data, index, environment variable, Render, Atlas, DNS or billing setting was changed. Earlier work this builds on: `docs/audits/performance-audit-2026-10-29.md` (bundle size, polling, refetch loops, learning indexes) and `docs/audits/performance-audit.md`.

## Summary

ForexOrbit was slow mainly because of **distance multiplied by sequential round trips**, not slow queries or large bundles.

- Every browser request to production costs about **0.36 s** before the server does anything (measured from this machine: Cloudflare Amsterdam edge to Render in Oregon).
- Every database call costs about **0.15 s** (measured: a MongoDB ping adds ~150 ms to a request), so Render and Atlas are in different regions.
- Authenticated endpoints made their database calls **one after another**: at least 3 before any data (session, account, query), up to **20** for admin analytics.
- Dashboards made their API requests in **waves** (identity, then data, then widgets that render after the data). Instructor and admin sign-ins went through `/dashboard` first. Every link made the browser prefetch a `/_next/data` file because the middleware matched every page.
- MongoDB itself is fast: with the repository's indexes, every hot student/instructor query is an index scan that ran in 11 ms or less.

After the changes (same harness, same data, production-modelled latency), the time until a dashboard is usable fell by **23–74 %** across the four roles. Sign-in to a usable dashboard now takes **1.5–2.8 s** on desktop, down from 3.8–6.5 s. The hosting distances are unchanged; they need owner decisions (section 15).

## Confirmed by the owner (2026-12-11)

- **Render:** Oregon (US West), **Free** instance type. Free instances spin down after 15 minutes idle (30–60 s first request) and have a small CPU share. The region of any Render service is fixed at creation, on every plan.
- **Atlas:** AWS **Paris (eu-west-3)**, **free M0** tier. Oregon ↔ Paris is a ~140–150 ms round trip, which matches the measured ~150 ms per database call. M0 cannot change region in place.
- **Recommendation:** create a new (free) Render web service in **Frankfurt** (~10 ms from Paris; closer to European and African users) and move the domain to it; the database does not move. Later, move that service to Starter to end cold starts. Nothing was changed.

## 1. Initial performance baseline

### How it was measured

| What | How | Where |
|---|---|---|
| Production network | `curl` timings on warm and new connections, 6–20 samples per URL; health vs `?deep=1` (MongoDB ping), interleaved on one connection, 20 pairs | Live site, public endpoints only |
| Dashboard loads, all four roles | Headless Edge driven over DevTools against a **local production build** (`next build`, `NODE_ENV=production node server.js`) behind a local TLS relay (production requires an https origin) | This machine |
| Production-modelled latency | Every browser request +360 ms (the measured warm production round trip), 20/5 Mbit/s. Every database packet delayed 75 ms each way by a relay between the app and MongoDB (= the measured 150 ms database round trip). "Phone" adds a 390 × 844 viewport and 4× CPU slowdown | Lab model of production |
| Data | The repository's own development seed (`scripts/seed-dev.js`: 8 courses, 35 lessons, quizzes, certificates) plus 1,500 extra students, 4,500 extra enrollments and 40,000 notifications (300 for the demo student), on MongoDB 9.0, with **all 35 repository-defined indexes built** (as production) | Local database `Forex_elearning_perf_local` |
| Per load | Time to usable (on the role's own dashboard, no loading indicator visible, no API request in flight, quiet 1.5 s), FCP, LCP, CLS, TTFB, JS bytes, API requests (count, duplicates, start/end), MongoDB operations (profiler) | 5 runs per case (desktop), 3 (phone); p50 and p95 |
| Visits | **first** (empty browser cache, signed in), **repeat** (warm cache), **login** (submit the sign-in form; clock starts at submit) | |
| Per endpoint | Each API URL a dashboard calls, 8 times with that role's session through the delayed database: server time, bytes, MongoDB ops and **sequential waves** (ops ≥ 60 ms apart = dependent round trips) | Lab model |
| Query plans | `explain('executionStats')` for the hot dashboard queries | Local database with production's index set |

**Not measured** (no access or not possible here): Render's real CPU/memory/restart metrics and plan; the Atlas cluster's region, tier and profiler; real-user Core Web Vitals; INP (no interactions were scripted; long tasks were not recorded); cold starts in production (the site was kept warm by these measurements and real traffic). The lab model uses HTTP/1.1 (6 connections per host), whereas production uses HTTP/2/3 through Cloudflare, so the lab **overstates** JavaScript download waves on first visits. Timings are lab measurements, not field data.

### Production network (measured)

| Request | Result |
|---|---|
| New connection: DNS / TCP / TLS | 10–35 ms / 140–400 ms / ~0.2 s more |
| `GET /api/health` warm, 20 samples | p50 **364 ms**, min 308 ms (no database) |
| `GET /api/health?deep=1` warm, 20 samples | p50 **514 ms**, min 440 ms (one MongoDB ping) → **~150 ms per database round trip** |
| `GET /api/courses` warm, 12 samples | p50 ~505 ms (public, database-backed) |
| `GET /api/auth/me` without a session, 12 samples | p50 ~380 ms (no database) |
| ICMP ping to the edge | 130–227 ms, average 169 ms |
| `GET /` (130 KB HTML) | TTFB 0.72–1.25 s on new connections |
| Static JS chunk | `Cache-Control: public, max-age=31536000, immutable`, Brotli, but **`cf-cache-status: DYNAMIC`** (not cached at the edge) |
| `/images/catalog/trading-floor.webp` | 202,452 bytes, `cf-cache-status: DYNAMIC` |

### Dashboards before (production-modelled, desktop 1440 px, p50 of 5)

| Role | First visit usable | Repeat usable | Sign-in → usable | LCP first | API requests (unique) | DB ops per load |
|---|---|---|---|---|---|---|
| Student | 5.1 s | 3.4 s | 3.8 s | 3.0 s | 6 (6) | 51 |
| Instructor | 8.2 s | 6.2 s | 6.5 s | 4.0 s | 12 (8) | 76 |
| Admin | 7.3 s | 5.3 s | 5.7 s | 7.8 s | 10 (10) | 71 |
| Super Admin | 7.4 s | 5.4 s | 5.6 s | 8.0 s | 11 (11) | 74 |

FCP was 0.7–1.1 s and TTFB 0.37 s in every case. CLS was ≤ 0.044 on desktop, but **0.55–0.58 for admin and Super Admin on phones**. The phone table is in section 11.

### Endpoints before (server time with the 150 ms database model; excludes the browser's own 360 ms)

| Endpoint | p50 | p95 | DB ops | Sequential waves | Bytes |
|---|---|---|---|---|---|
| Any authenticated endpoint with one query (e.g. `/api/classes`) | ~0.52 s | ~0.57 s | 3 | 3 | — |
| `/api/auth/me` | 0.51 s | 0.53 s | 3 | 3 | 282 |
| `/api/notifications?limit=20` (header, every signed-in page) | 1.05 s | 1.11 s | 6 | 6 | 4,386 |
| `/api/student/dashboard` | 1.43 s | 1.45 s | 29 | 8 | 6,656 |
| `/api/instructor/overview` | 2.14 s | 2.18 s | 13 | 11 | 4,416 |
| `/api/instructor/analytics` | 2.23 s | 2.41 s | 12 | 12 | 149 |
| `/api/admin/analytics` | 3.59 s | 3.70 s | 31 | **20** | 775 |
| `/api/admin/users` | 0.95 s | 1.13 s | 5 | 5 | **327,794** (24 KB compressed) |

## 2. Major bottlenecks discovered (by impact)

| # | Bottleneck | Evidence | Who it hits |
|---|---|---|---|
| B1 | Render and Atlas ~150 ms apart; every database call is a full round trip | Health vs deep health: +150 ms p50 for one ping | Every authenticated request |
| B2 | Users far from the origin: ~360 ms per browser request, and static files are not cached at the edge | Warm health p50 364 ms; `cf-cache-status: DYNAMIC` on immutable chunks and images | Every page, every request |
| B3 | Session check = 2–3 sequential database reads before any endpoint work (session → user → Google identity) | Every authenticated endpoint ≥ 3 waves | Every authenticated request |
| B4 | Endpoints awaiting independent queries one by one | Admin analytics 20 waves; instructor analytics 12; notifications 6 | Admin, Super Admin, instructors, every header |
| B5 | Middleware matched every page, so the browser prefetched a `/_next/data/*.json` for every visible link (~25 per dashboard) and fetched one before every in-app navigation | Resource timeline: 25 `_next/data` requests on `/admin`; `admin.json` on the critical path of the redirect | All roles |
| B6 | Old admin page loaded every tab's data at once, including platform analytics (3.6 s) and all users (328 KB), plus a consultation-sessions request whose result was never shown | Waterfall: 10 requests; usable waited for analytics | Admin, Super Admin |
| B7 | Instructor dashboard fetched four endpoints twice (its effect also depended on the course list) | 12 requests, 8 unique | Instructors |
| B8 | Sign-in: an extra `/auth/me` round trip, then `/dashboard` → client redirect for instructors and admins | Login waterfall | Instructors, admins |
| B9 | Student dashboard widgets (tasks, reminders) started only after the main data | Third wave of requests (+0.8 s) | Students |
| B10 | Images: logo requested at 1080/2048 px (2 × 40 KB) to show ~180 px; course covers up to 202 KB | Resource timeline | All roles; admin LCP |
| B11 | Admin course grid had no loading state: on phones the footer came into view, then cards pushed it away | CLS 0.55 (admin), 0.58 (Super Admin) on phones | Admin, Super Admin on phones |

## 3. Render infrastructure findings

- **Plan:** not verifiable here (no dashboard access). `render.yaml` declares `plan: starter` and `region: oregon`, but the blueprint may not match the live service. The October audit recorded a **34 s first request**, which is free-tier spin-down behaviour. A Starter instance does not spin down. **Owner check:** Render → service → Settings → Instance type.
- **Cold starts:** none were observed today (the site was warm). If the service is on Free, idle spin-down (after ~15 min without traffic) causes 30–60 s first requests. Upgrading to Starter (the minimum paid tier) removes that. The faster code in this branch does not.
- **Region:** Oregon (declared). For users reached through the Amsterdam edge, as from this machine, each request crosses the Atlantic and most of North America. A **Frankfurt** service would cut roughly 100–150 ms per browser round trip for European and African users (estimate, not measured).
- **Edge caching:** the domain's DNS (Hostinger, `dns-parking.com`) points `forexorbit-academy.top` at Render's address (216.24.57.1), and `www` is a CNAME to `forexorbit-academy.onrender.com`. The Cloudflare in the path is Render's, which does not cache web-service responses (`DYNAMIC`), so first visits download every JS chunk and image from Oregon.
- **Startup:** `server.js` connects to MongoDB and checks community rooms before listening (seen in the local logs). This happens at boot only, not per request.
- **Health check:** `/api/health` does not touch the database (good for the Render health check). `?deep=1` pings MongoDB through the shared pool.
- **CPU/memory/restarts:** not visible without Render metrics. Locally, server work per request is milliseconds; time is dominated by waiting on the network.
- **Custom domain:** changing the domain did not change hosting. The same Render service and region serve both names. `forexorbit-academy.onrender.com/api/health` now returns 404 (that address is disabled, as recorded earlier).

## 4. Backend API findings

- **Session resolution (B3):** `resolveSession` read the session, then the user, then (for Google sessions) the identity, sequentially, on every request. **Fixed:** one aggregation with `$lookup` (section 10).
- **Admin analytics (B4):** ~20 awaited count queries. **Fixed:** all independent counts in one `Promise.all`, then per-course completion (2 waves).
- **Instructor analytics:** read full course, progress and task documents sequentially to use ids and three fields. **Fixed:** two parallel waves with projections.
- **Instructor overview:** already parallel. Its extra waits come from the rate limiter (1 round trip, kept on purpose) and a large progress read returned in two batches. Not changed.
- **Notifications (header):** read the account, then all rooms, then the page, then the unread count. **Fixed:** account and rooms together, then page and count together.
- **Student dashboard:** read the student's name before starting. Certificates and practice trading waited for the progress summary although they do not depend on it. **Fixed:** all three start at once.
- **Sign-in:** read the full user document, including stored photo data, and the browser then asked `/auth/me` for the profile. **Fixed:** projection excludes photo data; the response carries the `/auth/me` profile (one shared function, `lib/account-profile.ts`).
- **Rate limiting:** the shared limiter costs one round trip before reading data. Kept: it must gate the request, and running reads beside it would let refused requests still load the database.
- **Payload:** `/api/admin/users` returns every user (328 KB uncompressed at 1,535 users; it already projects its fields). The old admin page now requests it only when a view needs it. Pagination there remains a recommendation (section 14).
- **Compression:** on in production (Brotli at the edge) and locally.
- **Authorization:** every route keeps its existing `withAuth` roles and checks. No endpoint was merged or widened.

## 5. MongoDB query and index findings

`explain('executionStats')`, local database with production's index set:

| Query | Plan | Keys / docs examined → returned | Time |
|---|---|---|---|
| Notifications page (header) | IXSCAN `perf_notifications_user_recent` | 21 / 21 → 21 | 7 ms |
| Notifications unread count | IXSCAN same | 300 / 300 → count | 7 ms |
| Progress by student | IXSCAN `perf_progress_user` | 1 / 1 | 0 ms |
| Progress by instructor's courses | IXSCAN `perf_progress_course_rank` | 4,591 / 4,591 | 11 ms |
| Lessons by courses | IXSCAN `perf_lessons_course_order` | 35 / 35 | 0 ms |
| Users by role (admin) | COUNT_SCAN `perf_users_role_points` | 1,531 keys, 0 docs | 2 ms |
| Sessions by id | EXPRESS_IXSCAN `_id_` | — | 0 ms |
| Progress created per day (admin trend) | **COLLSCAN** | 4,591 docs | 11 ms |
| Progress active last 7 days (admin) | **COLLSCAN** | 4,591 docs | 10 ms |
| Progress all active (admin total) | **COLLSCAN** | 4,591 docs | 7 ms |
| Users list newest first (admin users) | **COLLSCAN + in-memory SORT** | 1,535 docs | 4 ms |
| Courses by instructor | COLLSCAN | 8 docs | 0 ms |

**Conclusion:** query execution is not the bottleneck. The student, instructor and header queries are index-served. The collection scans are confined to admin analytics and the admin user list. Both are now loaded only when their tab or view opens, and at today's size they cost about 10 ms.

**Proposed indexes: none now.**
- `progress { createdAt: 1 }` would serve the admin enrollment trend. Not proposed yet: an extra write on every enrollment, for a tab opened rarely, at a scan cost of ~10 ms per 5,000 rows. Revisit above ~100,000 progress rows.
- `notifications { userId: 1, read: 1, createdAt: -1 }` would serve the unread count for heavy users. Not proposed yet: the count examined 300 keys in 7 ms. Revisit if users hold thousands of notifications.
- Recorded owner items still stand: index A7 (`assignmentSubmissions`) is defined but recorded as not built in production (`docs/audits/phase-12-instructor-portal.md`).

**Connections:** one shared `MongoClient` per process (`lib/mongo-options.js connectShared`: `maxPoolSize` 50, idle 5 min, 10 s selection timeout), reused by `server.js` and the API routes. No per-request connections were found.

## 6. Frontend bundle and rendering findings

- **First-load JS:** 143–191 kB per route (shared 161 kB), unchanged by this work. The October audit removed the crypto polyfill and moved recharts out of first loads. **Bundle size is not the main problem.**
- **Waterfall:** HTML → JS (~1.1–1.5 s on a first visit in the model) → `/auth/me` → data → widgets. The fixes remove the extra waves after `/auth/me` (sections 7 and 10).
- **Prefetch storm (B5):** fixed by narrowing the middleware matcher.
- **Re-rendering:** the user object is already stable (October audit). The instructor page's extra effect dependency caused duplicate requests rather than heavy rendering, so no memoization was added. Profiling showed network waiting, not render time, dominates.
- **Fonts:** the Google Fonts stylesheet is render-blocking. On a first visit its load (~0.7 s in the model) ends at about the same time as FCP. Self-hosting Inter and Poppins would remove that wait on first visits (the stylesheet is browser-cached for a day). Not done here: it changes how every page's text loads, and fonts would then come uncached from Oregon. Recommended with the edge-cache change (section 15).
- **Third-party scripts:** only Google Fonts loaded on these pages. No ad or analytics scripts appeared in the dashboard timelines.
- **INP:** not measured (no scripted interactions).

## 7. Dashboard-specific findings, all four roles

| Role | Before: what the load waited on | Change | After (desktop, repeat visit) |
|---|---|---|---|
| Student | `/auth/me` → dashboard (1.4 s server) + notifications in parallel → tasks and reminders only after the dashboard | Combined session read; name, certificates and trading start with the summary; tasks and reminders start with the dashboard; notifications in 3 waves instead of 6 | 3.4 s → **2.4 s** |
| Instructor | 12 requests (4 duplicated), instructor analytics 2.2 s, overview 2.1 s; sign-in via `/dashboard` | Duplicates removed; analytics in 2 parallel waves; direct landing after sign-in | 6.2 s → **3.3 s** |
| Admin | 10 requests incl. analytics (3.6 s) and all users (328 KB) on page load; sign-in via `/dashboard`; phone CLS 0.55 | Tab data on demand; consultation-sessions request removed; analytics parallel; direct landing; card skeletons; first covers eager | 5.3 s → **1.8 s** |
| Super Admin | As admin, plus approvals | Same; approvals still load at once (banner) | 5.4 s → **1.8 s** |

Shared: the header's notifications endpoint (every signed-in page) went from 6 sequential database waves to 3. The session check went from 2–3 waves to 1 on every authenticated request. Role routing and every server-side role check are unchanged.

## 8. Caching decisions

- **Nothing user-specific is cached on the server or at a CDN.** Pages and API responses keep `private, no-cache, no-store, must-revalidate`. The page header moved from middleware to `next.config.js` (verified on `/`, `/dashboard`, `/admin`). API responses still get it from middleware.
- **No in-memory or Redis cache was added.** The latency is per round trip, and the fixes remove round trips without the invalidation risks of caching sessions, roles or account status. Revocation, suspension and deletion still take effect on the next request: the session check reads the same records, in one command.
- **Early requests (`lib/early-requests.ts`):** an in-flight promise in the tab's memory, keyed by the signed-in user's id, used once, dropped after 15 s and cleared on sign-out. It is not a cache: the request still goes through the API's session and role checks.
- **Static assets:** `/_next/static` is immutable (1 year) and `/images` cached for a day. Edge caching is not available on Render's edge (section 3).
- **Redis or another paid service:** not introduced and not needed for these fixes.

## 9. Image and asset optimization

| Asset | Before | After |
|---|---|---|
| Logo (`BrandLogo`, both themes) | Requested at 1080 and 2048 px (~40 KB each) to show ~180 px | Declared at its display size (183 × 40): requests 256 and 384 px versions |
| Course covers `public/images/catalog/*.webp` (6) | 563 KB total (largest 202 KB, 1376 px) | 272 KB total (largest 78 KB), 960 px, WebP q70 |
| Admin course grid | All covers lazy, including the first (the LCP element) | First two covers eager |
| `public/images/smd.webp`, `financial-learning-dashboard-devices.webp` | 105 KB and 149 KB | Not referenced by any page; left in place (no runtime cost) |

## 10. Changes implemented

**Backend**
- `lib/session-core.js`: `readSessionRecords` reads the session, account (same projection) and Google identity in **one aggregation** (`$lookup`; `$convert` with `onError: null` for malformed user ids). The decision logic (`decideSession`, Google identity check, revocation side effects) is unchanged. It falls back to the separate reads where `$lookup` is unavailable (test doubles, a role without `find` on a joined collection, MongoDB < 5.0) and stops trying after a non-transient failure. The app role already grants `find` on `sessions`, `users` and `authIdentities`.
- `pages/api/admin/analytics.ts`: one concurrent wave of counts, then per-course completion.
- `pages/api/instructor/analytics.ts`: courses and tasks together (ids only), then lessons, enrollments (4 fields) and completed tasks together.
- `pages/api/notifications/index.ts`: account and rooms together; page and unread count together.
- `pages/api/student/dashboard.ts`, `lib/student-analytics.js`: name, certificates and trading start alongside the progress summary.
- `lib/account-profile.ts` (new): the `/auth/me` profile, used by `pages/api/auth/me.ts` and returned by `pages/api/auth/login.ts`. Sign-in reads the user without stored photo data.

**Frontend**
- `hooks/useAuth.tsx`: sign-in uses the profile in the sign-in answer and falls back to `/auth/me` for an older server. Early requests are cleared on sign-out.
- `lib/login-redirect.ts` `roleHome`, `pages/login.tsx`, `pages/api/auth/google/callback.ts`: each role lands on its own dashboard (navigation only). `/dashboard` still forwards bookmarks.
- `middleware.ts`: matcher `['/api/:path*', '/certificates', '/certificates/:path*']`. The body (CSRF/origin guard, CORS, feature 404s and redirects) is unchanged. `next.config.js` sets the page `Cache-Control`.
- `pages/instructor/dashboard.tsx`: network loads depend on the user only; the course list copy has its own effect.
- `pages/admin/index.tsx`: approvals load at once (Super Admin). Users, analytics, instructors, classes, consultations and news load when their tab, form, dialog or modal opens. The never-displayed consultation-sessions request is removed. Added "Loading users…", card skeletons while courses load, and eager first covers.
- `lib/early-requests.ts` (new), `pages/dashboard.tsx`, `hooks/usePortalResource.ts`, `components/practical/TasksCard.tsx`, `components/RemindersPanel.tsx`: tasks and reminders start with the dashboard.
- `components/BrandLogo.tsx`, `public/images/catalog/*.webp`: section 9.

**Tests**
- `tests/performance-deep.test.js` (new, 14): database-wave counts for admin and instructor analytics against a timed double; query shapes; middleware coverage of disabled features; the page header rule; role landing; the sign-in profile with no password or photo fields; early-request isolation per user; image budgets.
- `tests/integration/session-read-mongo.test.js` (new, real MongoDB): the combined read gives **the same decision as the separate reads** in every case, in one command:
  - valid and Google sessions;
  - suspended, unverified, pending and deleted accounts;
  - a malformed user id and an unknown token;
  - an unlinked Google identity, and revocation.
  - It also checks that no password hash or photo data enters the result.
- Updated: `tests/google-oauth.test.js` (role landing), `tests/auth-rate-limit.test.js` (sign-in profile fields, with explicit no-secret checks; the limiter still runs before the lookup and bcrypt), `tests/practical-tasks-ui.test.js` (new prop). `package.json`: the new unit file added to `npm test`; `test:mongo:session-read` and `test:performance` scripts.

## 11. Before-and-after performance measurements

Same build harness, data, indexes and latency model; only the code differs. Login rows are timed from submitting the sign-in form. LCP does not apply there, because the page is not reloaded.

### Desktop (1440 px), production-modelled, p50 of 5 (p95 shown)

| Role | Visit | Usable p50 before → after | p95 before → after | LCP p50 before → after | API calls | CLS before → after |
|---|---|---|---|---|---|---|
| Student | first | 5.1 s → **3.9 s** (−23 %) | 5.3 s → 5.3 s | 3.0 s → 2.9 s | 6 → 6 | 0 → 0.007 |
| Student | repeat | 3.4 s → **2.4 s** (−30 %) | 3.5 s → 2.6 s | 1.4 s → 1.4 s | 6 → 6 | 0.007 → 0.007 |
| Student | sign-in | 3.8 s → **2.0 s** (−47 %) | 4.5 s → 2.1 s | n/a | 7 → 6 | 0 → 0 |
| Instructor | first | 8.2 s → **5.3 s** (−36 %) | 8.4 s → 5.5 s | 4.0 s → 3.8 s | 12 → 8 | 0.001 → 0.001 |
| Instructor | repeat | 6.2 s → **3.3 s** (−46 %) | 6.5 s → 3.7 s | 2.2 s → 1.6 s | 12 → 8 | 0.001 → 0.004 |
| Instructor | sign-in | 6.5 s → **2.8 s** (−56 %) | 6.7 s → 3.1 s | n/a | 13 → 8 | 0.001 → 0.001 |
| Admin | first | 7.3 s → **3.8 s** (−48 %) | 7.6 s → 4.0 s | 7.8 s → 4.7 s | 10 → 3 | 0 → 0 |
| Admin | repeat | 5.3 s → **1.8 s** (−66 %) | 5.9 s → 1.9 s | 2.6 s → 2.0 s | 10 → 3 | 0 → 0.002 |
| Admin | sign-in | 5.7 s → **1.5 s** (−74 %) | 5.8 s → 1.6 s | n/a | 11 → 3 | 0 → 0 |
| Super Admin | first | 7.4 s → **3.9 s** (−47 %) | 7.7 s → 4.0 s | 8.0 s → 4.7 s | 11 → 4 | 0.044 → 0.032 |
| Super Admin | repeat | 5.4 s → **1.8 s** (−67 %) | 5.5 s → 1.8 s | 2.6 s → 2.1 s | 11 → 4 | 0.044 → 0.034 |
| Super Admin | sign-in | 5.6 s → **1.5 s** (−73 %) | 5.8 s → 1.6 s | n/a | 12 → 4 | 0.044 → 0.043 |

### Phone (390 × 844, 4× CPU slowdown), production-modelled, p50 of 3

| Role | Visit | Usable p50 before → after | p95 before → after | LCP p50 before → after | API calls | CLS before → after |
|---|---|---|---|---|---|---|
| Student | first | 5.7 s → **5.1 s** (−11 %) | 6.5 s → 6.8 s | 5.6 s → 5.5 s | 6 → 6 | 0 → 0 |
| Student | repeat | 3.9 s → **3.2 s** (−18 %) | 3.9 s → 3.3 s | 1.7 s → 2.1 s | 6 → 6 | 0 → 0 |
| Student | sign-in | 4.1 s → **2.7 s** (−33 %) | 4.1 s → 2.9 s | n/a | 7 → 6 | 0 → 0 |
| Instructor | first | 9.1 s → **6.2 s** (−32 %) | 9.4 s → 6.2 s | 2.8 s → 2.9 s | 12 → 8 | 0.073 → 0.075 |
| Instructor | repeat | 6.5 s → **4.1 s** (−37 %) | 7.1 s → 4.2 s | 1.6 s → 2.3 s | 12 → 8 | 0.073 → 0.073 |
| Instructor | sign-in | 6.7 s → **3.5 s** (−48 %) | 6.9 s → 3.7 s | n/a | 13 → 8 | 0.073 → 0.073 |
| Admin | first | 7.4 s → **4.0 s** (−46 %) | 7.8 s → 4.7 s | 7.5 s → 4.5 s | 10 → 3 | **0.552 → 0.001** |
| Admin | repeat | 5.8 s → **2.1 s** (−63 %) | 5.8 s → 2.6 s | 3.3 s → 2.2 s | 10 → 3 | 0.552 → 0 |
| Admin | sign-in | 5.9 s → **1.5 s** (−74 %) | 5.9 s → 1.9 s | n/a | 11 → 3 | 0.552 → 0 |
| Super Admin | first | 7.9 s → **4.4 s** (−44 %) | 8.0 s → 4.8 s | 8.0 s → 5.2 s | 11 → 4 | 0.582 → 0.144 |
| Super Admin | repeat | 5.7 s → **2.8 s** (−51 %) | 5.9 s → 3.0 s | 3.1 s → 2.9 s | 11 → 4 | 0.581 → 0.143 |
| Super Admin | sign-in | 5.9 s → **1.9 s** (−67 %) | 6.0 s → 2.0 s | n/a | 12 → 4 | 0.581 → 0.143 |

With n = 3, p95 is the slowest run. The student phone first-visit p95 (6.8 s) is one slow run, not a regression in the median. LCP on some phone repeat rows moved within run-to-run noise (±0.4 s at n = 3).

### Endpoints after

The per-endpoint "after" run did not complete. The local MongoDB, database relay and TLS relay were stopped by the system on low memory during that phase, and were not restarted without approval. The changed endpoints' wave counts are verified instead by `tests/performance-deep.test.js`: admin analytics 2 waves (was 20), instructor analytics 2 (was 12; 5 sequential reads plus result batches). The session read is verified as one command by the real-MongoDB test (was 2–3). In production terms, each removed wave is about 150 ms.

### Against the targets

| Target | Result (model) |
|---|---|
| Initial meaningful content < 2 s | FCP 0.6–1.2 s in every case (before and after) |
| Warm dashboard usable < 2 s | **Met for admin and Super Admin** (1.8 s desktop); student 2.4 s, instructor 3.3 s. Not met for every role while every request costs ~360 ms + ~150 ms per database wave |
| Sign-in → usable | 1.5–2.8 s desktop (was 3.8–6.5 s) |
| LCP ≤ 2.5 s | Met on desktop repeat visits for every role. First visits 2.9–4.7 s: not met (JS and images come uncached from Oregon) |
| INP ≤ 200 ms | Not measured |
| CLS ≤ 0.1 | Met everywhere except **Super Admin on phones (0.14)** (section 13) |
| Minimal sequential requests | Waves removed (sections 7 and 10); duplicates 0 |

## 12. Tests executed and results

| Suite | Result |
|---|---|
| `npm test` (full unit suite, 1,471 tests) | **1,470 pass, 1 fail**: `phase-11` "routes: a request cannot name another student", the known date-dependent failure that also fails on `origin/master` |
| `tests/performance-deep.test.js` (new) | 14/14 |
| `tests/integration/session-read-mongo.test.js` (new, MongoDB 9.0) | 2/2 |
| `tests/integration/account-revocation-mongo.test.js` (existing, MongoDB 9.0) | 4/4 |
| `tests/google-oauth.test.js`, `tests/secure-sessions.test.js`, `tests/session-binding.test.js`, `tests/auth-rate-limit.test.js`, `tests/practical-tasks-ui.test.js` | All pass |
| `npx tsc --noEmit` | Pass |
| `npx next build` | Pass; first-load JS unchanged (143–191 kB) |
| `next lint` on changed files | No errors (existing style warnings only) |
| Header check on the built app | `/`, `/dashboard`, `/admin`: no-store; `/api/*`: no-store; chunks immutable; images and manifest unchanged; `/certificates` still redirects |
| Browser measurements | Section 11; Lighthouse itself was not run (equivalent metrics collected through DevTools) |

## 13. Remaining bottlenecks

1. **Distance (B1, B2)**: ~360 ms per browser request and ~150 ms per database wave remain. These now dominate every number above.
2. **First visits**: JS and images are downloaded uncached from Oregon (no edge cache). LCP 2.9–4.7 s.
3. **Super Admin phone CLS 0.14**: the pending-approvals banner appears above the tabs after its request returns and pushes the page down. Fix: reserve its space or place it in an overlay. Not done in this pass, so it could be measured.
4. **Instructor dashboard**: still 8 requests, with `/api/instructor/overview` at 2 s of server time (rate limiter plus a large progress read in two batches). A single instructor summary endpoint, or projecting less, would help.
5. **Student first visit on phones** (5.1 s): JS execution at 4× CPU plus the waterfall. Self-hosted fonts and edge caching would help most.
6. **Old admin page** (`/admin`, 1,900 lines): the user list is unpaginated (328 KB at 1,535 users). The Phase 13 portal pages are the long-term replacement.
7. **Admin analytics collection scans**: fine at today's size; index or pre-aggregate above ~100,000 progress rows.

## 14. Production recommendations (code, no infrastructure)

- Ship this branch after review (no data, index or environment change is needed). The session read falls back automatically if the database role or version cannot run `$lookup`.
- Next code steps, in order: reserve the approvals banner space; self-host the two fonts (with edge caching); paginate the old admin user list; a single instructor summary endpoint.

## 15. Required infrastructure changes (owner decisions; nothing was changed)

| # | Action | Why | Expected effect | Cost |
|---|---|---|---|---|
| I1 | **Confirm the Render plan** (Settings → Instance type). If Free, move to Starter | Free spins down after ~15 min idle (the October audit saw a 34 s first request) | No cold starts | Starter is the minimum paid tier (check Render's current price) |
| I2 | **Put Render and Atlas in the same region**: check the Atlas cluster's region (Atlas → Database → cluster → region) against Render's | One database ping costs ~150 ms; same-region is ~1–2 ms | Each database wave ~150 ms faster; a typical authenticated request ~150–300 ms faster | Region move or migration; plan it with a backup (`docs/audits/production-database-runbook-indexes-and-role.md`) |
| I3 | **Choose the region nearest the users** (Frankfurt for Europe/Africa) for both, if the audience is there | ~360 ms per browser request today from this machine | Roughly 100–150 ms less per request (estimate) | A new Render service in that region, or a region change; DNS update |
| I4 | **Edge-cache static files**: proxy the domain through a CDN the owner controls (for example Cloudflare's free plan) with a cache rule for `/_next/static/*` and `/images/*` only | Render's edge does not cache (`DYNAMIC`) | First-visit JS and images from a nearby edge | DNS change; pages and `/api` must stay uncached (they send no-store) |

I2 and I4 give the largest gains for the least money. None of them were performed.
