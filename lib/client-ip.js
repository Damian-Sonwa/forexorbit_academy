'use strict';

/**
 * Client address for rate limiting.
 *
 * A client can put anything in X-Forwarded-For; only the entries appended by proxies we run
 * behind can be trusted. Each trusted proxy appends the address it received the request from,
 * so the client address is the entry `trustedHops` places from the right. The left-hand entries
 * (written by the client) are never used.
 *
 * TRUSTED_PROXY_HOPS sets how many proxies append to the header in front of this server
 * (default 1, a single platform proxy such as Render's). 0 ignores the header and uses the socket
 * address, for a server reached directly. The deployment's real hop count has not been verified
 * from this repository; see docs/audits/auth-rate-limiting-h1.md.
 *
 * IPv6 addresses are reduced to their /64 network, since one subscriber usually holds a whole
 * /64. Returns null when no valid address is available; callers must then skip IP-based limits
 * rather than group every such request under one shared key.
 *
 * Cloudflare in front of Render (docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md). With our own
 * proxied Cloudflare zone, Render's proxy sees Cloudflare's edge as the client, so the entry it
 * appends to X-Forwarded-For is a Cloudflare address shared by many visitors, and the header
 * behaviour through two Cloudflare zones (orange-to-orange) is not documented. Raising
 * TRUSTED_PROXY_HOPS to 2 would let anyone who reaches the origin directly (the onrender.com host,
 * or Render's IP with a forged Host header) choose their address. Instead:
 *   EDGE_PROXY_SECRET  (at least 32 characters) is set on Render, and a Cloudflare Request Header
 *                      Transform Rule adds  x-fo-edge-auth: <secret>  and  x-fo-client-ip: ip.src
 *                      to every request. Only when x-fo-edge-auth matches is x-fo-client-ip used.
 *   Without a match (no secret configured, or a request that did not come through our zone) the
 * rules above apply unchanged. CF-Connecting-IP and True-Client-IP are never read: through a
 * stacked or direct path they could carry a value the client chose.
 */

const crypto = require('crypto');

const net = require('net');

const DEFAULT_TRUSTED_HOPS = 1;
const MAX_TRUSTED_HOPS = 5;
const MAX_HEADER_ENTRIES = 50;

function trustedHops(env = process.env) {
  const raw = String(env.TRUSTED_PROXY_HOPS ?? '').trim();
  if (raw === '') return DEFAULT_TRUSTED_HOPS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= MAX_TRUSTED_HOPS ? n : DEFAULT_TRUSTED_HOPS;
}

/** A bare, valid IP for a header or socket value, or null. Strips ports, brackets and IPv4-mapped prefixes. */
function cleanAddress(value) {
  if (typeof value !== 'string') return null;
  let v = value.trim();
  if (!v || v.length > 64) return null;
  const bracketed = v.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) v = bracketed[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v)) v = v.slice(0, v.lastIndexOf(':'));
  v = v.replace(/%.*$/, '');
  if (/^::ffff:\d{1,3}(\.\d{1,3}){3}$/i.test(v)) v = v.slice(7);
  return net.isIP(v) ? v.toLowerCase() : null;
}

/** IPv4 as is; IPv6 as its /64 network prefix. */
function rateLimitAddress(ip) {
  if (net.isIPv4(ip)) return ip;
  if (!net.isIPv6(ip)) return null;
  // Expand "::" so the first four groups can be read.
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return `${groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':')}::/64`;
}

function headerValue(headers, name) {
  const raw = headers ? headers[name] : undefined;
  return Array.isArray(raw) ? raw.join(',') : raw;
}

const EDGE_AUTH_HEADER = 'x-fo-edge-auth';
const EDGE_CLIENT_IP_HEADER = 'x-fo-client-ip';
const MIN_EDGE_SECRET = 32;

function validSecret(value) {
  const v = typeof value === 'string' ? value.trim() : '';
  return v.length >= MIN_EDGE_SECRET && v.length <= 256 ? v : null;
}

/** The configured edge secret, or null when unset or too short to be safe. */
function edgeSecret(env = process.env) {
  return validSecret(env.EDGE_PROXY_SECRET);
}

/**
 * Rotation without an outage (guide section 6, "Rotating the secret"): while
 * EDGE_PROXY_SECRET_PREVIOUS is set, the old value is accepted as well, so Render and the
 * Cloudflare Transform Rule never have to change at the same instant. It counts only alongside a
 * valid EDGE_PROXY_SECRET; on its own it is ignored.
 */
function previousEdgeSecret(env = process.env) {
  const current = edgeSecret(env);
  const previous = validSecret(env.EDGE_PROXY_SECRET_PREVIOUS);
  return current && previous && previous !== current ? previous : null;
}

const sameSecret = (given, secret) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(given).digest(),
  crypto.createHash('sha256').update(secret).digest()
);

/**
 * Which configured secret the request carries: 'current', 'previous' or null (constant-time
 * comparison of hashes; both are always compared, so timing does not reveal which one matched).
 */
function edgeSecretMatch(headers, env = process.env) {
  const current = edgeSecret(env);
  if (!current) return null;
  const raw = headerValue(headers, EDGE_AUTH_HEADER);
  if (typeof raw !== 'string' || !raw || raw.length > 256) return null;
  const given = raw.trim();
  const previous = previousEdgeSecret(env);
  const isCurrent = sameSecret(given, current);
  const isPrevious = previous ? sameSecret(given, previous) : false;
  return isCurrent ? 'current' : isPrevious ? 'previous' : null;
}

/** True when the request carries our zone's edge secret (current or, during a rotation, previous). */
function isEdgeRequest(headers, env = process.env) {
  return edgeSecretMatch(headers, env) !== null;
}

/**
 * { address, source } for a request: source is 'edge' (our Cloudflare zone, verified by secret),
 * 'forwarded' (the platform proxy's X-Forwarded-For entry), 'socket' (the TCP peer) or null.
 */
function clientAddressInfo(req, env = process.env) {
  const headers = req && req.headers;
  if (isEdgeRequest(headers, env)) {
    const edgeIp = cleanAddress(headerValue(headers, EDGE_CLIENT_IP_HEADER));
    if (edgeIp) return { address: rateLimitAddress(edgeIp), source: 'edge' };
  }
  const hops = trustedHops(env);
  let ip = null;
  let source = null;
  if (hops > 0) {
    const header = headerValue(req && req.headers, 'x-forwarded-for');
    if (typeof header === 'string' && header) {
      const entries = header.split(',').slice(-MAX_HEADER_ENTRIES);
      // Fewer entries than trusted hops: the header did not come through the expected proxies.
      if (entries.length >= hops) ip = cleanAddress(entries[entries.length - hops]);
      if (ip) source = 'forwarded';
    }
  }
  if (!ip) {
    const socket = req && (req.socket || req.connection);
    ip = cleanAddress(socket && socket.remoteAddress);
    if (ip) source = 'socket';
  }
  return ip ? { address: rateLimitAddress(ip), source } : { address: null, source: null };
}

/** The address requests from this client should be counted under, or null if it cannot be told. */
function clientAddress(req, env = process.env) {
  return clientAddressInfo(req, env).address;
}

module.exports = { DEFAULT_TRUSTED_HOPS, EDGE_AUTH_HEADER, EDGE_CLIENT_IP_HEADER, MIN_EDGE_SECRET, cleanAddress, clientAddress, clientAddressInfo, edgeSecret, edgeSecretMatch, isEdgeRequest, previousEdgeSecret, rateLimitAddress, trustedHops };
