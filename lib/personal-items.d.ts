type Checked = { ok: true; value: Record<string, unknown> } | { ok: false; status: number; error: string; field?: string };
export const LIMITS: Readonly<{ title: number; description: number; relatedId: number; metadataBytes: number }>;
export function isObjectIdString(v: unknown): v is string;
export function plainMetadata(value: unknown): { ok: true; value: Record<string, unknown> } | { ok: false; status: number; error: string; field?: string };
export function checkTodo(body: unknown, options?: { partial?: boolean }): Checked;
export function checkReminder(body: unknown, options?: { partial?: boolean }): Checked;
