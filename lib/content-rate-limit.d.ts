import type { NextApiResponse } from 'next';
import type { Db } from 'mongodb';
import type { AuthRule, createAuthLimiter } from './auth-rate-limit';

type Limiter = ReturnType<typeof createAuthLimiter>;

export const WINDOW_MS: number;
export const AUTHORING_RULES: readonly AuthRule[];
export const UPLOAD_RULES: readonly AuthRule[];
export const authoringLimiter: Limiter;
export const uploadLimiter: Limiter;
export const ACTIVITY_RULES: readonly AuthRule[];
export const activityLimiter: Limiter;
export const inboxReplyLimiter: Limiter;
export const INBOX_REPLY_RULES: readonly AuthRule[];
export const CHAT_RULES: readonly AuthRule[];
export const chatLimiter: Limiter;
export const ASSESSMENT_RULES: readonly AuthRule[];
export const assessmentLimiter: Limiter;
export const tradingLimiter: Limiter;
export const tradingReadLimiter: Limiter;
export const dashboardLimiter: Limiter;
export const instructorReadLimiter: Limiter;
export const adminReadLimiter: Limiter;
export const adminExportLimiter: Limiter;
export const INSTRUCTOR_READ_RULES: ReadonlyArray<{ id: string; max: number; parts: string[] }>;
export const DASHBOARD_RULES: ReadonlyArray<{ id: string; max: number; parts: string[] }>;
export const TRADING_RULES: readonly unknown[];
export function allowRequest(
  limiter: Limiter,
  input: {
    userId: string;
    res: NextApiResponse;
    getDb: () => Promise<Db>;
    env?: Record<string, string | undefined>;
    now?: number;
  }
): Promise<boolean>;
export const AI_LESSON_RULES: readonly AuthRule[];
export const AI_LESSON_DAILY_RULES: readonly AuthRule[];
export const aiLessonLimiter: Limiter;
export const aiLessonDailyLimiter: Limiter;
