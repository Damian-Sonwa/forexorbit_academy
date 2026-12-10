'use strict';

/**
 * Indexes for the Communication Centre queries (lib/communication/inbox.js). They follow the query
 * shapes exactly. They are not yet measured at volume: a new inbox starts empty, and every query
 * works without them on a small collection. Built only by
 * scripts/inbox-indexes.js --apply, which needs separate approval for production. None is
 * unique: duplicates are prevented by deterministic _ids (see lib/communication/inbox.js).
 *
 *   I1  inbox page by status, newest first; status counts
 *   I2  thread lookup for an incoming reply (same inbox, same customer, a known message id)
 *   I3  one conversation's history
 *   I4  delivery events for administrator replies (by Resend email id)
 */

const INBOX_INDEXES = Object.freeze([
  Object.freeze({ id: 'I1', collection: 'inboxConversations', key: { inbox: 1, status: 1, lastMessageAt: -1 }, options: { name: 'inbox_status_recent' }, serves: 'GET /api/admin/inbox: an inbox page filtered by status, newest first; status counts' }),
  Object.freeze({ id: 'I2', collection: 'inboxConversations', key: { inbox: 1, 'customer.email': 1, messageIds: 1 }, options: { name: 'inbox_thread_lookup' }, serves: 'POST /api/webhooks/resend email.received: find the thread a reply belongs to' }),
  Object.freeze({ id: 'I3', collection: 'inboxMessages', key: { conversationId: 1, createdAt: 1 }, options: { name: 'inbox_message_history' }, serves: 'GET /api/admin/inbox/conversations/:id: the conversation history' }),
  Object.freeze({ id: 'I4', collection: 'inboxMessages', key: { providerId: 1 }, options: { name: 'inbox_reply_provider_id', partialFilterExpression: { kind: 'outbound' } }, serves: 'POST /api/webhooks/resend: delivery events for administrator replies' }),
]);

module.exports = { INBOX_INDEXES };
