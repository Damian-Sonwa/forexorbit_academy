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
 * It returns no address and no secret, sets no cookie and is never cached. Public by design: after
 * switching Cloudflare on, the owner opens https://forexorbit-academy.top/api/edge-check and expects
 * via: "edge". (The onrender.com subdomain is blocked on Render, x-render-routing:
 * blocked-render-subdomain, so a request straight to the origin is made with curl --resolve; it
 * shows via: "forwarded", or 403 once the origin lock is on.)
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { clientAddressInfo, edgeSecret, edgeSecretMatch, previousEdgeSecret } from '@/lib/client-ip';
import { lockEnabled } from '@/lib/edge-lock';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const info = clientAddressInfo(req);
  return res.status(200).json({
    via: info.source,
    edgeConfigured: edgeSecret() !== null,
    lock: lockEnabled(),
    secret: edgeSecretMatch(req.headers),
    rotating: previousEdgeSecret() !== null,
  });
}
