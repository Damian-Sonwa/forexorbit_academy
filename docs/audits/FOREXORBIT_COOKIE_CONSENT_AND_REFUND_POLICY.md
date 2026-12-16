# Cookie consent, Cookie Policy and refund policy

Date: 16 December 2026
Worktree: `C:\Users\Juliet\Downloads\forexorbit_academy-indexnow`, branch `feat/founder-details` (off origin/master `fdfd0af`; it also carries the founder-details changes)
Status: **uncommitted, not pushed, not deployed.** No production environment variables, data or payment settings were changed.

> This is not legal advice. The pages describe the platform's real behaviour and follow the usual standards (GDPR and ePrivacy as interpreted by the EDPB, UK GDPR and PECR, Nigeria's NDPA 2023). Whether they satisfy the law in each target market still needs a qualified professional (section 6).

## 1. Audit: what the platform actually stores and loads

I read the code: every `Set-Cookie`, `document.cookie`, local storage, session storage, IndexedDB and Cache API call, every third-party script and origin, and the fonts.

| Finding | Status before | Now |
|---|---|---|
| Analytics, tracking or social pixels | **None found** | None (a test fails if one is added) |
| Google Fonts (`fonts.googleapis.com`) on **every page** | Sent every visitor's IP address to Google | **Self-hosted** (`public/fonts`, `styles/fonts.css`; Latin and Latin Extended subsets, including ₦). Removed from the CSP |
| `fo_ref` invite cookie (30 days) | Set for anyone arriving with `?ref=`, with no consent | **Functional, opt-in.** The code is kept in memory for the visit and sent with sign-up (email: request body; Google: sealed in the 10-minute sign-in state cookie). The cookie is written only with consent |
| Video resume positions (`fo-playback:*`) | Written for everyone | **Functional, opt-in.** Without consent nothing is read or written |
| YouTube and Vimeo lesson videos (`react-player`) | Loaded the third-party player on sight | **Video embeds, opt-in.** Click-to-load placeholder ("Load this video" or "Always allow video embeds"). YouTube uses `youtube-nocookie.com`; Vimeo uses Do Not Track |
| Ads (AdSense / PropellerAds code) | Off by environment, but would have loaded without consent if switched on | Load **only with advertising consent**, and the category appears only if a provider is configured. None is today |
| Paystack inline script | Loads only at checkout | Unchanged. Strictly necessary for a payment the user asked for; documented |
| Google sign-in | Redirect to Google's own pages | Unchanged; documented (Google's cookies, on Google's domain) |
| Session, OAuth state, theme, install hint, offline lessons, builder backup, service-worker cache | Necessary or user-requested | Unchanged; documented with lifetimes |
| `lib/demo-access-helper.ts` (local storage) | Not imported anywhere (dead code) | Left as is; a test checks it stays unused |
| Agora (in-app video calls) | Code present; you confirmed it is not live | Not in the policies. **If enabled, the privacy and cookie policies must be updated first** |

The full list is in `lib/cookie-inventory.ts`. The Cookie Policy page is built from it, and `tests/cookie-consent.test.js` fails if the code writes a cookie or storage key that isn't listed.

## 2. Consent management (what was built)

- **`lib/consent.ts`**:
  - Categories: functional, media, advertising. Strictly necessary is always on.
  - The choice is stored in the first-party `fo_consent` cookie (`v1.f0.m0.a0.<time>`) for 6 months, then the visitor is asked again. The version number lets a category change re-ask sooner.
  - On the server, and before a choice is made, nothing optional is allowed.
  - Withdrawing a category deletes what it stored: the `fo_ref` cookie, video positions, ad session keys.
- **`components/CookieConsent.tsx`**:
  - First-visit banner with **Reject non-essential**, **Customise** and **Accept all**. Reject and Accept have identical styling. Ignoring the banner leaves everything optional off.
  - The settings dialog uses switches that start off. It is modal, traps focus, closes with Escape, returns focus, and stacks above every other overlay.
- **Changing choices later**: "Cookie settings" in every footer on the site (shared, landing, pricing and how-it-works), on the Cookie Policy and Privacy pages, under Settings → Appearance for signed-in users, and on the video placeholder.
- The install-app prompt waits until the cookie banner has been answered, so the two never cover each other.

### Verified in a real browser (headless Edge, fresh profile, production build)

| Check | Result |
|---|---|
| Servers contacted on first load, before any choice | **Only the site itself** (no Google Fonts, no third party) |
| Cookies and local storage before any choice, arriving via an invite link | **None** |
| Fonts | Inter 400–700 and Poppins 600 loaded from `/fonts` |
| Banner shown; install prompt held back | Yes / yes |
| Reject non-essential | `fo_consent=v1.f0.m0.a0…` only; the banner stays gone after reload |
| Customise → Functional on → Save (after an invite link) | `fo_consent=v1.f1…` and `fo_ref=ABCDEFGH` written at that moment |
| Reject all afterwards | `fo_ref` deleted |
| Dialog: focus inside, Tab wraps, Escape closes, closing without choosing stores nothing | All yes |
| Cookie Policy at 390 px | 12 storage items listed; no sideways scroll |

## 3. Pages

- **New: `/cookies` (Cookie Policy):** summary, what cookies are, how choices work, one section per category with every item (name, type, provider, purpose, lifetime), third parties and when they act, what is *not* used, browser controls, changes, contact. Added to the sitemap, the `/legal` hub, the trust-page index, both footers, the Terms and `llms.txt`.
- **Privacy Policy:**
  - Names the controller (Mr. Damian SM, an individual).
  - New legal-basis table: contract, legitimate interests, consent, legal obligation.
  - Processors updated: Google is for sign-in only (fonts removed); a YouTube/Vimeo row says "only if you allow".
  - States there is no profiling or automated decision-making.
  - Retention made more specific.
  - Full rights list: access, correction, deletion, restriction, objection, portability, withdrawing consent.
  - Complaint routes: NDPC (Nigeria), ICO (UK), EU authorities.
  - The cookies section now summarises and links to the Cookie Policy and the settings.
- **Refund Policy (rewritten to your decisions):**
  - Case-by-case review, **no blanket window**, and no request refused just because of when it was made.
  - Normally refunded: duplicate payments; charged for a failed payment; technical problems we can't fix; not as described.
  - Dissatisfaction: weighed on the problem, whether it can be fixed, how much of the course was used, and time since purchase.
  - May be declined: trading results; a course largely used with no fault; serious breaches of the terms; already refunded or charged back; money not paid to us. Stated as usual reasons, not automatic rules.
  - **Paystack fees:** Paystack does not return its fee to the merchant on a refund ([Paystack support](https://support.paystack.com/en/articles/2127106)). The policy says we **do not pass that on**: a full refund returns everything the customer paid, including the fee they paid at checkout. This matches the code, where a payment records the full amount charged and a refund defaults to it. Bank or currency-conversion charges are not ours to refund, and the policy says so.
  - It preserves statutory rights, explicitly including the UK/EU 14-day cancellation right.
  - The pricing page's refund box now matches and links to the policy.
- **Terms:** link to the Cookie Policy.

## 4. Files

New: `lib/consent.ts`, `hooks/useConsent.ts`, `lib/cookie-inventory.ts`, `lib/video-host.ts`, `components/CookieConsent.tsx`, `components/CookieSettingsButton.tsx`, `pages/cookies.tsx`, `styles/fonts.css`, `public/fonts/*.woff2` (8 files, about 173 KB in total; a page typically uses about 60 KB), `tests/cookie-consent.test.js`, this report.

Modified:
- Consent wiring: `lib/ads-config.ts`, `lib/playback-position.ts`, `lib/referral-capture.ts`, `lib/google-oauth.js` (+ `.d.ts`), `pages/api/auth/google/start.ts`, `pages/api/auth/google/callback.ts`, `hooks/useAuth.tsx`, `components/auth/GoogleButton.tsx`, `components/VideoPlayer.tsx`, `components/PwaInstallModal.tsx`, `components/settings/AppearanceSettings.tsx`
- Pages and layout: `pages/_app.tsx`, `pages/_document.tsx`, `pages/privacy.tsx`, `pages/refunds.tsx`, `pages/terms.tsx`, `pages/pricing.tsx`, `pages/how-it-works.tsx`, `pages/index.tsx`, `pages/legal/index.tsx`, `components/Footer.tsx`
- Config and SEO: `lib/site-identity.ts`, `lib/seo.js`, `next.config.js` (CSP fonts)
- Tests and scripts: `package.json` (test list), and tests updated for the new behaviour: `course-purchase`, `google-oauth`, `landing-redesign`, `referrals-offline`, `trust-pages`

## 5. Tests

| Check | Result |
|---|---|
| `tests/cookie-consent.test.js` (12) | Pass |
| `npm test` | **1580 / 1581**. The one failure is the known date-dependent phase-11 test, which also fails on the base |
| `tsc --noEmit`, `next lint`, `next build` | Pass |
| Real-browser checks | Section 2 |

Not tested: a signed-in lesson with a real YouTube video (the dev database was deliberately not used), and dark-theme screenshots of the banner.

## 6. Needs professional review / owner decisions

1. **EU/UK 14-day right to cancel:** checkout does not ask buyers to agree to immediate access and acknowledge losing that right, so UK/EU consumers keep it for 14 days. The policy honours it. If you want the waiver, checkout needs an explicit tick box, and that wording needs a lawyer.
2. **Nigeria (NDPA 2023, GAID 2025):** whether you must register with the NDPC as a data controller, and whether you need a DPO or annual compliance audit at your scale.
3. **International transfers:** the policy says data may be processed abroad. Confirm the data processing agreements and transfer clauses with Render, MongoDB Atlas, Paystack and Resend.
4. **Retention periods:** the policy says "as long as accounting and tax law requires". A lawyer can supply the exact period for your country.
5. **Legal bases:** check the table, especially legitimate interests for security and messages.
6. **Still unconfirmed services:** Cloudinary/R2 and the AI provider are marked "where enabled". Tell me whether they are live.
7. **If ads or in-app video calls are ever switched on:** update the Cookie and Privacy policies first. The advertising consent switch appears automatically once an ad provider is configured.

---

## 7. Governing law and jurisdiction (owner decision, 16 December 2026)

Nigeria is the country of operation. The laws of the Federal Republic of Nigeria govern the Terms.

| Page | Change |
|---|---|
| Terms §1–2 | Operated by an individual in Nigeria; educational materials, courses and simulated trading. States that it holds no licence from, and is not regulated by, any financial regulator (including SEC Nigeria and the CBN), and claims none |
| Terms §13 (new) | Consumer rights preserved: FCCPA 2018; the mandatory consumer law of the user's country (e.g. the UK/EU 14-day cancellation right); NDPA 2023 and GDPR/UK GDPR data rights |
| Terms §14 (new) | Nigerian law governs. Disputes: talk to us first (aim to resolve within 30 days), then voluntary mediation (e.g. a Multi-Door Courthouse), then the courts of Nigeria. **Consumers outside Nigeria may also sue in their home courts and keep their mandatory local protections.** Complaints may go to the FCCPC, the NDPC or local authorities. No forced arbitration and no class-action waiver |
| Terms §15 (new) | Severability, no waiver, entire agreement, English language |
| Privacy §2 (new) | Which laws apply: NDPA 2023 (operator in Nigeria; NDPC); GDPR/UK GDPR where we offer services to people in the EU/UK; stronger local law respected |
| Refunds §10 | FCCPA 2018 rights and the FCCPC named |

Tests: `tests/trust-pages.test.js` covers the governing law, the dispute clause and consumers' home rights, and checks that no arbitration, class-action waiver or regulatory claim appears. `npm test` 1581/1582 (the known date test); build passes.

**For the lawyer:**
- Whether to name a specific state's High Court or Multi-Door Courthouse (this depends on where you are based).
- Whether GDPR Art. 27 / UK GDPR Art. 27 requires an EU or UK representative, given that you actively offer courses to people there.
- Whether NDPC registration or annual audit filing applies at your data volume.
- Whether the FCCPA (or its regulations) requires specific disclosures at checkout.
