/** Any ASCII control character: browsers drop tab/CR/LF from URLs ("/\t/x" -> "//x"). */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const PROBE_ORIGIN = 'https://next-path.invalid';

/**
 * Internal paths only. Rejects absolute URLs, protocol-relative URLs, backslashes, control
 * characters (which browsers strip, turning "/<TAB>/evil.example" into a protocol-relative URL),
 * anything that does not resolve on our own origin, and auth pages.
 */
export function safeNextPath(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const path = raw.trim();
  if (!path || path.length > 2048 || CONTROL_CHARS.test(path)) return null;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
  let resolved: URL;
  try {
    resolved = new URL(path, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (resolved.origin !== PROBE_ORIGIN) return null;
  if (/^\/(login|signup)(\/|\?|$)/.test(path)) return null;
  return path;
}

/**
 * Where a signed-in account lands when no `next` was asked for: its own dashboard, directly.
 * /dashboard still forwards instructors and admins (for bookmarks), but going there first cost a
 * page load and a role check before the right dashboard even started loading. Navigation only:
 * every page and API checks the role on the server.
 */
export function roleHome(role: unknown): string {
  if (role === 'instructor') return '/instructor/dashboard';
  if (role === 'admin' || role === 'superadmin') return '/admin';
  return '/dashboard';
}

export function loginHref(next?: string): string {
  const safe = safeNextPath(next);
  return safe ? `/login?next=${encodeURIComponent(safe)}` : '/login';
}

export function signupHref(next?: string): string {
  const safe = safeNextPath(next);
  return safe ? `/signup?next=${encodeURIComponent(safe)}` : '/signup';
}
