# ForexOrbit Academy — Premium Brand Colour Migration (Midnight & Carrot)

Date: 2026-12-13 · Branch: `feat/brand-colour-migration` (worktree `forexorbit_academy-brand-colours`, off `origin/master` 97bd198) · Status: first version (Burnished Copper) pushed as `1a6279b`; accent revised to Carrot Orange in the follow-up commit

> **Accent revision (2026-12-13).** The owner replaced Burnished Copper `#C87542` with an orange, choosing between Carrot Orange `#F18F10` and Golden Orange `#EFA00B`. Carrot Orange was used: Golden Orange is almost the same colour as the warning gold (`#E8B84A`) and the amber status classes, so warnings and the brand accent would be confused. Carrot is light, so it is a **fill** colour (navy text on it is 7.2:1); for text, focus rings and thin graphics on light surfaces the scale's deeper shades are used (`#9A5300` text 5.2:1, `#C96F00` chart graphics 3.2–3.7:1). All values below are the carrot ones; the logo assets were re-derived from the original artwork with carrot orange.

> **Second revision (2026-12-13).** At the owner's request: the landing-page Lab section and its header link were removed (the hero's "Try the lab first" now reads "Browse the courses" and goes to the catalogue; `components/landing/Lab.tsx` and `lib/landing-lab.ts` were deleted with their tests). Labels and coloured text are brighter: **light theme `#BC3F0B`** (a vivid flame orange; 4.8:1 on ivory, 5.5:1 on white, 4.6:1 on raised surfaces) replaces the brownish `#9A5300`, and **dark theme `#FFA53A`** (8.9:1 on cards) replaces `#F7B260`. The **dark theme is darker**: page `#0B121B`, shell `#080D14`, cards `#111A25`, inset `#16212E`, raised `#1D2938` (was `#111B27` / `#0E1721` / `#172331` / `#1C2938` / `#243244`); Midnight Navy `#111B27` remains the light theme's text and the colour on orange buttons. Dark-theme checks on the new surfaces: text 16.3:1, muted 8.4:1, subtle 6.9 / 5.8:1, carrot fill 7.2:1, up / down 7.9 / 5.7:1, warning 9.5:1, info 8.1:1. Where the tables below differ, these values win. The screenshots show this version.

> **Third revision (2026-12-13): dark charcoal.** At the owner's request the dark theme, and every card that stays dark in the light theme (landing instrument panels, the instructor "Needs you now" card, the student dashboard's continue card, the Settings header, onboarding field and student pass, Pricing/How-it-works bands, app icon ground), moved from navy to a dark charcoal family: page `#141517`, shell `#0F1012`, cards `#1B1D20`, inset `#212327`, raised `#292C31` (new token `brand.charcoal`; Tailwind grey 800/900 follow). Midnight Navy `#111B27` stays as light-theme text and as the text on orange buttons. Checks on charcoal: text 15.8:1, muted 8.1:1, subtle 6.7 / 5.5:1, label orange 8.6:1, carrot fill 7.0:1, up / down 7.6 / 5.5:1 (down on raised 4.6:1), warning 9.2:1, info 7.8:1. These values supersede the navy dark values elsewhere in this report; the screenshots show this version.

> **Fourth revision (2026-12-13): black text.** At the owner's request every navy text colour moved to black `#0F1012` (the darkest step of the charcoal family): light-theme body text, the text on orange buttons (7.9:1, hover 9.4:1), Tailwind grey 950, emails, the offline page, chart labels and the FX Orbit wordmark. Secondary text moved from the navy-tinted `#4A4E55` to a neutral `#4A4A4C` (7.9:1 on ivory) and navy-tinted shadows became neutral. Black on ivory is 16.9:1, on white 19.0:1. Navy is no longer used anywhere in the interface; where this report mentions Midnight Navy as a text colour, read black `#0F1012`.

Core identity:

| Colour | Hex | Role |
|---|---|---|
| Midnight Navy | `#111B27` | Dark-theme foundation, nav/header chrome, primary text on light, text on carrot |
| Warm Ivory | `#F6F1E8` | Light-theme foundation |
| Carrot Orange | `#F18F10` | The one accent: primary actions, active/selected states, progress, highlights |
| Champagne Sand | `#D8C3A5` | Borders, hairlines, decorative details (student pass edge, logo ring gradient) |

Supporting neutrals: `#FFFFFF`, `#E9E5DD` (soft neutral), `#A6A29B` (muted grey), `#292D33` (deep charcoal).

---

## 1. Existing colour-system audit (before)

Where colour was defined on `origin/master` (97bd198):

| Layer | What it held | Problems |
|---|---|---|
| `tailwind.config.js` | `primary` / `orange` = bright orange `#FF7012` scale; `gray` / `neutral` = cool-ish greys ending in `#171717`; `secondary` with an out-of-order `600: #171717`; `nav`, `brand`, `level-*` hard-coded black/orange; duplicated `boxShadow` and `animation` keys | Two near-identical orange scales; greys did not share a hue with the surfaces; duplicated keys |
| `styles/globals.css` `:root` / `.dark` | "Orbit Instrument" tokens (`--fo-bg`, `--fo-surface-1..3`, `--fo-line*`, `--fo-text*`, `--fo-brand*`, `--fo-up/down/warn`) plus legacy `--color-*` names | Dark theme was near-black (`#08090c`); no tokens for action, focus, selected, disabled, info, danger; legacy names held their own hex instead of pointing at tokens; light "subtle" text `#8a8178` was **3.45:1** and dark subtle `#79736b` **3.96:1** (both below AA) |
| `globals.css` remaps | `.dark .bg-white`, `.dark .text-gray-*`… mapped to tokens (good); `.theme-section` and `.landing-shell` rules keyed on 20+ literal hex class names (`bg-[#faf8f4]`, `text-[#525252]`…) | Colour defined twice: once in JSX, again in a CSS override |
| `styles/landing.css` | `--lx-panel-*` instrument panels in warm black, orange primary button with hard-coded hover `#ff8a3d` | Separate near-black family |
| `styles/studio.css` (Settings + Onboarding) | Its own palette: blue-navy ink `#172b45`, frosted light-blue surfaces, burnt-orange onboarding field `#ad470c → #8f3707`, gold pass edge | **A second brand identity** (blue + burnt orange + gold) |
| Components (~60 files) | ~600 hard-coded hex values: landing hero/device mocks (`#07080c`, `#ffb27a`, `#140a02`…), chart colours, profile illustrations, conic avatar rings, buttons `bg-primary-600 text-white` (33 places) next to `btn-primary` (carrot fill + dark text) | Two different primary-button looks; buy signal and bullish candles drawn in **brand orange** (`CandleChart` up candles `#f06a12`, bear candles grey; `MarketSignal` buy = brand fill) |
| `lib/chart-theme.ts` | recharts palette, light accent `#B85C0E` | Grey neutrals unrelated to surfaces |
| Emails (`lib/email-templates.ts`, `lib/communication/email-sender.js`, `inbox.js`) | Stone greys, accent `#B85C0E`, header rule `#FF7012` | Separate grey family |
| PWA / meta | `theme-color` `#07080c` / `#faf8f4`, manifest `#07080c`, `offline.html` greys + `#B85C0E` | |
| Logo assets (`public/brand/*.png`, `public/icons/*.png`, `favicon.svg`) | Bright orange `#FF7012` orbit mark, `#1a1a1a` wordmark/icon ground | Would clash with carrot everywhere |

Usage counts at the start: `gray-*` 1028 class uses, `primary-*` 661, `neutral-*` 270, `red-*` 183, `green-*` 97, `amber-*` 89; token classes already widespread (`text-ink*` 1528, `border-line*` 296, `bg-surface-*` 199). That made a **token-first** migration possible: re-valuing the tokens and scales moves most of the app at once, and the remaining hand-written colours were mapped one by one.

## 2. Final design-token definitions

All defined in `styles/globals.css` (`:root` = light, `.dark` = dark, the default theme) and exposed to Tailwind in `tailwind.config.js`.

| Token | Tailwind | Purpose | Light | Dark |
|---|---|---|---|---|
| `--fo-bg` | `bg-canvas` | Primary background | `#F6F1E8` ivory | `#111B27` navy |
| `--fo-shell` | `bg-shell` | Header/sidebar chrome | `#FAF7F1` | `#0E1721` |
| `--fo-surface-1` | `bg-surface-1` | Cards | `#FFFFFF` | `#172331` |
| `--fo-surface-2` | `bg-surface-2` | Secondary background / inset | `#FCFAF6` | `#1C2938` |
| `--fo-surface-3` | `bg-surface-3` | Elevated / raised / track | `#F0EBE2` | `#243244` |
| `--fo-line` | `border-line` | Hairline border | `#E6DCCB` (sand toward ivory) | `rgba(216,195,165,.10)` |
| `--fo-line-strong` | `border-line-strong` | Emphasised border, inputs | `#D8C3A5` sand | `rgba(216,195,165,.18)` |
| `--fo-text` | `text-ink` | Primary text | `#111B27` | `#F3EEE5` |
| `--fo-text-muted` | `text-ink-muted` | Secondary text | `#4A4E55` | `#B9B3A9` |
| `--fo-text-subtle` | `text-ink-subtle` | Tertiary text, captions | `#6B675F` | `#A6A29B` |
| `--fo-brand` | — | The carrot itself (fills, icons, rules) | `#F18F10` | `#F18F10` |
| `--fo-brand-strong` | — | Carrot for **text** | `#9A5300` | `#F7B260` |
| `--fo-brand-tint` | `bg-tint` | Hover/active wash | carrot 10% | carrot 14% |
| `--fo-sand` | `brand-sand` | Decorative detail | `#D8C3A5` | `#D8C3A5` |
| `--fo-action` | `bg-action` | Primary action | `#F18F10` | `#F18F10` |
| `--fo-action-hover` | `bg-action-hover` | Primary action hover | `#F5A540` | `#F5A540` |
| `--fo-on-action` | `text-action-on` | Text on primary action | `#111B27` | `#111B27` |
| `--fo-accent-line` | `accentline` | Active navigation marker | `#F18F10` | `#F5A540` |
| `--fo-selected` | `bg-selected` | Selected rows/options | carrot 12% | carrot 18% |
| `--fo-focus` | (`--color-focus`) | Focus ring | `#9A5300` | `#F7B260` |
| `--fo-progress` | — | Progress fill | `#F18F10` | `#F18F10` |
| `--fo-disabled-bg` / `-text` | — | Disabled controls | `#E9E5DD` / `#6B675F` | `#243244` / `#A6A29B` |
| `--fo-success` | `text-success` | Success | `#0F7A55` | `#3CC48F` |
| `--fo-warn` | `text-warning`, `text-caution` | Warning (gold, never carrot) | `#8A6100` | `#E8B84A` |
| `--fo-danger` | `text-danger` | Error | `#B4323B` | `#F2656F` |
| `--fo-info` | `text-info` | Information | `#2F5F8A` | `#8CB4DE` |
| `--fo-up` / `--fo-down` | `text-up` / `text-down` | **Market meaning only** | `#0F7A55` / `#B4323B` | `#3CC48F` / `#F2656F` |
| `--fo-neutral-level` | — | Neutral market levels | `#6B675F` | `#A6A29B` |

Legacy `--color-*` variables are kept for components that still read them, but each now points at a token (`--color-primary: var(--fo-brand-strong)`, `--color-focus: var(--fo-focus)` …), so there is one source of truth.

Tonal scales (derived from the core colours, not new brand colours):

- `primary` = `orange` = **carrot**: 50 `#FFF7EC` · 100 `#FEEBD2` · 200 `#FCD3A3` · 300 `#F7B260` · 400 `#F5A540` · **500 `#F18F10`** · 600 `#9A5300` · 700 `#7E4400` · 800 `#5F3300` · 900 `#3F2200` · 950 `#241300`.
- `gray` = `neutral` = `secondary` = **ivory → navy ramp**: 50 `#FAF7F1` · 100 `#F2EDE4` · **200 `#E9E5DD`** · 300 `#D6D0C5` · **400 `#A6A29B`** · 500 `#6B675F` · 600 `#55524D` · **700 `#292D33`** · 800 `#1C2836` · 900 `#162130` · **950 `#111B27`** (bold = the given supporting colours).
- `brand.navy / ivory / carrot / sand` name the four core colours for the rare fixed-colour case (e.g. `bg-brand-navy` bands on Pricing).
- `level-basic` carrot, `level-intermediate` sand, `level-advanced` charcoal/navy.
- Shadows recoloured to navy-based rgba; `glow` is a soft carrot; duplicate `boxShadow`/`animation` keys removed.

## 3. Light-theme mapping

| Element | Old | New |
|---|---|---|
| Page | `#F6F3EE` paper | `#F6F1E8` Warm Ivory |
| Cards | `#FFFFFF` | `#FFFFFF` on ivory, sand hairline `#E6DCCB` |
| Raised / tracks / secondary buttons | `#F3EEE7` | `#F0EBE2` |
| Text / muted / subtle | `#17130E` / `#5F574E` / `#8A8178` | `#111B27` / `#4A4E55` / `#6B675F` |
| Primary button | `#FF7012` fill, `#111` text | `#F18F10` fill, `#111B27` text, hover `#F5A540` |
| Carrot text (links, kickers) | `#C24E00` | `#9A5300` |
| Selection | solid orange | carrot 35% wash |
| Body glow | orange 10% + orange 3.5% | carrot 6% + sand 5% (restrained) |
| Settings / Onboarding (studio) | blue-navy ink, frosted blue, burnt-orange field | Midnight Navy ink, soft-neutral surfaces, **navy** onboarding field with a faint carrot light, sand-edged student pass |

## 4. Dark-theme mapping

| Element | Old | New |
|---|---|---|
| Page / shell | `#08090C` / `#0B0C10` (near black) | `#111B27` Midnight Navy / `#0E1721` |
| Card / inset / raised | `#111318` / `#161920` / `#1D2129` | `#172331` / `#1C2938` / `#243244` (four distinct navy steps) |
| Borders | warm white 7% / 13% | Champagne Sand 10% / 18% |
| Text / muted / subtle | `#F3EFE9` / `#AAA39A` / `#79736B` | `#F3EEE5` / `#B9B3A9` / `#A6A29B` |
| Carrot text | `#FF8A33` | `#F7B260` |
| Landing instrument panels | warm black `#13161D → #0A0C10` | navy `#172331 → #111B27` with sand hairline |
| Footer | bg mixed 30% with black / `#060709` | `surface-3` (light) / `#0B121B` (dark) |

## 5. Files and components changed (88)

- **Token layer:** `tailwind.config.js`, `styles/globals.css`, `styles/landing.css`, `styles/studio.css`.
- **Charts & trading:** `lib/chart-theme.ts` (adds `up`/`down`), `components/trading/CandleChart.tsx`, `components/MarketSignal.tsx`, `components/student/dashboard/Charts.tsx`, `components/admin/AdminAnalyticsCharts.tsx`, `components/instructor/AssignmentAnalyticsCharts.tsx`, `pages/instructor/assignments/analytics/[assignmentId].tsx`, `components/ui/OrbitProgress.tsx`, `components/TradingInterface.tsx`.
- **Public marketing:** `pages/index.tsx`, `pages/pricing.tsx`, `pages/how-it-works.tsx` (light sections now use `bg-canvas`/`text-ink`/`border-line` tokens; dark bands `bg-brand-navy`), `pages/about.tsx`, `components/landing/{HeroVisual,DeviceMock,TwoWaysIn,MethodPath}.tsx`.
- **Shell / navigation:** `components/Header.tsx`, `Sidebar.tsx`, `MobileNav.tsx`, `Footer.tsx`, `loading/RouteProgress.tsx`, `instructor/portal/{PortalShell,TeachingHome}.tsx`, `CourseCard.tsx`, `student/{LessonOutline,SetupGuide}.tsx`, `student/dashboard/{Panels,PracticePanel,YourPath}.tsx`, `pages/dashboard.tsx`, `pages/courses/[id].tsx`.
- **Unified primary buttons** (`bg-primary-600 text-white` → carrot fill + navy text, 33 places): `Chat`, `PwaInstallModal`, `TodoList`, `Quiz`, `ads/ContentAdInterstitial`, `monetization/PaystackCourseUnlock`, `auth/RoleChoice`, `admin/inbox/ConversationPane`, pages `admin/index`, `admin/inbox`, `certificates`, `consultations/*`, `forgot-password`, `reset-password`, `instructor/dashboard`, `leaderboard`, `payments`, `progress`, `student-dashboard/tasks/[id]`.
- **Profile / settings / onboarding:** `components/profile/{CandleMeter,PhotoField,ProfileFields,Skyline,StudentPass}.tsx`, `components/settings/{AppearanceSettings,SettingsShell}.tsx`, `components/AccountSecurity.tsx`, `pages/onboarding.tsx`, `pages/profile.tsx`, `pages/settings/communication.tsx`.
- **Lesson rendering:** `components/course/RichText.tsx` (render classes only, see §6).
- **Emails / branded HTML:** `lib/email-templates.ts`, `lib/communication/email-sender.js`, `lib/communication/inbox.js`, `components/admin/inbox/EmailBody.tsx`, `public/offline.html`.
- **Meta / PWA / assets:** `pages/_document.tsx`, `hooks/useTheme.tsx` (theme-color `#111B27` / `#F6F1E8`), `public/manifest.json`, `src/service-worker.js` (cache version bumped so installed apps pick up the new icons and offline page), `public/brand/*.png`, `public/icons/icon-192.png`, `icon-512.png`, `public/favicon.svg`.
- **Tests updated for the new values** (no assertion removed): `tests/audit-remediation.test.js`, `tests/landing-redesign.test.js`, `tests/referrals-offline.test.js`.

Removed as obsolete: the `.theme-section` CSS remap block (≈50 lines keyed on hex class names) and the `landing-shell` rules for `#07080c / #101214 / #12182a` (now one rule for `bg-brand-navy`).

## 6. Areas requiring special treatment

1. **Trading colours keep market meaning.** Candles were orange (up) and grey (down); they are now **green up / red down** via `--fo-up/--fo-down` in both themes. `MarketSignal` BUY/SELL used the brand fill, and the practice desk's order ticket showed a selected Buy in brand orange; both now use `chip-up` / `chip-down` (green/red tint with the words Buy/Sell, so not colour alone), as do the Buy/Sell chips in open positions and orders. The Settings theme thumbnails draw their little chart in green/red too. P&L in student charts, landing hero target/stop lines and the practice desk keep green/red. Carrot is used only for the selected/brand series (price line, entry marker).
2. **Lesson content colours are stored data.** `lib/course-content.js` whitelists author palette values (`#c24e00`, `#ffe3cc`, …) that are saved inside lessons. Renaming them would strip formatting from existing lessons, so the **stored keys are unchanged** and only `RichText.tsx` renders the old orange key as carrot (`#9A5300` / `#F7B260`) and the orange highlight as a carrot tint. The course-builder toolbar swatch still shows the stored value (`#c24e00`) — cosmetic, editor-only. Other author colours (navy, blue, green, red, yellow, grey) are the author's content and were left as they are.
3. **Logo recolour (please confirm).** The orbit mark was bright `#FF7012`. I recoloured the raster assets pixel-for-pixel: saturated orange → Carrot Orange (brightness preserved), black wordmark/icon ground → Midnight Navy; shapes and transparency untouched. Originals are in git history (and were kept outside the repo during the work). If you prefer to keep the original mark, revert just `public/brand/`, `public/icons/` and `public/favicon.svg`.
4. **Warning vs brand.** Warning is gold (`#8A6100` / `#E8B84A`) so it is never read as the carrot accent. Existing Tailwind `amber-*`/`yellow-*` status classes (≈130 uses) were left as warning semantics.
5. **Google sign-in button** keeps Google's required brand colours.
6. **Emails:** buttons and labels use carrot 600 `#9A5300` (white label 5.8:1); `#F18F10` appears as the 3px header rule only (decorative).
7. **Instrument panels** on the landing page and student dashboard stay dark in both themes (navy, like a device screen); they redeclare the tokens so components inside remain legible in the light theme.

## 7. Accessibility and contrast findings

WCAG 2.x contrast, computed (`node contrast.js`, sRGB relative luminance):

| Pair | Ratio | Result |
|---|---|---|
| Light text `#111B27` on ivory | 15.43 | AAA |
| Light muted `#4A4E55` on ivory / white | 7.43 / 8.36 | AAA |
| Light subtle `#6B675F` on ivory / surface-3 | 5.00 / 4.74 | AA (was 3.45 — **fixed**) |
| Carrot text `#9A5300` on ivory / white | 5.17 / 5.82 | AA |
| Button text `#111B27` on carrot `#F18F10` (both themes) | 7.17 | AAA |
| Button text on hover `#F5A540` | 8.54 | AAA |
| White on carrot 600 `#9A5300` (emails, avatars) | 5.82 | AA |
| Light-theme chart graphics `#C96F00` on white / ivory | 3.65 / 3.24 | ≥3:1 non-text |
| Carrot `#F18F10` itself on white (fills only; never text or thin lines) | 2.42 | fill with navy text only |
| Carrot `#F18F10` on dark card | 6.57 | ≥3:1 |
| Focus ring light `#9A5300` on ivory / dark `#F7B260` on navy | 5.17 / 9.50 | ≥3:1 |
| Disabled text light `#6B675F` on `#E9E5DD` / dark `#A6A29B` on `#243244` | 4.48 / 5.12 | distinguishable, still legible |
| Up / down light on white | 5.34 / 6.07 | AA |
| Warn / info light on white | 5.54 / 6.72 | AA |
| Dark text `#F3EEE5` on navy / raised | 15.02 / 11.25 | AAA |
| Dark muted `#B9B3A9` on card | 7.63 | AAA |
| Dark subtle `#A6A29B` on card / raised | 6.25 / 5.12 | AA (was 3.96 — **fixed**) |
| Dark carrot text `#F7B260` on card | 8.70 | AAA |
| Up / down / warn / info dark on card | 7.18 / 5.20 / 8.62 / 7.34 | AA |

Other findings:
- One white-on-orange-500 avatar in `MobileNav` was changed to navy text; no white-on-500 text remains.
- Carrot 400/500 used as **text** (`text-primary-400/500`, ~120 places, often icons) render in the deep carrot `#9A5300` in the light theme via one rule in `globals.css`; the always-navy panels keep the bright carrot.
- Input focus borders use the focus token (`#9A5300` light / `#F7B260` dark), not the raw carrot.
- `.btn-primary:disabled` now uses the neutral disabled tokens instead of a 50%-faded carrot.
- Status is not colour-only: BUY/SELL chips carry the words, score bands carry their range labels, candles carry the chart `aria-label` with the latest close and range.
- Light `--fo-line` (`#E6DCCB` on ivory) is a decorative hairline; inputs use `--fo-line-strong` plus the focus ring. As before, unfocused input borders are below 3:1; inputs are identified by labels and filled surfaces. Noted, unchanged in kind.

## 8. Remaining hard-coded colour references

Intentional, after the sweep:
- **Market/status literals** in SVG illustrations and chart constants where recharts/SVG need literal values: `#3CC48F`, `#F2656F`, `#7FE0B6`, `#F8A0A6`, `#0F7A55`, `#B4323B` (same values as the up/down tokens).
- **Fixed brand literals** inside always-dark illustrations (landing hero, device mock, student pass, onboarding pass): `#111B27`, `#1C2938`, `#172331`, `#F3EEE5`, `#A6A29B`, `#F7B260`, `#F18F10`, `#D8C3A5`.
- **Author palette** in `lib/course-content.js`, `components/course/RichText.tsx`, `components/builder/TextBlockEditor.tsx` (stored lesson data — see §6.2).
- **Google brand colours** in `components/auth/GoogleButton.tsx`.
- **Email HTML** in `lib/email-templates.ts`, `lib/communication/*.js` (mail clients need inline literals; all on the new palette).
- **Tailwind `amber`/`yellow`/`green`/`red`/`blue`** status classes (warning/success/error/info semantics).

No `#FF7012`, `#FF8A33`, `#C24E00`, `#07080C`, `#171717`, `#172B45` or other legacy brand values remain in application code outside the stored author-palette keys.

## 9. Testing results

- `npm test`: **1517 / 1518 pass**. The one failure is the known date-dependent Phase 11 test (`phase-11-student-analytics.test.js` "routes: a request cannot name another student"), which fails identically on `origin/master`. Three tests that pinned old colour literals were updated to the new values (§5).
- `npx tsc --noEmit`: **pass** (0 errors).
- `next lint`: **0 errors** (pre-existing warnings only).
- `next build` (production): **pass**.
- Trading suites (`phase-10-*`, `phase-9-10-remediation`, `trade-reviews`): 144 / 144 after the Buy/Sell change.
- Visual check: both builds run locally in development mode (production mode refuses a non-HTTPS origin) against a throwaway database, captured with Playwright/Chromium at 1440×900 and 390×844 in dark and light for public, student, instructor, admin and super-admin views. See §10.

Screenshot environment (owner instruction: the shared dev database lacks production features, so a throwaway database was used): a local MongoDB 9.0 instance on `127.0.0.1:27118` with its data in the session scratchpad (not in the repo), authentication on, and one `forexorbit_dev` user scoped to `Forex_elearning_dev`. It was seeded with `scripts/seed-dev.js` (35 demo users, 8 courses, progress, quiz scores, certificates), `course-lessons/forex-scams/seed.js` (the published free course with images) and `scripts/market-init.js` (the synthetic market, ACTIVE). Both servers were pointed at it through the `MONGO_URI` environment variable only; no file was changed. Every role (student, instructor, admin, super admin) and both themes were captured with 0 failures.

## 10. Screenshots (before → after)

Captured from `origin/master` 97bd198 (before, port 3101) and this branch with the Carrot Orange accent (after, port 3100), both in development mode against the same throwaway database. Desktop images are scaled to 1200 px wide, phone images are 390 px. Files: `docs/audits/brand-colour-migration/`.

| View | Before | After |
|---|---|---|
| Public homepage — dark, desktop | ![before](brand-colour-migration/public-home-dark-desktop.before.webp) | ![after](brand-colour-migration/public-home-dark-desktop.after.webp) |
| Public homepage — light, desktop | ![before](brand-colour-migration/public-home-light-desktop.before.webp) | ![after](brand-colour-migration/public-home-light-desktop.after.webp) |
| Public homepage — dark, phone | ![before](brand-colour-migration/public-home-dark-phone.before.webp) | ![after](brand-colour-migration/public-home-dark-phone.after.webp) |
| Pricing — light | ![before](brand-colour-migration/public-pricing-light-desktop.before.webp) | ![after](brand-colour-migration/public-pricing-light-desktop.after.webp) |
| Sign in — dark | ![before](brand-colour-migration/auth-login-dark-desktop.before.webp) | ![after](brand-colour-migration/auth-login-dark-desktop.after.webp) |
| Student dashboard — dark | ![before](brand-colour-migration/student-dashboard-dark-desktop.before.webp) | ![after](brand-colour-migration/student-dashboard-dark-desktop.after.webp) |
| Student dashboard — light | ![before](brand-colour-migration/student-dashboard-light-desktop.before.webp) | ![after](brand-colour-migration/student-dashboard-light-desktop.after.webp) |
| Student dashboard — dark, phone | ![before](brand-colour-migration/student-dashboard-dark-phone.before.webp) | ![after](brand-colour-migration/student-dashboard-dark-phone.after.webp) |
| Course detail — dark | ![before](brand-colour-migration/course-detail-dark-desktop.before.webp) | ![after](brand-colour-migration/course-detail-dark-desktop.after.webp) |
| Lesson reader — light | ![before](brand-colour-migration/lesson-reader-light-desktop.before.webp) | ![after](brand-colour-migration/lesson-reader-light-desktop.after.webp) |
| Lesson reader — dark | ![before](brand-colour-migration/lesson-reader-dark-desktop.before.webp) | ![after](brand-colour-migration/lesson-reader-dark-desktop.after.webp) |
| Practice desk — dark | ![before](brand-colour-migration/practice-desk-dark-desktop.before.webp) | ![after](brand-colour-migration/practice-desk-dark-desktop.after.webp) |
| Practice desk — light | ![before](brand-colour-migration/practice-desk-light-desktop.before.webp) | ![after](brand-colour-migration/practice-desk-light-desktop.after.webp) |
| Instructor dashboard — dark | ![before](brand-colour-migration/instructor-dashboard-dark-desktop.before.webp) | ![after](brand-colour-migration/instructor-dashboard-dark-desktop.after.webp) |
| Instructor dashboard — light | ![before](brand-colour-migration/instructor-dashboard-light-desktop.before.webp) | ![after](brand-colour-migration/instructor-dashboard-light-desktop.after.webp) |
| Admin dashboard — light | ![before](brand-colour-migration/admin-dashboard-light-desktop.before.webp) | ![after](brand-colour-migration/admin-dashboard-light-desktop.after.webp) |
| Admin dashboard — dark | ![before](brand-colour-migration/admin-dashboard-dark-desktop.before.webp) | ![after](brand-colour-migration/admin-dashboard-dark-desktop.after.webp) |
| Super Admin dashboard — dark | ![before](brand-colour-migration/superadmin-dashboard-dark-desktop.before.webp) | ![after](brand-colour-migration/superadmin-dashboard-dark-desktop.after.webp) |
| Super Admin dashboard — dark, phone | ![before](brand-colour-migration/superadmin-dashboard-dark-phone.before.webp) | ![after](brand-colour-migration/superadmin-dashboard-dark-phone.after.webp) |
| Settings (appearance) — light | ![before](brand-colour-migration/settings-light-desktop.before.webp) | ![after](brand-colour-migration/settings-light-desktop.after.webp) |

Notes on the captures:
- **Practice desk chart:** the synthetic market follows real time, and the captures were taken on Sunday 13 December 2026, so the market showed its weekend closure (reopens 22:00 GMT) and the chart area is empty. The practice account, order ticket (Buy now market green, Sell red) and the neutral disabled “Place order” are visible. Candle colours are verified in code (`components/trading/CandleChart.tsx` uses `--fo-up` / `--fo-down`) and in the landing-page hero chart.
- The round “N” button (bottom left) is the Next.js development overlay, not part of the product.


## Restrictions honoured

No production data or environment variables changed; `settings.json` untouched; nothing committed, pushed or deployed. All final screenshots come from the throwaway database described in §9.

One earlier step touched the **shared dev** database (`Forex_elearning_dev` on Atlas), before the switch to a throwaway database: with the owner's approval, the 35 `@demo.com` accounts were given a new password with `scripts/reset-dev-demo-passwords.js` (password field only), and the first screenshot attempts signed in to it, which creates normal session and activity records. The new dev demo password is in the session notes, not in this report.
