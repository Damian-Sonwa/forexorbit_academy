# ForexOrbit Academy: Google Search favicon audit

Date: 14 December 2026
Branch: `feat/seo-foundation` (worktree `forexorbit_academy-seo`), on top of `origin/master` 1505502
Status: **implemented and verified locally; not committed, pushed or deployed.** No environment variable changed.

Trigger: Google Search shows no ForexOrbit icon beside the site name and domain.

---

## 1. Root cause

Production on 14 December 2026, fetched with the `Googlebot-Image` user agent:

| What production declared (`pages/_document.tsx`) | Served | Problem for Google |
|---|---|---|
| `<link rel="icon" type="image/svg+xml" href="/favicon.svg">` | 200 `image/svg+xml`, 2.9 KB | The SVG only wraps a **64×64 bitmap**, so there is no real vector to scale. Google accepts SVG, but a PNG/ICO in a multiple of 48 px is the safe choice. |
| `<link rel="alternate icon" type="image/png" href="/brand/favicon-64.png">` | 200 `image/png`, 64×64 | **`rel="alternate icon"` is not a value Google reads** (it reads `icon`, `shortcut icon`, `apple-touch-icon`, `apple-touch-icon-precomposed`), and **64×64 is not a multiple of 48 px**, which Google requires. |
| (none) `/favicon.ico` | **404** | The default location that crawlers and browsers ask for was missing. The service worker also tried to precache `/favicon.ico` and got a 404. |
| `<link rel="apple-touch-icon" href="/icons/icon-192.png">` | 200 | Fine; not used for Search. |

So the only PNG Google could consider was declared with a `rel` it ignores, at a size it doesn't accept. The
fallback `/favicon.ico` didn't exist, and what was left was an SVG wrapping a small bitmap. On top of that:
- **Timing:** the site was only recently indexed. Google fetches favicons with its own crawler (Googlebot-Image) on
  its own schedule, so even a correct favicon can take days to weeks to appear in results.
- **Not the cause:** robots.txt never blocked any of these files (`/favicon*`, `/icons/`, `/brand/` are allowed),
  and the homepage is indexed.

---

## 2. Assets: reused, not redesigned

The ForexOrbit brand symbol (the orange orbit mark, `public/brand/fxorbit-mark.png`) is reused **unchanged**, on the
same dark charcoal rounded tile as the app icon (`public/icons/icon-512.png`). Nothing was redrawn, recoloured or
restyled.

One adjustment for small sizes: in the app icon, the mark fills about half of the tile, which turned muddy at 16–28 px
(the sizes Google shows). The favicons frame **the same mark larger on the same tile** (86% of the tile), a common favicon
practice. The comparison was rendered at 16, 32 and 48 px on white and on Google's dark background before choosing.
The home-screen (apple-touch) icon keeps the current app-icon framing, so the installed-app branding is unchanged.

Generated with the browser already on the machine (headless Edge, high-quality downscaling, transparent background,
so the tile's rounded corners stay transparent). No image library was added.

| File (public URL) | Size | Format | Source |
|---|---|---|---|
| `/favicon-48.png` | 48×48 | PNG, RGBA | `brand/fxorbit-mark.png` on the brand tile |
| `/favicon-96.png` | 96×96 | PNG, RGBA | same |
| `/favicon-192.png` | 192×192 | PNG, RGBA | same |
| `/favicon.ico` | 16, 32, 48 | ICO (PNG-encoded entries) | same |
| `/apple-touch-icon.png` | 180×180 | PNG, RGBA | `icons/icon-512.png` (existing app icon, unchanged framing) |

`/favicon.svg` and `/brand/favicon-64.png` are still served at their URLs (nothing breaks for anyone who cached
them), but they are **no longer declared**, so there is one set of icons and no conflict.

---

## 3. Files changed

| File | Change |
|---|---|
| `pages/_document.tsx` | Favicon declarations replaced with one set (below); apple-touch-icon points at the new 180 px file |
| `public/favicon.ico`, `public/favicon-48.png`, `public/favicon-96.png`, `public/favicon-192.png`, `public/apple-touch-icon.png` | New |
| `tests/seo.test.js` | New favicon test: square PNGs in multiples of 48 px with transparency, a valid ICO (16/32/48), the exact declarations, no old or competing declarations, every declared file exists, and robots.txt allows each one under Google's matching rules |
| `docs/audits/seo-screenshots/favicon-check.png` | Rendering check (result-style row, light and dark) |
| this report | |

Unchanged: the logo, brand colours, manifest and PWA icons, robots.txt, `next.config.js`, environment variables.

Homepage `<head>` after the change (as served by the production build):

```html
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"/>
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png"/>
<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png"/>
<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png"/>
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"/>
```

These are in `_document.tsx`, so every page carries them, the homepage included.

---

## 4. Favicon URLs

- https://forexorbit-academy.top/favicon-48.png
- https://forexorbit-academy.top/favicon-96.png
- https://forexorbit-academy.top/favicon-192.png
- https://forexorbit-academy.top/favicon.ico
- https://forexorbit-academy.top/apple-touch-icon.png

All are stable root-level paths, not hashed by the build, so the URLs never change between deploys.

---

## 5. Test results

**Local production build (`next build` + `node scripts/start-production.js`, throwaway database), fetched as `Googlebot-Image/1.0`:**

| URL | Status | Content-Type | Bytes | Redirects | Matches file |
|---|---|---|---|---|---|
| `/favicon.ico` | 200 | `image/x-icon` | 4,878 | 0 | yes |
| `/favicon-48.png` | 200 | `image/png` | 2,616 | 0 | yes |
| `/favicon-96.png` | 200 | `image/png` | 6,440 | 0 | yes |
| `/favicon-192.png` | 200 | `image/png` | 17,366 | 0 | yes |
| `/apple-touch-icon.png` | 200 | `image/png` | 14,317 | 0 | yes |

No `X-Robots-Tag` on any of them; `Cache-Control: public, max-age=0`, so browsers revalidate and the stable URLs
pick up any future update.

**Browser (Edge):** the homepage loaded, and every declared icon loaded at its stated size
(`favicon.ico` 48×48, 48×48, 96×96, 192×192, apple-touch 180×180). Rendering check in
`docs/audits/seo-screenshots/favicon-check.png`: the mark reads clearly at 16 and 28 px on white and on dark.

**robots.txt:** `/favicon.ico`, `/favicon-48.png`, `/favicon-96.png`, `/favicon-192.png` and `/apple-touch-icon.png`
are allowed (covered by `Allow: /`; no rule matches them). Checked in the test with Google's longest-match rule.

**Automated:** `npm test` passes except the one known date-dependent test, which fails the same way on `origin/master`.
TypeScript passes; production build passes.

**Not yet possible:** the live production URLs (e.g. https://forexorbit-academy.top/favicon-48.png) return 404 until
this is deployed. The checks in section 6 are for after the deploy.

---

## 6. Deployment requirements and what to expect

1. **Deploy** (after your approval to commit and push). There's no environment variable or database step.
2. **Check after deploy:**
   - https://forexorbit-academy.top/favicon-48.png shows the orange orbit mark on the dark tile (200, `image/png`).
   - https://forexorbit-academy.top/favicon.ico returns 200 (it 404s today).
   - View the homepage source: the five `<link>` lines from section 3 are in the `<head>`.
   - The browser tab shows the icon. A hard refresh may be needed, since browsers cache favicons aggressively.
3. **Search Console:** URL Inspection → `https://forexorbit-academy.top/` → **Request indexing**. Google picks up
   the favicon when it recrawls the homepage. There is no separate favicon submission.
4. **Expect a delay.** Google's favicon crawler runs on its own schedule. It is common to wait from several days to a
   few weeks before the icon appears beside the site name. Google can also decide not to show a favicon, so nothing
   can force it; the setup now meets every documented requirement:
   - a square favicon in a multiple of 48 px, declared with `rel="icon"` on the homepage
   - a stable URL that Googlebot-Image can crawl
   - no robots block, and no redirect
5. **Browsers that already visited** may keep showing the old icon until their favicon cache expires.

References: Google Search Central, "Define a favicon to show in search results"
(https://developers.google.com/search/docs/appearance/favicon-in-search).
