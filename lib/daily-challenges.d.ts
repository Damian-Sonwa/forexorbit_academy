import type { Db } from 'mongodb';

export const SECRET_FIELDS: readonly string[];
export function publicChallenge<T>(doc: T): T;
export function decideAnswer(challenge: unknown, answer: unknown): { ok: true; isCorrect: boolean } | { ok: false; status: number; error: string };
export function todayWindow(now?: Date): { start: Date; end: Date };
export function pointsOf(challenge: unknown): number;
export function completionId(userId: string, challengeId: string): string;
export function completeChallenge(db: Db, input: { userId: string; challengeId: unknown; answer?: unknown; now?: Date }): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }>;
