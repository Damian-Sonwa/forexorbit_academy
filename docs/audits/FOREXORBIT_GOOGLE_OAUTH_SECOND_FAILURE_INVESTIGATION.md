# Google OAuth: second production failure investigation

| | |
| --- | --- |
| Date | 2026-12-10 |
| Code examined | `feat/google-oauth` = `origin/master` `3737010` |
| Method | Code trace; read-only HTTP checks of production; the owner's description of the Atlas role screen. **The screenshots themselves were not available to this investigation**; the quoted display strings are taken from the brief. |
| Changes made | None to code, data, Atlas, Render or Google. This report is the only new file. |
| Verdict | **PARTIAL.** A misconfigured Atlas namespace for `authIdentities` is the most likely cause and matches the described display, but the full role and post-change logs are needed to confirm. **Not resolved** until a real Google sign-in and sign-up succeed. |

---

## 1. Summary

1. **The Atlas entry described is very likely wrong.**
   - Atlas lists custom-role resources as `@<database> (<collection>)`. Correct entries read `@Forex_elearning (users)` and `@Forex_elearning (sessions)`.
   - An entry reading `@Forex_elearning (Forex_elearning.authIdentities)` means the **Collection field contains `Forex_elearning.authIdentities`**.
   - MongoDB allows dots in collection names, so Atlas accepts it. But it grants rights on a collection literally named `Forex_elearning.authIdentities` (full namespace `Forex_elearning.Forex_elearning.authIdentities`), **not** on `authIdentities`, which the app uses.
2. **The "account already exists" message proves something specific.** It is the `link_required` outcome, which the code can only reach **after** `authIdentities.findOne` succeeded (`lib/google-oauth.js` line 344 runs before line 378). So **at the moment of that attempt, `find` on the real `authIdentities` collection was authorised**.
   - Either the role then contained a correct `find` entry (perhaps alongside wrong entries for the other actions), or a role edit had just been applied.
   - The generic errors are consistent with `insert` (or, at other moments, `find`) still pointing at the wrong namespace.
   - Without the full role and timestamped logs, which action is wrong at which time cannot be fixed more precisely.
3. **The missing collection is expected.** MongoDB creates `authIdentities` on the **first successful insert**. That only happens on a Google sign-up with a brand-new email, or on Connect Google from Profile → Security. Every attempt so far was refused, either by authorisation (an error) or by design (`link_required`), so nothing was ever inserted. **Do not create it by hand.** It is not needed.
4. **The existing-email behaviour is correct and intended.** An account whose email matches the Google email is never linked automatically. Its owner signs in with their password, then connects Google from Profile → Security.
5. **`/api/auth/me` 401 is expected** after any failed or refused attempt: no session is issued.

## 2. Confirmed facts vs hypotheses

| | Statement | Basis |
| --- | --- | --- |
| **Fact** | Production runs the Google OAuth code | `/api/auth/google/config` → `{"enabled":true}`; `/start` 405 on GET; `/link` 401 without a session **[live, 2026-12-10 12:23 UTC]**. `origin/master` = `feat/google-oauth` = `3737010`, and Render auto-deploys master. The exact commit Render built is shown on Render → Events (owner). |
| **Fact** | The app's database is `Forex_elearning`, and the collection is exactly `authIdentities` | `lib/mongodb.ts` line 15: `MONGODB_DB_NAME` or `'Forex_elearning'`. `lib/google-oauth.js` lines 324, 343 and 428 use `collection('authIdentities')`. |
| **Fact** | Operations on `authIdentities` | `findOne` by `_id` (every login, signup and link, line 324); `insertOne` (new Google sign-up line 407, link line 356); `deleteOne` (link rollback line 363; unlink line 428). The sign-up rollback deletes the new *user* from `users`, not from `authIdentities`. No update in the current code; `update` is granted for consistency. No `createIndex`, no `createCollection`. |
| **Fact** | `link_required` requires an authorised `find` on `authIdentities` | Code order (lines 344 → 378); an authorisation error would go to the catch and log `error` |
| **Fact** | The generic message "Google sign-in did not complete" (`?google=failed`) comes from an unexpected exception (log `error`), a failed token exchange, or a failed token check | `pages/api/auth/google/callback.ts` lines 88, 90, 112 |
| **Fact** | Google and Render configuration is correct | First investigation: the callback was reached and the token was exchanged and verified (otherwise specific outcomes would be logged) |
| Hypothesis (strong) | At least some actions for `authIdentities` are on the namespace `Forex_elearning.authIdentities` rather than `authIdentities` | The described display; the continuing `error` outcomes |
| Hypothesis | `find` was correct at the time of the `link_required` attempt, while `insert` and/or `remove` were not | Fact 4 together with the continuing errors on sign-up |
| Unknown | The outcome values logged **after** the role edit | Not provided |

## 3. Flow, by page

| Start | Path in `resolveGoogleAccount` | Needs on `authIdentities` |
| --- | --- | --- |
| **Sign in**, Google already linked | `find` → user → session (`signed_in`) | find |
| **Sign in**, not linked, email exists | `find` → `users.findOne(email)` → `link_required` | find |
| **Sign in**, not linked, new email | `find` → `no_account` (sent to sign-up) | find |
| **Sign up**, email exists | `find` → `link_required` | find |
| **Sign up**, new email | `find` → `users.insertOne` → `authIdentities.insertOne` → session (student) or pending (instructor). If the identity insert fails, the user is deleted again and the attempt logs `error`. | find, insert (remove on `users` for the rollback) |
| **Profile → Connect Google** | `find` → `authIdentities.insertOne` → conditional `users.updateOne` (rollback: `authIdentities.deleteOne`) | find, insert, remove |
| **Disconnect** | `users.updateOne` → `authIdentities.deleteOne` | remove |

So:
- missing `find` breaks **everything** (all pages give the generic error);
- missing `insert` breaks **only new Google sign-ups and Connect Google**;
- an email-matching Google account always gets `link_required`, by design.

## 4. Is the Atlas namespace incorrect?

Very likely, for the entries displayed as `(Forex_elearning.authIdentities)`. **Verify each action precisely.**

**In the Atlas UI**

1. Atlas → your project → **Database Access** → **Custom Roles** → `forexorbitAppRole` → **Edit**.
2. For each of **FIND, INSERT, UPDATE, REMOVE**, open the resource entries for `authIdentities`. Each has two separate fields:
   - **Database:** `Forex_elearning`
   - **Collection:** `authIdentities` (exactly this, case-sensitive: no database prefix, no dot, no spaces)
3. After saving, the entry must read like the others: **`@Forex_elearning (authIdentities)`**.
4. Any entry showing `(Forex_elearning.authIdentities)` is the wrong namespace. Delete it, or correct its Collection field.
5. Wait until Atlas's "Deploying your changes" banner clears before testing.

**Optional, via the Atlas Admin API** (read-only `GET /groups/{groupId}/customDBRoles/roles/forexorbitAppRole`): every `authIdentities` resource must be `{"db": "Forex_elearning", "collection": "authIdentities"}`. The generated reference is `docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json`. Search it for `"authIdentities"`: four actions, each with that exact resource.

**On Render:** `MONGODB_DB_NAME` must be unset or exactly `Forex_elearning` (`docs/release/production-environment-variables.md`). Otherwise the app uses a different database than the role names.

## 5. Exact permissions required

On database `Forex_elearning`, collection `authIdentities`: **find, insert, update, remove**.

Also confirm the Communication Centre's `inboxConversations` and `inboxMessages` carry the same four actions with the same Database/Collection split. Nothing else is needed: no `createCollection`, `createIndex` or database-wide rights.

## 6. Why the collection is absent

MongoDB creates a collection implicitly on its first insert, and the app never creates it explicitly. Inserts into `authIdentities` happen only on a successful new Google sign-up or Connect Google. Each attempt so far either:
- was refused by authorisation before or at the insert, logging `error` (and rolled back any new user); or
- ended at `link_required`, by design, with no insert.

An absent collection is therefore **expected** and harmless. Atlas privileges may name a collection that does not exist yet. After a correct role, the first successful Google sign-up or connect creates it.

## 7. Existing-email behaviour

**Correct, and required by the security design** (implementation report §7). An unlinked Google account whose email equals an existing ForexOrbit account email is never linked or signed in automatically. That would allow account takeover through any Google account presenting that email.

The account owner must:
1. sign in with their **password** (or reset it through "Forgot password");
2. go to **Profile → Security → Connect Google** (this flow needs `find` and `insert` on `authIdentities`);
3. after that, "Continue with Google" signs straight into that account, with role and approval unchanged.

## 8. `/api/auth/me` 401

Expected. `useAuth` calls it on every page. After a failed or refused Google attempt no session exists, so 401 is the correct answer. It is not a separate fault.

## 9. Logging: what Render shows and what is missing

The current logs record the outcome only:
- `error` = an unexpected exception (here, an authorisation refusal is by far the most likely);
- `link_required`, `no_account`, `created`, `created_pending`, `signed_in`, `linked` = normal outcomes;
- `exchange_failed`, `token_invalid` and so on = Google-side stages.

**Owner:** please read the Render log lines for the attempts **after** the role edit (timestamp plus outcome). They show whether `find` is now authorised (`link_required` or `no_account` appear) and whether inserts still fail (`error` on a new-email sign-up).

**Proposed minimal diagnostics** (not applied; for approval), in the catch at `callback.ts` lines 111–112:
- track a `stage` variable (`state`, `exchange`, `verify`, `account`, `session`);
- log `{event:'google_oauth', outcome:'error', stage, errorName, code, codeName, requestId}`, where `code` is a number such as 13 and `codeName` a string such as `"Unauthorized"`.

**Never log `err.message`:** MongoDB echoes the command, including `{_id: "google:<sub>"}`. Never log emails, tokens, authorization codes, cookies or secrets. Code 13 / `Unauthorized` at stage `account` would confirm the Atlas cause in one attempt.

## 10. Remediation and verification sequence

| # | Owner action | Expected result |
| --- | --- | --- |
| 1 | Correct the Atlas role per section 4: each of the four actions on Database `Forex_elearning`, Collection `authIdentities`; remove `(Forex_elearning.authIdentities)` entries; wait for deployment | All four display as `@Forex_elearning (authIdentities)` |
| 2 | Confirm Render `MONGODB_DB_NAME` is unset or `Forex_elearning` | — |
| 3 | **Sign in page**, Google account whose email already has a ForexOrbit account | Message "An account with this email already exists…"; log `link_required` (correct by design) |
| 4 | Sign in **with the password** for that account → Profile → Security → **Connect Google** | "Google is now connected"; log `linked`; `authIdentities` now appears in Atlas with one document |
| 5 | Sign out → **Sign in → Continue with Google** | Lands on the dashboard; log `signed_in`; `/api/auth/me` 200 |
| 6 | **Sign up** page → Student → **Sign up with Google** with a Google account whose email is **not** registered | `/onboarding`; log `created` |
| 7 | (Optional) Sign up → Instructor with another unregistered Google account | "waiting for Super Admin approval"; log `created_pending`; no session |
| 8 | If any step still logs `error` | Approve the diagnostic logging in section 9, deploy, repeat the step, and share the `stage` and `codeName` |

**Next action for the owner:** step 1, opening each of the four actions and checking the Collection field reads exactly `authIdentities`. Then steps 3–6, noting the Render log outcome for each.

The issue must not be declared resolved until steps 5 and 6 succeed with real Google accounts.
