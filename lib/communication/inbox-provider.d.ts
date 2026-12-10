/** Types for lib/communication/inbox-provider.js. */
export type ProviderResult<T = Record<string, unknown>> = { ok: true; data: T } | { ok: false; error: { name: string; status?: number } };
export type InboxProvider = {
  configured(): boolean;
  getReceived(emailId: string): Promise<ProviderResult>;
  getInboxEmail(inbox: string, threadId: string, emailId: string): Promise<ProviderResult>;
  getAttachment(emailId: string, id: string): Promise<ProviderResult<{ download_url?: string; size?: number; [k: string]: unknown }>>;
  send(payload: Record<string, unknown>, idempotencyKey: string): Promise<ProviderResult>;
  download(url: string, maxBytes: number): Promise<ProviderResult<Buffer>>;
};
export function createInboxProvider(options?: { env?: Record<string, string | undefined>; client?: unknown; fetchImpl?: typeof fetch; timeoutMs?: number }): InboxProvider;
