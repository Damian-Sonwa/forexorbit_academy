/** Types for lib/communication/inbox.js (Communication Centre). */
import type { Db } from 'mongodb';
import type { InboxProvider } from './inbox-provider';
import type { InboxConfig, InboxName } from './inbox-config';

export type InboxStatus = 'open' | 'pending' | 'resolved';
export type InboxCategory = 'support' | 'feedback' | 'genuine' | 'marketing' | 'suspicious' | 'uncertain';
export type InboxView = 'inbox' | 'review' | 'spam' | 'all';
export type SpamState = { state: 'spam' | 'none'; by: 'auto' | 'staff' | null; reason: string | null; at: string | null };
export type WelfareState = { state: 'needs_review' | 'reviewed' | 'none'; at: string | null };
export type OriginSummary = { channel: string; via: 'resend_inbox' | 'resend_receiving' | null; address: string | null; receivedAt: string | null };
export type OriginDetail = OriginSummary & { inbox: InboxName | null; providerEmailId: string | null; resendThreadId: string | null; webhookEventId: string | null; messageId: string | null };
export type SenderRule = { id: string; scope: 'email' | 'domain'; value: string; reason: string | null; by: { name: string | null; email: string | null } | null; createdAt: string | null; updatedAt: string | null };
export type Person = { userId: string; name: string | null; email: string | null };
export type ConversationView = {
  id: string; inbox: InboxName; subject: string; customer: { email: string | null; name: string | null };
  status: InboxStatus; assignedTo: Person | null; unreadCount: number; messageCount: number; attachmentCount: number;
  lastMessageAt: string; lastPreview: string; lastDirection: 'inbound' | 'outbound'; createdAt: string; resolvedAt: string | null; version: number;
  category: InboxCategory | null; reasons: string[]; spam: SpamState; welfare: WelfareState; reported: { at: string | null } | null; origin: OriginSummary | null;
};
export type AttachmentView = { id: string; filename: string; contentType: string; size: number | null; inline: boolean; allowed: boolean; refusedReason: string | null };
export type InboundView = {
  id: string; kind: 'inbound'; createdAt: string; receivedAt: string; from: { email: string | null; name: string | null }; to: string[]; cc: string[]; replyTo: string[];
  subject: string; text: string; html: string | null; htmlOmitted: boolean; textTruncated: boolean; automated: boolean;
  authentication: { spf: string | null; dkim: string | null; dmarc: string | null } | null; contentState: 'ready' | 'pending' | 'unavailable'; attachments: AttachmentView[];
  classification: { category: InboxCategory | null; spam: boolean; welfare: boolean; reasons: string[] } | null; origin: OriginDetail | null;
};
export type OutboundView = {
  id: string; kind: 'outbound'; createdAt: string; author: Person | null; from: string; to: string; subject: string; text: string;
  state: 'sending' | 'sent' | 'failed'; error: string | null; attempts: number; sentAt: string | null; delivery: { state: string; updatedAt: string } | null;
};
export type NoteView = { id: string; kind: 'note'; createdAt: string; author: Person | null; text: string };
export type MessageView = InboundView | OutboundView | NoteView;
export type InboxStats = { total: number; open: number; pending: number; resolved: number; unreadMessages: number; unreadConversations: number; spam: number; review: number; welfare: number };
export type InboxPage = { inbox: InboxName; view: InboxView; stats: InboxStats; rows: ConversationView[]; pagination: { page: number; pages: number; total: number; pageSize: number } };
export type ConversationDetail = { conversation: ConversationView; messages: MessageView[]; assignees: Array<Person & { role: string }> };

type Result = { ok: boolean; status?: number; code?: string; error?: string } & Record<string, unknown>;
type Actor = { userId: string; role?: string; email?: string | null; name?: string | null };

export const CONVERSATIONS: string;
export const MESSAGES: string;
export const MAX_NOTE: number;
export const MAX_REPLY: number;
export const STATUSES: readonly InboxStatus[];
export function ingestReceived(db: Db, data: unknown, options?: { provider?: InboxProvider | null; config?: InboxConfig; now?: Date; notify?: ((info: Record<string, unknown>) => Promise<void>) | null; eventId?: string | null }): Promise<{ outcome: string; conversationId?: string; inbox?: InboxName; category?: InboxCategory; spam?: boolean; welfare?: boolean }>;
export function ingestInboxReceived(db: Db, data: unknown, options?: { provider?: InboxProvider | null; config?: InboxConfig; now?: Date; notify?: ((info: Record<string, unknown>) => Promise<void>) | null; eventId?: string | null }): Promise<{ outcome: string; conversationId?: string; inbox?: InboxName; category?: InboxCategory; spam?: boolean; welfare?: boolean }>;
export function staffNotifier(db: Db, deliver: (db: Db, params: Record<string, unknown>, ids: string[]) => Promise<unknown>): (info: Record<string, unknown>) => Promise<void>;
export function listConversations(db: Db, query: Record<string, string>, member: { userId: string }): Promise<Result>;
export function conversationDetail(db: Db, id: string, options?: { provider?: InboxProvider | null; now?: Date }): Promise<Result>;
export function markRead(db: Db, id: string, now?: Date): Promise<Result>;
export function updateConversation(db: Db, id: string, actor: Actor, body: unknown, options?: { now?: Date }): Promise<Result>;
export function addNote(db: Db, id: string, actor: Actor, body: unknown, options?: { now?: Date }): Promise<Result>;
export function sendReply(db: Db, id: string, actor: Actor, body: unknown, options?: { provider?: InboxProvider | null; config?: InboxConfig; now?: Date }): Promise<Result>;
export function applyOutboundEvent(db: Db, event: { eventId: string; type: string; providerId: string | null; at?: Date }): Promise<{ matched: boolean; duplicate?: boolean }>;
export function inboxStats(db: Db, inbox: InboxName): Promise<InboxStats>;
export const PUBLIC_MAIL_DOMAINS: readonly string[];
export function listSenderRules(db: Db): Promise<Result>;
export function senderRuleFor(db: Db, email: string | null): Promise<{ scope: 'email' | 'domain'; value: string } | null>;
export function setSenderRule(db: Db, actor: Actor, body: unknown, options?: { now?: Date }): Promise<Result>;
export function isConversationId(v: unknown): boolean;
export function isMessageDocId(v: unknown): boolean;
