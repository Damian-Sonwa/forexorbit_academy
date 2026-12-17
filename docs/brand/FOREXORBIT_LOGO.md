# ForexOrbit Academy logo

December 2026 (redrawn 17 December 2026: jotter, chart and orbit). Replaces the earlier candlestick mark and the "FX ORBIT ACADEMY" logo everywhere in the app.

![Logo sheet](forexorbit-logo-sheet.png)

## Idea

**A jotter with a forex chart, ringed by an orbit.**

- **The jotter** is the learner's notebook: the place where forex is studied, written down and reviewed. Its
  spiral rings make it read as a notebook even at favicon size.
- **The chart** drawn on the page is a rising forex price line, cut out of the jotter so the background shows through.
- **The orbit** is the learning path, a steady, repeated loop around the work. Its back passes behind the jotter and
  its front sweeps across it (with a small cut either side), so the ring clearly goes *around* the jotter.
- **The satellite** on the ring is the learner, in motion, partway round.

The mark says what ForexOrbit Academy does: forex, studied steadily and practised safely. It avoids trading
clichés (bulls, rockets, dollar signs), and its silhouette is not shared with any other forex brand.
The name is spelled one way only: **ForexOrbit Academy**.

## Construction

Drawn on a 64-unit grid (source: `components/BrandLogo.tsx`, `BrandMarkShapes`).

| Part | Geometry |
|---|---|
| Jotter page | 32 × 43 at (16, 12.5), corner radius 5, solid |
| Spiral rings | three strokes at x = 24, 32, 40, from y 8.5 to 15, stroke 3.2, round caps |
| Chart | polyline 21.5,36.5 · 27,29.5 · 31.5,33 · 42.5,21, stroke 3.4, round joins; cut out of the page |
| Orbit | ellipse, centre (32, 35.5), radii 28.5 × 9.4, rotated −20°, stroke 4.2; hidden behind the page (2.2-unit clearance) |
| Orbit front | the lower half of the same ellipse, drawn over the page with an 8.6-unit cut in the page around it |
| Satellite | circle r 4.2 at (49.75, 22.35), on the orbit |

**Lockup** (230 × 64 units): the mark, then "ForexOrbit" in **Poppins SemiBold** (29 units, −0.02 em tracking), with
**ACADEMY** below it in **Inter SemiBold** (13 units, 3.2-unit tracking), left-aligned under the wordmark. These are
the site's own typefaces.

## Colours

| Role | Light surfaces | Dark surfaces |
|---|---|---|
| Orbit and satellite | Carrot Orange `#F18F10` | Carrot Orange `#F18F10` |
| Jotter, chart outline and "ForexOrbit" | Ink `#0F1012` | Ivory `#F6F1E8` |
| "ACADEMY" | `#BC3F0B` | `#FFA53A` |
| App icon tile | Charcoal `#141517` | Charcoal `#141517` |

In the app, `<BrandLogo />` (variant `auto`) uses the theme tokens `--fo-text` and `--fo-brand-strong`, so it
follows light and dark mode by itself. Use `variant="light"` on surfaces that are always dark, and `variant="dark"`
on surfaces that are always light. Use `mark` for the symbol alone.

## Use

- **Clear space:** keep at least the satellite's diameter (about 1/7 of the mark's height) free on every side.
- **Minimum size:** lockup 28 px tall on screen (ACADEMY stays readable); mark alone 16 px (favicon).
- **Don't:** recolour the orbit, outline or shadow the logo, stretch it, rotate it, put it on busy photos
  without a solid backing, use filters such as `brightness-0 invert`, or set the wordmark in another typeface.

## Files

| File | Use |
|---|---|
| `components/BrandLogo.tsx` | The logo in the app (inline SVG, themable) |
| `public/brand/forexorbit-logo.svg` / `.png` (920×256) | Lockup for light backgrounds |
| `public/brand/forexorbit-logo-light.svg` / `.png` | Lockup for dark backgrounds |
| `public/brand/forexorbit-mark.svg` / `.png` (256) | Mark, ink candle |
| `public/brand/forexorbit-mark-light.svg` / `.png` | Mark, ivory candle |
| `public/favicon.ico` (16/32/48), `favicon-48/96/192.png`, `favicon.svg` | Browser and Google Search icon: mark on a rounded charcoal tile |
| `public/icons/icon-192.png`, `icon-512.png` | PWA icon (`purpose: any`, desktop and app lists): mark at 84% on a rounded charcoal tile |
| `public/icons/maskable-192.png`, `maskable-512.png` | PWA icon (`purpose: maskable`, Android): full-bleed charcoal, mark at 74% so it stays inside the 80% safe circle |
| `public/apple-touch-icon.png` (180) | iPhone and iPad home screen: full-bleed charcoal (iOS rounds the corners), mark at 82% |
| `public/images/og/forexorbit-academy-og.png` (1200×630) | Social share card |

The lockup SVG files name the site fonts (Poppins, Inter), and the PNG files are the font-independent copies. Use
the PNGs anywhere the fonts are not available (email, documents, other sites).

## Course covers

Each published course has a branded cover in `public/images/course-covers/<slug>.webp` (1600 × 1000, 16:10,
the card's own ratio): charcoal with the orange glow and grid, the logo top left, the level and subject in
amber capitals, the course title in Poppins SemiBold, and artwork drawn for that course on the right
(December 2026). The covers carry the title, so course cards do not print it again.

`scripts/course-covers.js` points each published course at its cover (dry run by default, `--apply` to write,
`--rollback` with the list `--apply` prints to restore the previous covers). Deploy the images before running it.
