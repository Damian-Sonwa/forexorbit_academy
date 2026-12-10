/** Types for lib/communication/inbox-attachments.js. */
export const MAX_ATTACHMENT_BYTES: number;
export const ALLOWED: Record<string, { ext: string[]; magic: (b: Buffer) => boolean }>;
export function safeFilename(value: unknown): string;
export function typeForFilename(name: unknown): string;
export function attachmentPolicy(input: { filename: string; contentType: string; size?: number }): { allowed: boolean; reason: string | null };
export function checkDownloaded(buffer: Buffer, input: { contentType: string; filename: string }): { ok: boolean; reason?: string };
export function dispositionHeader(filename: string): string;
export function safeDownloadUrl(value: unknown): string | null;
export function normaliseAttachment(raw: unknown): StoredAttachment | null;
export type StoredAttachment = { id: string; filename: string; contentType: string; size: number | null; inline: boolean; allowed: boolean; refusedReason: string | null };
