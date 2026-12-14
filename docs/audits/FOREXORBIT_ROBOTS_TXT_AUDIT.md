# ForexOrbit Academy: robots.txt audit

Date: 14 December 2026
Branch: `feat/seo-foundation` (worktree `forexorbit_academy-seo`), on top of `origin/master` 7aaf58e
Status: **verified and simplified locally; not committed, pushed or deployed.** No production environment
variable or data was changed.

Trigger: Search Console showed "No robots.txt file" for https://forexorbit-academy.top, while the sitemap was
processed (17 URLs discovered) and the home page and `/courses` were indexed.

---

## 1. Root cause

**`robots.txt` is not missing, in the code or in production.** On 14 December 2026, production returned it
correctly to Googlebot's user agent:

| Request | Result |
|---|---|
| `GET https://forexorbit-academy.top/robots.txt` (Googlebot UA) | **200**, `Content-Type: text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`, no `X-Robots-Tag` |
| `HEAD https://forexorbit-academy.top/robots.txt` | **200**, `text/plain` |
| `http://forexorbit-academy.top/robots.txt` | 301 → `https://forexorbit-academy.top/robots.txt` |
| `https://www.forexorbit-academy.top/robots.txt` | 301 → `https://forexorbit-academy.top/robots.txt` |
| `http://www.forexorbit-academy.top/robots.txt` | 301 → `https://www.…` → 301 → apex |

How it is served: `next.config.js` rewrites `/robots.txt` to `/api/seo/robots`
(`pages/api/seo/[file].ts`), which returns `robotsTxt(SITE_ORIGIN)` from `lib/seo.js`. It needs no database and
cannot fail on one. It has existed since Phase 15 (commit 5913cba, 22 November 2026). There is no `public/robots.txt`
that could shadow or contradict it.

So the message cannot come from the current site. It describes Google's **last fetch** of the file, which is what
Search Console's robots.txt report shows. Google refetches robots.txt about once a day. The likely explanations, in order:

1. **The report had not caught up.** A newly added property shows the state before Google's first robots.txt fetch
   for it. "Discovered 17 URLs" also matches the sitemap before the 7aaf58e deploy (no preview URLs), so Search
   Console's view was from that earlier crawl.
2. **A different host row.** A Domain property lists robots.txt per host (`https://`, `http://`, `www`). Every
   variant redirects to the apex file, which Google follows. Make sure you are reading the
   `https://forexorbit-academy.top/` row.
3. **A failed fetch while the free Render instance was waking up**, or during the sitemap timeouts before 7aaf58e.
   Search Console normally reports a failure as "Not fetched" rather than "no file", so this is the least likely.

**What to do in Search Console:** Settings → **robots.txt** → open the report → for
`https://forexorbit-academy.top/robots.txt` choose **⋮ → Request a recrawl**. Within a day the row should show
**Fetched**, with the file below.

---

## 2. What changed

The file is now written in the form you asked for: **`Allow: /`**, then only what must stay out. The 12
per-page `Allow:` lines (`/courses`, `/about`, …, `/login`, `/signup`) were redundant once `Allow: /` is present,
so they are gone. Crawler behaviour is unchanged; a test checks this against Google's matching rules.

| File | Change |
|---|---|
| `lib/seo.js` | `robotsTxt()` emits `Allow: /` instead of one `Allow` per public page; comment explains the rules |
| `tests/seo.test.js` | Robots test updated. **New:** a Google-style rule matcher (longest match wins; `*`; ties go to Allow) run over public pages, rendering assets and private routes. A check that every route in `pages/` is classified (public, noindex, or private). An HTTP-level handler test (200, `text/plain`, HEAD, 405 for other methods, no database needed, sitemap still served). |
| `docs/audits/FOREXORBIT_ROBOTS_TXT_AUDIT.md` | This report |

No change to `next.config.js`, routing, authentication, environment variables or deployment.

---

## 3. Final robots.txt

```
User-agent: *
Allow: /
Allow: /api/course-images/
Disallow: /api
Disallow: /admin
Disallow: /instructor
Disallow: /dashboard
Disallow: /student-dashboard
Disallow: /settings
Disallow: /notifications
Disallow: /announcements
Disallow: /progress
Disallow: /profile
Disallow: /payments
Disallow: /certificates
Disallow: /badges
Disallow: /leaderboard
Disallow: /community
Disallow: /consultations
Disallow: /ai-assistant
Disallow: /onboarding
Disallow: /demo-trading
Disallow: /builder
Disallow: /saved
Disallow: /courses/*/lessons/

Sitemap: https://forexorbit-academy.top/sitemap.xml
```

(Exactly as served by the local production build; 25 rules, about 0.6 KB.)

---

## 4. Route protection decisions

Every page route in `pages/` (78 routes) falls into one class; the new test fails if a future page does not.

| Class | Routes | robots.txt | Page header | Data |
|---|---|---|---|---|
| **Public, indexable** | `/`, `/courses`, `/courses/<slug>`, `/courses/<slug>/preview`, `/about`, `/how-it-works`, `/pricing`, `/help`, `/support`, `/legal`, `/privacy`, `/terms` | allowed | none (index) | public data only |
| **Account pages** | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | **allowed on purpose**: a crawler must fetch a page to see its noindex | `X-Robots-Tag: noindex, follow` + meta robots | forms only |
| **Private** | `/dashboard`, `/student-dashboard/*`, `/instructor/*`, `/admin/*` (Admin and Super Admin), `/builder/*`, `/settings/*`, `/profile`, `/progress`, `/payments`, `/certificates`, `/badges`, `/leaderboard`, `/notifications`, `/announcements`, `/community/*`, `/consultations/*`, `/ai-assistant`, `/onboarding`, `/demo-trading`, `/saved`, `/courses/<id>/lessons/*` | disallowed | `X-Robots-Tag: noindex, nofollow` | **every API behind them requires a session (401 without one)** |
| **API** | `/api/*` | disallowed, except `/api/course-images/` | `noindex, nofollow` | own auth per route |

**robots.txt is not the protection.** Checked live on production:

- Private page shells (`/dashboard`, `/admin`, `/instructor/dashboard`, `/settings/communication`,
  `/courses/<slug>/lessons/<id>`, `/builder/<id>`, `/saved`, `/progress`) return the app shell with
  `X-Robots-Tag: noindex, nofollow` and **no user data**. Data loads only from the API after sign-in.
- Their APIs refuse anonymous requests: `/api/student/dashboard`, `/api/admin/users`, `/api/auth/me`,
  `/api/progress`, `/api/instructor/overview` → **401**.
- Full lesson content stays behind `GET /api/lessons/<id>`, with session, enrolment and role checks (unchanged).

**Not blocked, so Google can render pages:** `/_next/static/*` (scripts and styles), `/_next/image`, `/images/*`,
`/icons/*`, `/brand/*`, `/favicon.svg`, `/manifest.json`, `/api/course-images/*` (course covers and lesson
illustrations), `/sitemap.xml`, `/robots.txt`. Fonts load from Google Fonts. The public pages are server-rendered,
so disallowing `/api` does not hide their content. The browser-side refresh of the course list is not needed to
see it.

**Kept as private (owner may revisit):** `/certificates`. Certificates are not advertised (the feature flag is off).
If public certificate verification pages are added later, give them their own public path and add it here.

---

## 5. Test results

| Check | Result |
|---|---|
| `npm test` | **1542 / 1543.** The one failure ("routes: a request cannot name another student") is the known date-dependent test; it fails the same way on unmodified `origin/master`. |
| `tests/seo.test.js` | All pass, including the 3 new robots tests |
| TypeScript (`tsc --noEmit`) | Pass |
| Production build | Pass |
| Local production server (throwaway DB), Googlebot user agent | `GET /robots.txt` **200** `text/plain; charset=utf-8`, content as in section 3, no `X-Robots-Tag`. `HEAD` **200**. `/sitemap.xml` **200** `application/xml` in 0.09 s, 24 URLs. Public pages (`/`, `/courses`, a course, a preview, `/about`) **200** with no noindex header. |
| Rule check (Google matching) | 31 public pages and assets allowed; 27 private pages and APIs blocked |
| Production, before this change | robots.txt 200 `text/plain` on the apex domain; other hosts 301 to it; private APIs 401 |

Validation points from the brief:

1. `GET /robots.txt` returns 200: yes, in production today and in the new build.
2. Plain text with the correct content type: `text/plain; charset=utf-8`.
3. Googlebot can retrieve it: yes, fetched with Googlebot's user agent; not blocked by any header or rule.
4. Sitemap URL correct: `https://forexorbit-academy.top/sitemap.xml`, on the canonical origin.
5. Sitemap intact: 200 `application/xml`; it still answers (static pages) when the database is down.
6. No public SEO page blocked: covered by the rule-matcher test and the live checks.
7. Private routes protected: noindex headers, disallow rules, and 401 from their APIs.

---

## 6. Deployment requirements

- **No environment variable is needed.** robots.txt and the sitemap use the fixed canonical origin
  `https://forexorbit-academy.top` (`lib/seo.js` `SITE_ORIGIN`), not `APP_ORIGIN`.
- **Deploy:** a normal Render deploy of the branch (after your approval to commit and push). The production site
  already serves a valid robots.txt, so this change is a simplification, not an outage fix. Nothing has to happen
  before Search Console can fetch the current file.
- **After deploy:** open https://forexorbit-academy.top/robots.txt and check that it starts with
  `User-agent: *` / `Allow: /`. Then in Search Console go to Settings → robots.txt → **Request a recrawl**, and
  check again the next day.
- **Keep it reachable:** the free Render instance sleeps. A robots.txt fetch that lands on a cold start can be slow.
  Google retries, but a paid instance (no sleep), as recommended in the performance audit, removes that risk.
- This worktree also holds the uncommitted preview-performance changes (section 18 of
  `FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md`). They would ship in the same push unless you ask to
  split them.
