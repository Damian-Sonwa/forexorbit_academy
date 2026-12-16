/** Types for lib/google-oauth.js. */
import type { Db } from 'mongodb';

export type GoogleMode = 'login' | 'signup' | 'link';
export type GoogleFlow = { mode: GoogleMode; role: string | null; next: string | null; userId: string | null; ref: string | null; nonce: string; verifier: string };
export type GoogleClaims = { sub: string; email: string; emailVerified: boolean; name: string | null; givenName: string | null };
export type GoogleUser = { _id: unknown; role: string; status?: string; onboardingRequired?: boolean; onboardingCompleted?: boolean; sessionGeneration?: unknown; name?: string; email?: string };
type Env = Record<string, string | undefined>;

export const CALLBACK_PATH: string;
export const STATE_COOKIE: string;
export const IDENTITIES: string;
export function googleConfig(env?: Env): { ok: true; clientId: string; clientSecret: string; redirectUri: string } | { ok: false; reason: string };
export function startFlow(input: { mode: unknown; role?: unknown; next: string | null; userId?: string | null; ref?: unknown }, options?: { env?: Env; now?: number }): { ok: true; url: string; cookie: string } | { ok: false; status: number; code: string; error: string };
export function readStateCookie(header: string | string[] | undefined): string | null;
export function clearedStateCookie(): string;
export function checkCallbackState(input: { cookieValue: string | null; state: unknown; iss?: unknown }, options?: { env?: Env; now?: number }): { ok: true; flow: GoogleFlow } | { ok: false; code: string; mode?: GoogleMode | null };
export function exchangeCode(input: { code: unknown; verifier: string }, options?: { env?: Env; fetchImpl?: typeof fetch }): Promise<{ ok: true; idToken: string } | { ok: false; code: string }>;
export function verifyIdToken(idToken: string, options: { nonce: string; env?: Env; keyStore?: unknown; now?: number }): Promise<{ ok: true; claims: GoogleClaims } | { ok: false; code: string }>;
export function resolveGoogleAccount(db: Db, input: { flow: GoogleFlow; claims: GoogleClaims; sessionUserId?: string | null; now?: Date; referrerId?: string | null }): Promise<
  | { action: 'signed_in'; user: GoogleUser }
  | { action: 'created'; user: GoogleUser; pending: boolean }
  | { action: 'linked'; user: GoogleUser; already?: boolean }
  | { action: 'refused'; code: string }
>;
export function unlinkGoogle(db: Db, userId: string, options?: { now?: Date }): Promise<{ ok: boolean; status?: number; code?: string; error?: string }>;
export function googleLinkStatus(db: Db, userId: string): Promise<{ linked: boolean; email: string | null; hasPassword: boolean }>;
export function identityId(sub: string): string;
export function createKeyStore(options?: { fetchImpl?: typeof fetch; now?: () => number }): { get(kid: string): Promise<unknown> };
