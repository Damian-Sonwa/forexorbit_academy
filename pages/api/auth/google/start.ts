/**
 * POST /api/auth/google/start { mode: 'login' | 'signup' | 'link', role?, next? } -> { url }
 * Starts Sign in with Google (lib/google-oauth.js). A POST, so the middleware's Origin and CSRF
 * checks apply: another site cannot start a flow, link mode included. Sets the sealed state
 * cookie and returns Google's authorization URL; the browser then navigates there. Link mode
 * needs a signed-in account and binds the flow to it.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { appendSetCookie, authenticateRequest } from '@/lib/session-auth';
import { startFlow } from '@/lib/google-oauth';
import { safeNextPath } from '@/lib/login-redirect';
import { createAuthLimiter, sendRefusal } from '@/lib/auth-rate-limit';
import { clientAddress } from '@/lib/client-ip';
import { unexpectedBody } from '@/lib/public-error';

const limiter = createAuthLimiter([{ id: 'google-start-ip', max: 30, parts: ['ip'] }]);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const limit = await limiter.consume({ ip: clientAddress(req), getDb });
    if (!limit.allowed) return sendRefusal(res, limit);
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    let userId: string | null = null;
    if (body.mode === 'link') {
      const session = await authenticateRequest(req, res, await getDb());
      if (!session.ok) return res.status(401).json({ error: 'Sign in first.' });
      userId = session.user.userId;
    }
    // An invite code from this visit, sealed into the short-lived sign-in state (strictly necessary
    // for the sign-in the visitor asked for), so invites work without the optional fo_ref cookie.
    const started = startFlow({ mode: body.mode, role: body.role, next: safeNextPath(body.next), userId, ref: body.ref });
    if (!started.ok) return res.status(started.status).json({ error: started.error, code: started.code });
    appendSetCookie(res, started.cookie);
    return res.status(200).json({ url: started.url });
  } catch (error: unknown) {
    return res.status(500).json(unexpectedBody('googleStart', error));
  }
}
