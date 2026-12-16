# ForexOrbit Academy: founder identity, business transparency and trust

Date: 16 December 2026
Worktree: `C:\Users\Juliet\Downloads\forexorbit_academy-trust`, branch `feat/founder-trust`, off origin/master `0be40d9`
Status: **uncommitted, not pushed, not deployed.** No production environment variables, database records or payment settings were changed.

> This report is not legal advice. Every policy page needs review by a qualified professional before anyone relies on it (section 8).

---

## 1. Initial findings

**Starting point.** An earlier, interrupted session had started this same brief in the SEO worktree (`forexorbit_academy-seo`). It left uncommitted edits to About, Contact, Terms, Privacy, Legal and both footers, and it added `components/trust/TrustLayout.tsx`. That draft could not build, because it imported `lib/site-identity.ts`, which did not exist, and it linked to `/refunds`, `/risk-disclosure` and `/disclaimer`, which did not exist either. I copied the draft into a clean worktree, checked each claim against the code, and finished the work. The SEO worktree still contains its own copy of the draft, untouched.

What production (0be40d9) had:

| Area | Finding |
|---|---|
| About (`/about`) | Product description only. It said nothing about who operates the platform, gave no mission and did not separate education from trading. The unverified statistics had already been removed. |
| Contact (`/support`) | Two verified inboxes (`lib/contact.ts`: support@ and feedback@mail.forexorbit-academy.top). Enquiries were not split by type, there was no complaints route and nothing said who you are writing to. `/contact` returned 404. |
| Terms | Generic template. It said admins "issue certificates", but certificates are switched off (`FEATURES.CERTIFICATES = false`). It did not cover payments, refunds or the practice desk. "Last Updated" was the **render date** (`new Date()`), so it changed on every request. |
| Privacy | Generic. It claimed cookies were used to "analyze platform usage", but no analytics are installed. It did not name the services that process data, such as Paystack, Resend, Google sign-in, Atlas and Render. It also showed the render date as "Last Updated". |
| Refund policy | No page. Refund wording existed only on `/pricing`: no automatic refunds; each request is reviewed; the outcome can be full, partial or no refund; refunds are paid back through Paystack. |
| Risk disclosure / Educational disclaimer | No pages. Short risk notices appeared only in the footers and on the landing page. |
| Legal hub (`/legal`) | Linked only to Privacy and Terms. Its styling was older than the current design system. |
| Operator identity | **Nothing on the site said who runs the platform.** Nothing claimed it was a company either. |
| Phone number | `+234 813 244 6354` was already published on the Terms page (section 7, Q4). |
| Structured data | The home page had `EducationalOrganization` and `WebSite`, with no fabricated fields. There was no `contactPoint`. |
| Unbacked claims | The footer said "expert instructors", but no credentials are verified. |

## 2. Pages created or updated

| Route | Status | Contents |
|---|---|---|
| `/about` | Rewritten | What it is, why it exists, **who runs it (independently founded and operated by an individual, not a registered company, broker or regulated firm)**, what learners can expect, an "Education, not a trading service" panel (we do / we do not), the approach to responsible education, and a CTA to the courses. **The founder card is coded but hidden** until the owner supplies and approves the details (section 7). |
| `/support` (Contact) | Rewritten | Five enquiry cards: General, Technical support, Student assistance, Business enquiries, Feedback and complaints. Each card opens a mailto with a subject line, so messages arrive pre-sorted in the Communication Centre. It also has a "Who you are writing to" panel, self-service links and anchors (`/support#business` etc.). There is no phone number, address or registration number. |
| `/contact` | New redirect | Permanent 308 to `/support`. |
| `/terms` | Rewritten | The operator model, education-only scope, 18+ eligibility, roles, payments (one-off, Paystack, NGN, fee at checkout), the practice desk has no cash value, acceptable use, community, IP, availability, limits of liability, termination and changes. The certificate claim is removed. Fixed revision date. |
| `/privacy` | Rewritten | Who is responsible, what is collected (taken from the code), how it is used, a **processor table** (Render, Atlas, Paystack, Resend, Google, plus optional services marked "where enabled"), sharing, security, retention, rights, cookies and device storage, children, changes. The false analytics claim is removed. Fixed revision date. |
| `/refunds` | **New** | How payments work, the reviewed refund process in 3 steps, what a refund does to access (a full refund *may* end access; a partial refund does not), payment problems that are not refunds, and contact. This matches `lib/payment-refunds.js`. |
| `/risk-disclosure` | **New** | "Forex trading involves substantial risk": loss, leverage, market and execution risks, brokers and scams, **practice results are simulated and do not represent real trading performance**, and your decisions are your own. The summary box is `data-nosnippet`. No statistics or regulators are cited. |
| `/disclaimer` | **New** | General education only, who provides it, instructor feedback, AI features, examples and practice results, accuracy, your decisions. |
| `/legal` | Rewritten | A hub card for each trust page, with its revision date. |
| Footers | Updated | The shared footer and the landing footer now have a Legal column linking Terms, Privacy, Refunds, Risk disclosure and Disclaimer. The landing footer link "About" is now "About & founder". "Expert instructors" is now "feedback from instructors". |

**Shared design.** `components/trust/TrustLayout.tsx` gives every trust page the same structure: the existing header and footer, a brand hero with the landing-page contour lines, a sticky "Trust & policies" index (a horizontally scrolling chip row on phones), a reading column built on the existing design tokens (`ink`, `line`, `surface-*`, `--fo-brand`), and a closing "Questions about this page?" contact card. Pages are static and server-rendered, with no client data fetching.

## 3. Files modified

New:
- `lib/site-identity.ts`: `OPERATOR` (all founder fields `null`), `POLICY_UPDATED` (fixed dates), `TRUST_PAGES`, `formatPolicyDate`
- `components/trust/TrustLayout.tsx`
- `pages/refunds.tsx`, `pages/risk-disclosure.tsx`, `pages/disclaimer.tsx`
- `tests/trust-pages.test.js`
- `docs/audits/trust-screenshots/*.png`, this report

Modified:
- `pages/about.tsx`, `pages/support/index.tsx`, `pages/terms.tsx`, `pages/privacy.tsx`, `pages/legal/index.tsx`
- `components/Footer.tsx`, `pages/index.tsx` (landing footer only), `pages/help.tsx` (one line: "expert instructors" softened)
- `lib/seo.js`: new public pages, titles and descriptions, `contactPoint`
- `next.config.js`: the `/contact` redirect
- `tests/seo.test.js`, `tests/ux-header-nav.test.js`: assertions updated to the new page structure

Not touched: dashboards, student, instructor, admin and Super Admin pages, APIs, payments, the database and environment variables.

## 4. SEO changes

- **Titles and descriptions:** unique entries in `PAGE_SEO` for `/refunds`, `/risk-disclosure` and `/disclaimer`, and rewritten entries for `/about`, `/support`, `/legal` and `/privacy`. All are within the existing length and no-hype tests.
- **Canonicals and Open Graph:** every trust page renders through `PageSeo`, so it gets a self-canonical URL on https://forexorbit-academy.top, `og:url`, `og:title`, `og:description`, the default OG card and Twitter tags. Verified on the built app.
- **Robots:** all trust pages are `index, follow`. They are not under any private prefix and `robots.txt` allows them (`Allow: /`).
- **Sitemap:** `/refunds`, `/risk-disclosure` and `/disclaimer` were added to `PUBLIC_PAGES`, so they appear in `/sitemap.xml` (tested).
- **Internal links:** About ↔ Contact ↔ every policy through the sticky index, the `/legal` hub, both footers, and links within the text (About → risk disclosure and disclaimer; Refunds → pricing and payment terms; Disclaimer → About#who; Contact → About#who and Refunds).
- **Private areas:** unchanged. `/dashboard`, `/admin`, `/payments` etc. still send `X-Robots-Tag: noindex, nofollow`, and their APIs return 401 without a session (checked: `/api/auth/me` 401, `/api/admin/refunds` 401).

No promise is made about rankings or AI-search results. These changes make accurate information easier to find; they do not guarantee how anything is shown.

## 5. Structured-data changes

| Page | JSON-LD |
|---|---|
| `/` | `EducationalOrganization` now also has a `contactPoint` (customer support, the verified support email, English). **No** `founder`, `address`, `telephone`, `legalName`, `taxID`, ratings or awards. |
| `/about` | `AboutPage` (about → the organization) and `BreadcrumbList` |
| `/support` | `ContactPage` and `BreadcrumbList` |
| `/terms`, `/privacy`, `/refunds`, `/risk-disclosure`, `/disclaimer`, `/legal` | `BreadcrumbList` |

A test in `tests/trust-pages.test.js` fails if `organizationLd` ever gains a founder, address, telephone, legal name, tax ID, rating or award. A `Person` (founder) node should be added only after the owner approves the details in section 7.

Validation: every JSON-LD block on the built pages parsed as valid JSON with the expected types (local script). **Not done:** a run through Google's Rich Results Test / Schema Markup Validator, which needs the pages to be live (owner action after deploy).

## 6. Tests performed and results

| Check | Result |
|---|---|
| `npm test` (full suite) | **1551 / 1552 pass.** The one failure, `phase-11-student-analytics: routes: a request cannot name another student`, also fails on the untouched base (date-dependent, a known issue) |
| `tests/trust-pages.test.js` (new, 6 tests) | Pass. Covers: every trust page exists, is public, indexable, in the sitemap and uses the trust layout; no wording claiming registration, licence, regulation or authorisation; no Ltd/RC numbers; "guarantee" only in negative sentences; the founder stays hidden while `OPERATOR` is null; no fabricated organization fields; five enquiry types using only the verified inboxes; no phone on Contact; the `/contact` redirect; footers link every policy; fixed revision dates; the risk wording |
| `tsc --noEmit` | Pass |
| `next build` | Pass. All eight trust pages are pre-rendered as static HTML |
| Routes on the built app (`next start`) | `/about /support /terms /privacy /refunds /risk-disclosure /disclaimer /legal` → 200 without signing in; `/contact` → 308 `/support` |
| Metadata on the built app | Each page has its own title, a description, a self-canonical URL, `index, follow`, `og:url` and exactly one `<h1>` |
| Phone width (390 px, Edge via DevTools protocol) | No horizontal overflow on any of the 8 pages (`scrollWidth == 390`). See screenshots in `docs/audits/trust-screenshots/` |
| Desktop (1440 px) | Checked visually: About (screenshot saved) |

Not tested: dark theme screenshots (the tokens are shared, so dark mode should follow the existing theme, but I did not inspect it), screen-reader passes, and the live deploy.

## 7. Outstanding information required from the owner

Nothing below has been invented. Until it is supplied, the site states only the operating model.

1. **Founder details** (all optional; each one needs your explicit approval to publish). Fill in `OPERATOR` in `lib/site-identity.ts`:
   - Public name, exactly as it should appear (or confirm the founder stays anonymous)
   - Role line (e.g. "Founder")
   - A short story, written or approved by you. Include only true experience and qualifications.
   - A photo, if you want one (an approved file under `/public/images/`)
   - Whether a `Person` / `founder` node may then be added to structured data
2. **Country of operation and governing law.** Needed for the Terms (governing law and courts) and the Privacy policy (which data-protection law applies). Neither page names one today.
3. **Refund rules.** Confirm the current fully discretionary review is the policy you want, or set a window (e.g. "within N days, if less than X% of the course is completed"). Also confirm whether Paystack's fee is refundable.
4. **Phone number +234 813 244 6354.** It was already on the Terms page before this work and is still on Terms and Privacy. Confirm it is meant to be public and is not a personal number. If it should not be published, say so and I will remove it. It is deliberately **not** on the Contact page or in structured data.
5. **Age limit.** The new Terms and Privacy say users must be **18 or over**. The old pages had no age rule, and signup does not check age. Confirm 18+ (recommended for forex content) or give the age you want.
6. **Optional services in production.** The Privacy table marks Cloudinary/R2, Agora, the AI provider and the ad network as "where enabled". Tell me which are switched on in production so the table can drop "where enabled" for those and remove the rest.
7. **Any registered business name.** If you later register a business, send the exact registered name and number. Only then can it be added, and it must be kept separate from the founder's identity.
8. **Response times.** None are promised. If you want one (e.g. "within 2 working days"), confirm it is realistic.

## 8. Legal or compliance issues requiring professional review

- **All five policies** (Terms, Privacy, Refunds, Risk disclosure, Educational disclaimer) are plain-language drafts that describe how the platform works. They are not legally reviewed.
- **Limitation of liability and "as is" wording** (Terms §11): enforceability depends on the governing law and consumer protections.
- **Discretionary refunds** (Refunds): local consumer law (for example in Nigeria, the UK or the EU) can give statutory refund or cancellation rights for digital content. The page says it does not override such rights, but a professional should confirm the policy is lawful where your learners are.
- **Data protection** (Privacy): legal bases, international transfers (Render in the US, Atlas in Europe, others), retention periods, how to handle access and deletion requests, and whether registration with a regulator (for example Nigeria's NDPC) is required for an individual operator.
- **User-content licence and IP** (Terms §9): instructor-created content ownership should be agreed in writing with instructors.
- **Financial-promotion rules:** some countries regulate forex *education* marketing as well as forex trading. A professional should confirm the landing and course copy does not count as a financial promotion where you advertise.
- **Ads in free lessons:** if an ad network is enabled, cookie-consent rules (for example the GDPR/ePrivacy for EU visitors) may require a consent banner, which the site does not have.
- **Age verification:** stating 18+ without checking it may not be enough in some countries.

## 9. Owner approvals needed before release

1. Review the pages (run the worktree locally, or read the screenshots).
2. Answer section 7, especially items 2–5.
3. Have the policies professionally reviewed (section 8).
4. Then approve commit → push to origin/master → deploy. Nothing has been committed or pushed.
5. After deploy: run the trust pages through Google's Rich Results Test, and request indexing for `/about`, `/support`, `/refunds`, `/risk-disclosure` and `/disclaimer` in Search Console.

---

## 10. Owner decisions, 16 December 2026 (applied)

| Item (section 7) | Decision | Where |
|---|---|---|
| 1. Founder details | Publish the name **Mr. Damian SM**, described as a "software developer with a passion for the currency markets". **No photograph:** an abstract 3D emblem (orbital rings around a lit sphere, geometric accents, brand colours) stands in for it. | `lib/site-identity.ts`, `components/trust/FounderEmblem.tsx`, `pages/about.tsx` (founder card, and a `Person` node in structured data with name, honorific, role and description only) |
| 4. Phone number | **Removed** from Terms and Privacy. It is not published anywhere. | `pages/terms.tsx`, `pages/privacy.tsx` |
| 5. Age limit | **18+**, or older where local law requires. The Terms note that brokers set their own, often higher, minimum ages. | `pages/terms.tsx` §3, `pages/privacy.tsx` §10 |
| 6. Optional services | **No in-app video calls** and **no ads** are live, so the Agora and advertising rows and the ad-cookie note were removed. Consultations use **Zoom or Google Meet** links (matches `lib/consultation-booking.js`). | `pages/privacy.tsx` §4, §9 |

Still open: 2 (country and governing law), 3 (refund rules and the Paystack fee), the "where enabled" status of Cloudinary/R2 and the AI provider, and the professional review in section 8.
