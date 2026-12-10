/** Types for lib/communication/inbox-config.js. */
export type InboxName = 'support' | 'feedback';
export type InboxIdentity = { inbox: InboxName; address: string; name: string; label: string };
export type InboxConfig = Record<InboxName, InboxIdentity>;
export const INBOXES: readonly InboxName[];
export function inboxConfig(env?: Record<string, string | undefined>): InboxConfig;
export function isInbox(value: unknown): value is InboxName;
export function routeInbox(addresses: string[], config?: InboxConfig): InboxName | null;
export function senderOf(inbox: InboxName, config?: InboxConfig): string;
export function parseAddress(value: unknown): { email: string | null; name: string | null };
export function replySubject(subject: unknown): string;
export function cleanSubject(value: unknown): string;
export function messageIds(value: unknown): string[];
export function isMessageId(value: unknown): boolean;
