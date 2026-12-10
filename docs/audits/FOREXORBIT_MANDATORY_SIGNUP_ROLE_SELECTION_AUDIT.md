# Mandatory role selection before sign-up (Google and email)

| | |
| --- | --- |
| Date | 2026-12-10 |
| Branch | `feat/signup-role-selection` (worktree `forexorbit_academy-signup-role`), from `origin/master` `6417ead` |
| State | Implemented, tested and checked visually in a local production build. **Not committed, pushed or deployed.** No production data or settings changed. |

## 1. Findings: why people ended up with the wrong role

| # | Where | Behaviour before |
| --- | --- | --- |
| F1 | `pages/signup.tsx` | The role was a `<select>` **preset to Student**, placed **below** name, email and password. "Sign up with Google" sat under the form and used whatever the dropdown said, so it was easy never to notice it. |
| F2 | `lib/google-oauth.js` `startFlow` | A missing role became **`'student'`** silently |
| F3 | `lib/google-oauth.js` `resolveGoogleAccount` | Any role it did not recognise also became **`'student'`** when creating the account |
| F4 | `pages/api/auth/signup.ts` | `role = 'student'` default for email/password sign-up |
| F5 | `hooks/useAuth.tsx` | `signup(..., role = 'student')` default in the browser too |

**What was already sound and kept:**
- The Google flow carried the role inside the **AES-GCM-sealed state cookie**, not in the URL, and the callback used only that.
- Admin and Super Admin could never be self-selected.
- Instructors were created `pending`, and only the Super Admin is notified or can approve.
- An existing Google identity signs into its own account, and an email match is never linked automatically.

## 2. Implementation

**One rule for both methods**
- `lib/account-approval.js` gains **`decideSignupRole(value)`**. It accepts exactly `'student'` or `'instructor'`:
  - missing, `null` or `''` gives `role_required`;
  - anything else (`admin`, `superadmin`, `Student`, `' student'`, arrays, objects) gives `invalid_role`.
- There is **no default anywhere**.

**Google**
- **`POST /api/auth/google/start`** with `mode: 'signup'` and no valid role returns **400** (`role_required` or `invalid_role`). It sets **no state cookie**, so the flow never reaches Google.
- **The role is sealed** in the encrypted, browser-bound state cookie (`__Host-fo_oauth`). It never appears in the Google URL or any editable parameter. Altering or forging the cookie fails decryption, and the callback shows "expired".
- **The callback re-checks the role** (`resolveGoogleAccount`) right before creating an account. A missing or invalid role refuses with `role_required` (→ `/signup?google=role_required`, message "Choose Student or Instructor, then continue with Google"). **No user and no identity is created.**
- **Existing accounts**, decided *before* any role is considered:
  - A Google identity that is already linked signs into its account. **The role chosen on the sign-up page is ignored**, and the account's role, status and approval are unchanged.
  - An unlinked Google account whose email matches an existing account is refused with `link_required`: sign in with the password, then connect Google in Profile → Security. That is the existing secure linking policy.

**Email and password**
- `POST /api/auth/signup` returns **400 `role_required`** when the role is missing, and the existing **400 `Invalid role`** for anything outside Student or Instructor. Nothing is created in either case.
- The approval and verification rules are unchanged:
  - **student:** approved, must verify the email, then onboarding;
  - **instructor:** pending, must verify, then the Super Admin decides.

**Sign-up page**
- **Step 1 – "Choose your account type"** is at the top, with two cards:
  - **Student:** "Learn forex: courses in order, a practice desk with virtual funds, and the community", then "Verify your email, then set up your profile".
  - **Instructor:** "Teach on ForexOrbit: build courses, grade work and review students' trades", then "Verify your email, then wait for Super Admin approval".
- **The cards** are native radio inputs inside labelled cards, which gives keyboard and screen-reader support. The selected card has a brand border, a tinted background, a filled icon and a check mark.
- **Nothing is preselected.** The one exception is Instructor when the person arrives from the landing page's "Apply to teach" link (`?role=instructor`), which is an explicit choice made just before; the card shows as selected and can be changed.
- **Step 2:**
  - its title follows the choice ("Create your instructor account");
  - **Sign up with Google** comes first, then the email form;
  - **both stay disabled until a role is chosen**, with the hint "Choose Student or Instructor above to continue";
  - submitting without a role is also caught ("Choose Student or Instructor first").
- `GoogleButton` gains a `disabled` prop, and `useAuth.signup` now requires the role (no default).

**Approval:** unchanged and re-asserted in tests. Instructors are `pending` with no session, only the Super Admin is notified, and `decideApprovalRequest` refuses Admins.

## 3. Security decisions

- **The role is never taken from an editable parameter on the way back.** It is chosen before the flow starts, validated by the server, then sealed (AES-256-GCM with a key derived from the client secret) into a single-use, 10-minute `__Host-` cookie bound to the browser.
- **Validated twice:** at start, so no flow begins; and at account creation, so no account is created from an older or odd state.
- **Existing identity before role:** sign-in for a linked identity never consults the chosen role, so a sign-up click can never change an existing account.
- **Privileged roles** can never be requested, by either method.

## 4. Files

| File | Change |
| --- | --- |
| `lib/account-approval.js` / `.d.ts` | `decideSignupRole` (shared rule) |
| `lib/google-oauth.js` | No default role at start; `role_required` at creation |
| `pages/api/auth/signup.ts` | No default role; `role_required` |
| `lib/google-outcome.ts` | `role_required` message |
| `components/auth/RoleChoice.tsx` | New: role cards |
| `components/auth/GoogleButton.tsx` | `disabled` prop |
| `hooks/useAuth.tsx` | `signup` requires a role |
| `pages/signup.tsx` | Role-first layout; both methods gated; dropdown removed |
| `tests/google-oauth.test.js` | 6 new tests; role-less sign-up calls now pass `roleName: 'student'`; two source assertions updated (the button now also guards `disabled`) |
| `tests/account-revocation-email-verification.test.js`, `tests/signup-onboarding.test.js` | Sign-up bodies now include the explicit role (the old implicit default no longer exists) |

## 5. Tests

| Required test | Covered by |
| --- | --- |
| 1. Google sign-up without a role is rejected | `role: Google sign-up cannot start without a chosen role…` (400, no cookie, no token call, nothing created) |
| 2. Student → Student account | `role: the chosen role is sealed…` (approved student; role not in the Google URL; sealed value is `student`) |
| 3. Instructor → pending Instructor | same test (pending, no session, Super Admin-only notice in the existing tests) |
| 4. Email/password requires a role | `role: email/password sign-up needs the same explicit role…` |
| 5. Tampered role values rejected | start-time tampering (`admin`, `Student`, arrays and so on); a tampered cookie; a cookie forged with another key claiming `admin` |
| 6. Existing Google login keeps its role | `role: an existing linked account keeps its role…` (instructor stays instructor after choosing Student) |
| 7. Callback cannot create an account with a missing role | a validly sealed state with no role gives `role_required`; no user, no identity |
| 8. No approval bypass | instructor pending with no session; `decideApprovalRequest` refuses Admin |
| 9. Linking and recovery stay secure | email match gives `link_required` with the account unchanged; all existing link, unlink and recovery tests pass |
| UI | `role: the sign-up page starts with nothing chosen…` (no default, buttons gated, radio cards, single selection, instructor preselect kept, dropdown gone) |

| Check | Result |
| --- | --- |
| `tests/google-oauth.test.js` | **34/34** (28 existing plus 6 new) |
| `npm test` | **1445/1446.** The one failure is the pre-existing, date-dependent `phase-11` test (fails identically on `origin/master`). |
| `tsc --noEmit` | clean |
| `next lint` (changed files) | clean |
| `next build` | success |
| Visual check (headless Edge, local production build) | Desktop and 390 px phone: no selection (both methods visibly disabled with the hint); Instructor chosen (highlighted, step 2 retitled, Google enabled); Student chosen on a phone. The first two-column card layout was too cramped inside the sign-up panel, so the cards were changed to stacked rows and checked again. |

## 6. Notes

- **Link expiry for in-flight sign-ups:** anyone who started a Google sign-up before this deploys gets "Choose Student or Instructor, then continue with Google" if their state had no role. They simply try again.
- **This branch is independent of `feat/ux-header-nav`.** The two touch different files.
