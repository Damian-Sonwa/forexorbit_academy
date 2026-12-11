/**
 * Keeps an active person's session open on pages that make no requests for a while (reading a
 * dashboard, a long form). The server's idle timeout is 30 minutes since the last request
 * (lib/session-core.js IDLE_TIMEOUT_MS); a person who is clicking, typing or scrolling is not idle.
 *
 * Rule: while the tab is visible, if the person interacted within the last 10 minutes and the tab
 * has not heard from the API for 10 minutes, send one light request (GET /api/auth/me). Someone who
 * stops interacting still reaches the 30-minute idle timeout as before; a hidden tab sends nothing.
 */
export const KEEPALIVE_CHECK_MS = 60_000;
export const KEEPALIVE_INTERACTION_MS = 10 * 60_000;
export const KEEPALIVE_QUIET_MS = 10 * 60_000;

export function shouldKeepAlive({ visible, lastInteractionAt, lastServerContactAt, now }: { visible: boolean; lastInteractionAt: number; lastServerContactAt: number; now: number }): boolean {
  if (!visible) return false;
  if (now - lastInteractionAt > KEEPALIVE_INTERACTION_MS) return false;
  return now - lastServerContactAt >= KEEPALIVE_QUIET_MS;
}
