/**
 * POST /api/admin/inbox/conversations/:id/reply
 *   { text, clientKey, after?: 'open' | 'pending' | 'resolved' }  a new reply
 *   { retry: '<reply id>', after? }                               resend a failed reply
 * Sent from the conversation's own inbox identity (Support or Feedback, from server config) to
 * the customer's address stored with the conversation; nothing in the request chooses a sender,
 * recipient or header. A reply counts as sent only when Resend accepts it and returns an id.
 * Admin and Super Admin only; a dedicated per-account limit applies.
 */
import { communicationRoute, queryText, bodyOf } from '@/lib/communication-route';
import { inboxReplyLimiter } from '@/lib/content-rate-limit';
import { sendReply } from '@/lib/communication/inbox';
import { createInboxProvider } from '@/lib/communication/inbox-provider';
import { INBOX_ROLES, actorFor } from '@/lib/inbox-route';

export default communicationRoute('adminInboxReply', {
  POST: {
    limiter: inboxReplyLimiter,
    handler: async (req, db, member) => sendReply(db, queryText(req.query.id), await actorFor(db, member), bodyOf(req), { provider: createInboxProvider() }),
  },
}, INBOX_ROLES);
