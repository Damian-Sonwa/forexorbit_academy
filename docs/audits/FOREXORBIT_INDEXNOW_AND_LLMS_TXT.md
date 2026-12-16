# IndexNow and llms.txt

Date: 16 December 2026
Worktree: `C:\Users\Juliet\Downloads\forexorbit_academy-indexnow`, branch `feat/indexnow-llms`, off origin/master `0be40d9`
Status: **uncommitted, not pushed, not deployed.** No production environment variables or data were changed.

Background: the discoverability investigation of 16 December 2026 found no IndexNow integration and no `llms.txt`.

## What was added

### `/llms.txt`
- A plain Markdown guide to the site for AI agents, in the [llmstxt.org](https://llmstxt.org) format: an H1 with the site name, a one-line summary in a blockquote, a few verified facts, then link sections.
  - **Main pages**
  - **Courses:** every published course, with its readable URL, description, level and free-preview link
  - **Optional:** policies and the sitemap
- Built from the same source as the sitemap (`lib/seo.js` `llmsTxt`, served by `pages/api/seo/[file].ts`), so the two always list the same public pages and courses. Private pages are never listed.
- The facts it states already appear on the site's own pages: education only, not a broker, practice results simulated, one-time course price from `lib/course-price.js`.
- The course catalogue is cached for an hour and shared with the sitemap. If the database is unavailable, the file still lists the static pages and links to `/courses`.
- Served as `text/markdown`, with no noindex header, and allowed by `robots.txt`.

### IndexNow
- **`lib/indexnow.js`** submits URLs to `https://api.indexnow.org/indexnow`. The receiving engines share submissions with each other: Bing, Yandex, Seznam, Naver and others. Google does not use IndexNow.
  - Only https URLs on `https://forexorbit-academy.top` are sent, and never a private path or a lesson.
  - It sends **only in production with a valid `INDEXNOW_KEY`**, so development and tests can never ping search engines.
  - It never throws and never delays the request that triggered it.
- **`/indexnow-key.txt`** returns the key as plain text, or 404 if no key is set. Every submission names it as `keyLocation`, which is how the search engine verifies the site owns the key.
- **Automatic pings:** when a course is published or leaves publication (`pages/api/courses/[id]/status.ts`). Three URLs are sent: the course page, its preview and `/courses`. The ping happens only after the status change is saved. It runs without waiting, so publishing is never slowed or blocked.
- **`scripts/indexnow-submit.js`:** submits every URL in the live sitemap at once. It is a dry run by default; pass `--apply` to send. It checks that the live key file matches before sending.

## Files

New: `lib/indexnow.js`, `lib/indexnow.d.ts`, `scripts/indexnow-submit.js`, `tests/indexnow-llms.test.js`, this document.

Modified: `lib/seo.js` (`llmsTxt`), `pages/api/seo/[file].ts` (shared catalogue cache, `llms` and `indexnow-key` responses), `next.config.js` (two rewrites), `pages/api/courses/[id]/status.ts` (the ping), `tests/seo.test.js` and `tests/phase-15-readiness.test.js` (updated for the new route structure and rewrites).

## Tests

| Check | Result |
|---|---|
| `tests/indexnow-llms.test.js` (10 tests) | Pass. Covers: llms.txt format, course lines, bracket safety, no private URLs, database-down fallback; key validation; production-only sending; URL filtering; the exact POST body; 200/202 accepted; 403 or network errors handled without failing; the publish hook placement; the routes and rewrites; the key route returns 404 without a key |
| `npm test` | 1551 / 1552. The one failure is the known date-dependent phase-11 test, which also fails on the base |
| `tsc --noEmit`, `next build` | Pass |
| Built app (`next start`, database deliberately unreachable) | `/llms.txt` → 200 `text/markdown`, fallback content correct. `/indexnow-key.txt` → 200 `text/plain` with the key |

## Owner actions (after you approve the release)

1. **Create a key.** Any 8–128 characters of letters, digits or `-`. For example:
   `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`
   The key is not a secret, since it is published at `/indexnow-key.txt`.
2. **Set `INDEXNOW_KEY`** in the Render environment, then deploy.
3. **Check** that https://forexorbit-academy.top/indexnow-key.txt shows the key and https://forexorbit-academy.top/llms.txt shows the course list.
4. **Submit everything once:** `INDEXNOW_KEY=<key> node scripts/indexnow-submit.js`, check the list, then run it again with `--apply`. After that, publishing or unpublishing a course submits automatically.
5. **Bing Webmaster Tools:** add the site (import from Google Search Console) and submit the sitemap. IndexNow submissions then appear under *IndexNow*.

**Caveat:** the Cloudflare challenge on Render's edge (see the discoverability findings) can also hit the IndexNow engines when they fetch the key file or crawl the submitted URLs. If Bing reports that the key could not be verified, fix the challenge first.
