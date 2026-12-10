/**
 * Shared pieces for the Communication Centre API (pages/api/admin/inbox/*). Every route goes
 * through communicationRoute with the Admin and Super Admin roles only: session cookie, live
 * account status and role on every request, Origin and CSRF checks on writes, private no-store
 * responses and a per-account rate limit. Account approval stays a Super Admin-only action
 * elsewhere (lib/account-approval.js); nothing here touches it.
 */

import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import type { Member } from '@/lib/communication-route';

export const INBOX_ROLES: Array<'admin' | 'superadmin'> = ['admin', 'superadmin'];

/** The acting administrator with a display name read from the account record (not the client). */
export async function actorFor(db: Db, member: Member) {
  let name: string | null = null;
  if (/^[a-f0-9]{24}$/i.test(member.userId)) {
    const user = await db.collection('users').findOne({ _id: new ObjectId(member.userId) }, { projection: { name: 1 } });
    name = user && typeof user.name === 'string' ? user.name.slice(0, 120) : null;
  }
  return { userId: member.userId, role: member.role, email: member.email, name };
}
