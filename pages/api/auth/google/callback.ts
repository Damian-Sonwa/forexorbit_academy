/**
 * GET /api/auth/google/callback?code&state[&iss] (or ?error&state)
 * Google's redirect target; it must be registered exactly as `${APP_ORIGIN}/api/auth/google/callback`.
 *
 * 1. The sealed state cookie is read and cleared at once (one use), and the state checked.
 * 2. The code is exchanged with the PKCE verifier; the ID token is verified (lib/google-oauth.js).
 * 3. The account rules run (resolveGoogleAccount): no role, status, password or approval change,
 *    no linking by email, the same account-access rules as password login.
 * 4. A session starts only for an admitted account, through the app's normal startSession, after
 *    ending any session this browser already had (session fixation).
 * 5. The browser is sent to an internal page with a short outcome code (?google=...). It never
 *    receives tokens, the Google subject, or internal error details.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { appendSetCookie, authenticateRequest, endCurrentSession, startSession } from '@/lib/session-auth';
import { checkCallbackState, clearedStateCookie, exchangeCode, readStateCookie, resolveGoogleAccount, verifyIdToken } from '@/lib/google-oauth';
import type { GoogleMode, GoogleUser } from '@/lib/google-oauth';
import { safeNextPath } from '@/lib/login-redirect';
import { mustFinishOnboarding, onboardingHref } from '@/lib/onboarding-route';
import { createNotificationsForUsers } from '@/lib/notifications';
import { createAuthLimiter } from '@/lib/auth-rate-limit';
import { clientAddress } from '@/lib/client-ip';

const limiter = createAuthLimiter([{ id: 'google-callback-ip', max: 30, parts: ['ip'] }]);
const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

/** Where a refusal is shown, by flow. */
function refusalPath(mode: GoogleMode | null | undefined, code: string) {
  if (mode === 'link') return `/profile?section=security&google=${code}`;
  if (code === 'no_account') return `/signup?google=${code}`;
  if (code === 'link_required' || code === 'pending' || code === 'rejected' || code === 'inactive') return `/login?google=${code}`;
  return `${mode === 'signup' ? '/signup' : '/login'}?google=${code}`;
}

function redirect(res: NextApiResponse, location: string, outcome: string) {
  console.log(JSON.stringify({ event: 'google_oauth', outcome }));
  res.setHeader('Location', location);
  res.status(302).end();
}

function destinationFor(user: GoogleUser, next: string | null) {
  const safe = safeNextPath(next);
  return mustFinishOnboarding({ role: user.role, onboardingRequired: user.onboardingRequired, onboardingCompleted: user.onboardingCompleted }) ? onboardingHref(safe) : safe ?? '/dashboard';
}

async function notifySuperAdmins(db: Awaited<ReturnType<typeof getDb>>, user: GoogleUser) {
  try {
    const admins = await db.collection('users').find({ role: 'superadmin' }, { projection: { _id: 1 } }).limit(20).toArray();
    if (!admins.length) return;
    await createNotificationsForUsers(admins.map((u) => String(u._id)), {
      type: 'system_alert',
      title: 'Account waiting for approval',
      message: `A new ${user.role} account (${user.name}) is waiting for your approval.`,
      roleTarget: 'superadmin',
      relatedId: String(user._id),
      dedupeKey: `pending-account:${String(user._id)}`,
    });
  } catch {
    console.error(JSON.stringify({ event: 'googleApprovalNotify', result: 'failed' }));
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // The state cookie is single-use: cleared on every callback, whatever happens next.
  const cookieValue = readStateCookie(req.headers.cookie);
  appendSetCookie(res, clearedStateCookie());
  let mode: GoogleMode | null = null;
  try {
    const limit = await limiter.consume({ ip: clientAddress(req), getDb });
    if (!limit.allowed) return redirect(res, '/login?google=busy', 'rate_limited');

    const checked = checkCallbackState({ cookieValue, state: one(req.query.state), iss: one(req.query.iss) });
    if (!checked.ok) return redirect(res, refusalPath(checked.mode, checked.code === 'google_unavailable' ? 'unavailable' : 'expired'), checked.code);
    const { flow } = checked;
    mode = flow.mode;

    const error = one(req.query.error);
    if (error) return redirect(res, refusalPath(mode, error === 'access_denied' ? 'cancelled' : 'failed'), error === 'access_denied' ? 'cancelled' : 'provider_error');

    const exchanged = await exchangeCode({ code: one(req.query.code), verifier: flow.verifier });
    if (!exchanged.ok) return redirect(res, refusalPath(mode, 'failed'), exchanged.code);
    const verified = await verifyIdToken(exchanged.idToken, { nonce: flow.nonce });
    if (!verified.ok) return redirect(res, refusalPath(mode, verified.code === 'email_unverified' ? 'unverified' : 'failed'), verified.code);

    const db = await getDb();
    let sessionUserId: string | null = null;
    if (mode === 'link') {
      const session = await authenticateRequest(req, res, db);
      sessionUserId = session.ok ? session.user.userId : null;
    }
    const result = await resolveGoogleAccount(db, { flow, claims: verified.claims, sessionUserId });

    if (result.action === 'refused') return redirect(res, refusalPath(mode, result.code), result.code);
    if (result.action === 'linked') return redirect(res, `/profile?section=security&google=${result.already ? 'already_linked_here' : 'linked'}`, 'linked');
    if (result.action === 'created' && result.pending) {
      await notifySuperAdmins(db, result.user);
      return redirect(res, '/signup?google=pending_approval', 'created_pending');
    }

    // signed_in, or a new approved (student) account: the normal session, as password login does.
    await endCurrentSession(req, res, db, 'replaced_by_login', { clearCookie: false });
    await startSession(res, db, { userId: String(result.user._id), sessionGeneration: result.user.sessionGeneration });
    return redirect(res, destinationFor(result.user, flow.next), result.action);
  } catch {
    return redirect(res, refusalPath(mode, 'failed'), 'error');
  }
}
