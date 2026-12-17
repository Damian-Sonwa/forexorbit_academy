import type { Server as HttpServer, IncomingMessage } from 'http';

export const EXEMPT_PATHS: readonly string[];
export function lockEnabled(env?: Record<string, string | undefined>): boolean;
export function pathOf(url: unknown): string;
export function decideEdgeLock(req: { url?: string; headers?: Record<string, string | string[] | undefined> } | null | undefined, env?: Record<string, string | undefined>): { ok: boolean; status?: number; reason: string };
export function enforceEdgeLockOnServer(server: HttpServer, options?: { env?: Record<string, string | undefined>; onRefuse?: ((kind: 'http' | 'upgrade', req: IncomingMessage) => void) | null }): void;
