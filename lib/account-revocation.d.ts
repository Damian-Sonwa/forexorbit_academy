/** Types for lib/account-revocation.js. */
import type { Db } from 'mongodb';
export function revokeAllSessions(db: Db, userId: string, reason: string, options?: { now?: Date }): Promise<{ ok: boolean }>;
export function finishAccountDeletion(db: Db, userId: string, options?: { now?: Date; reason?: string }): Promise<{ identitiesRemoved: number }>;
export function revokeIdentitySessions(db: Db, userId: string, identityId: string, reason: string, options?: { now?: Date }): Promise<number>;
