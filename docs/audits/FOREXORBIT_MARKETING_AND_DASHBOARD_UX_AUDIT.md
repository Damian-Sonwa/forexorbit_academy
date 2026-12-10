# ForexOrbit Academy: marketing site and dashboard UX audit

| | |
| --- | --- |
| Date | 2026-12-10 |
| Branch | `feat/ux-header-nav` (worktree `forexorbit_academy-ux-redesign`), from `origin/master` `6417ead` |
| State | Implemented, tested and checked visually in a local production build. **Not committed, pushed or deployed.** No backend authorisation or business logic changed. |

---

## 1. Initial findings

**Architecture**
- One shared `components/Header.tsx` and one `components/Sidebar.tsx` already serve every role.
- They are used directly, or through the shells `AdminShell` (admin portal), `PortalShell` (instructor portal), `CommShell` (communication pages), `CommunityShell` and `SettingsShell` (`/profile`).
- So one header change reaches all four roles. Onboarding is a deliberate full-screen flow with its own top bar.

**Problems**

| # | Area | Problem |
| --- | --- | --- |
| P1 | Header | The tablet-only "Staff" link strip duplicated the sidebar for instructors and admins, crowding the header at md widths |
| P2 | Header | No support or help entry point anywhere in the signed-in app |
| P3 | Header / Sidebar | **Settings in two places**: a "Settings" item at the bottom of every role's sidebar *and* in the account menu |
| P4 | Header | The workspace label was area-based ("Workspace", "Academy"), so an admin and a Super Admin looked the same |
| P5 | Sidebar | Staff menus were long flat lists (14–20 items) with no grouping; students already had groups |
| P6 | Marketing | **`/support` linked to five pages that do not exist** (`/support/help-center`, `/support/contact`, `/support/faq`, `/contact`, `/faq`). It also used an off-system palette (raw `gray-*` cards and green accents) and mentioned phone support that does not exist. |
| P7 | Marketing | `/help` "Still need help?" linked to the non-existent `/contact` and `/faq` |
| P8 | Marketing | Neither the app footer nor the landing footer showed any contact address |
| P9 | Legal | Privacy and Terms listed a **personal Gmail address** as the official contact |
| P10 | Onboarding | A student held in required onboarding had no way to reach support |

**Already strong and kept:**
- the landing page (recently redesigned);
- the notification system (real API, socket-hinted refresh, mark read, mark all read, view all);
- the settings hub (`/profile` sections: Profile, Learning, Security, Notifications, Appearance);
- the AdminShell and PortalShell tab bars;
- the sidebar's collapse, mobile drawer and active states.

## 2. Design and navigation decisions

1. **One header for every role**, in a Stripe-like right-hand cluster of four functional controls: **Support · Notifications · Settings · Account**. It is compact (64 px), with consistent 40 px icon targets and one popover style. The orange accent is used only for state (active, unread).
2. **Workspace label by role:** "Academy" (student; "Practice · simulated" on practice pages), "Instructor workspace", "Admin workspace", "Super Admin workspace".
3. **Settings move to the header.** The gear opens the role's settings destinations, and the sidebar "Settings" entry is removed for all roles (rationale in section 6).
4. **Account menu kept minimal:**
   - name, email and role chip;
   - Dashboard;
   - Theme;
   - Sign out.

   The theme toggle moved here for signed-in users, freeing header space; signed-out pages keep the visible toggle. The account menu no longer repeats Settings.
5. **Staff sidebars grouped by job** (headings already used by the student menu). No route removed.
6. **Contact: one source of truth** (`lib/contact.ts`), used by the header, footers, Contact page, Help, legal pages and onboarding.

## 3. Changes to the marketing website

| Page | Change |
| --- | --- |
| `/support` (Contact) | Rebuilt on the design system: "Talk to ForexOrbit". **Support** and **Feedback** channels each have a purpose, a clickable address, a button (mailto with subject) and guidance. A "Before you write" list links to the Help centre, common questions (landing FAQ) and password reset. Every dead link is gone. |
| App footer (`components/Footer.tsx`) | A labelled **Support** / **Feedback** contact list under the brand text; the Support column reads Help centre · Contact · Troubleshooting |
| Landing footer and FAQ (`pages/index.tsx`) | The same labelled contact list in the brand column; **Contact** added to Information; the FAQ intro now ends "…or email support@…" |
| `/help` | "Still need help?" now shows both channels (compact) plus links to common questions and the Contact page; the dead `/contact` and `/faq` buttons are removed |
| `/privacy`, `/terms` | The personal Gmail address is replaced by the Support address (privacy requests get the subject "Privacy request") |
| `/onboarding` | A **Help** link (support mail, subject "Help with getting started") beside Sign out |

**Not redesigned (audited, sound):** landing, `/about`, `/how-it-works`, `/pricing`, and the auth pages (shared `AuthFrame`).

## 4. The shared dashboard header

| Control | Behaviour | Data source |
| --- | --- | --- |
| **Support** (?) | Panel: **Contact support** (mailto support, subject "Support request"), **Send feedback** (mailto feedback, subject "Product feedback"), each showing its address; footer links Help centre and Contact page | `lib/contact.ts`; both inboxes land in the Communication Centre |
| **Notifications** (bell) | Unchanged logic: unread badge (9+), recent 20, click → mark read and open destination, Mark all read, All notifications, Notification settings | `GET/PUT /api/notifications`, `POST /api/notifications/mark-all-read`; socket events only trigger a refresh. Visibility rules are the API's, per recipient. |
| **Settings** (gear) | Panel of the role's settings: Profile; Learning (**students only**); Security; Notifications; Appearance; **Platform settings** (`/admin/settings`, read-only; **Admin and Super Admin only**) | `lib/dashboard-nav.ts` `settingsLinks(role)` |
| **Account** (avatar) | Name, email, role chip; Dashboard; Theme; Sign out | existing `logout` |

All four menus share one popover pattern. Only one opens at a time; they close on an outside click, Escape, or navigation; and `aria-expanded` / `aria-haspopup` are set. On phones the panels are full-width under the header; from `sm` they anchor under their button.

## 5. Changes per role

| Role | Header | Sidebar |
| --- | --- | --- |
| Student | "Academy" / "Practice · simulated"; Learning in Settings | Groups unchanged (Learn, Practice, Community, Account); Settings removed; Account now holds Payments |
| Instructor | "Instructor workspace" | Grouped **Teach** (overview, dashboard, course management, students, grading, practical and demo tasks), **Insights** (activity, progress, certificates), **Community** (announcements, community, moderation, consultation availability); Settings removed |
| Admin | "Admin workspace"; Platform settings in Settings | **Operations**, **Communication** (Communication Centre first), **Consultations**; no approvals, purchases or course access (unchanged); Settings removed |
| Super Admin | "Super Admin workspace"; Platform settings in Settings | **Operations** (with Pending Approvals), **Finance** (Course Purchases, Course Access), **Communication**, **Consultations** (incl. Consultation Admin); Settings removed |

**Permissions are unchanged.**
- The sidebars list exactly the same routes per role as before (tested); only Settings left.
- Approvals and finance stay Super Admin only. Platform settings appear only for staff.
- Every page and API still enforces its role on the server.
- No backend file changed.

## 6. Settings: removed from the sidebars

**Decision: removed from all four sidebars.** Settings are secondary account controls, not a product area. Before, they appeared twice: sidebar bottom and account menu.

They are now reachable from the **header gear on every page, for every role**, which also exposes each section directly (Security, Notifications and so on) instead of one link. Nothing became unreachable:
- `/profile` and every section;
- `/settings/communication`;
- `/admin/settings` (also still in the AdminShell tab bar).

The sidebar identity card (avatar and name at the top) still opens the profile, the conventional place for it.

## 7. Support and Feedback email placement

| Where | Support | Feedback |
| --- | --- | --- |
| Header support panel (all roles) | ✓ mailto with subject | ✓ mailto with subject |
| Contact page `/support` | ✓ card + button | ✓ card + button |
| Help centre "Still need help?" | ✓ | ✓ |
| App footer and landing footer | ✓ labelled | ✓ labelled |
| Landing FAQ intro | ✓ | — |
| Privacy and Terms contact | ✓ | — |
| Onboarding top bar | ✓ "Help" | — |

Support and Feedback are always labelled separately: Support for "problems and questions", Feedback for "ideas", never mixed. No new feedback system was created; both are the existing Resend inboxes.

## 8. Responsive behaviour

- **Phones:** the header shows the logo plus four 40 px controls (the workspace label and name hide below `md` and `xl`). Menus open full width under the header.
- **Bug found and fixed in the visual check:** the sidebar's floating mobile "Menu" button (`z-50`) covered open header panels. The header now sits at `z-[60]`, still above the mobile drawer as before.
- **Tablets:** the duplicate staff link strip is gone. The sidebar drawer ("Menu") is the one navigation on small screens.
- **Desktop:** the sidebar collapse is unchanged, and group headings hide when collapsed, as before.
- **Marketing:** the Contact page cards stack on phones; footer addresses wrap safely (`break-all`).

## 9. Components created and reused

- **Created:**
  - `lib/contact.ts` (addresses and mailto builders);
  - `lib/dashboard-nav.ts` (workspace label, settings links per role);
  - `components/header/HeaderMenus.tsx` (popover hook and shell, `SupportPanel`, `SettingsPanel`, icons);
  - `components/ContactChannels.tsx`.
- **Reused:** `Header`, `Sidebar`, `Footer`, the design tokens and classes (`icon-btn`, `rounded-panel`, `surface-*`, `chip`, `btn`, `page-kicker/title/lede`, `section-title`), `ThemeToggle`, `BrandLogo`, the notification logic and the settings hub.

## 10. Tests

| Check | Result |
| --- | --- |
| `tests/ux-header-nav.test.js` (new, 11 tests) | **11/11 pass.** Covers: the four controls and workspace label for every role; the signed-out header; notifications still wired to the API; support panel mail links and real pages; settings links per role (Platform settings staff-only, Learning student-only, never approvals or finance); every sidebar without Settings and with every other route; role boundaries (approvals and finance Super Admin only, no staff areas for students); group headings; footer contact markup; the Contact page with no dead links; Help, legal and onboarding contact; mailto encoding |
| Affected existing suites (Header, Sidebar, Phase 12/13/14 UI, Communication Centre UI, approvals) | 89/89 pass. One pinned regex in `phase-13-admin-ui` was widened to allow the new `group` key. |
| `npm test` | **1450/1451.** The single failure is the pre-existing, date-dependent `phase-11` test (fails identically on `origin/master`). |
| `tsc --noEmit` | clean |
| `next lint` (changed files) | 0 errors; warnings are pre-existing code carried over in Header and Sidebar |
| `next build` | success |
| **Visual check** | Local production build in headless Edge with mocked `/api` per role, at 1440×900 and 390×844: student support panel, instructor settings, admin settings (with Platform settings), Super Admin account menu, dark-theme notifications, phone support panel (after the z-index fix), Contact page desktop and phone |

**Not done:** real-device testing; click-through against real data (the mocked dashboards show their own error states); keyboard-only walkthrough beyond the attributes checked in code.

## 11. Remaining issues and recommendations

1. **Privacy and Terms still list a personal phone number** (`+234 …`). This was left for you to decide; remove it or replace it with a business line.
2. **`/help` body sections** still use the older `gray-*` card styling (only its contact section was rebuilt). Restyling the whole page is a separate, low-risk follow-up.
3. **The admin portal tab bar** (AdminShell) scrolls horizontally for the Super Admin at laptop widths because it now holds 12 tabs. It works, but consider grouping it, as the sidebar now is.
4. **Duplicate entry points** remain by design in two places: the Admin "Dashboard" vs "Platform operations" (the classic tabbed admin page and the Phase 13 portal). Merging them is a product decision.
5. **The sidebar identity card** shows the learning-level chip; production returns "Advanced" for staff, so consider hiding it for staff.
