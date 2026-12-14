# ForexOrbit Academy: Google Search brand visibility and favicon audit

Date: 14 December 2026
Branch: `feat/seo-foundation` (worktree `forexorbit_academy-seo`), on top of `origin/master` 949aa84 (live)
Status: **implemented and verified locally; not committed, pushed or deployed.** No environment variable changed.

Concerns raised:
1. A search for "ForexOrbit Academy" can show another business, "Orbit Forex Academy", above this site.
2. Some snippets show the financial risk disclaimer instead of a description.
3. Google shows a generic globe instead of the ForexOrbit icon.

---

## 1. Findings

### 1.1 Snippets showing the disclaimer (root cause found)

Google writes a snippet from the meta description **or** from the page text that best matches the query. On the live
homepage (949aa84), the full phrase **"ForexOrbit Academy" appeared in the visible text only in the title, the ©
line and the risk notice**: "*… ForexOrbit Academy provides education only and nothing on this site is financial
advice …*". The homepage meta description didn't contain the brand name. For the query "ForexOrbit Academy",
the risk notice was therefore the best-matching passage on the page, so Google quoted it.

Before 7aaf58e, most pages had no description of their own and very little server-rendered text. Their footer
disclaimer was often the only text Google had to quote. The live `/about` description also still ended with
"Education only, never financial advice."

### 1.2 Globe instead of the favicon (Google has not recrawled yet)

Production is correct (deployed in 949aa84, re-checked today):

| Check | Result |
|---|---|
| Homepage `<head>` | `rel="icon"` for `/favicon.ico` (16/32/48), `/favicon-48.png`, `/favicon-96.png`, `/favicon-192.png`; `apple-touch-icon` `/apple-touch-icon.png`; no other or old declarations |
| Fetched as `Googlebot-Image/1.0` | all **200**, `image/x-icon` or `image/png`, no redirects, no `X-Robots-Tag` |
| Format | square, 48/96/192 px (multiples of 48 as Google requires), the brand orbit mark on its dark tile |
| robots.txt | allows every favicon path (`Allow: /`; no rule matches) |
| Homepage | crawlable, indexed |

**Google's own favicon service** (`https://www.google.com/s2/favicons?domain=forexorbit-academy.top`, which
redirects to `t2.gstatic.com/faviconV2`) returned **404 with its globe placeholder** today. Google has **no favicon
stored for this domain yet**; it has not recrawled the homepage since the favicons went live, a few hours earlier.
Nothing more on the site can speed that up. Only a recrawl does (section 6).

### 1.3 "Orbit Forex Academy" ranking for our name

- A web search today found no indexed site under that exact name. The name may belong to a business listing,
  such as a Google Business Profile or social page, that general web search doesn't show. I couldn't see Google's
  own result page from here, so I can't say which page outranks this site or why.
- **No affiliation is claimed anywhere.** The other name appears nowhere in the code, copy or structured data,
  and a test enforces that.
- **Likely reasons for being outranked:**
  1. **New domain.** Google is still forming its view of a site it has only just indexed.
  2. **Weak brand signal on the homepage** (see 1.1).
  3. **No external profiles or mentions** linking to the site.
  4. **The name differs from the logo.** The logo reads "FX ORBIT ACADEMY" while the site says "ForexOrbit
     Academy", which splits the signal between two names.

### 1.4 Inconsistent or unsupported claims on public pages

| Page | Claim | Problem |
|---|---|---|
| `/about` | Subtitle: "real-time market insights"; mission: "real-time market signals"; card: "Real-Time Market Signals – live market signals and analysis from our expert instructors" | Conflicts with the homepage FAQ "Do you give signals? No." |
| `/about` | Card: "Certificates – earn digital certificates upon course completion" | Certificates are switched off (`lib/feature-access.js` `CERTIFICATES: false`) |
| `/help` | "Earn certificates upon course completion" | Same |
| `/how-it-works` | "a live market signal panel" | A lesson panel of instructor market notes does exist (`components/MarketSignal.tsx`). **Not changed**: it is true, but the word "signal" should be your decision (section 7). |

### 1.5 Structured data (live)

One `EducationalOrganization` and one `WebSite` node, homepage only (no duplicates). Correct name and canonical
URL; logo `https://forexorbit-academy.top/icons/icon-512.png` (512×512, 200). There was no description, and the
alternate name was a single string. No `sameAs`: **no official social profile exists in the repository**, and none
was invented.

---

## 2. Changes

### Brand and snippets

| Change | Where |
|---|---|
| **Disclaimers excluded from snippets, still visible.** `data-nosnippet` on the homepage risk notice, the shared footer line, the sign-in/sign-up line, the How It Works "Education only" card and the preview's "Education only" sentence. Google documents `data-nosnippet` for this purpose. The text is unchanged and shown as before. | `pages/index.tsx`, `components/Footer.tsx`, `components/auth/AuthFrame.tsx`, `pages/how-it-works.tsx`, `pages/courses/[id]/preview.tsx` |
| **Brand at the top of the homepage.** The hero label "A forex academy for self-learners" now reads **"ForexOrbit Academy · forex education and practice"** (same style; checked on phone and desktop). The FAQ answer now says "ForexOrbit Academy is an education platform." | `pages/index.tsx` |
| **Descriptions rewritten around the positioning**, each naming ForexOrbit Academy, unique, 130–160 characters, no disclaimer text (table below). | `lib/seo.js` `PAGE_SEO`, `pages/pricing.tsx` |
| **Homepage title:** "ForexOrbit Academy: online forex trading education and practice" | `lib/seo.js` |
| **Preview titles fit a result.** "<lesson>: free preview from <course> \| ForexOrbit Academy" when ≤ 70 characters, otherwise "<lesson>: free lesson preview \| …", otherwise "<lesson> \| ForexOrbit Academy". Live titles ran past 100 characters. | `pages/courses/[id]/preview.tsx` |
| **About page made accurate.** New subtitle: "An online forex trading education and practice platform". Mission rewritten around the real differentiators. "Real-Time Market Signals" card replaced with "A Practice Desk" (virtual funds, journal, written instructor reviews, never a real order); "Certificates" card replaced with "Free Lessons to Start" (the free scam-awareness course and free previews). | `pages/about.tsx` |
| **Help centre:** "Earn certificates upon course completion" → "Course completion is recorded on your account" | `pages/help.tsx` |

Descriptions after the change (as served by the local production build):

| Page | Description |
|---|---|
| `/` | ForexOrbit Academy teaches forex step by step: structured courses, practice on a simulated market with virtual funds, instructor feedback and free lessons. |
| `/courses` | ForexOrbit Academy courses, beginner to advanced: forex fundamentals, technical analysis, trading strategies and spotting scams. Read a free lesson first. |
| `/about` | About ForexOrbit Academy: an online forex education and practice platform with structured courses, a virtual-funds practice desk and instructor reviews. |
| `/how-it-works` | How ForexOrbit Academy works: learn lesson by lesson, practise on a simulated market with virtual funds, get instructor feedback and track your progress. |
| `/pricing` | ForexOrbit Academy pricing: ₦10,000 once per course, no subscription, plus the Paystack fee. Sign-up, the scam-awareness course and the practice desk are free. |
| `/help` | ForexOrbit Academy help centre: getting started, courses and lessons, tracking your progress and fixing problems with your account. |

Open Graph and X titles and descriptions follow the same values (one `<Seo>` component). Course pages use each
course's own description. Google decides the final snippet, so none of this guarantees what Google will show.

### Structured data

| Field | Before | After |
|---|---|---|
| `name` (Organization, WebSite) | ForexOrbit Academy | unchanged |
| `alternateName` | "FX Orbit Academy" | `["ForexOrbit", "FX Orbit Academy"]`: the short form and the logo's wording. Never another business's name. |
| `description` | none | "Online forex trading education and practice platform: structured courses, a simulated market with virtual funds, and instructor feedback." |
| `logo` | URL string | `ImageObject` with the real 512×512 size |
| `sameAs` | none | still none. `OFFICIAL_PROFILES` in `lib/seo.js` is empty until you confirm official accounts. |

Not added, because there's no public, verified source: reviews, ratings, awards, address, phone, founding date, staff counts.

### Tests (`tests/seo.test.js`)

New:
- Key descriptions name the brand and contain no disclaimer text.
- Disclaimers carry `data-nosnippet` and the homepage shows the brand near the top.
- The Organization and WebSite schema are consistent, have the real logo size, name no other business, and contain
  no invented profiles or ratings.
- Exactly one Organization and one WebSite node exist.
- The About and Help pages make no signals or certificate claims, and the certificates flag is still off.
- One older test updated for the `ImageObject` logo.

---

## 3. Test results

**Production today (949aa84), every sitemap URL fetched as Googlebot:**
- 24/24 return 200, each with a self-referencing canonical, `index`, Open Graph tags and valid JSON-LD.
- None is blocked by robots.txt or carries `X-Robots-Tag`.
- No duplicate titles or descriptions.
- The one problem found: `/about`'s description contained "financial advice".
- Preview pages answered in about 175 ms (the earlier speed fix is working).

**robots.txt and sitemap:**
- robots.txt returns 200 `text/plain` with `Sitemap: https://forexorbit-academy.top/sitemap.xml`.
- The sitemap returns 200 `application/xml` with 24 URLs, and every one is allowed by robots.txt.

**Favicon:** all five files return 200 with the right type, no redirect, and are allowed by robots.txt, all fetched
as Googlebot-Image. Google's favicon service still shows the globe (section 1.2).

**Local production build with the changes (throwaway database):**
- 24/24 pass the same checks, with no disclaimer in any description.
- The homepage serves the new title, description, brand label and schema.
- The risk notice carries `data-nosnippet`.
- No console errors on `/` and `/about`; no horizontal overflow at 390 px.

**Automated:** `npm test` **1548 / 1549**. The one failure is the known date-dependent test, which fails the same way
on `origin/master`. TypeScript and the production build pass.

---

## 4. Brand differentiation: what builds a distinct search identity

All of these are legitimate. None involves spam links, fake listings or invented reviews.

1. **One name everywhere.** Pick "ForexOrbit Academy" (site, domain, emails, schema) and make the logo match. Today
   the logo reads "FX ORBIT ACADEMY". Google learns a brand name from consistent use, and a near-match to another
   business's name makes this harder. Until then, "FX Orbit Academy" stays as an `alternateName`.
2. **Official profiles.** Create (or confirm) official accounts, for example LinkedIn, YouTube, X, Facebook or
   Instagram, all named ForexOrbit Academy and linking to https://forexorbit-academy.top. Send me the URLs and they
   go into `OFFICIAL_PROFILES` (schema `sameAs`).
3. **Google Business Profile:** only if ForexOrbit Academy is a real business with details you can verify (an
   online-only business can hide its address). Never with invented details.
4. **Educational content.** The article plan in section 10 of the comprehensive SEO audit (pillar pages on forex
   basics, risk management, technical analysis and scam awareness) gives Google reasons to rank the brand for its
   subject, and gives people reasons to link to it.
5. **Genuine mentions.** Instructors' own profiles, guest lessons on reputable forex education sites,
   partner schools or communities that actually use the platform, and press only where something is newsworthy.
6. **Measure.** In Search Console → Performance, filter the query by "forexorbit". Watch impressions, clicks and
   average position for the brand query over the coming weeks.

---

## 5. Files changed

`lib/seo.js` · `pages/index.tsx` · `pages/about.tsx` · `pages/help.tsx` · `pages/pricing.tsx` ·
`pages/how-it-works.tsx` · `pages/courses/[id]/preview.tsx` · `components/Footer.tsx` · `components/auth/AuthFrame.tsx` ·
`tests/seo.test.js` · this report. No assets, environment variables, routing or robots changes.

---

## 6. Deployment requirements and next steps

1. **Deploy** (after your approval to commit and push). Normal Render deploy; no environment variable or data step.
2. **Check after deploy:**
   - The homepage source has the new title and description, and the risk notice `<p>` carries `data-nosnippet`.
   - https://forexorbit-academy.top/about shows the Practice Desk and Free Lessons cards.
3. **Search Console:**
   - **URL Inspection** → `https://forexorbit-academy.top/` → **Request indexing**. This one recrawl lets Google pick
     up the favicon, the new title and description, and the `data-nosnippet` markup.
   - Do the same for `/about`, `/courses` and `/pricing`.
   - **Sitemaps** → resubmit `sitemap.xml`. It now lists 24 URLs; Search Console last counted 17.
4. **Expect delays.** Snippets and titles change as pages are recrawled, typically within days. The favicon can take
   days to weeks. Rankings for the brand name change over weeks, as the signals in section 4 build up.

---

## 7. Outstanding issues (your decision)

- **The word "signal" in the product.** The lesson panel is called a market signal panel (`components/MarketSignal.tsx`,
  How It Works step text), while the FAQ says the site gives no signals. Renaming it to "market notes" would
  remove the contradiction. That touches the app UI, so I haven't changed it.
- **The logo's wording** ("FX ORBIT ACADEMY") vs the brand name (section 4.1).
- **Official social profiles** for `sameAs` (section 4.2).
- **Preview descriptions** come from each lesson's opening lines (e.g. "It is 8 pm at a night market in Bangkok…").
  They are unique and accurate, but not summaries. Adding a short summary field to lessons would give better
  descriptions. That needs a builder change.
- **Course descriptions** are the instructors' own text. Some are written in a promotional style ("Master…",
  "elite trading psychology"). They are worth reviewing in the course builder, since they become the course-page
  descriptions.
