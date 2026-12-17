import type { IncomingMessage, ServerResponse } from 'http';
import type { Db } from 'mongodb';

type Limit = { windowMs: number; max: number };
export type WebhookName = 'paystack' | 'resend';
export type WebhookDecision = { allowed: true } | { allowed: false; retryAfterSec: number; reason: 'failures' | 'perIp' | 'global' };

export const WEBHOOK_LIMITS: Readonly<Record<WebhookName, Readonly<{ perIp: Limit; global: Limit; failures: Limit }>>>;
export function webhookGate(name: WebhookName, req: Pick<IncomingMessage, 'headers' | 'socket'>, options?: { env?: Record<string, string | undefined>; getDb?: (() => Promise<Db>) | null; now?: number }): Promise<WebhookDecision>;
export function recordWebhookFailure(name: WebhookName, req: Pick<IncomingMessage, 'headers' | 'socket'>, options?: { env?: Record<string, string | undefined>; now?: number }): void;
export function sendWebhookLimited(res: ServerResponse & { status: (code: number) => { json: (body: unknown) => unknown } }, decision: { retryAfterSec?: number }): unknown;
export function resetWebhookLimits(): void;
