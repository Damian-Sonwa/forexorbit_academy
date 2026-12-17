/**
 * GET /api/admin/inbox?inbox=support|feedback&view=inbox|review|spam|all&category=&source=&status=&assigned=&unread=1&q=&sort=&page=
 * One page of a Communication Centre inbox and its counts (Admin and Super Admin). Counts are
 * computed from stored conversations; nothing is estimated.
 */
import { communicationRoute, queryText } from '@/lib/communication-route';
import { adminReadLimiter } from '@/lib/content-rate-limit';
import { listConversations } from '@/lib/communication/inbox';
import { INBOX_ROLES } from '@/lib/inbox-route';

export default communicationRoute('adminInboxList', {
  GET: {
    limiter: adminReadLimiter,
    handler: async (req, db, member) => listConversations(db, {
      inbox: queryText(req.query.inbox),
      status: queryText(req.query.status),
      assigned: queryText(req.query.assigned),
      unread: queryText(req.query.unread),
      q: queryText(req.query.q),
      sort: queryText(req.query.sort),
      page: queryText(req.query.page),
      view: queryText(req.query.view),
      category: queryText(req.query.category),
      source: queryText(req.query.source),
    }, member),
  },
}, INBOX_ROLES);
