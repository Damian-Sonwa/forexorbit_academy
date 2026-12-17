/**
 * GET  /api/admin/inbox/senders   blocked senders (addresses and domains) of the Communication Centre
 * POST /api/admin/inbox/senders   { action: 'block' | 'unblock', scope: 'email' | 'domain', value,
 *                                   reason?, conversationId?, version? }
 * Admin and Super Admin only (session, live account, role, Origin and CSRF on writes, per-account
 * limit). A blocked sender's new mail is still stored, straight in Spam, with no notification;
 * nothing is deleted. Whole public mail domains (gmail.com and the like) cannot be blocked, so real
 * students are never cut off by one bad address. Every change is in the audit log.
 */
import { communicationRoute, bodyOf } from '@/lib/communication-route';
import { adminReadLimiter } from '@/lib/content-rate-limit';
import { listSenderRules, setSenderRule } from '@/lib/communication/inbox';
import { INBOX_ROLES, actorFor } from '@/lib/inbox-route';

export default communicationRoute('adminInboxSenders', {
  GET: { limiter: adminReadLimiter, handler: async (_req, db) => listSenderRules(db) },
  POST: { handler: async (req, db, member) => setSenderRule(db, await actorFor(db, member), bodyOf(req)) },
}, INBOX_ROLES);
