# Communication Centre: forensic audit

**Date:** 17 December 2026
**Code audited:** `origin/master` at `a975c77`, worktree `forexorbit_academy-comms-audit`, branch `fix/communication-centre-spam`
**Companion report:** [COMMUNICATION_CENTRE_SPAM_PROTECTION_REPORT.md](COMMUNICATION_CENTRE_SPAM_PROTECTION_REPORT.md) (the changes made)

## 1. Method and limits

Everything below was verified by reading the code in the repository and by running it in tests: synthetic emails, a fake Resend and real Svix signatures made with a test secret. Two live public checks were also made (read-only HTTP requests to the website).

**Not available to this audit, so not verified:**

- **The production database.** This machine's credentials only reach `Forex_elearning_dev`; a read of `Forex_elearning` was refused. The four example messages (Alexandra Morrison, Search Index Registration, Paul Sanders "My will", Mikedeeson Sonwa) were therefore **not inspected**. Section 4 explains how they must have arrived, from the code. It does not describe their actual headers.
- **The Resend dashboard** (inbox configuration, webhook subscriptions, MX records) and the **Render environment**. Statements about them come from the code and from earlier project notes, and are marked as such.

## 2. How an outside sender becomes a conversation

There is **one** way in: an **email** to one of the two published addresses. **No web form on the site creates a conversation.** The contact page, the footer, the header menu and the legal pages only offer `mailto:` links, which open the visitor's own mail program.

```
Sender's mail server
   │  SMTP to support@ or feedback@mail.forexorbit-academy.top   (MX → Resend)
   ▼
Resend (receiving / Inboxes)
   │  webhook POST, signed with Svix (RESEND_WEBHOOK_SECRET)
   ▼
POST /api/webhooks/resend                      pages/api/webhooks/resend.ts
   │  1. body ≤ 256 KB, read raw
   │  2. Svix HMAC-SHA256 over id.timestamp.body; timestamp within 5 minutes  (lib/communication/resend-webhook.js)
   │  3. type = inbox.email.received  → ingestInboxReceived()
   │     type = email.received        → ingestReceived()           (lib/communication/inbox.js)
   ▼
Re-fetch the email from Resend's API with the server key
   │  (the webhook carries metadata only; the API copy is trusted, the payload is not)
   │  routing: the envelope recipients must be one of the two configured inbox addresses
   ▼
storeInbound()  →  inboxMessages (in_<resend id>)  +  inboxConversations (cv_<resend id>)
   │  threading: Resend thread id, then In-Reply-To/References, then "Re:" + same sender within 30 days
   ▼
In-app notification to every active Admin and Super Admin  →  /admin/inbox
```

### Each entry route

| Question | `inbox.email.received` (Resend Inboxes) | `email.received` (domain receiving) |
|---|---|---|
| Entry point | `POST /api/webhooks/resend` | the same route |
| Authentication | Svix signature with `RESEND_WEBHOOK_SECRET`; refused (401/400) without it; 503 when the secret is not set | the same |
| Publicly reachable | yes (it is a webhook), but unsigned requests are refused before any database or Resend call | the same |
| Accepts any sender identity | **yes**: the From address and display name are written by the sender and can be forged | the same |
| Rate limiting (before this work) | **none per sender**; only the 256 KB body cap | the same |
| Sender identity checked | Resend reports SPF, DKIM and DMARC results. They were **stored and shown as a badge but not used** to decide anything | the same |
| HTML sanitised | stored raw (≤ 300 KB), never rendered in the dashboard DOM: plain text by default; HTML only in an `<iframe sandbox="">` with CSP `default-src 'none'` after DOMPurify | the same |
| External links | never turned into clickable links in plain text; blocked in the sandboxed HTML view | the same |
| Attachments | listed by metadata; downloaded only through `/api/admin/inbox/attachment` (staff only), with a type allowlist, magic-byte check, 10 MB cap, forced download and sandbox CSP | the same |
| Idempotency | deterministic ids (`in_<resend email id>`, `cv_<first id>`); the same Message-ID from the same sender in the same inbox is also absorbed | the same |

**Other channels checked:**

- `pages/api/messages` (lesson chat) is signed-in only and never writes to the inbox.
- Consultation requests and community posts are separate features with their own collections.
- The admin can add **internal notes** (`kind: "note"`). These are never emailed and never create a conversation.

## 3. Where the addresses are published

Both addresses are printed in plain text across the public site:

- The live **/support** page shows `support@` 17 times and `feedback@` 5 times (in visible text and `mailto:` links). The **homepage** shows them 6 times.
- **11 source files** use them: the footer, header menu, contact channels, support page, landing page, onboarding, and the privacy, terms, refunds and cookie pages.
- The homepage's **JSON-LD** structured data publishes `support@` as the organisation's `email` and `contactPoint`. That is machine-readable by design.
- `llms.txt` does not contain them (checked live).

Publishing a support address is necessary. The consequence is that address-harvesting bots and bulk senders will find it, so the inbox must filter rather than rely on the address staying private.

## 4. The four example messages

These conclusions come from the code, because the production records were not available (section 1).

| Example | How it must have arrived | What the new classification does with similar mail |
|---|---|---|
| **Alexandra Morrison**: SEO and digital-marketing promotion | An ordinary email from an outside mail server to `support@` or `feedback@`. The address was most likely harvested from the public pages or JSON-LD. | Matches several marketing signals (SEO, cold pitch, opt-out wording), so it goes to **Spam**: kept, no notification, restorable. |
| **Search Index Registration**: "search engine registration" offer | The same. These offers are sent in bulk to addresses found on websites. They usually come with a list-unsubscribe header and many links. | Search-registration wording plus bulk signals, so it goes to **Spam**. |
| **Paul Sanders**: "My will" | An email to `support@` or `feedback@`. The display name proves nothing about who sent it. | Matches the **welfare** pattern, so it is **never** spam. It is listed first under **Needs review**, staff are notified that it needs a person to read it, and it is never auto-answered. If the text also has inheritance-scam wording ("beneficiary", "million dollars", "wire transfer"), it is additionally marked **Needs a look** (uncertain), but it stays visible. |
| **Mikedeeson Sonwa**: product feedback | An email to `feedback@` (most likely, given its content). | Stays **Product feedback** in the inbox. A single word such as "ranking" is never enough to filter a real person. |

The stored record of each message (sender, envelope recipient, Resend email id, Message-ID, SPF/DKIM/DMARC) would confirm the details. From now on every new message also records its webhook event id and channel (spam protection report, section 2). To inspect the existing four, an administrator can open each conversation's **Where it came from** section once this change is deployed, or run `scripts/inbox-classify.js` (dry run) to see how each would be classified.

## 5. Why unsolicited mail reached the inbox

1. **The addresses are public**, including in machine-readable JSON-LD (section 3).
2. **Every routed email was stored as an open conversation.** No content classification, sender reputation, blocklist or volume control existed. Resend's SPF/DKIM/DMARC results were saved but never used.
3. **Every new conversation notified every administrator.** Unsolicited mail therefore cost attention as well as space.
4. **No tools existed** to mark spam, block a sender or filter by type, so nothing could be learned from earlier spam.

## 6. Security review

Severity is for this application and its admin users.

| # | Finding | Severity | Status |
|---|---|---|---|
| F1 | No spam, abuse or volume controls on inbound mail. Any sender could fill the inbox, the database (up to ~400 KB per email) and every administrator's notifications. | Medium | **Fixed**: classification, Spam view, sender blocklist, flood and repeat detection, no notifications for spam. |
| F2 | A sender's display name and From address could claim to be ForexOrbit or a known person, and the UI did not warn about it. | Low | **Fixed**: "claims ForexOrbit" signal, DMARC failure as a signal, a "names and addresses can be forged" note, and authentication results in the details. |
| F3 | No handling of distressing or welfare messages; they would have been treated like any other mail (or caught by a naive spam filter). | Medium (safety) | **Fixed**: a separate welfare flag that never becomes spam, the Needs review view, a plain staff notification, and no automatic reply. |
| F4 | XSS through email HTML, subject or names | None found | Verified: HTML only in a sandboxed iframe (no scripts, no same-origin, CSP `default-src 'none'`) after DOMPurify; text rendered as text; previews stripped. Tests cover script and event-handler payloads. |
| F5 | Forged or replayed webhooks | None found | Verified: Svix HMAC over the raw body, timing-safe compare, 5-minute window, refused before any I/O; duplicates absorbed by deterministic ids. |
| F6 | Reply abuse (choosing the recipient, header injection, double sends) | None found | Verified: the recipient comes from the stored conversation and the sender identity from server config; subjects and names are stripped of control characters; Message-IDs validated; per-reply idempotency key at Resend. |
| F7 | Access to conversations or replies by non-staff | None found | Verified: every `/api/admin/inbox/*` route requires a live Admin or Super Admin session, with Origin and CSRF on writes, a per-account rate limit and private no-store responses. Tests check students and instructors get 403. |
| F8 | Secret or metadata exposure | None found | `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` are only read on the server. Ingestion metadata is returned only by staff routes. Logs carry event type and outcome only, never addresses or bodies. |
| F9 | No IP-level throttle on the public webhook URL | Low | Not changed. Unsigned requests cost one HMAC and are refused before any I/O; a throttle belongs at the edge (Render or Cloudflare). See the recommendations. |
| F10 | Unbounded retention of inbound mail | Low | Not changed (no deletions without the owner's decision). See the recommendations. |

## 7. Status flow (unchanged)

Open, Pending and Resolved work as before:

- A customer email to a resolved conversation reopens it.
- Replies can set the next status.
- Changes use optimistic versioning (409 when another administrator changed it first).
- Every change is in the audit log.

Spam is a **separate** flag, so it does not overload these statuses: a conversation can be in Spam and still keep its status for when it is restored.
