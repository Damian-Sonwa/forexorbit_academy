# Google OAuth production failure: investigation

| | |
| --- | --- |
| Date | 2026-12-10 |
| Code examined | `origin/master` `3737010` (deployed; same as `feat/google-oauth`) |
| Method | Code trace of every branch of the callback; read-only HTTP checks of production; a local reproduction (synthetic Google, in-memory database, no network, no production access) |
| Changes made | **None to application code, configuration or production.** This report is the only new file. The reproduction script lives outside the repository (scratchpad). |
| Root cause verdict | **PARTIAL (high confidence).** The failure is pinned to the database/session stage, after Google's part fully succeeded. The leading and only consistent explanation is that the restricted Atlas role lacks the new `authIdentities` collection. It is not CONFIRMED, because the catch block does not log the exception and Atlas was not inspected (not permitted). One Atlas check confirms or rules it out (section 13, step 1). |

---

## 1. Executive summary

- **The log tells us where it failed.** In `pages/api/auth/google/callback.ts`, the outcome `"error"` is emitted **only** by the final `catch` (line 112). Every expected failure logs its own outcome instead:
  - `state_invalid` or `state_expired` (state);
  - `cancelled` or `provider_error` (Google error);
  - `exchange_failed` (token exchange);
  - `token_invalid`, `wrong_audience`, `nonce_mismatch`, `email_unverified` and so on (ID token);
  - the refusal codes (account rules).
- **So in all three attempts, Google's part succeeded:** state valid, code exchanged, ID token valid. An **unexpected exception** was then thrown.
- **Steps that can still throw at that point:** `getDb()`, `resolveGoogleAccount()` (MongoDB reads and writes), and `endCurrentSession()` / `startSession()`. The last two are the same calls password login uses in production every day.
- **The only new production dependency in that window is the `authIdentities` collection.** The first statement of `resolveGoogleAccount` is `authIdentities.findOne(...)`. The app connects with the per-collection custom role `forexorbitAppRole`. Adding `authIdentities` to it was listed as an outstanding owner action in the implementation report and is not reported as done.
  - If it is missing, Atlas refuses with `MongoServerError` code 13 `Unauthorized`.
  - That reaches the catch, logs `"error"`, and redirects to `?google=failed` ("Google sign-in did not complete").
- **Reproduced locally:** exactly that log line, that redirect and that message, with **no user created**.
- **The `/api/auth/me` 401 is expected.** It is the normal "not signed in" answer on the sign-in and sign-up pages, before and after a failed attempt. It is not a cause.

## 2. Incident timeline (times as reported, 2026-12-10)

| Time | Event | Source |
| --- | --- | --- |
| ~12:13 | `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` added on Render | Owner (Render Events) |
| ~12:15 | Deployment live | Owner (Render Events) |
| 12:17:30, 12:18:53, 12:19:15 | `{"event":"google_oauth","outcome":"error"}`; browser shows "Google sign-in did not complete. Please try again." | Owner (Render logs) |
| (any time) | `GET /api/auth/me` → 401 "Authentication required" | Owner (browser) |
| Investigation | `GET /api/auth/google/config` → `{"enabled":true}`; start answers GET with 405 (POST only); link answers 401 without a session | **[verified live]** |

## 3. OAuth flow traced (deployed code)

1. **Button** (`components/auth/GoogleButton.tsx`): `POST /api/auth/google/start {mode:'signup', role}`. The middleware checks Origin and CSRF. The response is `{url}` plus the sealed `__Host-fo_oauth` cookie. The browser navigates to Google.
2. **Google** shows consent and redirects to `redirect_uri` with `?code&state&iss`.
   - If the URI were not registered, Google would show `redirect_uri_mismatch` on its own page and **never call the callback**.
   - The callback was reached three times, so the URI is registered.
3. **Callback** (`pages/api/auth/google/callback.ts`):

   | Step | Line | Outcome logged on failure | Can throw? |
   | --- | --- | --- | --- |
   | Read and clear the state cookie | 70–71 | — | no |
   | Rate limit | 76–77 | `rate_limited` | no (returns 503 internally) |
   | `checkCallbackState` | 79–80 | `state_invalid` / `state_expired` | no (decryption errors caught) |
   | Google `error` parameter | 84–85 | `cancelled` / `provider_error` | no |
   | `exchangeCode` | 87–88 | `exchange_failed` | no (all errors caught, `lib/google-oauth.js` 195–206) |
   | `verifyIdToken` | 89–90 | `token_invalid`, `wrong_*`, `nonce_mismatch`, `no_subject`, `email_unverified`, `keys_unavailable` | no (parse and key errors caught) |
   | `getDb()` | 92 | — | yes (but used by every route) |
   | `resolveGoogleAccount` | 98 | refusal codes | **yes: MongoDB errors** |
   | Notify Super Admins (instructor only) | 102–104 | — | no (own try/catch) |
   | `endCurrentSession` / `startSession` | 107–108 | — | yes (but identical to password login) |
   | **catch** | **111–112** | **`error`** | — |

4. **`resolveGoogleAccount`** (`lib/google-oauth.js`), in order:
   1. `authIdentities.findOne({_id:'google:<sub>'})` ← **first database operation**;
   2. `users.findOne({email})`;
   3. `users.insertOne(newUser)`;
   4. `authIdentities.insertOne(identity)`.

   With no access to `authIdentities`, step 1 throws before any write, so **no partial accounts were created by the three attempts**.

## 4. Confirmed findings

| # | Finding | Evidence |
| --- | --- | --- |
| F1 | The client ID and secret are present in production, the ID has a valid format, and `APP_ORIGIN` is set | `GET /api/auth/google/config` → `{"enabled":true}` **[verified live]**. `googleConfig()` returns ok only with both values, a `…apps.googleusercontent.com` ID and a valid production origin. |
| F2 | The deployed redirect URI is `https://forexorbit-academy.top/api/auth/google/callback` | Built only from `APP_ORIGIN` (`lib/google-oauth.js` `googleConfig`). Production trusts `https://forexorbit-academy.top` **[verified live earlier today]**. |
| F3 | The redirect URI registered in Google matches | The callback was reached (three log lines). A mismatch stops at Google's error page. |
| F4 | Client ID, client secret, redirect URI and PKCE were accepted by Google, and the ID token passed every check | Any failure there logs a specific outcome, not `error` (section 3 table) |
| F5 | The failure is an exception in `getDb` / `resolveGoogleAccount` / `endCurrentSession` / `startSession` | Only the catch at line 112 logs `error` |
| F6 | The catch block swallows the exception: no stage, no error name or code is logged | `callback.ts` lines 111–112 |
| F7 | The front-end message is the correct mapping of that path | `refusalPath(mode, 'failed')` → `/signup?google=failed` → "Google sign-in did not complete. Please try again." (`lib/google-outcome.ts`) |
| F8 | `/api/auth/me` 401 is expected | `useAuth` asks `/api/auth/me` on every page; without a session the answer is 401 by design. The failed callback creates no session, so later pages stay 401. |
| F9 | Atlas denial on `authIdentities` reproduces the incident exactly | Local reproduction: a valid synthetic Google flow plus code 13 on `authIdentities` only gives token exchange reached, `302 /signup?google=failed`, log `{"event":"google_oauth","outcome":"error"}`, 0 users created |

## 5. Suspected causes (labelled)

| Rank | Hypothesis | Assessment |
| --- | --- | --- |
| **H1 (leading)** | `forexorbitAppRole` in Atlas does not grant find, insert, update and remove on `Forex_elearning.authIdentities` | Fits every observation (F5, F9). It is the only new production dependency in the failing window, and its owner action was outstanding. **Not yet confirmed:** Atlas not inspected, exception not logged. |
| H2 (low) | Another MongoDB error on `users.insertOne` (an unexpected unique index or schema validator on `users` in production) | Unlikely. Email sign-up inserts the same shape (minus `password`) and works. The repository creates no `users` validator. Under H1 this step is never reached anyway. |
| H3 (very low) | `endCurrentSession` / `startSession` failing | Same code and collections as password login, which works in production |
| H4 (very low) | `getDb()` failing | Every other route uses it, and production is serving |
| Ruled out | Wrong client ID or secret, wrong redirect URI, Google consent or Testing-mode restriction, state cookie loss (SameSite, Secure, host), nonce, PKCE, JWKS, unverified email | Each of these logs its own outcome or never reaches the callback (F3, F4) |

## 6. Root cause verdict

**PARTIAL (high confidence).** The failing stage is established from code evidence: after successful Google authentication, at the database/session stage. H1 is the only explanation consistent with all evidence, and it reproduces the incident exactly. Confirmation needs either:
- the Atlas check in section 13, step 1 (owner, read-only); or
- the diagnostic logging in section 13, step 3.

## 7. Evidence summary

- **Code:** `callback.ts` lines 70–112, and `lib/google-oauth.js` `exchangeCode` (all errors caught), `verifyIdToken` (all errors caught), `resolveGoogleAccount` (first call `authIdentities.findOne`).
- **Live:** `/api/auth/google/config` → `{"enabled":true}`; `/start` GET → 405; `/link` GET → 401; production origin `https://forexorbit-academy.top`.
- **Repository:** `lib/app-database-role.js` lists `authIdentities`, and `docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json` includes it (FIND, INSERT, UPDATE, REMOVE). The implementation report §17 lists "Atlas: add `authIdentities` to `forexorbitAppRole`" as **outstanding**.
- **Reproduction** (scratchpad, not committed): output `{"tokenExchangeReached":true,"status":302,"location":"/signup?google=failed","logs":["{\"event\":\"google_oauth\",\"outcome\":\"error\"}"],"usersCreated":0}`.

## 8. MongoDB Atlas permission assessment

- **The app user's role is per collection** (`lib/app-database-role.js`, D9): find, insert, update and remove on named collections only, and no database-wide grant. A collection not in the Atlas role is refused with code 13.
- **What `authIdentities` needs**, all through the `_id` index:
  - `find` (lookup by `_id`);
  - `insert` (link and sign-up);
  - `remove` (rollback of a lost race; unlink).

  `update` is listed for consistency. **No index creation and no `createCollection` happen at runtime**, so the collection appears on the first insert, which needs only `insert`.
- **Related:** the Communication Centre's collections (`inboxConversations`, `inboxMessages`) were also owner actions. If they are missing too, inbound support and feedback email fails the same way. Check all three at once.
- **Owner procedure (Atlas UI, no database commands):**
  1. Atlas → your project → **Database Access** → **Custom Roles** → `forexorbitAppRole` → Edit.
  2. Confirm or add, for database `Forex_elearning`, collection `authIdentities`, the actions **find, insert, update, remove**. Confirm `inboxConversations` and `inboxMessages` the same way.
  3. Save. Role changes apply to new operations within moments; no app restart is needed.
  4. Do not grant database-wide or `dbAdmin` rights. `docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json` is the complete generated definition for comparison.

## 9. Google Cloud configuration assessment

**Correct, as far as the evidence reaches** (F3, F4).
- The registered redirect URI matches the deployed `https://forexorbit-academy.top/api/auth/google/callback`, since the callback was reached.
- The client secret and PKCE were accepted, since an exchange failure would log `exchange_failed`.
- Testing mode does not block the basic scopes (`openid`, `email`, `profile`).

**No change needed.**

## 10. Render configuration assessment

**Correct** (F1, F2).
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are present and valid in form.
- `APP_ORIGIN` is the canonical domain.

**No change needed.**

## 11. Session and cookie assessment

**Not involved in this failure**, under the evidence.
- The state cookie (`__Host-fo_oauth`; Secure, HttpOnly, SameSite=Lax, Path=/, no Domain) evidently arrived at the callback: a missing or unreadable cookie logs `state_invalid`, not `error`.
- The session would be created by the existing `startSession`, but the flow never got that far (no user was created).
- Render terminates TLS and forwards plain HTTP. The app neither depends on `X-Forwarded-*` headers nor builds URLs from the host.
- The browser stays signed out (401 on `/me`) simply because no session was issued.

## 12. Frontend assessment

**Correct.** The button POSTs to start and navigates to the Google URL, and the signup role is passed. The callback's `?google=failed` is mapped to the generic message by design: internal causes are not shown to users. The `/api/auth/me` 401 is the expected signed-out answer.

**No change needed.**

## 13. Remediation, ordered by priority

| # | Action | Where | Type | Deploy? |
| --- | --- | --- | --- | --- |
| 1 | **Check `forexorbitAppRole` for `authIdentities`** (and `inboxConversations`, `inboxMessages`) and add find, insert, update and remove where missing, per section 8 | MongoDB Atlas (owner) | Atlas owner action | No |
| 2 | Retry Google sign-up once. Expect `{"event":"google_oauth","outcome":"created"}` (student) or `created_pending` (instructor) in the Render logs. | Browser + Render logs | Verification | No |
| 3 | **If step 2 still logs `error`, or as permanent hardening:** add sanitised diagnostics to the callback catch (proposed below; **not applied**) | `pages/api/auth/google/callback.ts` | Code change | Yes |
| 4 | Optional: map MongoDB code 13 in this route to the outcome `unavailable` ("Google sign-in is not available right now") instead of `failed`, so users get an accurate message | `callback.ts` | Code change | Yes |

**Proposed diagnostic change for step 3 (not applied; awaiting approval).** It touches about 15 lines in `callback.ts`:

```ts
// Track the stage: 'state' | 'exchange' | 'verify' | 'db' | 'account' | 'session'
let stage = 'start';
// … set stage = '…' before each step …
} catch (err: unknown) {
  const e = err as { name?: unknown; code?: unknown; codeName?: unknown };
  console.error(JSON.stringify({
    event: 'google_oauth', outcome: 'error', stage,
    errorName: typeof e?.name === 'string' ? e.name : 'unknown',
    code: typeof e?.code === 'number' ? e.code : undefined,          // e.g. 13 (MongoDB Unauthorized)
    codeName: typeof e?.codeName === 'string' ? e.codeName : undefined, // e.g. "Unauthorized"
    requestId: crypto.randomUUID(),
  }));
  return redirect(res, refusalPath(mode, 'failed'), 'error');
}
```

**Deliberately not logged:** `err.message`. A MongoDB "not authorized" message echoes the command, including the filter `{_id: "google:<sub>"}`. Codes, tokens, cookies, secrets and emails are never logged.

## 14. Regression tests required (when steps 3–4 are approved)

1. Callback with the database refusing `authIdentities` (code 13): no session, no user, redirect to `?google=failed` (or `unavailable` under step 4), and a log containing `stage:"account"` and `codeName:"Unauthorized"` with **no** subject, email, code or token.
2. The same for a failure in `startSession`: `stage:"session"`, no partial session cookie.
3. The existing 28 OAuth tests keep passing. They already cover state, exchange, token, account rules, roles and approval, and they stay unchanged.

## 15. Production verification checklist

- [ ] Atlas: `forexorbitAppRole` includes `authIdentities` (and the two inbox collections) with find, insert, update and remove.
- [ ] Sign up → Student → Sign up with Google → consent → lands on `/onboarding`. Render log: `outcome":"created"`. `/api/auth/me` now 200.
- [ ] Sign out → Sign in → Continue with Google → dashboard. Log: `outcome":"signed_in"`.
- [ ] Sign up → Instructor → Google → "waiting for Super Admin approval"; no session. Log: `created_pending`. The Super Admin sees the notice; an Admin cannot approve.
- [ ] Existing password account, same email → "sign in with your password, then connect" (`link_required`). Then Profile → Security → Connect Google works (`linked`).
- [ ] Cancel at Google → "cancelled".
- [ ] Logs contain only `{"event":"google_oauth","outcome":…}` lines.
- [ ] Only then mark Google sign-in production-ready.
