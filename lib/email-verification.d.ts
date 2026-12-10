/** Types for lib/email-verification.js. */
import type { Db } from 'mongodb';
export const RESEND_COOLDOWN_MS: number;
export const TOKEN_TTL_MS: number;
export type VerificationFields = { tokenHash: string; issuedAt: Date; sentAt: Date; expiresAt: Date };
export function newVerification(userId: unknown, now?: Date): { token: string; fields: VerificationFields };
export function parseToken(token: unknown): { userId: string; secret: string } | null;
export type VerifiedUser = { _id: unknown; email?: string; name?: string; role?: string; status?: string };
export function verifyEmailToken(db: Db, token: unknown, options?: { now?: Date }): Promise<{ outcome: 'verified'; user: VerifiedUser } | { outcome: 'already_verified' | 'expired' | 'invalid'; user?: undefined }>;
export function reissueVerification(db: Db, email: string, options?: { now?: Date }): Promise<{ sent: true; token: string; tokenHash: string; user: { _id: unknown; email: string; name?: string } } | { sent: false }>;
