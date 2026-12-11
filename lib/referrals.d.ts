import type { Db } from 'mongodb';

export const CODE_PATTERN: RegExp;
export const REFERRAL_COOKIE: string;
export const REFERRAL_COOKIE_DAYS: number;
export const REFERRAL_POINTS: number;
export type ReferralSummary = { code: string; credited: number; pending: number; pointsEarned: number; pointsPerFriend: number; ambassador: boolean };
export function clearedReferralCookie(): string;
export function creditReferral(db: Db, userId: string, now?: Date): Promise<boolean>;
export function ensureReferralCode(db: Db, userId: string): Promise<string | null>;
export function newReferralCode(): string;
export function normalizeReferralCode(value: unknown): string | null;
export function referralCodeFromCookie(cookieHeader: string | undefined): string | null;
export function referralFields(referrerId: string | null, now?: Date): { referredBy?: string; referral?: { status: 'pending'; at: Date } };
export function referralSummary(db: Db, userId: string): Promise<ReferralSummary | null>;
export function resolveReferrer(db: Db, code: unknown, options?: { newUserId?: string | null }): Promise<string | null>;
