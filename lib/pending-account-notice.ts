/**
 * Tells the Super Admin (and only the Super Admin: approval is theirs alone) that an account is
 * waiting for approval. Once per account (dedupe key), and a failure never fails the caller.
 * Used when a pending account becomes reviewable: after email verification of an email/password
 * instructor (pages/api/auth/verify-email), or at Google sign-up (Google verified the address).
 */
import type { Db } from 'mongodb';
import { createNotificationsForUsers } from '@/lib/notifications';

export async function notifySuperAdminOfPendingAccount(db: Db, user: { _id: unknown; role?: string; name?: string }) {
  try {
    const admins = await db.collection('users').find({ role: 'superadmin' }, { projection: { _id: 1 } }).limit(20).toArray();
    if (!admins.length) return;
    await createNotificationsForUsers(admins.map((u) => String(u._id)), {
      type: 'system_alert',
      title: 'Account waiting for approval',
      message: `A new ${user.role || 'instructor'} account (${user.name || 'unnamed'}) is waiting for your approval.`,
      roleTarget: 'superadmin',
      relatedId: String(user._id),
      dedupeKey: `pending-account:${String(user._id)}`,
    });
  } catch {
    console.error(JSON.stringify({ event: 'pendingAccountNotify', result: 'failed' }));
  }
}
