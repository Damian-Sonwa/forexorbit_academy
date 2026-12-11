/**
 * Start a GET early and let the component that needs it pick up the request already in flight.
 *
 * Dashboards render some widgets only after their main data arrives, so those widgets' requests
 * used to start one full round trip later. A page that knows it will show them calls
 * startEarly(url, userId) when it starts its own load; the widget calls takeEarly(url, userId) and
 * falls back to a normal request when nothing was started.
 *
 * Memory of this tab only (never storage). Each entry is keyed by the signed-in user's id, used
 * once, and dropped after EARLY_TTL_MS, so it can neither go stale nor reach another account.
 * Every request still goes through the API's own session and role checks.
 */
import { apiClient } from '@/lib/api-client';

export const EARLY_TTL_MS = 15_000;

type Entry = { promise: Promise<unknown>; at: number };
const pending = new Map<string, Entry>();
const keyOf = (url: string, userId: string) => `${userId}\u0000${url}`;

export function startEarly(url: string, userId: string | null | undefined): void {
  if (!userId || typeof window === 'undefined') return;
  const key = keyOf(url, userId);
  const existing = pending.get(key);
  if (existing && Date.now() - existing.at < EARLY_TTL_MS) return;
  const promise = apiClient.get<unknown>(url);
  promise.catch(() => undefined); // the taker sees the failure; an untaken one must not be unhandled
  pending.set(key, { promise, at: Date.now() });
}

export function takeEarly<T>(url: string, userId: string | null | undefined): Promise<T> | null {
  if (!userId) return null;
  const key = keyOf(url, userId);
  const entry = pending.get(key);
  if (!entry) return null;
  pending.delete(key);
  return Date.now() - entry.at < EARLY_TTL_MS ? (entry.promise as Promise<T>) : null;
}

/** Sign-out and account changes: forget everything started for anyone. */
export function clearEarly(): void {
  pending.clear();
}
