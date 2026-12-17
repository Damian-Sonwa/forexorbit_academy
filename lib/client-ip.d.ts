import type { IncomingMessage } from 'http';

type Env = Record<string, string | undefined>;
type Req = Pick<IncomingMessage, 'headers' | 'socket'> | null | undefined;

export const DEFAULT_TRUSTED_HOPS: number;
export const EDGE_AUTH_HEADER: string;
export const EDGE_CLIENT_IP_HEADER: string;
export const MIN_EDGE_SECRET: number;
export function trustedHops(env?: Env): number;
export function cleanAddress(value: unknown): string | null;
export function rateLimitAddress(ip: string): string | null;
export function edgeSecret(env?: Env): string | null;
export function previousEdgeSecret(env?: Env): string | null;
export function edgeSecretMatch(headers: IncomingMessage['headers'] | undefined, env?: Env): 'current' | 'previous' | null;
export function isEdgeRequest(headers: IncomingMessage['headers'] | undefined, env?: Env): boolean;
export function clientAddressInfo(req: Req, env?: Env): { address: string | null; source: 'edge' | 'forwarded' | 'socket' | null };
export function clientAddress(req: Req, env?: Env): string | null;
