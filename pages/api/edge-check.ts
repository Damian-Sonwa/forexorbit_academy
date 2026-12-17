/**
 * GET /api/edge-check  Cloudflare integration check (docs/security/CLOUDFLARE_DDOS_IMPLEMENTATION.md).
 *
 * Tells the caller how the server sees their own request:
 *   via   'edge'      came through our Cloudflare zone with the right secret (lib/client-ip.js)
 *         'forwarded' came through the platform proxy only (no secret, or not through our zone)
 *         'socket'    reached the server directly
 *   edgeConfigured  whether EDGE_PROXY_SECRET is set on the server (never the secret itself)
 *   lock            whether the origin lock is on (lib/edge-lock.js)
 *   secret          which configured secret this request carried: "current", "previous" (during a
 *                   rotation) or null; never the value
 *   rotating        whether EDGE_PROXY_SECRET_PREVIOUS is accepted right now
 *   clientIpHeader  "valid" when x-fo-client-ip holds a usable IP address, "invalid" when it is set
 *                   but unusable, "absent" when missing
 *   clientIpCheck   { salt, sha256 }: SHA-256 of `${salt}:${x-fo-client-ip}` with a fresh random salt,
 *                   only when the edge secret matched. The caller hashes their own public address
 *                   (as Cloudflare sees it, e.g. /cdn-cgi/trace) the same way and compares, so the
 *                   address itself never appears in the response or the logs.
 * It returns no address and no secret, sets no cookie and is never cached. Public by design.
 *
 * Each call is logged as {"event":"edgeCheck",...} with the same fields (no address, no secret,
 * no hash) plus `probe`, an optional caller-chosen label (?probe=..., letters, digits and dashes,
 * at most 40 characters), so a verification request can be found in the logs.
 */
import crypto from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { EDGE_CLIENT_IP_HEADER, cleanAddress, clientAddressInfo, edgeSecret, edgeSecretMatch, previousEdgeSecret } from '@/lib/client-ip';
import { lockEnabled } from '@/lib/edge-lock';

function headerText(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(',') : value;
}

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const info = clientAddressInfo(req);
  const secret = edgeSecretMatch(req.headers);
  const rawIp = headerText(req.headers[EDGE_CLIENT_IP_HEADER]);
  const edgeIp = cleanAddress(rawIp);
  const clientIpHeader = rawIp === undefined ? 'absent' : edgeIp ? 'valid' : 'invalid';
  let clientIpCheck: { salt: string; sha256: string } | null = null;
  if (secret && edgeIp) {
    const salt = crypto.randomBytes(16).toString('hex');
    clientIpCheck = { salt, sha256: crypto.createHash('sha256').update(`${salt}:${edgeIp}`).digest('hex') };
  }
  const body = {
    via: info.source,
    edgeConfigured: edgeSecret() !== null,
    lock: lockEnabled(),
    secret,
    rotating: previousEdgeSecret() !== null,
    clientIpHeader,
  };
  const probe = typeof req.query?.probe === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(req.query.probe) ? req.query.probe : null;
  const host = typeof req.headers.host === 'string' ? req.headers.host.slice(0, 60) : null;
  console.log(JSON.stringify({ event: 'edgeCheck', probe, host, ...body }));
  return res.status(200).json({ ...body, clientIpCheck });
}
