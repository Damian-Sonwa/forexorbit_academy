# Responsive navigation redesign: mobile bottom navigation

Date: 2026-12-11. Branch state: uncommitted, on top of `origin/master` cca40f3.

## Summary

Phones and tablets (below 1024 px, the `lg` breakpoint) now have one navigation: a fixed bottom bar with four primary destinations per role plus **More**, which opens a bottom sheet holding every other destination of that role.

The bar replaces three things:

- the floating "Menu" button and the slide-in drawer;
- the horizontally scrolling tab strips on the student dashboard, in the instructor area and in the admin area;
- in all, every end-to-end scrolling navigation row.

Desktop keeps the sidebar and the in-page area navigation, unchanged.

No routes, permissions, data or business logic changed, and nothing was committed, pushed or deployed.

Also changed in this round: step 1 of the landing page method now reads "Short lessons in order, from what forex is to reading market structure. Each one ends with a quiz that checks the idea, not your memory."

## 1. Audit (before)

| Where | Navigation on phones | Problem |
|---|---|---|
| Every page with the sidebar (25 pages, all roles) | A floating "Menu" pill fixed at the top left, opening the full sidebar as a drawer | Covered page content (for example, the dashboard tabs); every destination two taps away |
| Student dashboard | Five tabs in a horizontally scrolling strip | "Invite & community" sat off-screen, and the active tab could be out of view |
| Instructor area (`PortalShell`) | Seven areas in a horizontally scrolling strip, *in addition to* the sidebar | Two navigations; "Profile" was reachable only from this strip |
| Admin and Super Admin area (`AdminShell`) | Up to twelve areas in a horizontally scrolling strip, *in addition to* the sidebar | Two navigations; nine destinations existed only in this strip |
| Header (all roles) | Support, notifications, settings and account | Already correct: global actions only |

Navigation sources per role:

- **The sidebar** (`components/Sidebar.tsx`): student 12 items, instructor 14, admin 15, Super Admin 19. The admin lists include the legacy `/admin?tab=…` views.
- **The instructor area navigation** (`PORTAL_NAV`, 7 items).
- **The admin area navigation** (`ADMIN_NAV`, 12 items, 4 of them Super Admin only).

## 2. Navigation architecture (after)

The data lives in `lib/mobile-nav.ts`, and the bar and sheet in `components/MobileNav.tsx`. The bar is rendered by the Sidebar, so every page that has the sidebar has the bar.

### Student

| Bar | Route | Active when |
|---|---|---|
| Home | `/dashboard` | dashboard overview |
| Learning | `/dashboard?tab=learning` | learning tab, any `/courses…` page (lessons included), `/progress`, `/saved` |
| Assessments (badge: upcoming count) | `/dashboard?tab=assessments` | assessments tab |
| Practice | `/dashboard?tab=practice` | practice tab, `/student-dashboard…`, `/demo-trading` |
| More | sheet | anything else |

The four primary items are the dashboard's own areas, so on a phone the bar *is* the dashboard tab bar. The welcome card shows on Home, and the other tabs open on their own heading instead of repeating it. "Assessments" shortens to "Tests" only on phones narrower than 360 px.

More, grouped:

- **Learn:** My Courses, Progress, Saved lessons.
- **Practice:** Practice desk, AI Assistant.
- **Community:**
  - Invite friends (the Invite & community tab);
  - Community, Leaderboard;
  - Certificates (shown as "Soon" while disabled, as in the sidebar);
  - Announcements, Expert Consultation.
- **Account:** Payments.

### Instructor

The bar has **Overview**, **Courses**, **Students**, **Grading** (with the existing grading badge passed from the area pages) and **More**:

- **Teach:** Dashboard, Practical tasks, Demo Tasks.
- **Insights:** Teaching activity, Progress, Certificates.
- **Community:** Announcements, Community, Moderation, Consultation availability.
- **Account:** Teaching profile.

### Admin

The bar has **Overview**, **Users**, **Courses**, **Inbox** (the Communication Centre) and **More**:

- **Operations:**
  - Dashboard, Instructors;
  - the legacy Instructor, User and Course management views;
  - Enrollments, Certificates, Analytics, Upcoming classes, Reports, Settings.
- **Communication:** Announcements, Community, Moderation, Communication ops.
- **Consultations:** requests, availability.

### Super Admin

The bar has **Overview**, **Approvals** (the daily decision), **Users**, **Inbox** and **More**. More contains the admin set plus:

- **Courses**;
- **Finance:** Payments, Course Purchases, Course Access, Refunds, Reconciliation, Audit log;
- **Consultation Admin**.

### Rules the tests enforce (`tests/mobile-nav.test.js`)

- **Nothing dropped:** every destination of each role's desktop sidebar and its area navigation is reachable from the bar or More, `?tab=` views included.
- **Role separation:** Admin never sees Super Admin destinations (finance, audit, approvals, Consultation Admin). Students see no `/admin`, `/instructor` or moderation links, and instructors see no `/admin` links. Pages still enforce access on the server, unchanged.
- **Layout:** four primary items plus More, no duplicates, labels that fit.
- **Active states:** query-aware, for the dashboard tabs, admin tabs and nested routes.

## 3. Visual design

- **Bar:**
  - a translucent shell colour with blur and a hairline top border, with no heavy shadow or gradient;
  - Lucide icons at 19 px with short 10.5 px labels;
  - **active:** the orange accent, a slightly heavier icon stroke and a soft tinted pill behind the icon. Nothing else changes.
- **Badges:** small orange counts on the icon (Assessments, Grading).
- **More sheet:**
  - slides up from the bottom, with a grab handle;
  - a header with avatar, name and level (students), linking to the profile, and a close button;
  - grouped, bordered lists with 48 px rows and chevrons; the current page is highlighted;
  - "Soon" items are shown disabled, as in the sidebar;
  - Sign out at the end.
- **Themes:** matches dark and light, as both use the shared theme tokens.

## 4. Behaviour

- **Fixed, safe-area aware:** the bar pads itself by `env(safe-area-inset-bottom)`.
- **Content never sits under the bar:**
  - `<html>` gets `has-bottom-nav`, which sets `--fo-bottom-nav` (4 rem + 1 px border + safe area) and pads the body;
  - full-height pages use `calc(100dvh - var(--fo-bottom-nav))` (the AI assistant);
  - sticky save bars sit above it (the new practical task form, the communication settings, the profile studio).
- **Accessibility:**
  - touch targets are the full 64 px bar height and a fifth of the width each;
  - links use `aria-current="page"`;
  - More is a button with `aria-haspopup="dialog"` and `aria-expanded`;
  - the sheet is a modal dialog: focus goes to Close and returns to More on close, and Escape or tapping outside closes it;
  - it closes on navigation, and the page behind does not scroll while it is open.
- **Motion:** colour transitions and a 0.26 s slide-up, which is turned off when reduced motion is preferred.
- **Browser behaviour:** browser Back and Forward and direct links work, because every item is an ordinary link to an existing route.

## 5. Screenshots

Taken on the local production build against the development database, with sample sign-ins, at 390 × 844 (phone) and 1366 × 900 (desktop).

| Student, Home | Student, More | Student, Learning | Student, Assessments (light) |
|---|---|---|---|
| ![](assets/mobile-navigation/student-phone.webp) | ![](assets/mobile-navigation/student-more.webp) | ![](assets/mobile-navigation/student-learning-phone.webp) | ![](assets/mobile-navigation/student-assessments-light.webp) |

| Instructor | Instructor, More | Admin | Admin, More |
|---|---|---|---|
| ![](assets/mobile-navigation/instructor-phone.webp) | ![](assets/mobile-navigation/instructor-more.webp) | ![](assets/mobile-navigation/admin-phone.webp) | ![](assets/mobile-navigation/admin-more.webp) |

| Super Admin | Super Admin, More |
|---|---|
| ![](assets/mobile-navigation/superadmin-phone.webp) | ![](assets/mobile-navigation/superadmin-more.webp) |

Desktop is unchanged: the sidebar plus the area navigation, and no bottom bar.

![Student desktop](assets/mobile-navigation/student-desktop.webp)
![Admin desktop](assets/mobile-navigation/admin-desktop.webp)

The instructor and admin pages show "not found" cards in these screenshots only because the test sign-in had no data behind it. The navigation is what is being shown.

## 6. Test results

**Browser checks** ran in Playwright against the local production build, for every role at 390 px, 360 px and 1366 px:

| Check | Student | Instructor | Admin | Super Admin |
|---|---|---|---|---|
| Bar on phones, hidden on desktop | ✓ | ✓ | ✓ | ✓ |
| Sidebar on desktop, hidden on phones | ✓ | ✓ | ✓ | ✓ |
| Horizontal overflow | 0 px | 0 px | 0 px | 0 px |
| Active item on the home route | Home | Overview | Overview | Overview |
| Second item navigates and becomes active | Learning ✓ | Courses ✓ | Users ✓ | Approvals ✓ |
| More opens / Escape closes | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ |
| Links in More | 11 | 10 | 17 | 25 |
| A More link navigates, and the sheet closes | Invite friends ✓ | Teaching profile ✓ | Reports ✓ | Payments ✓ |
| Browser Back returns | ✓ | ✓ | ✓ | ✓ |
| Footer clears the bar at the bottom of the page | ✓ | ✓ | ✓ | ✓ |

Labels at 390 px and 360 px show in full. At 320 px, "Assessments" becomes "Tests" and the rest show in full.

**Automated checks:**

- **Typecheck:** passes.
- **Production build:** passes.
- **Lint on the changed files:** 0 errors; the warnings are pre-existing (`<img>`, `any`).
- **`npm test`:** 1,516 of 1,517 pass. The one failure is the date-dependent `routes: a request cannot name another student` test, which also fails on `origin/master`.
- **New and updated tests:**
  - `tests/mobile-nav.test.js` is new, with 6 tests: coverage, role separation, active states, one navigation per size, and reserved space;
  - `tests/phase-11-dashboard-ui.test.js` now asserts there is *no* scrolling tab strip.

## 7. Outstanding issues

1. **Not tested on a real device or with real sign-ins:** iOS Safari safe area, the Android gesture bar, and live data in the instructor and admin areas. Please check on a phone after deploying.
2. **Legacy admin views:** `/admin?tab=…` and the newer `/admin/users` and `/admin/courses` pages both exist. Both stay reachable ("User management" and "Course management" in More, beside the newer pages). Merging them is a product decision, outside this change.
3. **In-page filters stay:** the grading page's submission filter tabs are a filter, not navigation, and stay as they are, as do wide tables that scroll inside their card.
4. **Lessons (done, 2026-12-11):** lesson pages have a reading mode. The bar slides away while the reader scrolls down and comes back on scroll up, at the end of the lesson, or when keyboard focus reaches it. It never hides while More is open, and the motion is off when reduced motion is preferred (`isReadingRoute` in `lib/mobile-nav.ts`). Checked in a browser: the bar sits at 779 px at the start, moves to 844 px (off-screen) scrolling down, back to 779 px scrolling up and at the end of the page; on the dashboard it never moves.
