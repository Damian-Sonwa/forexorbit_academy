# ForexOrbit Communication Centre: audit and implementation

| | |
| --- | --- |
| Date | 2026-12-10 |
| Branch | `feat/communication-centre` (worktree `forexorbit_academy-communication-centre`), from `origin/master` 180b8f4 |
| State | Implemented and tested locally. **Not committed, not pushed, not deployed.** No production data, DNS, secrets or Resend settings were changed. |
| Verdict | **IMPLEMENTED — EXTERNAL RESEND CONFIGURATION REQUIRED** (see section 12) |

---

## 1. Initial architecture audit

**Frontend**
- Next.js 15 pages router, Tailwind, and the "Orbit" design tokens: `bg-surface-1/2/3`, `border-line`, `text-ink(-muted/-subtle)`, `bg-tint`, `text-up/down/caution`, `.chip*`, `.btn*`, `.input`.
- The admin portal lives under `/admin/*`. Each page is wrapped in `components/admin/portal/AdminShell.tsx` (header, sidebar, operations tab bar `ADMIN_NAV`, role guard). The left navigation is in `components/Sidebar.tsx` and has separate Admin and Super Admin lists.
- Shared states are `EmptyState`, `ErrorState` and `Metric` (`components/student/dashboard/Panels.tsx`), the skeletons in `components/loading`, `Pager` (`components/admin/portal/Views.tsx`), and `usePortalResource`, which loads data with loading, error and retry states.
- Page guards only shape the experience. Every API enforces the rules on the server.

**Backend**
- `withAuth` (`lib/auth-middleware.ts`) handles the HttpOnly session cookie, live account status, the role read from the database on every request, and Origin and CSRF checks on writes.
- `communicationRoute` (`lib/communication-route.ts`, Phase 14) adds the allowed methods, private no-store responses, a per-account rate limit and safe errors.
- **Existing Resend integration (Phase 14):**
  - `resend` SDK 6.13.0.
  - `lib/communication/email-sender.js` sends notification emails with an Idempotency-Key.
  - `pages/api/webhooks/resend.ts` with `lib/communication/resend-webhook.js` is a Svix-signed webhook. It reads the raw body, checks the signature, refuses events older than 5 minutes, makes each event idempotent and applies delivery events to notifications. That path is already exempt from the CSRF Origin check (`lib/request-guard.js`).
- `adminAuditLog` is append-only for the app role.
- In-app staff notifications go through `deliverToRecipients` (`lib/communication/deliver.js`), with dedupe keys.
- There are no background jobs beyond the Phase 14 notification worker in `server.js`.
- **Storage:**
  - Cloudflare R2: a public images bucket, plus a private files bucket served through presigned links.
  - Cloudinary.
  - MongoDB `courseImages`.
- **Database role:** `lib/app-database-role.js` grants find, insert, update and remove per named collection. Any new collection needs an Atlas role update, generated into `docs/audits/atlas/`.

**Roles.** The roles are `student`, `instructor`, `admin` and `superadmin`. Account approval stays Super Admin only (`lib/account-approval.js` `decideApprovalRequest`). This feature does not touch it, and a test asserts that.

**Existing messaging or support features.** There is no inbound email handling and no support inbox. `/admin/communication` is a delivery-operations dashboard (counts only). It is kept and is now listed next to the new centre.

## 2. Resend: verified facts

Read from Resend's current documentation (receiving introduction, attachments, reply-to-emails, retrieve-received-email, received-attachments API, webhook event types, verification and retries, send-email and idempotency keys) and from the installed SDK's type definitions.

| Topic | Fact | Consequence here |
| --- | --- | --- |
| `email.received` webhook | **Metadata only**: `email_id`, `from` (bare address), `to`, `cc`, `bcc`, `received_for`, `message_id`, `subject`, and attachment `id/filename/content_type/content_disposition/content_id`. No body, headers or sizes. | The server fetches the email with `GET /emails/receiving/{id}` (`resend.emails.receiving.get`), using its own API key. |
| Retrieve received email | Returns `html`, `text`, `headers` (incl. `from` with display name, `in-reply-to`, `references`), `reply_to`, `received_for`, `authentication {spf,dkim,dmarc}`, `message_id`, and attachments with `size`. Takes `html_format=cid` to avoid inlining images as base64. | This copy is the source of truth. `cid` keeps stored HTML small. |
| Attachments | `GET /emails/receiving/{email_id}/attachments/{id}` returns a **`download_url` valid about 1 hour** (`expires_at`). | Only metadata is stored. A fresh URL is fetched on each download (section 9). |
| Threading | Resend's guidance is to set `In-Reply-To` to the received `message_id`, a `Re:` subject, and a `References` chain, through the `headers` field of `emails.send`. | Implemented. |
| Signatures | Svix: `svix-id`, `svix-timestamp`, `svix-signature`, HMAC-SHA256 over `id.timestamp.body` with the `whsec_` secret. Retries keep the same `svix-id`. | The existing verifier is reused unchanged. |
| Retries | Immediate, 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h. An endpoint that keeps failing is disabled automatically. | Ingestion is idempotent per Resend email id. Unroutable or malformed events answer 200 so Resend does not retry them forever. |
| Idempotency-Key | Kept 24 h. The same key and payload return the original response without sending. The same key with a different payload returns 409. | Every reply has a stable key and a stored payload. A retry resends exactly that payload. |
| Receiving domain | Needs the MX record shown on the Resend domain page, with the lowest priority on that (sub)domain. | Owner check (section 12). |
| Not documented | Inbound size limits, plan limits for receiving, how long received emails are retained, the webhook timeout. | Listed under known limitations. |

Resend's newer "Inbox" product (drafts and replies through Resend-hosted inbox endpoints) was **not** used. This integration uses the documented Receiving API, the `email.received` webhook and `emails.send`. Those are what the brief's flow requires, and they keep all data and rules in ForexOrbit. Whether inboxes created in the Resend dashboard change how `email.received` fires for those addresses has **not been verified**. The first synthetic test in section 13 settles it.

## 3. Existing components and services reused

- **Webhook and signatures:** `pages/api/webhooks/resend.ts` and `lib/communication/resend-webhook.js`. One endpoint and one secret now handle both delivery events and `email.received`.
- **Auth and routes:** `withAuth` and `communicationRoute` (roles `admin` and `superadmin`), `adminReadLimiter`, and the shared rate-limit machinery (one new limiter was added).
- **Notifications:** `deliverToRecipients` for one in-app notice to active staff per new or reopened conversation.
- **Audit and DB tooling:** the `adminAuditLog` append-only pattern (new entity type `communication`, shown in the Super Admin audit page), plus the `index-plan` tooling and the Atlas role generator.
- **UI:** `AdminShell`, `Sidebar`, `Pager`, `EmptyState`, `ErrorState`, `InlineLoader`, `usePortalResource`, `apiClient` (CSRF header), `errorText`, `relativeTime`, `formatDate`, DOMPurify (already a dependency) and `lucide-react`.
- **Test helpers:** `paymentMemoryDb` (including its racy mode), `ts-loader`, `seedSession` and `requestHeaders`.

No new dependency, storage provider or background job was added.

## 4. Files created and modified

**Created**

| File | Purpose |
| --- | --- |
| `lib/communication/inbox.js` (+ `.d.ts`) | Service: ingest, routing, threading, list and stats, detail, read, status, assignment, notes, replies, reply delivery events |
| `lib/communication/inbox-config.js` (+ `.d.ts`) | Inbox addresses and sender identities; address, subject and message-id parsing; header-safety helpers |
| `lib/communication/inbox-attachments.js` (+ `.d.ts`) | Attachment allowlist, size cap, filename sanitising, magic-byte checks, download URL check, Content-Disposition |
| `lib/communication/inbox-provider.js` (+ `.d.ts`) | The four Resend calls behind one interface, with timeouts. Never throws, never logs |
| `lib/inbox-route.ts` | `INBOX_ROLES` and the acting administrator's name read from the account |
| `lib/inbox-indexes.js`, `scripts/inbox-indexes.js` | Index plan I1–I4 and the report, apply and rollback script (same tooling as Phases 10 and 15) |
| `pages/api/admin/inbox/index.ts` | `GET` an inbox page and its counts |
| `pages/api/admin/inbox/conversations/[id]/index.ts` | `GET` detail; `PATCH` status, assign or read |
| `pages/api/admin/inbox/conversations/[id]/reply.ts` | `POST` a reply or a retry |
| `pages/api/admin/inbox/conversations/[id]/notes.ts` | `POST` an internal note |
| `pages/api/admin/inbox/attachment.ts` | `GET` an attachment download (proxied and checked) |
| `pages/admin/inbox.tsx` | Communication Centre page |
| `components/admin/inbox/ConversationPane.tsx`, `EmailBody.tsx` | Conversation view, composer, sandboxed email body |
| `tests/communication-centre.test.js`, `tests/communication-centre-ui.test.js` | 26 API and service tests, 6 UI tests |

**Modified**

| File | Change |
| --- | --- |
| `pages/api/webhooks/resend.ts` | `email.received` goes to the inbox. Delivery events that match no notification are applied to replies. Logs carry type and outcome only |
| `lib/communication/resend-webhook.js` / `.d.ts` | Passes the signed `data` object through, for inbound mail |
| `lib/content-rate-limit.js` / `.d.ts` | `inboxReplyLimiter`: 60 replies per account per window |
| `lib/app-database-role.js`, `docs/audits/atlas/*` | Adds `inboxConversations` and `inboxMessages`. The Atlas JSON was regenerated with `scripts/atlas-role.js --write` |
| `components/Sidebar.tsx` | "Communication Centre" in the Admin and Super Admin navigation |
| `components/admin/portal/AdminShell.tsx` | "Communication Centre" in the operations tab bar |
| `components/admin/portal/Views.tsx`, `pages/admin/audit.tsx`, `lib/admin-portal.js` | Labels and the filter for the new audit entity type `communication` |
| `package.json` | Tests added to `npm test`; new script `test:inbox`; `test:communication` extended |

## 5. Database changes and migrations

There are two new collections. No migration is needed: they start empty, and no existing document changes.

**`inboxConversations`**: `_id` is `cv_<first Resend email id>`. Other fields:
- `inbox` (`support` | `feedback`), `subject`, `subjectKey`;
- `customer {email, name}`;
- `status` (`open` | `pending` | `resolved`), `assignedTo {userId, name, email, at, by}`;
- `unreadCount`, `messageCount`, `attachmentCount`;
- `lastMessageAt`, `lastInboundAt`, `lastOutboundAt`, `lastPreview`, `lastDirection`;
- `messageIds` (thread headers, last 100);
- `messageKeys` (linked message ids, which make linking idempotent);
- `version` (optimistic concurrency), `createdAt`, `updatedAt`, `resolvedAt`.

**`inboxMessages`**: one collection, three kinds:
- `inbound`, `_id` `in_<Resend email id>`:
  - addresses: `from {email, name}`, `to`, `cc`, `replyTo`;
  - threading: `messageId`, `inReplyTo`, `references`;
  - content: `subject`, `text` (≤100 KB), `html` (≤300 KB, else omitted), `authentication`, `automated`, `attachments[]` (metadata and policy verdict);
  - `contentState` (`ready` | `pending` | `unavailable`), `receivedAt`.
- `outbound`, `_id` `out_<sha256(conversation:clientKey)>`:
  - who and what: `author`, `from`, `to`, `subject`, `text`, `textHash`, `inReplyTo`, `references`;
  - send state: `state` (`sending` | `sent` | `failed`), `attempts`, `leaseUntil`, `providerId`, `error`, `sentAt`;
  - delivery: `delivery {state, updatedAt}`, `deliveryEventIds`.
- `note`, `_id` `note_<random>`: `author`, `text`.

**Why deterministic `_id`s:** duplicates are prevented by the `_id` index MongoDB always has. No new unique index has to be built in production before the feature is safe.

**Indexes (optional, recommended as volume grows).** Not built. Building them needs your approval:

| Id | Collection | Key |
| --- | --- | --- |
| I1 | `inboxConversations` | `{inbox, status, lastMessageAt:-1}` |
| I2 | `inboxConversations` | `{inbox, customer.email, messageIds}` |
| I3 | `inboxMessages` | `{conversationId, createdAt}` |
| I4 | `inboxMessages` | `{providerId}`, partial on `kind: outbound` |

## 6. Resend integration design

**Inbound.** Customer → Resend (MX on `mail.forexorbit-academy.top`) → `POST /api/webhooks/resend` → the existing Svix check (raw body, 5-minute window; 503 without a secret, 400 or 401 for a bad request) → `ingestReceived`:

1. Validate `email_id` against `^[A-Za-z0-9-]{8,64}$`. Otherwise answer 200 and store nothing.
2. Make a cheap routing pre-check on the signed metadata. Mail for no configured inbox is not fetched or stored.
3. If the message is already stored and linked, stop (duplicate or retry).
4. Fetch the email from Resend's API. That copy decides the sender, display name, routing, body, headers, authentication and attachment sizes. If the API is briefly unavailable, the signed metadata is stored with `contentState: pending`, and the content is fetched when an administrator opens the conversation.
5. **Routing (server-side only)** uses the envelope recipients (`received_for`) when present, otherwise To and Cc, compared with the configured addresses. Support wins if both appear. A forged `To: support@` on mail actually delivered to `feedback@` lands in Feedback (tested).
6. **Loop guard:** mail "from" one of our own inbox addresses is ignored.
7. **Threading:** a message joins a conversation only in the **same inbox, from the same customer address**, where an `In-Reply-To` or `References` id matches. As a fallback for clients that drop References, a `Re:` subject from the same sender within 30 days also matches. A stranger quoting someone else's message id starts a new conversation (tested).
8. Insert the message, create or link the conversation idempotently, and reopen it if it was resolved.
9. Notify active staff in-app once per new or reopened conversation (dedupe key per conversation or message). The notification text contains no customer address or content.

**Outbound replies.** `POST …/reply` with `{text, clientKey, after}`:
- **Who and where:** the sender is the inbox identity from server config (`ForexOrbit Support <support@…>` or `ForexOrbit Feedback <feedback@…>`). The recipient is the conversation's stored sender address. The request cannot choose a sender, recipient or header (tested).
- **What is sent:**
  - Subject: `Re: <subject>`, with control characters removed.
  - Body: plain text plus an escaped HTML rendering, both with the inbox signature.
  - Headers: only `In-Reply-To` (the latest inbound message id) and `References` (bounded chain, ≤900 characters), both validated against the message-id grammar.
- **Recorded as sent only when Resend accepts it.** The reply is stored as `sending` first. It becomes `sent` only when Resend returns an id. Any error or timeout leaves it `failed`, with a reason, and the customer is told nothing.
- **Duplicates:**
  - The `_id` and the Resend Idempotency-Key (`inbox-reply/<id>`) come from the conversation and the client key.
  - A double click or a resubmit of the same text returns the existing result.
  - Concurrent requests are serialised by the `_id` and a 2-minute send lease.
  - The same key with different text is refused.
  - A retry (`{retry: id}`) resends the **stored** payload with the same key. Even after a timeout where Resend had in fact accepted the first attempt, the customer gets one email.
- **Delivery events:** `email.delivered/bounced/complained/failed/delivery_delayed` for the reply's Resend id update its delivery state, idempotent per event id, never stepping backwards. The UI shows Delivered, Bounced and so on.

## 7. Webhook configuration requirements

**Resend dashboard → Webhooks** (one endpoint, one signing secret):

- **URL:** `https://forexorbit-academy.onrender.com/api/webhooks/resend`. Point it at Render directly, not through the Vercel redirect, so the raw body and headers arrive unchanged.
- **Events:** `email.received`, plus the delivery events Phase 14 already uses: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`.
- **Signing secret:** copy it into `RESEND_WEBHOOK_SECRET` on Render. If a webhook for this URL already exists, add `email.received` to it rather than creating a second endpoint, because the code verifies against one secret.

## 8. Environment variables

| Name | Where | Required | Notes |
| --- | --- | --- | --- |
| `RESEND_API_KEY` | Render → Environment | **Yes** | Must be a **Full access** key. A "Sending access" key can send but cannot read received emails or attachments. Already used by Phase 14. |
| `RESEND_WEBHOOK_SECRET` | Render → Environment | **Yes** | `whsec_…` from the webhook in section 7. Without it the webhook answers 503 and nothing is stored. |
| `INBOX_SUPPORT_ADDRESS` | Render (optional) | No | Default `support@mail.forexorbit-academy.top`. |
| `INBOX_FEEDBACK_ADDRESS` | Render (optional) | No | Default `feedback@mail.forexorbit-academy.top`. |
| `INBOX_SUPPORT_FROM_NAME` / `INBOX_FEEDBACK_FROM_NAME` | Render (optional) | No | Defaults `ForexOrbit Support` and `ForexOrbit Feedback`. Quotes, angle brackets and line breaks are removed. |

No secret is read by the browser, and no secret value is in this repository or this report.

## 9. Security controls implemented

**Access**
- **Server-side roles:** every `/api/admin/inbox/*` route admits only `admin` and `superadmin`. The role and status come from the live account record on every request.
- **Signed-out and other roles:** students, instructors and signed-out callers get 403 or 401 on every route, including the attachment route (tested).
- **Approval is unchanged:** Super Admin-only account approval is untouched (tested).
- **Access decision:** every Admin and Super Admin can use both inboxes. The existing permission model has no finer staff scopes. Both roles already handle support-facing operations, and assignment gives ownership without hiding data. A per-inbox scope can be added later on top of `INBOX_ROLES` if needed.

**Request validation**
- **IDOR/BOLA:**
  - Conversation, message and attachment ids are validated by pattern and looked up on the server.
  - An attachment is served only if it is listed on that stored message, so arbitrary Resend ids cannot be probed.
  - Object-shaped query values are refused.
  - Search text is escaped, never treated as a pattern (tested).
- **Concurrency between administrators:** status and assignment changes carry the version the administrator saw. A stale change gets 409 with the latest state (tested). Assignment accepts only active `admin` or `superadmin` accounts.

**Email safety**
- **Header injection:**
  - Subjects and names are decoded, and control characters stripped, before storage.
  - Reply headers are limited to validated `In-Reply-To` and `References`.
  - Sender, recipient and identity come from server data (tested with a CRLF subject and name).
- **Internal notes:** stored as `kind: note`, returned only by the admin API, and never read when building a reply. They are not counted as messages and never shown in previews or notifications (tested).

**Webhooks and abuse**
- **Webhook:** Svix signature over the raw body, a 5-minute window, a 256 KB body cap, and idempotency by Resend email id and by `svix-id` for delivery events. Malformed or unroutable events are absorbed without storage.
- **Rate limits:**
  - replies: 60 per account per window (new `inboxReplyLimiter`);
  - reads: the existing admin read limit;
  - notes, status and assignment: the existing authoring limit.

**Rendering and data handling**
- **XSS from customer HTML:** the plain-text view is the default and renders as escaped text. The formatted view renders only in an `<iframe sandbox="">` (no scripts, forms, popups or same-origin access) with an inner CSP `default-src 'none'; img-src data:`. That blocks tracking pixels and remote loads. DOMPurify runs first as a second layer. No `dangerouslySetInnerHTML` is used (tested at source level).
- **Logging:** webhook and route logs carry event type and outcome only, never addresses, subjects, bodies, tokens or attachment content. Audit entries record the action, actor and Resend id, never reply text.
- **Sender trust:** the sender comes from Resend's API copy, not the webhook. SPF, DKIM and DMARC results are stored and shown as "Sender verified", "Sender unverified" or "Sender failed checks". Replies always go to the From address, never to a different Reply-To. A differing Reply-To is shown to staff.

## 10. Attachment handling

- **Storage:** none in ForexOrbit. Resend keeps received attachments, and the existing stores (R2, Cloudinary, MongoDB images) are for course media. Copying every customer file would add a second copy of personal data and work in the webhook path.
- **Policy:**
  - allowlist: PDF, PNG, JPEG, GIF, WebP, TXT, CSV, DOCX, XLSX;
  - the extension must match the type;
  - at most 10 MB.
  Executables, archives, HTML, SVG and macro-enabled Office files are listed but cannot be downloaded through the app.
- **Download** (`GET /api/admin/inbox/attachment?m=&a=`), step by step:
  1. Check the admin session.
  2. Check that the attachment is listed on the message and allowed.
  3. Fetch a fresh signed URL from Resend. It must be https, with no credentials and no IP or localhost host.
  4. Fetch the bytes with a byte cap.
  5. Check the magic bytes match the declared type.
  6. Serve with:
     - a fixed allowlisted `Content-Type`;
     - `Content-Disposition: attachment` with a sanitised name;
     - `X-Content-Type-Options: nosniff`;
     - `CSP: default-src 'none'; sandbox`;
     - `Cache-Control: private, no-store`.

  The signed URL never reaches the browser, and filenames are never used as paths.
- **Failure handling:** missing (404), blocked type (415), content mismatch (415), oversize (413), expired or gone at Resend (410) and provider error (502) each have their own message.

## 11. Automated test results

Run on 2026-12-10 in the worktree (Node 22.19, Windows):

| Check | Result |
| --- | --- |
| `node --test tests/communication-centre.test.js` | **26/26 pass** |
| `node --test tests/communication-centre-ui.test.js` | **6/6 pass** |
| `npm test` (full suite) | **1379/1380.** The one failure is `phase-11-student-analytics` "a request cannot name another student". It fails the same way on clean `origin/master` 180b8f4 (pre-existing, date-dependent, unrelated) |
| `npx tsc --noEmit` | clean |
| `npx next lint` | 0 errors (pre-existing warnings only) |
| `npx next build` | success; `/admin/inbox` and all five API routes built |

**What the tests cover**
- **Inbound:** a valid webhook is accepted; invalid, missing-signature, stale, tampered, wrong-secret and no-secret webhooks are rejected; duplicates, retries, replays and concurrent interleaved deliveries create one message, conversation and notification; Support→Support and Feedback→Feedback; the envelope wins over a forged To; unknown recipients, malformed ids, missing data and non-JSON bodies are handled; the loop guard; unknown senders (stored, but no reply possible); API unavailable then content fetched later; References threading, reopen, a stranger cannot join, subject fallback; header injection.
- **Authorisation:** signed out, student and instructor are refused on all six routes with no side effects; a pending admin is refused; forged ids return 404; account approval is still Super Admin only.
- **Replies:** correct identity, recipient, subject and threading headers; Feedback and Support identities kept separate; the request cannot override the sender, recipient or headers; a failure is not marked sent; retry uses the same key and payload; timeout then retry produces one email; double, concurrent and resubmitted sends produce one email; the same key with new text is refused; validation; delivery events (idempotent, no downgrade, bounced shown); the real provider without an API key.
- **Notes and management:** notes never reach a payload, preview or notification; status transitions, reopen, version conflicts, assignment rules, audit trail; filters, search, sorting and pagination.
- **Attachments:** policy (allowed, executable, double extension, HTML, SVG, oversize), path traversal and CRLF filenames, unsafe download URLs, valid download headers, blocked type, magic-byte mismatch, oversize, expired, unlisted id, wrong message, malformed id, student and signed-out access.
- **UI (static render):** loading skeleton, counts from data, unread badges, rows, empty inbox, empty search, error and retry, filter controls, full history order, escaped text, distinct notes, delivery and failure states with Retry, allowed and blocked attachments, the two-step send confirmation, status and assignment controls, responsive layout classes, sandboxed HTML, navigation entries.

**Not covered by automation:**
- Clicking and typing in a real browser. The UI tests render static markup; no browser session was run.
- Real MongoDB. The API tests use the in-memory helper.
- Any live Resend call.

## 12. Known limitations and exact remaining owner actions

**Limitations**
1. **End to end is not verified.** I had no live Resend access, so the synthetic flows in the acceptance criteria have not run against Resend. Everything up to the Resend boundary is tested with a faithful fake.
2. **Attachments depend on Resend:** they download only while Resend still holds the email. Resend does not document how long received emails are kept. Archiving to the private R2 files bucket is a possible follow-up if longer retention is needed.
3. **Inline (`cid:`) images in formatted emails are not displayed.** Remote images are blocked deliberately. Inline images are listed as attachments.
4. **Updates are not real time.** The list refreshes every 30 seconds, plus after each action. There is no socket push for inbox changes. Conflicting edits are caught by version checks.
5. **Replies are plain text** with a signature and no quoted history; threading headers carry the context. There are no outgoing attachments.
6. Resend documents no inbound size limit. Bodies over the storage caps are truncated, and the UI says so.
7. **Indexes I1–I4 are not built.** Queries work without them while volumes are small.

**Owner actions (in order)**
1. **Atlas role:** add `inboxConversations` and `inboxMessages` with find, insert, update and remove to `forexorbitAppRole`. Use the regenerated `docs/audits/atlas/forexorbitAppRole.atlas-admin-api.json`, or add just those two collections in Atlas → Database Access → Custom Roles. Without this the webhook fails with "not authorized" (logged as failed; Resend retries).
2. **Resend API key:** confirm that the key in `RESEND_API_KEY` on Render is **Full access**. If it is sending-only, create a Full access key and replace it. Do not paste it anywhere else.
3. **Resend webhook:** configure it as in section 7 and set `RESEND_WEBHOOK_SECRET` on Render to its signing secret.
4. **Receiving:** in Resend → Domains → `mail.forexorbit-academy.top`, confirm Receiving is enabled and the **MX record shows as verified**, with the lowest priority for that subdomain. Copy the value Resend shows; do not hardcode one.
5. **Release:** review the branch, then commit, push and deploy when you decide to (none of this was done).
6. **Indexes (optional, needs your approval):**
   - report first: `node scripts/inbox-indexes.js --database Forex_elearning`
   - then build: `node scripts/inbox-indexes.js --database Forex_elearning --apply`
7. Run the verification in section 13.

## 13. Deployment and verification checklist

Use your own personal mailbox as the synthetic customer. Do not use real customers.

- [ ] Owner actions 1–4 above done; deployed build includes this branch.
- [ ] `/admin/communication` shows "Delivery webhooks" configured (it checks `RESEND_WEBHOOK_SECRET`; it never shows the value).
- [ ] **Support flow**
  1. From a personal mailbox, email `support@mail.forexorbit-academy.top` with the subject "CC test support" and a small PDF attached.
  2. In Resend → Webhooks, the `email.received` delivery shows 200. The Render log shows `{"event":"resendWebhook","type":"email.received","outcome":"created"}`.
  3. As an Admin, open **Communication Centre → Support**. The conversation appears, unread, with the counts updated, and admins get an in-app notification.
  4. Open it: the body, sender, "Sender verified" badge, recipient and time are shown, and the PDF downloads.
  5. Add an internal note.
  6. Reply with "After sending: Mark pending" and confirm. The reply shows "Accepted by Resend", then "Delivered" once the delivery webhook arrives.
  7. In the personal mailbox, the reply comes from **ForexOrbit Support**, threaded under the original, and does **not** contain the note.
  8. Reply to it from the personal mailbox. The answer lands in the **same** conversation, which goes back to Open.
- [ ] **Feedback flow:** the same steps with `feedback@mail.forexorbit-academy.top`. The conversation appears only under Feedback, and the reply comes from **ForexOrbit Feedback**.
- [ ] **Negative checks:**
  - A student account opening `/api/admin/inbox?inbox=support` gets 403.
  - Sending a webhook test event with a wrong signature gets 401.
  - Mail to an unknown address such as `hello@mail.forexorbit-academy.top` gets 200 with outcome `unrouted` and appears nowhere.
- [ ] Super Admin audit log (filter "Communication Centre") lists the note, the reply and the status changes without message text.

Production readiness should be claimed only after both flows pass end to end.

---

## Addendum (2026-12-10): webhook endpoint audit for Resend Inboxes

**Initial status: partially implemented.**
- The endpoint, its signature check, raw-body handling, idempotency and persistence existed.
- It handled only classic Receiving (`email.received`).
- `support@` and `feedback@` were created as **Resend Inboxes**. Mail added to an Inbox fires **`inbox.email.received`** (Resend docs, Webhook event types → Inbox events: "Occurs whenever an inbound email is added to a thread"). The handler did not process that event.

**Facts verified in Resend's documentation**
- Payload: `data.source` (`system` for inbound), `data.inbox_id`, `data.thread_id`, `data.email_id`, `data.thread{…}` and `data.email{id, direction, from, to, cc, reply_to, subject, message_id, attachments[{id, filename, size}], received_at}`.
- No body in the webhook. The body comes from `GET /inboxes/{inbox_id}/threads/{thread_id}/emails/{email_id}`, and `{inbox_id}` may be the inbox email address.
- For a received message, `to` is "the addresses it was delivered to".
- The response has no headers, `In-Reply-To`, `References` or authentication results.
- No Inbox attachment-download endpoint is documented.
- Not documented:
  - whether Inbox mail also fires `email.received`;
  - whether Inbox and Receiving email ids are the same;
  - whether Inbox webhooks use Svix. They are listed on the same webhook system, and the generic verification page applies.

**Implementation**
- **Routing:** `inbox.email.received` goes to `ingestInboxReceived`.
  - Candidate inboxes come from the signed `email.to` metadata.
  - The email is then fetched with the configured **inbox address** as `{inbox_id}`. A successful fetch is Resend's own confirmation that the email belongs to that inbox.
  - A 404 from every candidate means "not ours", and nothing is stored.
  - If Resend is unreachable, the signed metadata is stored as pending, and the content is fetched from the inbox when the conversation is opened.
- **Persistence:** reuses the existing Communication Centre storage. The Resend thread id is recorded (`resendThreadId`), so later emails in the same Resend thread from the same customer continue the conversation. Messages record `source: 'inbox'` and `resendInbox{address, threadId, inboxId}`.
- **Idempotency:**
  - the same `in_<email_id>` `_id` as before;
  - in addition, an email whose Message-ID, sender and inbox match an already stored message is a duplicate, which covers both events firing under different ids.
- **Other events:** `inbox.thread.*`, `inbox.email.sent`, `inbox.draft.*` and the rest are acknowledged with 200 and ignored. Outbound-direction emails are ignored.
- **Attachments:** the content type is inferred from an allowlisted extension (Inbox payloads give no type). Downloads try Resend's Receiving attachment endpoint. If Resend does not know the attachment there, the administrator is told to open the email in Resend.
- **Signatures:** unchanged. A new test shows the existing verifier and Resend's official SDK verifier (`resend.webhooks.verify`) accept and reject the same signatures.
- **Dependencies:** none added. SDK 6.13 has no `inboxes` helper, so its generic `get()` is used.

**Tests:** 34/34 in `tests/communication-centre.test.js`, 8 of them new for Inboxes. Full suite 1387/1388; the one failure is the same pre-existing `phase-11` test. `tsc` is clean.

**Webhook to create in Resend**
- **URL:** `https://forexorbit-academy.onrender.com/api/webhooks/resend`
- **Method:** POST
- **Events:**
  - `inbox.email.received`
  - for reply delivery status: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`, `email.failed`
- **Secret:** `RESEND_WEBHOOK_SECRET`

**Evidence for the URL (read-only checks on 2026-12-10):**
- `render.yaml` sets `APP_ORIGIN` and `APP_BASE_URL` to that origin, and the release docs record the single-origin architecture.
- `GET https://forexorbit-academy.onrender.com/api/webhooks/resend` returned `405` with `Allow: POST` and `x-render-origin-server: Render`.
- The Vercel host answers `307` to Render, so do not use it for webhooks.
- `forexorbit-academy.top` has no HTTPS site.
- The MX record for `mail.forexorbit-academy.top` is `receive-euw1.forge.rmta.net` (Resend).
