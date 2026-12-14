# ForexOrbit Academy: comprehensive SEO audit and implementation

Date: 14 December 2026
Branch: `feat/seo-foundation` (worktree `forexorbit_academy-seo`), from `origin/master` 3e22c94
Status: **implemented and verified locally; not committed, pushed or deployed.** No production database
record, environment variable or `settings.json` was changed.

Production domain: https://forexorbit-academy.top

---

## Summary

The most important finding was that **search engines could not see a single course page.** Every
`/courses/<id>` URL rendered a loading spinner on the server, then sent anonymous visitors (and
Googlebot) to the sign-in page. The sitemap still listed all seven course pages, so Google was told to
index URLs that showed only a sign-in wall.

The second finding was that **the live sitemap does not load.** `https://forexorbit-academy.top/sitemap.xml`
did not answer within 150 seconds; the API route behind it once reset the connection. Search Console would
report it as unreachable.

Both are fixed on this branch, along with unique metadata for every public page, canonical URLs, Open
Graph and X cards, JSON-LD structured data, a pre-rendered course catalogue, crawlable course images,
noindex on account pages, and two broken links.

| | Before (production today) | After (this branch, local production build) |
|---|---|---|
| Course pages a crawler can read | 0 of 7 (sign-in wall) | 7 of 7, server-rendered |
| `/sitemap.xml` | timed out after 150 s | 200 in 0.07 s (cached for an hour, time-limited preview lookup) |
| Public pages sharing the same title | 10 of 12 | 0 |
| Canonical URLs | preview pages only | every indexable public page |
| Open Graph / X cards | preview pages only (partial) | every public page, with a 1200×630 brand image |
| Structured data | none | Organization, WebSite, Course, BreadcrumbList, ItemList, LearningResource |
| Catalogue (`/courses`) HTML | empty skeleton; list loaded in the browser | the full course list and links in the HTML |
| Duplicate `<meta name="description">` | on the preview page | none |
| Course cover images | blocked by `Disallow: /api` | `Allow: /api/course-images/` |
| Broken internal links | 2 (on `/legal`) | 0 across 26 crawled public URLs |

---

## 1. Initial SEO audit findings

The codebase was inspected before any change. I also ran read-only GET requests against production.

### Live production checks (14 Dec 2026)

- `robots.txt`: served correctly. It blocks private areas but also blocks `/api`, so it blocks
  `/api/course-images/*`, which is where every course cover and lesson illustration is served from.
- `sitemap.xml`: **timed out** (60 s, 150 s; the direct API route reset the connection after 7 s).
  `/api/courses/previews` also timed out, while `/api/courses` answered in about 1 s. Both failing routes
  call `listPublicPreviews`, which read **every lesson body of every public course** to find which courses
  have a free preview. That is the root cause (fixed in section 3).
- Titles: `/`, `/courses`, `/about`, `/help`, `/privacy`, `/terms`, `/legal`, `/support`, `/login`,
  `/signup` all served the site default title "ForexOrbit Academy: learn forex trading with a simulated
  market" and the same description. Only `/pricing` and `/how-it-works` had their own.
- `/courses/<id>`: 4.4 KB of HTML with the title as the site default and the text "Loading course...",
  followed by a client-side redirect to `/login`.
- `/courses/<id>/preview`: server-rendered with a canonical URL, but with **two** description tags
  (site default + its own) and "FX Orbit Academy" in the title.
- Hosts: `http://` and `www.` both 301 to `https://forexorbit-academy.top/`; `/courses/` 308s to
  `/courses`; `forexorbit-academy.onrender.com` is disabled (404). There are no duplicate hosts.
- Unknown paths return a real 404.
- Response headers: page HTML is `private, no-cache, no-store` (intentional, Phase 7); private areas already
  send `X-Robots-Tag: noindex, nofollow`.
- Published catalogue: 7 courses (Forex Trading Fundamentals, Technical Basics, Technical Analysis,
  Trading Strategies, Algorithmic Trading & Automation, Professional Forex Trading, How to Spot Forex Scams).

### Codebase findings

| Area | Finding |
|---|---|
| Rendering | Next.js 15 pages router behind a custom Node server (`server.js`) on Render. The landing page uses `getStaticProps` with regeneration; preview pages use `getServerSideProps`; every other page was statically optimised with client-side data. |
| Course pages | `pages/courses/[id].tsx` was a purely client page: it fetched the course from the authenticated API and redirected visitors to sign in. |
| Catalogue | `pages/courses/index.tsx` fetched courses in the browser; the HTML held only skeletons. |
| Metadata | One default title/description in `_app.tsx`; `<Head>` on 3 pages; no canonical except previews; no Open Graph except a partial set on previews; no JSON-LD anywhere. |
| robots / sitemap | Phase 15 `lib/seo.js` + `pages/api/seo/[file].ts`. Sound approach, but: `lastmod` was "today" for static pages (not reliable); `<priority>` (ignored by Google); `/forgot-password` and `/reset-password` disallowed (so their noindex could not be seen); `/builder` and `/saved` missing from private prefixes. |
| Images | Landing images already had width/height, alt text, `fetchpriority` on the hero and lazy loading below the fold. Course covers use the existing `CourseCover` component. |
| Internal links | Footer and landing link to the main pages. Course cards link to course pages (which were walls) and previews. The preview page did not link to its own course page. `/legal` linked to `/legal/privacy-policy` and `/legal/terms-of-service`, which do not exist. |
| Educational content | No blog or article section. Educational text lives in course lessons (private) and the free previews (public). |
| Analytics / consent | No analytics or tag manager is installed. Ads (PropellerAds/AdSense) appear only inside free lessons and demo tasks, not on public marketing pages. There is no consent banner, because nothing non-essential runs on public pages. |
| Brand name | The site text and domain say "ForexOrbit Academy"; the logo image reads "FX Orbit Academy"; a few `aria-label`s say "FX Orbit Academy home". |

### Indexability before the change

| Page | Status before |
|---|---|
| `/`, `/about`, `/how-it-works`, `/pricing`, `/help`, `/support`, `/legal`, `/privacy`, `/terms` | Indexable, mostly with duplicate metadata |
| `/courses` | Indexable but almost empty HTML |
| `/courses/<id>` (7) | **Not crawlable**: sign-in wall, yet listed in the sitemap |
| `/courses/<id>/preview` (6) | Indexable, duplicate description |
| `/login`, `/signup` | Indexable (not wanted) |
| Dashboards, portals, admin, settings, lessons, API | Correctly disallowed and noindex |

---

## 2. Existing rendering architecture, and the strategy chosen

Next.js pages router, custom Node server, deployed on Render with Render's Cloudflare in front (no edge
caching of HTML). No SSR framework change was needed. The strategy uses what the app already does on the
landing page:

- **Incremental static regeneration (ISR)** for public pages that need data: the server renders the page
  once, keeps it, and refreshes it in the background.
  - `/courses` (catalogue): regenerated at most every 120 s.
  - `/courses/<id>` (public course page): rendered on the first request (`fallback: 'blocking'`), then
    regenerated at most every 300 s. Nothing is built ahead of time, because there is no database at build time.
- **Server-side rendering** stays for `/courses/<id>/preview`.
- **Static** for the info pages; their metadata is now in the static HTML.

This gives crawlers complete HTML without running JavaScript. It also makes these pages faster for real
visitors (see section 13). The browser-side `Cache-Control: no-store` header on HTML is unchanged, so
deploys still never serve stale chunks.

---

## 3. Technical SEO improvements

| Change | Where |
|---|---|
| One canonical origin constant (`https://forexorbit-academy.top`) used by canonical URLs, Open Graph URLs, robots and the sitemap, so they can never disagree. | `lib/seo.js` `SITE_ORIGIN` |
| `canonicalUrl()` strips query strings, fragments, duplicate and trailing slashes. This covers filter and `utm` parameters, `?ref=` invite links and `?next=` links. | `lib/seo.js` |
| `<Seo>` component: title, description, robots, canonical, Open Graph, X card, JSON-LD. Every tag has a `key`, so it **replaces** the `_app.tsx` default instead of duplicating it. | `components/Seo.tsx` |
| Unique metadata registry for static pages. | `lib/seo.js` `PAGE_SEO` |
| Public course page for visitors (ISR) and catalogue pre-rendering. | `pages/courses/[id].tsx`, `components/course/PublicCourseView.tsx`, `lib/public-course.js`, `pages/courses/index.tsx` |
| **Sitemap fix.** `listPublicPreviews` now reads every lesson's outline fields (title, order, module), then the bodies of only the candidate lessons: the first three in course order, or the one the instructor pinned. The result is identical by construction, and a test asserts it. The sitemap route also caches for an hour, shares one build between concurrent requests, and gives the preview lookup 8 s; without it the sitemap still lists every course page. | `lib/lesson-preview.js` `findPreviewSources`, `pages/api/seo/[file].ts` |
| Not-a-course-id URLs (`/courses/zzz`) now return a real 404 instead of a loading screen. A valid id that is not public (draft, archived) keeps the member behaviour and is marked `noindex, nofollow`. | `pages/courses/[id].tsx` |
| Course cover and lesson images crawlable: `Allow: /api/course-images/` (the longer rule wins over `Disallow: /api`). | `lib/seo.js` |

The `/api/courses/previews` endpoint the catalogue uses benefits from the same `listPublicPreviews` fix.
It was also timing out in production.

---

## 4. Pages made indexable

| URL | How |
|---|---|
| `/courses/<id>` for every published, public course (7 today) | New server-rendered public view |
| `/courses` | Now pre-rendered with every course and link |

Every other public page was already indexable. It now has its own metadata.

---

## 5. Pages deliberately excluded from indexing

| Pages | Mechanism |
|---|---|
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | `X-Robots-Tag: noindex, follow` + `<meta name="robots" content="noindex, follow">`; **not** disallowed in robots.txt (so crawlers can see the noindex); not in the sitemap. |
| `/dashboard`, `/student-dashboard`, `/instructor/*`, `/admin/*`, `/builder/*`, `/settings/*`, `/profile`, `/progress`, `/payments`, `/certificates`, `/badges`, `/leaderboard`, `/notifications`, `/announcements`, `/community`, `/consultations`, `/ai-assistant`, `/onboarding`, `/demo-trading`, `/saved`, `/api/*` | robots.txt `Disallow` + `X-Robots-Tag: noindex, nofollow` (`/builder` and `/saved` added on this branch). |
| `/courses/<id>/lessons/*` (full lessons) | robots.txt `Disallow` + `noindex, nofollow`. |
| `/courses/<id>` for a course that is not published and public | `<meta name="robots" content="noindex, nofollow">`; no public content is rendered. |

robots.txt and noindex are not access control. Every private page and API keeps its own session, role
and enrolment checks; none of them was changed.

---

## 6. Metadata implementation

Verified against the local production build (`curl`, HTML as served):

| Page | Title | Canonical | Robots |
|---|---|---|---|
| `/` | ForexOrbit Academy: forex trading courses and a simulated practice market | `/` | index |
| `/courses` | Forex trading courses, beginner to advanced \| ForexOrbit Academy | `/courses` | index |
| `/courses/<id>` | `<Course title>: <level> forex course \| ForexOrbit Academy` (e.g. "Forex Trading Fundamentals: beginner forex course \| ForexOrbit Academy") | `/courses/<id>` | index |
| `/courses/<id>/preview` | `<Lesson title>: free preview from <Course> \| ForexOrbit Academy` | `/courses/<id>/preview` | index |
| `/about` | About us \| ForexOrbit Academy | `/about` | index |
| `/how-it-works` | How it works \| ForexOrbit Academy | `/how-it-works` | index |
| `/pricing` | Pricing \| ForexOrbit Academy | `/pricing` | index |
| `/help` | Help centre \| ForexOrbit Academy | `/help` | index |
| `/support` | Contact us \| ForexOrbit Academy | `/support` | index |
| `/legal` | Legal information \| ForexOrbit Academy | `/legal` | index |
| `/privacy` | Privacy policy \| ForexOrbit Academy | `/privacy` | index |
| `/terms` | Terms of service \| ForexOrbit Academy | `/terms` | index |
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | own titles | none | noindex, follow |

- Every page has exactly one description, written from what the page itself says. Course descriptions come
  from the course's own summary or description. A short one gains real facts (level, lesson count, "free
  course"), never invented ones. The pricing description includes the real price label from `lib/course-price.js`.
- A test checks that titles and descriptions are unique, within display length, and contain no unsupported
  claims ("best", "#1", "guaranteed", student counts).
- Open Graph image: course pages use the course cover. Other pages use a new 1200×630 brand card
  (`public/images/og/forexorbit-academy-og.png`), rendered from the existing logo and brand colours.

---

## 7. Sitemap and robots.txt

**robots.txt** (generated, `GET /robots.txt`): `Allow` for the public pages and `/api/course-images/`,
`Disallow` for private prefixes and `/courses/*/lessons/`, then
`Sitemap: https://forexorbit-academy.top/sitemap.xml`. Every line is checked to be a valid directive.

**sitemap.xml** (generated, `GET /sitemap.xml`), verified locally:

- 10 static public pages (no `lastmod`, because no reliable date exists; "today" was misleading).
- Every published, public course page, with `lastmod` from the course's stored `updatedAt` when present.
- Every free preview page, with the same `lastmod`.
- No account pages, private pages, drafts, query strings or duplicates. `<priority>` dropped.
- Answered in 0.07 s locally (a 1-hour in-process cache; a cold build reads two small queries).

---

## 8. Structured data

JSON-LD, one `@graph` per page, serialised with `<`, `>` and `&` escaped so it can never close its
`<script>` tag (tested). Only facts the page shows are included.

| Page | Types |
|---|---|
| `/` | `EducationalOrganization` (name, alternate name "FX Orbit Academy" as on the logo, URL, logo, the public support email), `WebSite` |
| `/courses` | `ItemList` of course URLs, `BreadcrumbList` |
| `/courses/<id>` | `Course` (name, description, URL, provider, language, level, image, `teaches` from objectives, prerequisites, topic, syllabus sections from module and lesson titles, `isAccessibleForFree` only for the free course), `BreadcrumbList` |
| `/courses/<id>/preview` | `LearningResource` (the preview, part of its `Course`), `BreadcrumbList` |

**Deliberately not published:** prices or `offers`, ratings, reviews, enrolment or student counts,
instructor names or credentials, certificates, awards, `sameAs` social profiles. None of these is public,
verified fact today.

**Rich-result eligibility:** Google's "Course info" rich result requires `offers` and `hasCourseInstance`.
These pages do not qualify until the owner decides to publish the course price on each course page (it is
already public on `/pricing`). The markup is valid schema.org and still helps Google understand the pages.
Breadcrumb rich results should be eligible.

**Validation:** every block was parsed and checked in tests and against the served HTML. The Google Rich
Results Test and the Schema.org validator need a public URL, so run them after deploy (section 14).

---

## 9. Course SEO improvements

Every public course page now has, from the course's own stored fields only:

- A unique title and description (section 6), and the existing descriptive URL `/courses/<id>` (see "slugs" in section 16).
- One `<h1>` (the course title), then `<h2>` sections: About this course, What you will learn, Before you start, Course outline, More forex courses.
- The course's summary, description (HTML converted to plain paragraphs on the server), learning objectives, prerequisites, estimated hours, level and category.
- The curriculum outline: **module and lesson titles only**, which the free preview page already makes public. A lock icon marks lessons that need an account; the preview lesson links to its preview.
- Calls to action: "Create an account to enroll" (or "Create a free account to start" for the free course), sign in, "Read a free lesson", and a link to pricing with accurate wording ("Enrolling is free. Paid lessons show the course price before you pay.").
- Up to three related courses: same category first, then same level.
- Breadcrumbs (visible and in JSON-LD) and `Course` structured data.

What the public course page **never** reads or shows: lesson bodies, lesson descriptions, quizzes,
videos, files, prices, enrolment counts, instructor identity or ratings (`lib/public-course.js`; asserted in
`tests/seo.test.js` with marker strings that must not appear).

**Signed-in students** still get the member view on the same URL: lessons with their server-decided lock
state, progress, enrolment and payment. Verified in a browser with a local test student: the member view
rendered ("Course lessons", "Enroll Now"), with no public view and no exceptions. Instructors and admins are
still redirected to the course builder.

**Free previews:** each preview page now links to its parent course (breadcrumb), and the course page
links to its preview. Each has its own canonical URL and structured data. Previews still show only the
server-cut opening of one lesson (`lib/lesson-preview.js`, unchanged rules).

---

## 10. Educational content strategy

**Audit:** there is no article section. The only public educational text is the six free lesson previews
and the course descriptions. Lesson content is private by design and must stay so.

**I did not publish any articles.** Generating them would risk thin or inaccurate content, and the brief
asks for a proposal first. The proposal:

### Topic clusters (pillar → supporting articles → course)

| Pillar | Supporting articles | Links to |
|---|---|---|
| Forex trading for beginners | What is forex trading? · How currency pairs work · Pips and lot sizes · Spreads and costs · Forex market sessions (UTC times) · Leverage and margin | Forex Trading Fundamentals; Technical Basics |
| Technical analysis | Reading candlesticks · Support and resistance · Trends and market structure · Price action basics · Indicators: what they can and cannot do | Technical Basics; Technical Analysis |
| Risk management | Position sizing · Stop-loss placement · Risk : reward · Drawdown and recovery maths | Trading Strategies; Fundamentals |
| Trading psychology | Discipline and routine · Keeping a trading journal · Overtrading | Trading Strategies; Professional Forex Trading |
| Staying safe | Recognising forex scams · Checking a broker's licence · "Guaranteed returns" red flags | How to Spot Forex Scams (free) |

### Editorial rules

- One article per search intent; no near-duplicates. Roughly 800 to 1,500 words, with an original chart or
  worked example (the course PNG chart style).
- International framing (UTC session times, no single-country focus), short sentences, and the risk notice
  (following the existing lesson-writing preferences).
- Reviewed by a named instructor before publishing. Show "reviewed by" only with the instructor's consent and real credentials.
- Each article links to its pillar, to one or two related articles and to the most relevant course or free
  preview. No article repeats a lesson wholesale.

### Content-management approach

The cheapest sound option is an **articles collection edited in the existing course builder's block editor**:
the same `LessonBlocks` renderer, an `articles` collection, a draft/published status reusing
`lib/course-lifecycle.js`, ISR pages at `/learn/<slug>`, an `Article` JSON-LD node and automatic sitemap
entries. It needs an owner decision and its own small project: schema, admin permissions, an index, and
`/learn` in robots and the sitemap.

---

## 11. Internal linking improvements

| From | To | Anchor |
|---|---|---|
| Course page | Home, Courses (breadcrumb) | "Home", "Courses" |
| Course page | Its free preview | "Read a free lesson: <lesson title>", "Free preview" on the outline row |
| Course page | Up to 3 related courses | each course's title |
| Course page | Catalogue, pricing, sign-up, sign-in | "See every course", "See pricing", "Create an account to enroll" |
| Preview page | Its course page (new) | the course title in the breadcrumb |
| Catalogue | Every course (now in the HTML) | course title |
| `/legal` | `/privacy`, `/terms` (fixed; were 404s) | document names |

**Crawl check:** starting from `/`, a crawler following public internal links reached 26 public URLs.
All returned 200, with no broken links. Links into private areas (footer "Dashboard", "Community") were
not followed; they are disallowed and noindex.

---

## 12. Image optimisation

- Landing images already meet the brief: descriptive alt text, explicit width/height, a high-priority hero,
  lazy loading below the fold, WebP. I made no change there.
- Course covers on the public course page reuse `CourseHeroCover`/`CourseCover` (marked priority, as on
  the member page).
- Course and lesson images are now crawlable (`Allow: /api/course-images/`). They keep
  `X-Robots-Tag: noindex` through the `/api` header rule, so they will not appear as standalone Google
  Images results. That is a conservative default; owner decision in section 16.
- New `public/images/og/forexorbit-academy-og.png` (1200×630 PNG, 194 KB) for social previews.
- I added no image library (`sharp` is not installed, and the brief rules out new dependencies).

---

## 13. Performance findings

- **Time to first byte for course pages:** locally, a cached course page answered in about 0.06 s and the
  catalogue in 0.03 s. In production today a course URL takes 15 s to return a spinner (cold Render free
  instance plus the Oregon to Paris database round trip noted in the deep performance audit). After
  deploy, the first request per course per 5 minutes pays the database cost; the rest are served from
  the ISR cache.
- **Sitemap and preview list:** reduced from "every lesson body of every course" to "every lesson's outline
  plus at most three lesson bodies per course". This removes the timeout. It also removes a likely memory
  spike on the 512 MB free instance, which may explain the connection reset.
- **Catalogue LCP:** course cards are in the first HTML, not loaded after hydration.
- **Bundle size:** shared first-load JS is unchanged at 162 kB. The course page adds the small
  `PublicCourseView` component.
- **CLS:** the public course page uses the same cover component and fixed aspect ratios as the member page.
  Measured at 390 px and 1366 px, there is no horizontal overflow on the course, catalogue or preview pages.
- **Not changed:** Google Fonts still load from `fonts.googleapis.com` (render-blocking CSS). Self-hosting
  Inter and Poppins would save one connection; it is a separate change.
- **Lighthouse was not run.** No Lighthouse binary is installed and the brief rules out new dependencies.
  Run PageSpeed Insights on the deployed URLs (section 14) for field and lab numbers. Rendering, metadata,
  console errors and overflow were checked with headless Edge.

---

## 14. Google Search Console setup

1. **Add a Domain property.** Open https://search.google.com/search-console, choose *Add property* →
   *Domain*, and enter `forexorbit-academy.top`. A Domain property covers `https`, `http`, `www` and any
   subdomain.
2. **Verify through DNS.** Google shows a TXT record (`google-site-verification=...`). In Hostinger's DNS
   zone for `forexorbit-academy.top`, add a TXT record with host `@` and that value. Leave the existing
   A/CNAME records alone. Return to Search Console and press *Verify*; DNS can take up to a few hours.
3. **Submit the sitemap.** After this branch is deployed, open `https://forexorbit-academy.top/sitemap.xml`
   in a browser and confirm it loads (today it does not). Then go to *Sitemaps* → enter `sitemap.xml` →
   *Submit*. Status should become *Success*, with about 23 discovered URLs (10 pages, 7 courses, 6 previews).
4. **Check rendering.** Use *URL Inspection* on `/`, `/courses` and one `/courses/<id>`, then *Test live
   URL* → *View tested page*. The HTML should contain the course title and outline, and the page should not
   redirect to `/login`. Then choose *Request indexing* for the course pages.
5. **Validate structured data.** Run https://search.google.com/test/rich-results and
   https://validator.schema.org/ on `/`, `/courses/<id>` and `/courses/<id>/preview`.
6. **Monitor indexing:** *Pages* report (indexed vs not, with reasons). Expect `/login` and `/signup` under
   "Excluded by noindex", which is intended. Check crawl problems under *Settings* → *Crawl stats*.
7. **Monitor performance:** *Performance* → *Search results* shows impressions, clicks, CTR, position and
   queries. Filter by page (`/courses/`) to see which courses attract searches. Data appears after a few days.
8. **Optional:** Bing Webmaster Tools can import the property from Search Console.

This report makes no claim that any page is indexed or ranking. Nothing has been deployed yet.

**Analytics:** none is installed, and there is no consent mechanism. Search Console needs neither: it uses
Google's own crawl and search data, with no tracking code on the site. If on-site analytics is wanted
later, choose it together with a consent decision. Nothing was added here.

---

## 15. Test and validation results

| Check | Result |
|---|---|
| `npm test` (full suite) | **1531 / 1532 pass.** The one failure, "routes: a request cannot name another student", is pre-existing and date-dependent: it fails the same way on unmodified `origin/master` 3e22c94. |
| New `tests/seo.test.js` | 15 / 15: robots, sitemap XML and `lastmod`, header rules, canonical normalisation, metadata uniqueness and length, each page renders its tags, `<Seo>` output and JSON-LD escaping, structured data has no invented fields, course metadata on the 7 live titles, public course data with no leaked lesson/staff content, drafts excluded, related ordering, preview lookup reads only candidate bodies with an identical result (automatic, pinned, switched off), public page render (one H1, links), course page wiring, sitemap route. |
| Updated tests | `tests/lesson-preview.test.js` (preview page now uses `<Seo>`); `tests/browser-hardening.test.js` (the HTML-sink guard now allows `jsonLdScript(...)` in `components/Seo.tsx` and asserts its escaping). |
| TypeScript (`tsc --noEmit`) | Pass |
| Production build (`next build`) | Pass; `/` and `/courses` regenerate in the background, `/courses/[id]` renders on first request then caches |
| Local production server on a **throwaway** MongoDB (7 live catalogue entries + synthetic lessons + a draft) | robots, sitemap (0.07 s), metadata on 13 URLs, 404 for a malformed id, noindex for a non-public id, no draft or lesson-body marker in any public HTML or the sitemap |
| JSON-LD on the served course page | Parses; types and fields as in section 8 |
| Broken-link crawl | 26 public URLs, all 200 |
| Browser (headless Edge, DevTools protocol) | No console errors or hydration warnings on `/`, `/about`, `/courses`, a course page and a preview; no horizontal overflow at 390 px; the signed-in student gets the member view |
| Lighthouse / PageSpeed | Not run (see section 13) |

### Screenshots (`docs/audits/seo-screenshots/`)

- `before-course-page-desktop.png`, `before-course-page-phone.png`: production today. An anonymous visit to
  a course URL ends on the sign-in page.
- `after-course-page-desktop.png`, `after-course-page-phone.png`: the same URL on this branch (local, with
  synthetic lesson titles): breadcrumb, cover, description, outline with the free preview marked, sign-up,
  related courses.
- `after-catalogue-phone.png`, `after-preview-phone.png`: the pre-rendered catalogue and a preview page.

### Public page status

| URL | Title & description | Canonical | OG/X | JSON-LD | In sitemap | Robots |
|---|---|---|---|---|---|---|
| `/` | ✓ unique | ✓ | ✓ | Organization, WebSite | ✓ | index |
| `/courses` | ✓ | ✓ | ✓ | ItemList, Breadcrumb | ✓ | index |
| `/courses/<id>` ×7 | ✓ per course | ✓ | ✓ (cover) | Course, Breadcrumb | ✓ with lastmod | index |
| `/courses/<id>/preview` ×6 | ✓ per lesson | ✓ | ✓ (cover) | LearningResource, Breadcrumb | ✓ | index |
| `/about`, `/how-it-works`, `/pricing`, `/help`, `/support`, `/legal`, `/privacy`, `/terms` | ✓ | ✓ | ✓ | — | ✓ | index |
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | ✓ | — | ✓ | — | — | noindex, follow |

---

## 16. Outstanding issues and recommendations

**Owner decisions**

1. **Deploy.** Commit and push only on your approval. After deploy, follow section 14. The sitemap fix alone
   is worth shipping soon, because the live sitemap is currently unreachable.
2. ~~Course prices on course pages.~~ **Done** at your request (section 17).
3. **Instructor information.** Not shown or marked up, because instructor names are not currently public.
   If instructors agree, a short real bio would add useful signals (`Person`, `instructor` on `Course`).
4. ~~Readable URLs (slugs).~~ **Done** at your request (section 17). **Action:** after deploying, run
   `scripts/course-slugs.js --apply` once against production.
5. **Brand name.** Choose one name: "ForexOrbit Academy" (site and domain) or "FX Orbit Academy" (logo and
   some `aria-label`s). Structured data currently gives the first as `name` and the second as `alternateName`.
6. **Course images in Google Images.** They are crawlable but `noindex`. If you want covers to appear in
   image search, exempt `/api/course-images/` from the `/api` noindex header.
7. **Articles.** Approve or adjust the content plan in section 10 before any writing starts.

**Issues found but not changed (content accuracy)**

- `/privacy` and `/terms` show "Last Updated" as **today's date**, computed at render time. That is not a
  real revision date. Replace it with the date the text last changed; I did not invent one.
- `/about` mentions "Video lessons" and "Expert Consultations". Confirm these still describe the product.
- Lesson content with region-specific examples (e.g. a Lagos example in the first preview) is a content
  decision, outside SEO scope.

**Technical follow-ups**

- Self-host the two Google Fonts to remove a render-blocking third-party stylesheet.
- After deploy, run PageSpeed Insights on `/`, `/courses` and one course page, and compare with Search
  Console's Core Web Vitals report once field data exists.
- Production hosting (Render free tier in Oregon, database in Paris) still causes slow cold starts. That is
  covered by the deep performance audit's region and plan recommendations.

---

## Files changed

New: `components/Seo.tsx`, `components/course/PublicCourseView.tsx`, `lib/public-course.js`,
`lib/public-course.d.ts`, `public/images/og/forexorbit-academy-og.png`, `tests/seo.test.js`,
`docs/audits/seo-screenshots/*`, this report.

Modified: `lib/seo.js`, `lib/lesson-preview.js` (+ `.d.ts`), `pages/api/seo/[file].ts`,
`pages/courses/[id].tsx`, `pages/courses/[id]/preview.tsx`, `pages/courses/index.tsx`, `pages/index.tsx`,
`pages/about.tsx`, `pages/how-it-works.tsx`, `pages/pricing.tsx`, `pages/help.tsx`,
`pages/support/index.tsx`, `pages/legal/index.tsx`, `pages/privacy.tsx`, `pages/terms.tsx`,
`pages/forgot-password.tsx`, `pages/reset-password.tsx`, `components/auth/AuthFrame.tsx`, `package.json`
(test list), `tests/lesson-preview.test.js`, `tests/browser-hardening.test.js`.

Follow-up (section 17), new: `lib/course-slug.js` (+ `.d.ts`), `scripts/course-slugs.js`. Changed:
`lib/course-response.js` (+ `.d.ts`), `lib/public-catalog.ts`, `pages/api/courses/index.ts`,
`pages/api/courses/[id].ts`, `pages/api/courses/[id]/status.ts`, `components/CourseCard.tsx`,
`hooks/useCourses.ts`, `tests/public-catalog.test.js`, `tests/free-courses.test.js`.

---

## 17. Follow-up (14 December 2026): prices on course pages and readable URLs

You asked for both. They are implemented on the same branch (uncommitted).

### Prices on course pages

- Each public course page shows a **Price** panel. A paid course shows **₦10,000**, the single price checkout
  charges (`lib/course-price.js`), with "One payment unlocks every lesson in this course. No subscription. Paystack
  adds its service fee at checkout." (matching `/pricing`). The free course (every lesson free) shows **Free**:
  "Every lesson, quizzes included, with a free account."
- The note under the buttons now reads: "Enrolling is free, and free preview lessons stay open. You pay only to
  unlock the full course. See pricing and refunds".
- In the outline, paid courses show a lock on lessons that need the full course. The free course shows "Free"
  instead of a lock; before this fix it wrongly showed locks.
- **Structured data:** `Course.offers` is `{ category: 'Paid', price: 10000, priceCurrency: 'NGN' }`, or
  `{ category: 'Free', price: 0 }` for the free course, with the course URL. `hasCourseInstance` (online, with
  the workload taken from the course's own estimated hours) is added **only when the course states its estimated
  hours**. Google's Course rich result needs it, so set "Estimated hours" in the course builder for every course
  to qualify. No workload is guessed.

### Readable URLs

| Before | After |
|---|---|
| `/courses/6936abea7f0e52d6109ce076` | `/courses/forex-trading-fundamentals` |
| `/courses/6936abea7f0e52d6109ce076/preview` | `/courses/forex-trading-fundamentals/preview` |

The other six live courses get `how-to-spot-forex-scams`, `technical-basics`, `technical-analysis`,
`trading-strategies`, `algorithmic-trading-and-automation` and `professional-forex-trading`.

How it works (`lib/course-slug.js`):

- **The slug is stored and permanent.** It is written once: when a course is first published
  (`POST /api/courses/:id/status`), or by the backfill script for courses already published. A later title edit
  does not change the URL. Editors cannot set a slug through the course API.
- **It works before the backfill.** A public course without a stored slug gets one derived from its title, by
  the rule the backfill also uses. Readable URLs therefore work as soon as the code is deployed, and storing them
  changes no URL. If an admin renames a published course before the backfill, its current URL is stored at that
  moment.
- **Collisions:** if two courses would share a slug, the later one gets the last 6 characters of its id. A slug can
  never be 24 hex characters, so it can't be mistaken for an id.
- **Old links keep working.** `/courses/<id>` and `/courses/<id>/preview` of a public course answer **308
  (permanent redirect)** to the readable URL, so bookmarks, shared links and search results carry over. A course that
  is not public (draft, archived) keeps its id URL for signed-in members (noindex, as before). A stored slug of such a
  course redirects temporarily to its id URL.
- **Unchanged:** signed-in areas still use ids (lessons, dashboards, payments, progress, notifications). They are
  private and not indexed, and their links to a course page reach the readable URL through the redirect.
- **Using the slug:** the sitemap, canonical and Open Graph URLs, JSON-LD, catalogue and landing cards,
  related-course links, the preview breadcrumb, and the sign-up and sign-in `next=` links. `GET /api/courses` and
  the catalogue data now include `slug`.
- **Landing page:** anonymous visitors clicking a paid course card on the home page used to go to **sign-in**. They
  now open the public course page. A free course still goes straight to sign-up, as you chose before.

### Your action after deploy (production database)

I did not touch production data. Once the code is live, run this one-off backfill. It only adds `slug` to
published courses that have none, and doesn't even change `updatedAt`:

```
COURSE_SLUGS_MONGO_URI="<production URI>" COURSE_SLUGS_DB=Forex_elearning node scripts/course-slugs.js
    dry run: prints each course and its URL, writes nothing
... node scripts/course-slugs.js --apply
    stores the slugs and prints the ids it wrote
... node scripts/course-slugs.js --rollback <ids>
    undo: removes them again (the site falls back to the same derived URLs)
```

In Search Console the old id URLs will show as "Page with redirect", which is expected. Resubmit the sitemap after
deploy.

### Validation

| Check | Result |
|---|---|
| `npm test` | **1536 / 1537.** The one failure is the pre-existing date-dependent test, which also fails on `origin/master`. |
| `tests/seo.test.js` | 20 / 20, including: slug rules and collisions; URL resolution (public, id → redirect, draft keeps id, stored slug of a hidden course, unknown → 404); publishing stores the URL a course already has, and a new title never takes another course's URL; backfill dry run, apply (only `slug` changes) and rollback; sitemap and JSON-LD use slugs; paid and free `offers`; workload only when stated; price panel text; no locks on the free course |
| Tests updated for the new behaviour | `tests/public-catalog.test.js`, `tests/free-courses.test.js`, `tests/lesson-preview.test.js` |
| TypeScript, production build | Pass |
| Local production server, throwaway DB | Id URLs → 308 to the slug (course and preview); slug pages 200; unknown slug 404; sitemap lists only readable URLs; ₦10,000 / Free with matching `offers`; **no public page links to an id URL**; the backfill dry run listed exactly the live URLs and `--apply` stored them; renaming a course afterwards kept its URL |
| Browser | No console errors on the course, free course, catalogue and home pages; no horizontal overflow at 390 px; a signed-in student on `/courses/forex-trading-fundamentals` gets the member view with no exceptions |

Updated screenshots: `after-course-page-desktop.png`, `after-course-page-phone.png` (price panel),
`after-free-course-page-phone.png` (Free, no locks), `after-catalogue-phone.png`, `after-preview-phone.png`.

---

## 18. Preview page performance (14 December 2026)

### What was measured in production (after deploy of 7aaf58e)

| URL | Time |
|---|---|
| `/courses/technical-basics/preview` | 2.3 s |
| `/courses/forex-trading-fundamentals/preview` | 12.5 s |
| `/courses/algorithmic-trading-and-automation/preview` | 37.6 s |
| `/courses/technical-analysis/preview` | 64.5 s |
| `/courses/professional-forex-trading/preview` | 78.1 s |
| `/courses/trading-strategies/preview` | 85.2 s |
| `/api/courses/previews` (all courses) | > 90 s (timed out) |

The same slowness hit two course pages on their first render (48 s and 78 s), and kept the preview pages out of the
sitemap (the lookup ran past its 8 s limit).

### Why

1. **Rendered from the database on every request.** The preview page used per-request server rendering, with no
   cache, unlike the course pages.
2. **Every request read every lesson of the course in full**, including fields a block lesson never uses:
   `content`, `description` and `resources` from the pre-builder era. All seven courses are block lessons. Their
   visible content is small (about 20 KB per lesson, measured on `course-lessons/*/lesson.json`, and preview
   building takes about 1 ms per lesson), so neither the text nor the CPU explains 2 to 85 s.
3. The database is in another region (Atlas Paris, Render Oregon). Atlas served a 178 KB course image to the site in
   about 2.5 s, so the link itself works. What makes a course slow is the **amount of hidden data in its lesson
   documents**, which differs per course. That is consistent with old inline images (base64) left in the
   pre-builder fields.

The exact stored sizes need a read on production, which I don't have. `scripts/lesson-size-report.js`
(read-only, new) prints, per course, the total lesson size and the size of `blocks`, `content`, `description` and
`resources`:

```
SIZE_REPORT_MONGO_URI="<read-only prod URI>" SIZE_REPORT_DB=Forex_elearning node scripts/lesson-size-report.js
```

If `contentKB` is large for the slow courses, those old fields can be cleaned up later. That would be a data change
and needs your approval. The fix below makes the pages fast whether or not you clean them up.

### What changed

| Layer | Change |
|---|---|
| Data read (`lib/lesson-preview.js`) | Three targeted reads instead of one full read. (1) For every lesson: title, order, module and only the type, url and asset id of each block, enough to count videos. (2) The block body of the preview's candidate lessons only (the first three, or the one the instructor pinned). (3) The pre-builder fields only for a candidate that has no blocks. The catalogue, sitemap and course-page lookup (`findPreviewSources`) use the same reads. The preview produced is **identical**; tests compare it with the old read-everything result. |
| Preview page | Server-rendered on every request → **pre-rendered and cached** (`getStaticProps`, `fallback: 'blocking'`), refreshed in the background at most every 10 minutes. An instructor's edit shows within that time. A failed refresh keeps serving the last good page. |
| Preview API `/api/courses/<id>/preview` | Five-minute in-process cache; concurrent requests share one read. |
| Preview list `/api/courses/previews` | Cache 1 → 5 minutes; concurrent requests share one read. |
| Restart warm-up (`lib/page-warmup.js`, `server.js`) | In production, 15 s after start, the server reads its own sitemap and requests each public course and preview page once, one at a time. The Render free instance sleeps and loses its page cache, so this means visitors and Googlebot usually find the pages ready. Read-only; it logs one line: `{"event":"pageWarmup","pages":N,"failed":N,"ms":N}`. |

### Results (local production build, throwaway DB, lessons given 1.5 MB of old inline-image HTML each)

| Measure | Before | After |
|---|---|---|
| Data read for one course's preview | 7,345 KB | **14 KB** |
| Data read for the preview list (all 7 courses) | about 51 MB (7 × 7.3 MB) | **88 KB** |
| Preview page response | rendered per request | **5 to 10 ms** (`x-nextjs-cache: HIT`) |
| Preview API, repeat request | full read each time | **10 ms** |
| Warm-up after start | none | 14 pages built in 1.5 s |

In production, the remaining cost falls on the first build of each page after a restart, and the warm-up absorbs
it. After deploy, check that the Render log shows the `pageWarmup` line and that the preview URLs answer in about
a second.

### Validation

- `npm test`: **1539 / 1540** (the one failure is the known date-dependent test, which also fails on `origin/master`).
- New tests (`tests/seo.test.js`), using a projection-aware test database. The preview is byte-for-byte the same as
  the old full read. No pre-builder HTML is transferred for block lessons (under 60 KB read where it used to be
  over 4 MB). Only candidate lessons' text is read. An old-format lesson still previews correctly, with its HTML
  read for that lesson only. The page is cached; the API caches; the warm-up only follows this site's own course
  and preview URLs.
- TypeScript and production build pass. The preview route is now listed as pre-rendered on demand.
- Browser: no console errors on preview pages; no horizontal overflow at 390 px.

New files: `lib/page-warmup.js`, `scripts/lesson-size-report.js`. Changed: `lib/lesson-preview.js` (+ `.d.ts`),
`pages/courses/[id]/preview.tsx`, `pages/api/courses/[id]/preview.ts`, `pages/api/courses/previews.ts`,
`server.js`, `tests/seo.test.js`.
