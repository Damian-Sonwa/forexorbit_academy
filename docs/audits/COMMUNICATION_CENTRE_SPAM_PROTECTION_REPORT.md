# Communication Centre: spam and abuse protection

**Date:** 17 December 2026
**Worktree:** `forexorbit_academy-comms-audit`, branch `fix/communication-centre-spam`, off `origin/master` `a975c77`
**Status:** not committed, pushed or deployed (per the brief)
**Findings:** [COMMUNICATION_CENTRE_FORENSIC_AUDIT.md](COMMUNICATION_CENTRE_FORENSIC_AUDIT.md)

## 1. Summary

- **Classification on arrival.** Every inbound email is classified when it arrives, with stored reasons. Classification is never proof of identity.
- **Spam and welfare are kept apart.** Clear marketing, mail from blocked senders and floods go to **Spam**: kept, never deleted, no notification, and restorable. Possible welfare concerns **never** go to Spam; they are flagged for a person to read.
- **Admin tools.** Administrators get Inbox / Needs review / Spam / All views, category and source filters, Mark as spam / Not spam, category change, Report suspicious, Block / Unblock sender (address or domain), and a full **Where it came from** record for each email.
- **Audit trail.** Every administrative action is written to the audit log.
- **Nothing else changes.** No existing message is deleted, and replies, assignment, statuses, notes, attachments and the Resend integration work as before.

## 2. Ingestion changes (`lib/communication/inbox.js`)

Before an email is stored, `storeInbound()` now:

1. Looks up an active **sender rule** for the From address, then its domain.
2. Counts this sender's inbound emails in the **last hour** (flood check: 10 or more already).
3. Checks whether the same sender sent the **same normalised text** in the **last 24 hours**.
4. Classifies the email with `lib/communication/inbox-classify.js`.
5. Stores, with the message, an **origin** record and the classification:

| Field | Meaning |
|---|---|
| `origin.channel` | `email` (the only channel that exists) |
| `origin.via` | `resend_inbox` (Resend Inboxes) or `resend_receiving` (domain receiving) |
| `origin.inbox`, `origin.address` | which inbox and which ForexOrbit address it was delivered to |
| `origin.providerEmailId` | Resend's email id |
| `origin.resendThreadId`, `origin.resendInboxId` | Resend Inboxes thread and inbox (when present) |
| `origin.webhookEventId` | the Svix event id of the webhook that delivered it |
| `origin.messageId` | the email's own Message-ID |
| `origin.receivedAt` | when Resend received it |
| `textHash` | SHA-256 of the normalised text (for repeat detection) |
| `classification` | `{ category, spam, welfare, reasons[], score }` |

The **conversation** gets:

- `category`
- `reasons`
- `spam: { state: 'spam' | 'none', by: 'auto' | <userId>, reason, at }`
- `welfare: { state: 'needs_review' | 'reviewed' | 'none', at }`
- `origin`
- `reported` (when reported)

**Rules for later emails in a thread:**

- A later email from a **blocked or flooding** sender moves the thread to Spam.
- A later email that matches **welfare** always brings the thread back out of Spam and flags it for review.

**Notifications:**

- **Spam:** none.
- **Welfare:** the notification says plainly *"… email needs a person to read it"*.

## 3. Classification rules (`lib/communication/inbox-classify.js`)

The function is pure (no I/O) and conservative.

| Signal group | Examples |
|---|---|
| Marketing (each group counts once) | SEO / backlinks; "first page of Google"; search or domain "registration"; web design or marketing services; leads, traffic or guest posts; cold-pitch wording; unsubscribe / opt-out wording; 6 or more distinct link hosts; `Auto-Submitted`; `List-Unsubscribe`; the same text sent again |
| Suspicious (each group counts once) | asks about passwords or account access; money, crypto or inheritance wording; payment pressure or fake invoices; link shorteners; links to bare IP addresses; DMARC fail; SPF **and** DKIM fail; a display name claiming "ForexOrbit" from another domain |
| Welfare | self-harm or suicide wording, farewell wording ("by the time you read this", "goodbye forever"), "my will" / "last will", "can't go on" |

**How a category is chosen:**

| Category | Rule |
|---|---|
| `suspicious` | 2 or more suspicious signals, or 1 suspicious plus 1 marketing signal |
| `marketing` | 2 or more marketing signals |
| `uncertain` | exactly 1 signal of either kind |
| `support` / `feedback` | otherwise, from the inbox it arrived in |

**When an email is spam:** a blocked sender, a flood, or marketing with 3 or more signals (or 2 plus bulk evidence: automated, list-unsubscribe or 3 or more links). Suspicious mail is **never** auto-filed as spam; it stays in the inbox and appears under **Needs review**.

**Welfare overrides spam, always.** A welfare match is never spam, even from a blocked or flooding sender. If it would otherwise be marketing, it goes back to the inbox's own category. If it is uncertain or suspicious (for example an inheritance-scam letter titled "My will"), it keeps that category **and** the welfare flag, so a person reads it either way.

## 4. Admin controls

**API** (all Admin and Super Admin only; live session, Origin and CSRF checks on writes, per-account rate limit, audited):

| Action | Endpoint and body | Audit action |
|---|---|---|
| Mark as spam | `PATCH /api/admin/inbox/conversations/:id` `{ action: 'spam', version }` | `inbox_marked_spam` |
| Restore from spam | `… { action: 'not_spam', version }` | `inbox_restored_from_spam` |
| Change category | `… { action: 'category', category, version }` | `inbox_category_changed` |
| Mark welfare reviewed | `… { action: 'welfare_reviewed', version }` | `inbox_welfare_reviewed` |
| Report suspicious | `… { action: 'report', note?, version }`. Sets the category to Suspicious and notifies Super Admins in the app; nothing is sent to the sender. | `inbox_reported_suspicious` |
| List blocked senders | `GET /api/admin/inbox/senders` | (none) |
| Block | `POST /api/admin/inbox/senders` `{ action: 'block', scope: 'email' \| 'domain', value, reason?, conversationId?, version? }`. When a conversation is given, it also moves that conversation to Spam. | `inbox_sender_blocked` |
| Unblock | `… { action: 'unblock', scope, value }` | `inbox_sender_unblocked` |
| Filter | `GET /api/admin/inbox?view=inbox\|review\|spam\|all&category=&source=resend_inbox\|resend_receiving` (plus the existing filters) | (none) |

**What blocking refuses, to protect real students:**

- Whole public mail domains (gmail.com, outlook.com, yahoo.com, icloud.com and 18 others). Block the single address instead.
- ForexOrbit's own addresses and domain.
- Malformed values.

All state changes keep optimistic versioning: a stale version gets 409, as before.

**Interface** (`/admin/inbox`):

- **Views:** Inbox, **Needs review** (red count when a welfare concern is waiting), **Spam**, All. Needs review lists welfare concerns first.
- **Filters:** category and source, next to search, assignment, sort and unread.
- **Row badges:** *Needs a person*, *Spam*, the category (when it isn't the default) and *Reported*.
- **Conversation review panel:**
  - the **welfare notice**, with *Mark as reviewed by a person*
  - the category picker
  - *Mark as spam* / *Not spam*, *Report suspicious* and *Block sender* (address, or domain unless it is a public provider), each with a confirmation
  - "Why it was filed this way" in plain words
- **Where it came from**, on every received email: channel, receiving address, time, From as written ("names and addresses can be forged"), SPF/DKIM/DMARC, Resend email id, thread, webhook event, Message-ID and how it was filed.
- **Blocked senders** panel, with Unblock.

**Welfare wording** (shown to administrators only; nothing is sent automatically):

> This email may describe someone at risk of harm. Please read it yourself rather than relying on the filters. ForexOrbit is not a crisis service: if you reply, be kind and brief, and suggest the person contacts local emergency services or a crisis line where they live. Mark it as reviewed once a person has read it.

## 5. Database changes and migration

- **No new collection.** The app's database role lists collections one by one, so a new collection would need an Atlas change before deploying. Sender rules are stored in the existing `inboxMessages` collection as `kind: "sender_rule"`, `_id: "rule_<scope>_<sha256(value)>"`. Every other `inboxMessages` query filters on `kind`, `conversationId` or `providerId`, so rules never appear in a conversation. A dedicated `inboxSenderRules` collection would be cleaner later (recommendation R5).
- **New fields only**, as listed in section 2. Older conversations without them read as "not spam, no welfare flag, no category". Nothing breaks and nothing disappears from the inbox.
- **Backfill (optional, one-off):** `scripts/inbox-classify.js`.
  - Dry run by default.
  - `--apply` writes only on conversations that have no category yet.
  - It never moves a conversation an administrator has replied to into Spam, and never moves a welfare concern into Spam.
  - It never deletes, prints the ids it wrote, and `--rollback <ids>` removes the fields again.
- **Indexes (optional, approval needed):** two added to `lib/inbox-indexes.js`. They are built only by `scripts/inbox-indexes.js --apply`. Everything works without them at current volume.
  - **I5** `inboxMessages { kind, from.email, receivedAt }`: the flood and repeat checks on arrival.
  - **I6** `inboxConversations { inbox, spam.state, lastMessageAt }`: the Spam view and counts.
- **Stats:** inbox counts (total, open, pending, resolved, unread) now leave out spam, and three counts were added: `spam`, `review` and `welfare`.

## 6. Files

| File | Change |
|---|---|
| `lib/communication/inbox-classify.js` | **new**: pure classification |
| `lib/communication/inbox.js` | classification, origin, sender rules, spam and welfare state, views, actions, notifications |
| `lib/communication/inbox.d.ts` | types |
| `pages/api/webhooks/resend.ts` | passes the webhook event id; logs category, spam and welfare (no addresses or content) |
| `pages/api/admin/inbox/index.ts` | `view`, `category` and `source` filters |
| `pages/api/admin/inbox/senders.ts` | **new**: block, unblock and list |
| `pages/admin/inbox.tsx` | views, filters, badges, Blocked senders panel |
| `components/admin/inbox/ConversationPane.tsx` | review panel, welfare notice, Where it came from |
| `components/admin/inbox/classification.ts` | **new**: labels and the welfare wording |
| `lib/inbox-indexes.js` | I5, I6 |
| `scripts/inbox-classify.js` | **new**: backfill (dry run / apply / rollback) |
| `tests/communication-centre.test.js` | 15 new tests (49 in total) |
| `tests/communication-centre-ui.test.js` | 2 new tests (8 in total) |
| `tests/helpers/payment-memory-db.js` | the in-memory test database now sorts on dotted paths, as MongoDB does |
| `tests/landing-redesign.test.js` | monospace allowed for ingestion ids (Resend and webhook ids, Message-IDs) |

## 7. Tests

All tests use synthetic data, a fake Resend and an in-memory database. **No real email was sent and no real database was touched.**

| Requirement in the brief | Covered by |
|---|---|
| Genuine feedback / support | `classify: genuine support and feedback…`; existing inbound tests |
| Marketing spam | `classify: SEO and search-registration…`; `spam: marketing is stored, filed in Spam…` |
| Repeated submissions | `spam: repeated text and a flood…` |
| Invalid email addresses | existing `inbound: … loops are handled safely`; `block: … bad values are refused` |
| Malformed payloads | existing malformed-event tests; `webhook: a signed body that is not JSON…` |
| HTML and script injection | `injection: script and HTML…`; existing header-injection and sandbox tests |
| Suspicious links | `classify: phishing signs…` (shortener, IP link, DMARC fail, impersonation) |
| Rate-limit enforcement | flood control (`spam: repeated text and a flood…`); `webhook: … an unsigned flood, store nothing`; the existing per-account route limiter |
| Webhook signature verification | existing `inbound: invalid, unsigned, stale and tampered…`; the Svix SDK cross-check |
| Duplicate webhook delivery | existing duplicate and concurrent tests (classification computed once) |
| Sender blocking / unblocking | `block: blocked senders are kept in Spam…`; `block: public mail domains…` |
| Spam restoration | `spam: restore with Not spam…` (with a 409 on a stale version) |
| Unauthorised admin access | `block: … staff only`; `report and category: … students and instructors get 403`; existing authorisation tests |
| Classification | the four `classify:` tests; `filters: view, category and source…` |
| Urgent welfare handling | `classify: a possible welfare concern is never spam…`; `welfare: a possible risk is kept in the inbox…` (no auto-send, no promise wording, first in Needs review, brought back out of Spam) |
| Backfill safety | `backfill: existing conversations are classified once, never deleted…` |
| UI | `review: welfare notice, spam state…`; `page: Inbox, Needs review, Spam and All…` |

**Results:**

- `tests/communication-centre.test.js`: 49 of 49 pass.
- `tests/communication-centre-ui.test.js`: 8 of 8 pass.
- **Full suite: 1,602 of 1,603 pass.** The one failure, `phase-11 routes: a request cannot name another student`, is date-dependent and was already failing on `origin/master` before this work.
- `tsc --noEmit` is clean. ESLint shows 0 errors; the warnings are the existing `require()` style of the CommonJS server modules.

## 8. Remaining risks

1. **Heuristics are not perfect.** A cleverly worded pitch can pass as support, and an unusual real message can be marked "Needs a look". Nothing is ever deleted or hidden without a way back, and the Spam view is one click away. Check it occasionally.
2. **Welfare detection is keyword-based.** It can miss a message written in other words, and it will also flag non-urgent uses ("my will" in a legal question). It only routes mail to a person; it does not judge.
3. **Sender identity remains unproven.** A blocked address can be changed by a determined sender, and From can be forged. DMARC results help but do not prove identity.
4. **The public webhook URL has no IP throttle.** Unsigned requests are cheap to refuse, but a large flood still reaches the app.
5. **Retention.** Spam is kept indefinitely (by design, per the brief).
6. **The existing four messages are unclassified until the backfill runs** (or until an administrator files them by hand).

## 9. Production deployment (owner actions, none performed)

1. **Review and deploy** this branch (commit and push on your instruction; the brief forbade it here).
2. **Optional backfill** of existing conversations. Dry run first, then `--apply`, and keep the printed rollback ids:
   ```
   INBOX_CLASSIFY_MONGO_URI=<production URI> INBOX_CLASSIFY_DB=Forex_elearning node scripts/inbox-classify.js
   ```
3. **Optional indexes** I5 and I6, after approval:
   ```
   MONGO_URI=<production URI> node scripts/inbox-indexes.js --database Forex_elearning
   ```
   Run it without `--apply` first to see the report, then add `--apply`.
4. **No environment-variable changes are needed.** `RESEND_WEBHOOK_SECRET` and `RESEND_API_KEY` stay as they are.
5. **Resend (optional):** make sure only the needed events are subscribed (`inbox.email.received` *or* `email.received`, not both, plus the delivery events). Both work, and duplicates are absorbed.

## 10. Recommendations

- **R1. Edge throttle** for `POST /api/webhooks/resend` (Render or Cloudflare), for example 60 requests per minute per IP. Resend's own retries stay well below that.
- **R2. Retention policy** for Spam, for example a reviewed purge after 180 days, run as a separate, approved script that writes an audit entry.
- **R3. A web contact form** (optional). If one is ever added, it needs a server-side rate limit per IP (with trusted proxy configuration), a honeypot field, length limits, the same classifier and an origin of `web_form`. Today there is no form, so none of that was needed.
- **R4. Address exposure.** Keep the addresses public (people need them), but you could remove `email` from the homepage JSON-LD and keep it on the support page only. That reduces harvesting by structured-data crawlers.
- **R5. A dedicated `inboxSenderRules` collection** when the Atlas role is next updated, instead of `kind: "sender_rule"` in `inboxMessages`.
