# Global account revocation, Google identity security and email verification

| | |
| --- | --- |
| Date | 2026-12-10 |
| Branch | `feat/google-oauth` (worktree `forexorbit_academy-google-oauth`); base `origin/master` `3737010` |
| State | Implemented and tested locally. **Not committed, pushed or deployed.** No production data, Atlas role, Render variable or Google setting was changed, and no real email was sent. |
| Status | Not production-ready until reviewed, deployed and verified with the controlled tests in section 17 |

---

## 1. Initial findings

**The session architecture was already strong.**
- Opaque random session ids are stored hashed in `sessions`, in a `__Host-` HttpOnly cookie.
- On **every** request, `lib/session-core.js` `resolveSession`:
  1. re-reads the account from `users`;
  2. applies `decideAccountAccess` (exists, active, valid role);
  3. compares the session's generation with `users.sessionGeneration`.
- Every protected HTTP route (`withAuth`) and every socket (handshake plus a 30-second re-check) goes through it.
- There are no JWT access or refresh tokens. The Phase 4.5 legacy-bearer upgrade is closed by default and also checks the live account.
- So a deleted `users` document already failed closed.

**Gaps found**

| # | Gap | Effect |
| --- | --- | --- |
| G1 | **Sessions were not tied to the credential that created them.** A session created by Google sign-in stayed valid after its `authIdentities` row was removed. | **The reported incident.** The account (`users`) still existed and was active, so its sessions kept working: onboarding and dashboard included. |
| G2 | After the identity row was removed, `users.authProviders.google` still named it, so **Connect Google was refused** (`already_linked`). | A Google-only user could be stuck |
| G3 | `deleteAccount` (Super Admin) revoked sessions but **left `authIdentities` rows** pointing at the deleted account | Orphan mappings; that Google account could never sign up again (callback refused it as broken) |
| G4 | No email verification for email/password sign-up; students got a session straight away | Requirement not met |

## 2. Root cause of the reported incident

**Removing an `authIdentities` document is not account deletion.**
- The user record remained, active, with a valid session generation.
- Sessions never re-checked the Google identity they came from, so the existing browser session kept full access.
- The next Google sign-in found no identity and so no linked account. The email matched an existing account, so it was refused with `link_required` ("sign in with your password, then connect"), shown as "no account connected".
- With `users.authProviders.google` still set, reconnecting was also refused (G2).

## 3. Every account deletion pathway

| Pathway | Where | Before | Now |
| --- | --- | --- | --- |
| Super Admin deletes an account (Admin Dashboard → `DELETE /api/admin/users/:id`) | `lib/account-approval.js` `deleteAccount` | Super Admin only; anonymises practice trading; hard-deletes `users`; revokes sessions and sockets; audit | Same, plus **`finishAccountDeletion`**: revokes every session, ends sockets, **removes the account's `authIdentities`** |
| Google sign-up rollback (internal: a lost identity race) | `lib/google-oauth.js` | Deletes the user it just created; no sessions exist yet | Unchanged |
| Self-service deletion | — | **Does not exist** | — (recommendation: route it through the same service if added) |
| Direct database deletion (Atlas, maintenance) | outside the app | `users` deletion failed closed; identity deletion did **not** end Google sessions (G1) | Both fail closed (section 6) |

No other code deletes `users` or `authIdentities` (repository-wide search).

## 4. Architecture: existing vs new

| Concern | Existing | New |
| --- | --- | --- |
| Session validity | Session row, idle/absolute expiry, rotation, generation, live account check | **Plus:** a Google-created session must still be backed by its identity (`authIdentities` row → this user, and `users.authProviders.google.subject` agreeing). **Plus:** an account with `emailVerified: false` is refused (403 `email_verification_required`). |
| Session record | `{ userId, familyId, generation, … }` | **Plus** `auth: { method: 'google', identityId: 'google:<sub>' }` for Google sign-ins, or `null` for password sign-ins. Carried through rotation. |
| Revocation | `endAccountSessions` plus generation increments, spread across callers | **`lib/account-revocation.js`**: `finishAccountDeletion` (sessions, sockets, identities), `revokeAllSessions` (generation increase, sessions, sockets), `revokeIdentitySessions` (sessions created by one identity) |
| Identity mapping | `authIdentities` (`_id: google:<sub>`) plus `users.authProviders.google` | Plus orphan cleanup, a revoked-identity refusal, and a safe re-link repair |
| Registration | Students signed in at once | **No session until email verified.** Verification link sent through Resend. |

## 5. Global session revocation design

**When deletion takes effect:** the moment the `users` document is deleted. From then on, `resolveSession` finds no account and refuses **every** session of it, on every HTTP route and socket check. That holds even if nothing else ran.

`finishAccountDeletion` then makes it tidy and immediate:
- every session row is marked revoked;
- open sockets on this server are disconnected;
- the account's identity mappings are deleted.

**Requests already in flight** that were authorised before the commit may finish; that cannot be undone retroactively. **No new protected operation is authorised afterwards** (tested with interleaved concurrent requests).

**Rotation (the "refresh" mechanism)** cannot revive anything. Successor ids share the session's user, generation and credential binding, so they are refused too. Restoring a revoked row's flags in storage does not help, because the account is gone (tested).

## 6. How deleted or revoked accounts are blocked

| Situation | Result |
| --- | --- |
| Account deleted via the Admin Dashboard | All sessions refused (401) and marked revoked; sockets closed; identities removed; password and Google sign-in impossible |
| `users` document deleted directly | Every session refused at its next request (no account). The orphaned identity row is removed the next time that Google account is used, and never signs anyone in. |
| `authIdentities` row deleted directly | **Sessions created by that Google identity are refused** (binding check). Password sessions of the same account continue. The account stays. Google sign-in is refused (`link_required`, or `identity_revoked` when the user record no longer names it). |
| Google unlinked in the app (Profile → Security) | Mapping removed; **Google-created sessions revoked**; password sessions continue. Allowed only if the account has a password. |
| Suspended | Refused on every request (403, then the session is revoked); cannot sign in |
| Email not verified | Cannot sign in (403 `email_verification_required`); any session of such an account is refused |

## 7. Orphaned sessions and identities

- **Sessions:** never authoritative alone. Every request re-validates the account, its generation and, for Google sessions, the identity, so an orphaned session row is inert. Revoked and expired rows are refused and marked.
- **Identities:**
  - A row whose user is missing is deleted on next use, with a conditional delete on the same `userId`, and treated as unknown.
  - A row whose user no longer names it is refused (`identity_revoked`) and replaced on a legitimate re-link.
  - `deleteAccount` deletes all of the account's rows.
- **No reliance on MongoDB cascades or transactions.** Correctness comes from the per-request authoritative checks. The writes are clean-up.

## 8. Unlink vs revoke vs suspend vs delete

| Operation | Account | Sessions | Who |
| --- | --- | --- | --- |
| **Unlink Google** | Kept (needs a password, so no lock-out) | Only the sessions **created by that identity** end | The account owner (own account only) |
| **Revoke all sessions** ("sign out everywhere", password change or reset) | Kept | All end (generation increase) | Owner (existing routes) |
| **Suspend** | Kept, `suspended` | All end; cannot sign in | Super Admin |
| **Delete** | Removed (business records retained, section 13) | All end immediately, for every sign-in method | Super Admin |

**Google-only recovery:** if the identity is lost or removed, the owner uses **Forgot password**. Completing the reset proves inbox control (and verifies the address), then they sign in and reconnect Google. The stale record is repaired automatically. A live, *different* Google identity is never silently replaced.

**Owner decision (confirmed 2026-12-10):** after deletion, the same email or Google account may register again as a **brand-new** account with a new id, fresh approval and verification, and no old data. The deleted account itself can never be reached again.

## 9. Google OAuth identity management (Part 2)

**Lifecycle traced end to end:**
1. callback;
2. `resolveGoogleAccount`;
3. account creation;
4. `startSession`, now with the identity binding;
5. `withAuth` → `resolveSession`, which checks account, generation, identity and verification on every request;
6. refresh, re-resolved through the same path;
7. onboarding gate (unchanged; students are still held until onboarding is complete);
8. dashboards and APIs (`withAuth`);
9. logout (`endCurrentSession`);
10. unlink, suspension and deletion (sections 6 and 8).

**Rules kept or added**
- `email_verified` is still required.
- Identity is by `sub`, never by email, and is never linked automatically.
- Linking needs the signed-in account plus a fresh Google login.
- No role escalation; approval is not bypassed.
- **Deleted accounts can never be signed into** (no account; identities removed or cleaned up).
- **Prohibited accounts** (suspended, rejected, pending) are refused exactly as for password login.

## 10. Email verification (Part 3)

**Flow**
1. `POST /api/auth/signup` validates the request (unchanged rules), creates the account with `emailVerified: false`, and stores **only the SHA-256 of a 256-bit secret**, with a 24-hour expiry.
2. It sends the email through Resend and **issues no session**.
3. The link `https://<APP_BASE_URL>/verify-email#token=<userId>.<secret>` carries the token in the **fragment**, so it is never sent to a server or written to access logs. The page removes it from the address bar and posts it.
4. `POST /api/auth/verify-email`:
   - parses the token and loads the account by `_id`;
   - compares the hash in constant time and checks the expiry;
   - applies a **conditional update** that requires the same hash, sets `emailVerified: true` and removes the token. That makes it **single use**: concurrent uses verify exactly once (tested on real MongoDB).
5. The person then signs in. Students go to onboarding (unchanged gate). Instructors wait for the Super Admin, who is **told only now** (not at signup, so unverified sign-ups cannot spam approvals).
6. `POST /api/auth/verify-email/resend`:
   - gives the **same answer** for unknown, verified and unverified addresses;
   - is limited to 10 per IP and 3 per address per window (shared limiter), and to **one email per minute per account** (atomic conditional update);
   - the new link **replaces** the old one.

**Enforcement is on the server**
- Login refuses unverified accounts **after** a correct password (no enumeration) with `403 {code: 'email_verification_required'}`.
- The session layer refuses any session of an unverified account (the same code), on every route and socket.
- `withAuth` now passes that code to the client.

**Existing accounts:** accounts without the field (everyone before this release) are treated as verified, so nobody is locked out and no onboarding is reset. Pending, rejected and suspended accounts keep their status rules. Verification and approval stay separate controls.

**Google users:** created with `emailVerified: true`, `emailVerifiedVia: 'google'`. Google's `email_verified` claim is required, so there is no redundant flow.

**Password reset** completing on an unverified account also verifies it, since the link proves inbox control.

## 11. Resend integration

- Reuses `lib/email.ts`: the same `readEmailConfig` (`RESEND_API_KEY`, `RESEND_FROM`, `APP_BASE_URL`; the test sender is refused in production), the same `deliver` with a timeout and an **idempotency key per link** (`email-verification/<userId>/<hash prefix>`), and the same branded layout (`lib/email-templates.ts` `emailVerificationEmail`).
- The email contains:
  - ForexOrbit Academy branding;
  - the subject "Verify your email for ForexOrbit Academy";
  - an explanation, the button and link, and "expires in 24 hours";
  - a "Request a new verification email" link, plus a plain-text part.
- **Sender:** the existing `RESEND_FROM` (intended `ForexOrbit Academy <noreply@mail.forexorbit-academy.top>`). No new address is invented.
- Logs show only `{event:'signup', verificationEmail:'sent'|'not_sent'}` and the verification outcome, **never tokens or URLs** (tested).

## 12. UX states

| State | Where |
| --- | --- |
| Verification required | Sign-in shows the server message and a **Send a new verification email** button |
| Verification email sent | Sign-up → **"Check your email"** screen (with the address, a 24-hour note, the role-specific next step, and resend with a 60 s cooldown) |
| Link expired, already used, invalid; success; pending approval after verification | `/verify-email` page states |
| Session expired or revoked, account deleted | Any 401 now redirects to sign-in with **"Your session has ended. Please sign in again."** (no account-existence detail) |
| Google identity revoked | New `?google=identity_revoked` message with recovery steps; `link_required` mentions Forgot password |
| Pending approval, suspended | Existing messages, unchanged |

These use the existing `AuthFrame` and notices. No unrelated page was redesigned.

## 13. Data retention

Deletion still hard-deletes only the `users` document, as before (Super Admin policy, H3). It keeps:
- course purchases and payments, progress, learning, assignments;
- **anonymised** practice-trading records (existing);
- the append-only audit entry (`account_deleted`, with email, role and status).

The new code removes **only** authentication artefacts: sessions are revoked, and identity mappings deleted. Retention is tested.

## 14. Database changes and indexes

- **No new collections** (`users`, `sessions` and `authIdentities` are already in the app role).
- **New fields:**
  - `users`: `emailVerified`, `emailVerifiedAt`, `emailVerifiedVia`, `emailVerification {tokenHash, issuedAt, sentAt, expiresAt}`;
  - `sessions`: `auth`.
- **No new index required.**
  - Verification looks accounts up by `_id`; resend uses the existing email lookup.
  - Identity checks use `authIdentities._id`.
  - Unlink revocation filters `sessions` by `userId` (as existing revocation does).
- **No migration.** Existing documents are valid as they are.

## 15. Environment variables

**None new.** It relies on the existing:
- `RESEND_API_KEY`, `RESEND_FROM` (verified sender on `mail.forexorbit-academy.top`), `APP_BASE_URL=https://forexorbit-academy.top`;
- `APP_ORIGIN`;
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (Google sign-in);
- `JWT_SECRET` (rate-limit keys).

## 16. Tests

**`tests/account-revocation-email-verification.test.js`: 24/24 pass** (21 plus 3 sign-up enumeration tests). Coverage by required item:

| Item(s) | What is proved |
| --- | --- |
| 1, 3, 6, 8, 9 | Admin deletion of an email/password account ends all sessions; old cookies, a refresh, dashboard and protected APIs are refused; rows are marked revoked |
| 2, 11 | Google account deletion ends sessions, removes identities, and the old identity cannot reach the account |
| 12 | Deleted email/password account cannot sign in |
| 4 | Direct `users` deletion leaves no usable session; the orphan mapping is cleaned |
| 5, 15 | Direct identity removal and in-app unlink end Google sessions only, keeping password sessions and the account |
| — | Google-only recovery and repair; a live different identity is not replaced |
| 10, 14 | Rotated ids and restored rows cannot revive a deleted account |
| 7 | Onboarding completion refused after deletion |
| 13 | Concurrent requests during deletion: none succeed afterwards |
| — | A Google callback racing deletion yields an unusable session |
| 16 | Suspended accounts refused |
| 17, 18 | Only the Super Admin deletes; no self or Super Admin deletion; unlink acts only on the caller |
| 19 | Super Admin-only approval unchanged |
| — | Retention |
| — | Verification: unverified account with no session and only a hash stored; no sign-in or session use until verified, then onboarding; single use, expiry, forged, tampered and replayed links; generic and rate-limited resend that replaces old links; approval separate with only the Super Admin told; existing and Google accounts not locked out; template and fragment URL; no token logging |

**`tests/integration/account-revocation-mongo.test.js` (real MongoDB 9.0, local, isolated `*_test` database): 4/4 pass.** It covers deletion revocation and identity removal, direct deletions, unlink scope, concurrent single-use verification, the atomic resend cooldown, and the session-layer refusal of unverified accounts.

**Updated existing tests** (behaviour intentionally changed; their security intent is kept):
- `auth-rate-limit` (no session at signup);
- `course-lesson-list` (the middleware passes a `code`);
- `phase-13-admin-portal` (the Super Admin is told after verification; exercised through the real verify route);
- `signup-onboarding` (verification precedes sign-in; the onboarding guarantees are unchanged);
- `google-oauth` (a revoked identity now reports `identity_revoked` instead of `failed`).

| Check | Result |
| --- | --- |
| `npm test` | **1439/1440** (after the enumeration fix; was 1436/1437). The single failure is the pre-existing, date-dependent `phase-11` test (fails identically on clean `origin/master`). |
| `tsc --noEmit` | clean |
| `next lint` (changed files) | 0 errors; three pre-existing `any` warnings in catch clauses |
| `next build` | success (`/verify-email`, `/api/auth/verify-email`, `/api/auth/verify-email/resend` built) |

**Not run:**
- a browser click-through;
- real Resend delivery (no email was sent);
- the full application against real MongoDB (only the integration suite above).

## 17. Rollout checklist and manual verification

1. Review, then commit and push (not done).
2. Confirm Render has `RESEND_API_KEY`, `RESEND_FROM` (on `mail.forexorbit-academy.top`) and `APP_BASE_URL=https://forexorbit-academy.top`.
3. Confirm the Atlas role grants find, insert, update and remove on `authIdentities` (see the second OAuth investigation). Nothing new is needed for this change.
4. Deploy.
5. **Email sign-up:**
   1. Register a student with your own test address. The "Check your email" screen shows, and signing in is refused with "verify your email".
   2. The email arrives from the configured sender. Open the link: "Email verified".
   3. Sign in: you are taken to onboarding. Opening the link again shows "Already verified".
6. **Resend:** request a new link twice within a minute; one email arrives. The older link is refused.
7. **Instructor:** sign up, then verify. The Super Admin gets the "waiting for approval" notice only after verification, and sign-in shows "pending approval" until approved.
8. **Deletion:** with a test account signed in in one browser, delete it as Super Admin. Its next click lands on "Your session has ended". Signing in fails; Google sign-in finds no account.
9. **Identity removal:** with a Google test account signed in through Google, unlink it from Profile → Security (with a password set). The Google session ends and a password session in another browser continues.
10. **Existing users** (from before the release) sign in normally, with no verification prompt.

## 18. Remaining risks and recommendations

- **Sign-up enumeration: fixed (owner decision, 2026-12-10).**
  - Sign-up with an address that already has an account now gets **exactly the same `201 "check your email"` answer** as a new address, after the same work: the password is hashed either way, and simultaneous duplicates also get the same answer.
  - Nothing is created. The owner is emailed instead:
    - a **fresh verification link** if the account is still unverified (one per minute);
    - otherwise a **"You already have a ForexOrbit Academy account"** notice with sign-in and reset links. It is limited to one per account per hour by its idempotency key, on top of the sign-up rate limits.
  - Tests: identical answers, no second account, the owner notified, the unverified-owner path and the hash-before-branch order.
  - Remaining by design: "Continue with Google" with an address that has a password account answers `link_required`. Only someone who controls that Google account (the address's verified owner) can see it.
- **Socket disconnection** on deletion is immediate on the server process that handles the request (existing design). Other processes rely on the 30-second socket re-check. Today there is a single Render instance.
- **No self-service deletion exists.** If one is added, it must call `finishAccountDeletion`.
- **Direct database edits** remain operator power. The app fails closed, but operators should prefer the Admin Dashboard so the deletion is audited.
- **Re-registration** after deletion with the same email or Google account is allowed as a new account (owner decision).
