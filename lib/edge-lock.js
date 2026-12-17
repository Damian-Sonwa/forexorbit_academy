'use strict';

/**
 * Optional origin lock for when Cloudflare proxies the site (docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md).
 *
 * Cloudflare only protects traffic that goes through it. The onrender.com subdomain is already
 * blocked on Render (x-render-routing: blocked-render-subdomain, checked 17 December 2026), but
 * Render's edge still serves the custom domain to anyone who connects to Render's IP with
 * Host: forexorbit-academy.top, so an attacker who does that skips every Cloudflare rule. With EDGE_PROXY_REQUIRED=1 (and EDGE_PROXY_SECRET set), requests
 * that do not carry our zone's edge secret (lib/client-ip.js isEdgeRequest) are refused with 403
 * before Next.js or Socket.IO do any work, except:
 *   /api/health            Render's health check, which Render makes to the service directly,
 *                          not through Cloudflare
 * The Paystack and Resend webhooks are NOT exempt: both providers call
 * https://forexorbit-academy.top/..., so their requests pass through the zone, where the Transform
 * Rule adds the edge headers like any other request (the rule matches on host, not path). They
 * keep their own signature checks and the app's per-webhook rate limits.
 * Off by default: nothing changes until the owner enables it, after Cloudflare is proxying and the
 * Transform Rule is verified (/api/edge-check shows via: "edge").
 */

const { edgeSecret, isEdgeRequest } = require('./client-ip');

const EXEMPT_PATHS = Object.freeze(['/api/health']);

function lockEnabled(env = process.env) {
  return String(env.EDGE_PROXY_REQUIRED || '').trim() === '1' && edgeSecret(env) !== null;
}

/** The path of a request URL without query string or trailing slash (no decoding tricks). */
function pathOf(url) {
  const raw = typeof url === 'string' ? url : '';
  const path = raw.split('?')[0].split('#')[0] || '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** { ok: true } or { ok: false, status: 403 } for one incoming HTTP request. */
function decideEdgeLock(req, env = process.env) {
  if (!lockEnabled(env)) return { ok: true, reason: 'disabled' };
  if (isEdgeRequest(req && req.headers, env)) return { ok: true, reason: 'edge' };
  if (EXEMPT_PATHS.includes(pathOf(req && req.url))) return { ok: true, reason: 'exempt' };
  return { ok: false, status: 403, reason: 'direct_origin' };
}

const FORBIDDEN_UPGRADE = 'HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: 9\r\n\r\nForbidden';

/**
 * Applies the lock to EVERY request the HTTP server receives, including the ones Socket.IO handles.
 *
 * Socket.IO (Engine.IO) takes over the server when it attaches: it removes the existing `request`
 * listeners and calls them itself only for paths that are not its own, and it answers WebSocket
 * upgrades on the separate `upgrade` event. A check inside the createServer handler therefore never
 * sees /api/socket long-polling or WebSocket traffic. Call this once, after Socket.IO is attached
 * and before listen(): it wraps whatever `request` and `upgrade` listeners exist at that moment so
 * the lock runs first for pages, API routes, polling and upgrades alike. Refused upgrades get a 403
 * on the raw socket and are closed before Engine.IO sees them. `onRefuse(kind, req)` is optional.
 */
function enforceEdgeLockOnServer(server, { env = process.env, onRefuse = null } = {}) {
  const requestListeners = server.listeners('request');
  const upgradeListeners = server.listeners('upgrade');
  server.removeAllListeners('request');
  server.removeAllListeners('upgrade');

  server.on('request', (req, res) => {
    const decision = decideEdgeLock(req, env);
    if (!decision.ok) {
      if (onRefuse) onRefuse('http', req);
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Forbidden');
      return;
    }
    for (const listener of requestListeners) listener.call(server, req, res);
  });

  server.on('upgrade', (req, socket, head) => {
    const decision = decideEdgeLock(req, env);
    if (!decision.ok) {
      if (onRefuse) onRefuse('upgrade', req);
      try { socket.end(FORBIDDEN_UPGRADE); } catch { socket.destroy(); }
      return;
    }
    if (upgradeListeners.length === 0) { socket.destroy(); return; }
    for (const listener of upgradeListeners) listener.call(server, req, socket, head);
  });
}

module.exports = { EXEMPT_PATHS, decideEdgeLock, enforceEdgeLockOnServer, lockEnabled, pathOf };
