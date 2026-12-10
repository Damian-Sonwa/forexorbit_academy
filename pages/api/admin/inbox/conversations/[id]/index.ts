/**
 * GET   /api/admin/inbox/conversations/:id  the conversation, its full history (customer emails,
 *       replies and internal notes) and the administrators it can be assigned to.
 * PATCH /api/admin/inbox/conversations/:id  { action: 'status', status, version }
 *                                           { action: 'assign', userId | null, version }
 *                                           { action: 'read' }
 * Admin and Super Admin only. Ids are validated and looked up server-side; status and assignment
 * changes carry the version the administrator saw (409 when someone else changed it first).
 */
import { communicationRoute, queryText, bodyOf } from '@/lib/communication-route';
import { adminReadLimiter } from '@/lib/content-rate-limit';
import { conversationDetail, markRead, updateConversation } from '@/lib/communication/inbox';
import { createInboxProvider } from '@/lib/communication/inbox-provider';
import { INBOX_ROLES, actorFor } from '@/lib/inbox-route';

export default communicationRoute('adminInboxConversation', {
  GET: {
    limiter: adminReadLimiter,
    handler: async (req, db) => conversationDetail(db, queryText(req.query.id), { provider: createInboxProvider() }),
  },
  PATCH: {
    handler: async (req, db, member) => {
      const id = queryText(req.query.id);
      const body = bodyOf(req);
      if (body.action === 'read') return markRead(db, id);
      return updateConversation(db, id, await actorFor(db, member), body);
    },
  },
}, INBOX_ROLES);
