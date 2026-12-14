# ForexOrbit Academy logo

December 2026. Replaces the earlier "FX ORBIT ACADEMY" logo everywhere in the app.

![Logo sheet](forexorbit-logo-sheet.png)

## Idea

**A candlestick ringed by an orbit.**

- **The candlestick** is the market: the first thing every forex learner learns to read.
- **The orbit** is the learning path, a steady, repeated loop around the market. Its back passes behind the candle and
  its front sweeps across it, so the ring clearly goes *around* the market rather than sitting beside it.
- **The satellite** on the ring is the learner, in motion, partway round.

The mark says what ForexOrbit Academy does: forex, studied steadily and practised safely. It avoids trading
clichés (bulls, rockets, dollar signs, arrows), and its silhouette is not shared with any other forex brand.
The name is spelled one way only: **ForexOrbit Academy**.

## Construction

Drawn on a 64-unit grid (source: `components/BrandLogo.tsx`, `BrandMarkShapes`).

| Part | Geometry |
|---|---|
| Orbit | ellipse, centre (32, 32), radii 26.5 × 9.2, rotated −20°, stroke 4.4 |
| Wick | (32, 8) to (32, 56), stroke 3.4, round caps |
| Body | 15 × 28 at (24.5, 18), corner radius 3.6 |
| Orbit front | the lower half of the same ellipse, drawn over the candle |
| Satellite | circle r 4.3 at (50.44, 19.6), on the orbit |

**Lockup** (230 × 64 units): the mark, then "ForexOrbit" in **Poppins SemiBold** (29 units, −0.02 em tracking), with
**ACADEMY** below it in **Inter SemiBold** (13 units, 3.2-unit tracking), left-aligned under the wordmark. These are
the site's own typefaces.

## Colours

| Role | Light surfaces | Dark surfaces |
|---|---|---|
| Orbit and satellite | Carrot Orange `#F18F10` | Carrot Orange `#F18F10` |
| Candle and "ForexOrbit" | Ink `#0F1012` | Ivory `#F6F1E8` |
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
| `public/apple-touch-icon.png` (180), `public/icons/icon-192.png`, `icon-512.png` | Home-screen and PWA icons: full-bleed charcoal, mark inside the maskable safe zone |
| `public/images/og/forexorbit-academy-og.png` (1200×630) | Social share card |

The lockup SVG files name the site fonts (Poppins, Inter), and the PNG files are the font-independent copies. Use
the PNGs anywhere the fonts are not available (email, documents, other sites).
