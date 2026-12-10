# ForexOrbit Academy: Google OAuth implementation report

| | |
| --- | --- |
| Date | 2026-12-10 |
| Branch | `feat/google-oauth` (worktree `forexorbit_academy-google-oauth`), from `origin/master` `cd2c27c` |
| State | Implemented and tested in the repository. **Not committed, pushed or deployed.** No Google Cloud, Render, DNS, Resend, payment or production-database change was made. |
| Verdict | **PARTIAL.** The repository work is complete and passes its tests. Google Cloud credentials, Render variables, the Atlas role and a real end-to-end sign-in on production are still outstanding (section 17). |

---

## 1. Initial authentication audit

| Area | Finding (source at `cd2c27c`) |
| --- | --- |
| Stack | Next.js 15 pages router behind a custom Node server (`server.js`; one origin for pages, `/api/*` and Socket.IO), MongoDB driver (no ORM), deployed on Render at `https://forexorbit-academy.top` |
| Registration | `pages/api/auth/signup.ts`: email, password and name. Public roles are `student` and `instructor` only (`PUBLIC_SIGNUP_ROLES`). Students are `approved` with `onboardingRequired: true`; instructors are `pending`, and only the Super Admin is notified. Pending accounts get no session. |
| Login | `pages/api/auth/login.ts`: bcrypt check, `decideAccountAccess` (status), `endCurrentSession` then `startSession`. Accounts without a stored password can never log in by password. |
| Sessions | `lib/session-core.js` / `lib/session-auth.ts`: an opaque random id in `__Host-fo_session` (HttpOnly, Secure, SameSite=Lax, Path=/, no Domain). Sessions are stored hashed in `sessions`, rotate, and are revoked by family. `sessionGeneration` ends all sessions on password change or reset. **No JWT access or refresh tokens.** |
| Authorisation | `withAuth` (`lib/auth-middleware.ts`) reads the role and status from the database on every request. The onboarding gate is `lib/onboarding-gate.js`. Approval is Super Admin only (`lib/account-approval.js` `decideApprovalRequest`). |
| CSRF and CORS | `middleware.ts` with `lib/request-guard.js`: writes need the exact `APP_ORIGIN` plus the `X-FO-CSRF: 1` header. |
| Email verification | **Not a feature.** Accounts are governed by approval. The only account emails are password reset and password changed. |
| Password reset | `lib/password-reset.js`: works for any active account, including one without a password, so a Google-only user can set one. |
| Front end | `hooks/useAuth.ts` loads `/api/auth/me`. `/dashboard` routes by role. `components/OnboardingGate.tsx` holds new students. The login and signup pages use `components/auth/AuthFrame.tsx`. |
| Tests | About 1,390 node tests covering sessions, account access and approval, signup, password reset, rate limits and more. |

## 2. Existing OAuth findings

**Not implemented.** There is no OAuth route, client id, library (`package.json`), callback, or partial attempt. Earlier audits record "There are no OAuth routes" (`docs/audits/phase-13-admin-portal.md`, `phase-15-production-readiness.md`). Nothing was duplicated or removed.

## 3. Architecture decisions

1. **The server runs the authorization-code flow with PKCE**: OpenID Connect, a confidential client with a client secret, plus `state`, `nonce` and an S256 `code_challenge`. The browser never sees a token. The ID token comes from Google's token endpoint over TLS and is still fully verified locally.
2. **No new dependency.**
   - ID-token verification uses Node's `crypto`: an RS256 signature check against Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`), with keys cached for Google's `max-age`.
   - The endpoints come from Google's discovery document:
     - `https://accounts.google.com/o/oauth2/v2/auth`
     - `https://oauth2.googleapis.com/token`
   - The validation steps are those Google documents.
   - Rationale: a small, fully tested surface. It sits behind the same interface a library would, if you later prefer `google-auth-library`.
3. **State lives in an encrypted cookie.** `__Host-fo_oauth` (AES-256-GCM, key from HKDF over the client secret; HttpOnly, Secure, SameSite=Lax, 10 minutes, cleared on the first callback). This needs no new server-side collection for flow state.
4. **The normal session.** The callback calls the existing `endCurrentSession` and `startSession`. There is no parallel session system, so the same cookie, rotation, expiry, logout and revocation apply.
5. **Normalised identities.**
   - A new collection `authIdentities`, one row per Google identity, with `_id = "google:<sub>"`. The database's built-in `_id` uniqueness guarantees one ForexOrbit account per Google identity, with **no new index to build** before it is safe.
   - The user carries `authProviders.google {subject, email, linkedAt}`, set with a conditional update, so one account holds at most one Google identity.
   - Sign-in requires both records to agree.
6. **No linking by email** (section 7).
7. **The start request is a POST** (`/api/auth/google/start`), so the existing Origin and CSRF middleware protects it. Another site cannot start a flow, including link mode.

## 4. Files created and modified

**Created**

| File | Purpose |
| --- | --- |
| `lib/google-oauth.js` + `.d.ts` | Config, sealed state, start URL, code exchange, ID-token verification, account rules, link and unlink |
| `lib/google-outcome.ts` | User-facing messages for `?google=<code>` outcomes (known codes only) |
| `pages/api/auth/google/config.ts` | `GET` → `{ enabled }` |
| `pages/api/auth/google/start.ts` | `POST` → `{ url }`, sets the state cookie (rate-limited per IP) |
| `pages/api/auth/google/callback.ts` | `GET` → the Google redirect target; ends in a 302 to an internal page |
| `pages/api/auth/google/link.ts` | `GET` link status, `DELETE` unlink (own account, withAuth) |
| `components/auth/GoogleButton.tsx` | Branded "Continue with Google" button, divider, enabled check |
| `components/auth/ConnectedGoogle.tsx` | Profile → Security: connect and disconnect |
| `tests/google-oauth.test.js` | 28 tests |
| `docs/audits/FOREXORBIT_GOOGLE_OAUTH_IMPLEMENTATION_REPORT.md` | This report |

**Modified**

| File | Change |
| --- | --- |
| `pages/login.tsx` | Google button (`mode=login`) and outcome notice |
| `pages/signup.tsx` | Google button (`mode=signup`, uses the role selected in the form) and outcome notice |
| `pages/profile.tsx` | `<ConnectedGoogle />` under Security |
| `lib/app-database-role.js`, `docs/audits/atlas/*` | `authIdentities` added to the app role. The Atlas JSON was regenerated with `scripts/atlas-role.js --write`, and the README says 65 collections. |
| `package.json` | Test added to `npm test`; new `test:google` script |

## 5. Database changes

- **New collection `authIdentities`:** `{ _id: "google:<sub>", provider: "google", subject, userId, email, linkedAt }`.
  - Needs the Atlas app-role update (find, insert, update, remove).
  - No index is required, since lookups are by `_id`.
- **`users`:** new optional `authProviders.google { subject, email, linkedAt }`. Google-created users have **no `password` field**. No existing document changes until its owner links Google.
- **Migration:** none needed; the collection is created on first insert.
- **Rollback:**
  1. Remove the Google variables (the button disappears and the routes answer 503).
  2. Optionally delete `authIdentities` and `$unset` `authProviders.google`.

  Google-only users then sign in by first setting a password with "Forgot password".
- **Not done:** no production database writes; no index builds.

## 6. Security measures implemented

| Threat | Control |
| --- | --- |
| CSRF / login CSRF / state manipulation | 256-bit `state` in the sealed, browser-bound cookie; constant-time compare; 10-minute expiry; single use (cleared on every callback); start is a CSRF-protected POST |
| Authorization-code replay or interception | PKCE S256 (the verifier only in the encrypted cookie); Google codes are single-use. Tests replay the same callback and get no session. |
| Token substitution | `nonce` required and matched; `aud` = our client id; `azp` checked; RS256 signature against Google's keys; `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}; `exp` and `iat` with 60 s skew; `alg` must be RS256 (`none` and HS256 refused) |
| Mix-up | RFC 9207 `iss` response parameter: if present, it must be Google |
| Redirect URI manipulation | `redirect_uri` built only from `APP_ORIGIN` (never request headers) and registered exactly in Google |
| Open redirect | `next` passes `safeNextPath` (internal paths only) at start and again at the callback. Tests try `https://evil…`, `//evil`, `/\evil` and `javascript:`. |
| Account takeover | Identity by `sub` only; `email_verified` required; **never linked by email**; a forged identity row whose user does not confirm it is refused |
| Duplicate identities | `_id` uniqueness on `google:<sub>`; a conditional update stops a second Google identity on one user; a lost race rolls back its own user |
| Unauthorised linking | Linking needs a live session at start **and** the same account at the callback (bound in the sealed state) |
| Session fixation | The browser's existing session is revoked (`endCurrentSession`) before a new id is issued |
| Privilege escalation | Signup roles limited to `student` and `instructor`. Login never writes role, status, password or approval. Existing account-access rules decide admission. |
| Secret exposure | The client secret and Google tokens are server-only, never stored, logged or returned. Logs carry `{"event":"google_oauth","outcome":…}` only (tested). `/config` exposes only `enabled`. |
| Abuse | Per-IP limits on start and callback (30 per 15 minutes), on the existing shared limiter |

## 7. Account linking strategy

- **Known Google identity:** signs into its linked account, whichever page started the flow. Role, status and approval are unchanged.
- **Unknown identity, and an account with the same email exists:** refused with `link_required`. The owner signs in with their password, then uses **Profile → Security → Connect Google**. That flow is bound to their session, and the linked Google account's email need not match.
- **Unknown identity, no account:** from **Sign up**, a new account is created (section 8). From **Sign in**, the person is sent to Sign up (`no_account`), and nothing is created.
- **Unlinking:** allowed only if the account has a password, so nobody can lock themselves out. A Google-only user first sets a password through "Forgot password".

## 8. Registration and approval behaviour

| Case | Result |
| --- | --- |
| Google sign-up as **student** | `role: student`, `status: approved`, `onboardingRequired: true`; normal session; redirected to `/onboarding?next=…`. The onboarding gate applies exactly as for email sign-up. |
| Google sign-up as **instructor** | `role: instructor`, `status: pending`; **no session**; the Super Admin alone is notified (same notice and dedupe key as email sign-up); message "waiting for Super Admin approval" |
| Requested `admin` / `superadmin` | Refused at start (400). Nothing is created. |
| Pending / rejected / suspended account signs in with Google | Refused with the same wording as password login; no session |
| Approval | Unchanged. Only the Super Admin can approve or reject (`decideApprovalRequest`; asserted in the tests). Ordinary Admins gain nothing. |
| Name missing from Google | Falls back to the given name, then the email's local part. If nothing passes the signup name rules, the sign-up is refused (`profile_incomplete`). |

## 9. Frontend implementation

- **Sign in:** below the form, an "or" divider then **Continue with Google**.
- **Sign up:** **Sign up with Google**, using the role chosen in the form; a hint shows which account type will be created.
- **Profile → Security:** the "Google sign-in" panel shows Connected / Disconnect, or Connect Google.
- **Button styling:** follows Google's branding guidelines:
  - the standard four-colour G;
  - light theme: white fill, 1 px `#747775` stroke, `#1F1F1F` text;
  - dark theme: `#131314` fill, `#8E918F` stroke, `#E3E3E3` text;
  - full width, 44 px tall.

  The font stack starts with "Google Sans", which the app does not load, so it falls back to Roboto or Inter. Load Google Sans if strict conformance is wanted.
- **Behaviour:**
  - shown only when the server reports Google is configured;
  - repeat clicks are ignored while starting ("Opening Google…");
  - safe errors for 429 and 503;
  - every outcome code is mapped to plain messages (cancelled, expired, unverified, link required, pending, in use and so on);
  - unknown codes show nothing.
- No unrelated page was redesigned.

## 10. Environment variables

| Name | Where | Value |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Render → Environment | The Web client's ID (`…apps.googleusercontent.com`) |
| `GOOGLE_CLIENT_SECRET` | Render → Environment | The Web client's secret. **Server only. Never a `NEXT_PUBLIC_` variable.** It also derives the state-cookie key, so rotating it only cancels sign-ins in progress. |
| `APP_ORIGIN` | Render (already set) | `https://forexorbit-academy.top`. The redirect URI is derived from it. **[verified live 2026-12-10: production trusts this origin]** |

No `GOOGLE_CALLBACK_URL` is needed, because the callback is fixed from `APP_ORIGIN`.

**Local development:** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local` for a **separate development OAuth client**. With `APP_ORIGIN` unset outside production, the redirect URI is `http://localhost:<PORT or 3000>/api/auth/google/callback`.

## 11. Google Cloud Console configuration (owner)

Google Cloud console → **Google Auth Platform**:

1. **Project:** create or select a project, for example "ForexOrbit Academy".
2. **Branding:**
   - App name: **ForexOrbit Academy**
   - User support email: an address you monitor (for example `support@mail.forexorbit-academy.top` or your Google account address)
   - Logo (optional): square 120×120 px, PNG/JPG/BMP, ≤ 1 MB. With a logo, the name and logo show only after brand verification; without verification, users see the domain.
   - App home page: `https://forexorbit-academy.top`
   - Privacy policy: `https://forexorbit-academy.top/privacy` (live, 200)
   - Terms of service: `https://forexorbit-academy.top/terms` (live, 200)
   - Authorized domain: `forexorbit-academy.top`
   - Developer contact: your email
3. **Audience:** user type **External**. Publishing status starts at **Testing**. This app asks only for `openid`, `email` and `profile`, which Google exempts from the test-user list and from 7-day expiry in Testing. Switch to **In production** before launch. Google requires verification for sensitive or restricted scopes (none here) and for showing the app name and logo (brand verification).
4. **Data access:** scopes `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` only.
5. **Clients → Create client → Web application**, name "ForexOrbit Web":
   - Authorized JavaScript origins: `https://forexorbit-academy.top`
   - Authorized redirect URIs: `https://forexorbit-academy.top/api/auth/google/callback`
   - Copy the Client ID and Client secret into Render (section 14).
6. **Development:** a separate Web client with origin `http://localhost:3000` and redirect URI `http://localhost:3000/api/auth/google/callback`.

Do **not** add the `www` host or the retired onrender.com host. `www` redirects to the apex before any OAuth step. Google notes that changes can take from 5 minutes to a few hours to apply.

## 12. Authorized JavaScript origin

`https://forexorbit-academy.top`

Strictly, a server-side flow does not need it, but it is harmless and matches the brief.

## 13. Authorized redirect URI

`https://forexorbit-academy.top/api/auth/google/callback`

The match is exact: https, no trailing slash. It comes from `CALLBACK_PATH` in `lib/google-oauth.js` and `pages/api/auth/google/callback.ts`.

## 14. Render configuration

1. Render → the ForexOrbit service → **Environment** → add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (as a secret). Save. Redeploy after this branch is merged.
2. Confirm `APP_ORIGIN=https://forexorbit-academy.top`. It is already the live value.
3. Nothing in `render.yaml` needs secrets. Optionally declare both keys there with `sync: false` for documentation.

## 15. Automated test results

Run on 2026-12-10 in the worktree (Node 22.19):

| Check | Result |
| --- | --- |
| `node --test tests/google-oauth.test.js` | **28/28 pass** |
| `npm test` (full suite) | **1415/1416.** The single failure is `phase-11-student-analytics` "a request cannot name another student". It fails identically on clean `origin/master`; it is pre-existing, date-dependent and unrelated. |
| `npx tsc --noEmit` | clean |
| `next lint` on changed files | 0 errors; one pre-existing warning in `pages/login.tsx` (`catch (err: any)`) |
| `next build` | success; four `/api/auth/google/*` routes built |

**What the 28 tests cover**
- **ID token:** a valid token; both issuers; `"true"` as a string. Refused:
  - wrong signing key, tampered payload, expired;
  - wrong aud or azp, wrong issuer;
  - no or empty sub, unverified or missing email;
  - nonce mismatch or missing, future iat;
  - `alg` none or HS256, unknown kid, garbage.

  Also JWKS fetch and cache, and keys being unavailable.
- **Config and start:** the exact redirect URI; S256 challenge = SHA-256(verifier); encrypted cookie attributes; no secret in the URL; privileged roles, unknown modes and a missing configuration are refused.
- **State:** wrong, missing, tampered, foreign-secret, expired and mix-up `iss` are refused. Middleware: start needs Origin and CSRF, the callback is a GET, unlink needs CSRF.
- **Registration:**
  - a new student gets an approved account, onboarding, a real session (verified through `/api/auth/me`), PKCE verifier and redirect URI in the exchange;
  - a new instructor is pending, has no session, only the Super Admin is notified, a later sign-in is refused while pending, and the Admin-cannot-approve policy holds;
  - admin and superadmin are refused;
  - an existing email is never linked, and the account is byte-for-byte unchanged;
  - an unknown identity at login goes to sign-up;
  - name fallback, unverified email;
  - a repeated identity goes to the same account with the role unchanged;
  - a lost concurrency race rolls back.
- **Login and authorisation:**
  - student, instructor, admin and superadmin each sign in with their own role, with role, status and password unchanged, and password login still works;
  - the onboarding redirect; open redirects refused;
  - suspended, rejected, pending and deleted accounts refused;
  - a forged identity row refused;
  - invalid state, missing cookie, cancellation (no token call), replayed callback and token failure all end with no session.
- **Session:** the previous session is revoked on Google login (fixation); the new id differs; logout ends it; cookie attributes; no secrets, tokens, subject or email in responses or logs.
- **Linking:**
  - links to the signed-in account without other changes, after which Google login works;
  - refused: identity owned by another user, a second identity, a session changed mid-flow, and start without a session;
  - unlink: allowed with a password; refused for a Google-only account (409); refused without a session (401).
- **Front end:** buttons on login and signup and the profile panel; branding colours; repeat-click guard; the Google URL check; no secret variables in client code; outcome mapping; static render of the button (testid, label, mark, 44 px full width).

**Not covered by automation:**
- A real Google consent screen, and clicking through in a real browser.
- Real MongoDB. The tests use the in-memory helper.

## 16. Remaining limitations

1. **No live end-to-end sign-in yet.** It needs the Google client and the Render variables.
2. **Email-match accounts are not linked automatically.** People who signed up with a password must link from their profile. This is deliberate.
3. **The font is approximate.** The app does not load Google Sans; the button uses Roboto, Inter or Arial.
4. **Unlinking needs a password** for Google-only accounts. They can set one through "Forgot password".
5. **The Google profile photo is not imported.** Only the `openid`, `email` and `profile` claims are used, and only the name and email are stored.
6. **No production database writes or index builds were done.** The new collection needs the Atlas role (owner action).

## 17. Outstanding owner actions

1. Review the branch, then commit and push. Nothing has been committed.
2. **Atlas:** add `authIdentities` to `forexorbitAppRole` with find, insert, update and remove (`docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json` is regenerated).
3. **Google Cloud:** sections 11–13.
4. **Render:** add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then deploy.
5. Publish the consent screen (**In production**) when ready. Optionally submit brand verification if you want the logo and name shown.
6. Run section 18.

## 18. Production rollout checklist

- [ ] Atlas role includes `authIdentities`.
- [ ] Google Web client created with the exact origin and redirect URI.
- [ ] Render has `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; deployed. `GET https://forexorbit-academy.top/api/auth/google/config` returns `{"enabled":true}`.
- [ ] **New student:** Sign up → Student → Sign up with Google → consent → `/onboarding` → finish → dashboard. Sign out, then Sign in → Continue with Google → dashboard.
- [ ] **New instructor:** Sign up → Instructor → Google → "waiting for Super Admin approval"; no session. The Super Admin sees the notice. An Admin cannot approve; the Super Admin approves. Google sign-in then works and lands on the instructor dashboard.
- [ ] **Existing password user:** Continue with Google with the same email → "sign in with your password, then connect". Sign in with the password → Profile → Security → Connect Google → "connected". Sign out → Continue with Google works, and the password still works.
- [ ] **Admin and Super Admin** with linked Google accounts land on their own dashboards with their own permissions.
- [ ] **Cancel at Google** → "cancelled" message.
- [ ] Render logs show only `{"event":"google_oauth","outcome":…}` lines; no tokens or emails.
- [ ] **Mobile:** button layout and flow on a phone.
- [ ] Only after all of the above: consider the feature production-ready.
