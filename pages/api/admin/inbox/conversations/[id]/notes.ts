/**
 * POST /api/admin/inbox/conversations/:id/notes { text }
 * An internal note: stored with the conversation for staff only, never emailed and never part of
 * a reply payload. Admin and Super Admin only.
 */
import { communicationRoute, queryText, bodyOf } from '@/lib/communication-route';
import { addNote } from '@/lib/communication/inbox';
import { INBOX_ROLES, actorFor } from '@/lib/inbox-route';

export default communicationRoute('adminInboxNote', {
  POST: { handler: async (req, db, member) => addNote(db, queryText(req.query.id), await actorFor(db, member), bodyOf(req)) },
}, INBOX_ROLES);
