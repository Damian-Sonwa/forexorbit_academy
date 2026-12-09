# ForexOrbit signup, onboarding and first-access audit

Date: 9 December 2026. Branch `fix/signup-onboarding-audit` in worktree `forexorbit_academy-onboarding-audit`, from `origin/master` = `5f75037` (what is deployed). Not committed, pushed or deployed. No production data, environment variables or emails touched.

The main folder (`forexorbit_academy-master`, branch `review/sprint-1-3-integration`) has its own uncommitted work. It was left untouched; this work is in a separate worktree.

## A. Executive summary

New students reached the application immediately after signup because **student onboarding was optional by design, and nothing anywhere enforced it**. This is not a regression. It has been the behaviour since the first commit (January 2026):

- the onboarding page has always had a **Skip for now** button;
- no page, route guard, API or socket handler has ever read `onboardingCompleted`;
- a student who signed up from a course link (`/signup?next=/courses/…`) was sent straight to that course and never saw `/onboarding`;
- the decision was written down twice: the 27 October student UX audit ("Onboarding is not forced") and the 24 November redesign copy ("Setup is optional").

The product owner decided during this audit that **onboarding is now mandatory for students who sign up from now on, and only for them**. Existing customers are not affected and no stored record had to change.

That decision is now enforced on both sides:

- **Server:** every authenticated API and the socket handshake refuse a new student until onboarding is finished. Completion is accepted only when the saved answers are complete.
- **Browser:** a global guard keeps such a student on `/onboarding` across direct URLs, reloads and new sign-ins. The Skip button is gone for them.

Three smaller defects were also fixed:

- an instructor waiting for approval was shown as signed in, sent to `/dashboard` and shown two alerts;
- the completion endpoint could be called without answering anything;
- a student arriving from a course link skipped onboarding.

Account approval rules are unchanged.

## B. Intended onboarding journey

There is **no email verification** anywhere in the codebase (no field, route or middleware). Nothing in this change adds one; see H.

| Role | Signup | Approval | Session at signup | Onboarding | First access |
| --- | --- | --- | --- | --- | --- |
| Student (new) | Public form | Auto-approved (`status: approved`) | Yes | **Required**: 4 steps (personal details, trading experience, preferences, confirmation). Server stores `onboardingRequired: true`. | `/onboarding` (keeping `?next=`), then the dashboard or the course they came from |
| Student (existing, created before this change) | – | – | – | Optional, as before (no `onboardingRequired` field) | Dashboard |
| Instructor | Public form | **Super Admin only** (`status: pending`) | No | None. Approval is the gate. | After approval: sign in, then `/instructor/dashboard` |
| Admin | **Not available at signup** (400). Granted only by the Super Admin through user management (`lib/account-approval.js` `decideRoleChange`) | Super Admin | – | None | `/admin` |
| Super Admin | Not available at signup. Created by its own script. | – | – | None | `/admin` |

Required student steps, from `lib/onboarding-input.js`:

- **Required:** full name, date of birth, contact number, trading level, years of experience, at least one topic.
- **Optional:** gender, notification preferences (with defaults).
- **Placement:** the first answer sets `learningLevel`, and only if none exists. A student cannot raise their own level afterwards.

## C. Root cause

| Where | What it did |
| --- | --- |
| `pages/onboarding.tsx` (top bar) | **Skip for now** → `/dashboard`, for every student, since `c9b23ef` (Jan 2026) |
| `pages/signup.tsx` `handleSubmit` | `role === 'student' && nextPath` → `router.push(nextPath)`: onboarding never shown. Comment: "onboarding stays optional". Other roles → `router.push('/dashboard')` |
| `pages/login.tsx` | Always `nextPath ?? '/dashboard'` |
| `pages/dashboard.tsx` and every other page | No check of onboarding state (only a "Set your level" link) |
| `lib/auth-middleware.ts` `withAuth` | Checked session, account status and role. No notion of onboarding. |
| `lib/session-core.js` `USER_PROJECTION` | Did not load onboarding fields, so no server check was possible without an extra read |
| `server.js` socket `io.use` | Same: session and status only |
| `pages/api/student/onboarding/complete.ts` | `PUT` set `onboardingCompleted: true` unconditionally: answers not required |
| `hooks/useAuth.tsx` `signup` | For a pending instructor (no session), `setUser(response.user)` made the app treat them as signed in; `alert()` here plus another in `pages/dashboard.tsx` |

Answers to the questions asked:

1. **Is onboarding marked complete during signup?** No. It was simply never required.
2. **Does signup redirect to the dashboard?** Students: no (`/onboarding`), except with `?next=`, which skipped it. Instructors: yes, to `/dashboard` with no session, which bounced them to `/login` with an alert.
3. **Does the frontend assume an authenticated user finished onboarding?** It never asked.
4. **Is onboarding state missing from the auth response?** `/api/auth/me` returned `onboardingCompleted`. Login and signup bodies did not, but `useAuth` merged `/auth/me` in.
5. **Does a guard fail open?** There was no guard to fail.
6. **Direct dashboard URL?** Yes, it worked.
7. **Refresh?** Yes, it worked.
8. **Sign out and in?** Yes, it worked (login went to `/dashboard`).
9. **Protected APIs?** Yes: every student API, and sockets, accepted an approved student whether or not onboarding was done.
10. **Role-specific requirements?** Approval (instructor/admin) is checked correctly on every request. Onboarding applies to students only and was not enforced.

## D. Security findings

- **Approval enforcement is sound and unchanged.** Pending, rejected and suspended accounts:
  - get no session at signup or login (`pages/api/auth/login.ts`, `decideAccountAccess`);
  - are refused by `withAuth` and the socket handshake on every request;
  - have every session ended when suspended.

  Approve, reject, role grants, suspension and deletion are all Super Admin only (`lib/account-approval.js`). Admin and Super Admin cannot be chosen at signup.
- **Onboarding could be bypassed completely**, through the UI (Skip, direct URL, `?next=`) and through the API (every endpoint). Severity: product-policy bypass, not privilege escalation. A student who skipped had student access only. The level could not be raised: `learningLevel` defaults to beginner (`/api/auth/me`), and placement happens once.
- **Forged completion.** `PUT /api/student/onboarding/complete` marked onboarding complete with no answers stored.
- **Pending instructor shown as signed in.** This was not an authorization hole, because every API returned 401/403. It was misleading state and poor UX.
- **No browser storage is involved.** Auth is an HttpOnly cookie and state comes from `/api/auth/me`. Editing localStorage cannot change anything (verified live, see F).

## E. Fixes implemented

**Policy (owner decision):** required for new students only. The new field `onboardingRequired` was needed to tell new accounts from existing ones without changing any stored record. `onboardingCompleted` alone cannot do that, because existing students who skipped also lack it. It is one boolean, written only by the server at signup, never by any client-reachable update.

| File | Change |
| --- | --- |
| `lib/onboarding-gate.js` (+ `.d.ts`), new | The rule: `onboardingPending` = student and `onboardingRequired === true` and `onboardingCompleted !== true`. Also `decideOnboardingGate`, and `storedOnboardingComplete` (stored answers re-checked with `checkOnboardingInput`). |
| `lib/session-core.js` (+ `.d.ts`), `lib/session-auth.ts` | `USER_PROJECTION` loads the two fields. `decideSession` adds `onboardingPending` to the session user. No extra database read. |
| `lib/auth-middleware.ts` | `withAuth(handler, roles, { duringOnboarding })`. A pending student gets **403 `onboarding_required`** from every route that has not opted in. Status and role checks run first, so the option never admits a pending, rejected or suspended account. |
| `pages/api/auth/me.ts`, `auth/logout-all.ts`, `auth/change-password.ts`, `upload/profile.ts`, `student/onboarding.ts`, `student/onboarding/complete.ts` | Opt in: the routes the onboarding page and account safety need. `/api/auth/logout`, login, signup and password reset do not use `withAuth` and are unaffected. |
| `pages/api/student/onboarding/complete.ts` | `PUT` only. **409 `onboarding_incomplete`** unless the stored answers are complete. Idempotent: the first completion time is kept. |
| `pages/api/auth/me.ts` | Returns `onboardingRequired` and `onboardingPending`. |
| `pages/api/auth/signup.ts` | Students are stored with `onboardingRequired: true`. Body fields cannot set it. The response includes the onboarding state. |
| `server.js` | Socket handshake refused while onboarding is pending ("Onboarding required"). |
| `lib/onboarding-route.ts`, new | Browser rules: which public pages stay open (home, auth pages, about, how-it-works, pricing, help, terms, privacy, `/legal/*`), plus a safe `?next=` that never loops to onboarding or leaves the site. |
| `components/OnboardingGate.tsx` (new), `pages/_app.tsx` | Global guard. A held student on any other page is replaced to `/onboarding?next=<where they were>`. The page is not rendered meanwhile, so the dashboard never flashes. |
| `hooks/useSocket.ts` | Does not attempt a socket while held; connects once onboarding finishes, without a reload. |
| `hooks/useAuth.tsx` | `signup` no longer marks a pending (sessionless) account as signed in and no longer calls `alert()`. `signup` and `login` return the profile for routing. |
| `pages/signup.tsx` | Students → `/onboarding` (keeping `next`). A pending instructor sees an in-page "Registration received" notice with a sign-in link, instead of two alerts and a redirect. |
| `pages/login.tsx` | A held student goes to `/onboarding?next=…`. |
| `pages/onboarding.tsx` | No **Skip for now** for required accounts (existing students keep it). A short note explains why setup is needed and that leaving returns them here. After finishing, **Continue where you were** opens the original destination. |
| `tests/signup-onboarding.test.js` (new, in `npm test`) | 12 regression tests, see F |
| `scripts/acceptance/onboarding-e2e.js`, new | Live checks with real HTTP, real sockets and headless Edge on an isolated `_acceptance` database |
| `package.json` | Adds the new test file to `npm test` |

**Not changed:**

- the approval logic;
- login/session rules, rate limits and CSRF;
- the onboarding questions;
- the dashboard's staff redirects;
- payments and any financial code.

## F. Test results

All of the following ran on Windows in the worktree.

| Check | Result |
| --- | --- |
| `npm test`, **before** (untouched `5f75037`) | 1316 / 1319. Three failures. |
| `npm test`, **after** | **1328 / 1331**: the same three failures, plus 12 new tests, all passing |
| Those three failures | #685 market seed and #915 CI workflow are the known Windows failures recorded in earlier phases. #822 (Phase 11 analytics, "query parameters are ignored") is date-dependent: its fixture's 45 minutes now fall outside the 7-day range (expected 45, actual 0). All three fail identically on untouched code. |
| `npx tsc --noEmit` | 0 errors |
| ESLint on every changed file | 0 errors. 10 warnings, all pre-existing patterns (`any`, an unused import). |
| `next build` | Exit 0 |
| Mutation check | With the `withAuth` gate disabled, tests 7–9 fail. With the completion check disabled, test 8 fails. With the projection fields removed, tests 2 and 7–9 fail. The suite detects each defect. |

**Regression tests** (`tests/signup-onboarding.test.js`) run the real route handlers. The in-memory database honours projections, so a missing session field is caught.

1. Gate rule. Held: new students only. Not held: legacy students, staff with a stray flag, or a non-boolean flag.
2. The session decision carries `onboardingPending`, and the projection includes both fields.
3. Browser rules: open and closed pages; `?next=` is safe and does not loop.
4. Student signup: signed in, `onboardingRequired: true`, not complete. `onboardingCompleted: true`, `onboardingRequired: false` and `status` in the body are ignored. `/auth/me` reports pending.
5. Instructor signup: pending, no cookie, no flag. Login gets 403 "pending approval".
6. `admin`, `superadmin` and malformed roles are refused. Invalid and duplicate registrations create nothing.
7. A held student gets 403 `onboarding_required` from `withAuth` (with and without role lists) and from the real routes `student/dashboard`, `notifications`, `courses/[id]/enroll` and `trading/account`. `auth/me`, `logout-all` and opted-in routes still work.
8. **Forged completion** gets 409. Answers tampered in the database are refused. Completion flags in the answers body are ignored. Saved answers alone do not release the gate. Valid answers plus completion do release it. Repeating completion is harmless.
9. **Sign out and in, or a stale session:** still held.
10. **Positive controls:** a legacy student who never onboarded, a legacy finished student, a new finished student, an instructor, an admin, a Super Admin and a staff account with a stray flag all reach the API.
11. **Approval unchanged:** pending instructor/admin, rejected and suspended accounts are refused even on `duringOnboarding` routes. Only the Super Admin can approve.
12. Wiring: socket handshake gate, the `useSocket` hold, `<OnboardingGate>` in `_app`, no `/dashboard` push or `alert()` at signup, and a conditional Skip.

**Live end-to-end** (`scripts/acceptance/onboarding-e2e.js`): real `node server.js`, MongoDB on 127.0.0.1, database `forexorbit_onboarding_acceptance` (guarded by `scripts/acceptance/guard.js`), synthetic `…@onboarding.acceptance.invalid` accounts, no `RESEND_API_KEY`:

**39 / 39 passed.**

| Area | Checks |
| --- | --- |
| Signup (HTTP) | New student 201: signed in, `onboardingRequired` stored, body flags ignored, `/auth/me` pending. Duplicate 400. Invalid 400. `admin` 400. `superadmin` 400. Instructor pending with no session; their login refused 403. |
| Bypass (HTTP + socket) | `/student/dashboard`, `/notifications`, `POST /courses/:id/enroll`, `/trading/account`, `/progress` and `/community/rooms` all return 403 `onboarding_required`. Forged `PUT /student/onboarding/complete` returns 409. Socket handshake refused ("Onboarding required"). Signing out and in again: still held on every API. The old session returns 401. |
| Completion | Answers saved, but the gate stays closed. Completion then returns 200, the dashboard API 200 and the socket connects. Stored record: completed, level `beginner`. |
| Positive controls | Existing student with no onboarding: dashboard API 200, not pending. Existing finished student: 200. Approved instructor: instructor API 200. Super Admin sees the pending instructor in approvals. |
| Browser (headless Edge, real pages) | Signup **form** from `/signup?next=/courses` lands on `/onboarding?next=%2Fcourses`. No Skip button; the required note is shown. Direct URLs `/dashboard`, `/courses`, `/student-dashboard`, `/community` and `/profile` all return to `/onboarding` (keeping `next`). Reload stays. `/terms` stays open. Writing `onboardingCompleted` into localStorage changes nothing, and the API from the page returns 403. The **four real steps**, filled and submitted through the UI, finish onboarding and offer "Continue where you were" → `/courses`. The dashboard then stays open and its API returns 200. An existing student who never onboarded keeps the dashboard. The pending-instructor **form** shows the approval notice, stays on `/signup`, and `/api/auth/me` returns 401. |

The first run reached 29 / 39. All 25 HTTP and socket checks passed, but the harness clicked the signup button before React had hydrated the page (the dev server compiled `/signup` for 15 s). The browser made a native `GET /signup?` with no fields, no API request was made, and the remaining browser checks ran signed out. The script now waits for hydration. The second run passed 39 / 39 with no application change in between.

## G. Existing user compatibility

| Account | Behaviour after this change |
| --- | --- |
| Existing student who finished onboarding | Unchanged. No redirect. Edits the profile as before. |
| Existing student who skipped or never finished | **Unchanged**: not held, still sees Skip (the field is absent, so `onboardingPending` is false). No production record is modified. |
| New student, incomplete | Held at `/onboarding`. The API answers 403 `onboarding_required`; no socket. Sign-in still works and resumes onboarding. |
| New student, complete | Normal access |
| Pending instructor | As before: no session, cannot sign in, Super Admin notified. The UI now says so on the signup page instead of pretending to sign in. |
| Rejected or suspended | As before: refused at login, API and socket |
| Instructor, admin, Super Admin | Never held, even if the field were somehow set |
| "Unverified" | Not applicable: the application has no email verification |
| Sessions issued before deploy | Stay valid. Each request re-reads the account, so the gate applies immediately with no forced sign-out. A student who signs up while an old browser tab is open is redirected on the next navigation. |

**Deploy note:** the gate depends on the server change. If the new frontend shipped without the new server, `/auth/me` would not report `onboardingRequired` and nobody would be held, which is the old behaviour. Ship both together, as one Render + Vercel release from the same commit.

## H. Remaining concerns and decisions for the product owner

1. **Email verification does not exist.** The brief assumed it might. Adding it is a separate feature: token storage, a Resend template, gating and a resend flow. Not done.
2. **Answers are kept in the page until the last step.** This is the existing design ("Your answers are saved when you finish this step"). After a refresh or a new sign-in, a required student is returned to onboarding but starts again at step 1, with any previously saved answers prefilled. Per-step server drafts would need a new endpoint and field. Not done; decide whether it is worth it for three short steps.
3. **Existing students who never onboarded** remain unheld, as instructed. If you later want them onboarded once, that is a deliberate migration (setting `onboardingRequired: true` on chosen accounts) and needs your approval. No script was written.
4. **Instructors have no onboarding** beyond approval. Their profile is at `/instructor/profile`. Whether approved instructors should complete a profile first is a product decision.
5. **Public pages a held student can still open:** home, about, how-it-works, pricing, help, terms, privacy and `/legal/*`. A header widget there may make API calls that now return 403. They fail quietly (no sign-out), but a browser walk-through on a phone has not been done.
6. `pages/dashboard.tsx` still contains `alert()` branches for pending staff. They are unreachable now, because a pending account never has a session, but were left in place to avoid unrelated edits.
7. **Not run here:** the real-MongoDB suites (`test:mongo:*`), and a manual check on the production URLs. Nothing was deployed.

## I. Final verdict

**FIXED AND VERIFIED — READY FOR REVIEW.**

Root cause: onboarding was never enforced, by design. The owner's decision, required onboarding for new students only, is enforced server-side on every authenticated API and on sockets, and is reflected in the UI. This was proved by 12 regression tests (each shown to fail when its safeguard is removed), the full suite with no new failures, typecheck, lint, a production build, and 39 live end-to-end checks on an isolated database.

Approval rules and existing customers are unchanged. The items in H are product decisions or out-of-scope features, not defects in this fix. Nothing has been committed, pushed or deployed.
