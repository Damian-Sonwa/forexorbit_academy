/**
 * GET /api/auth/google/config -> { enabled }. Whether "Continue with Google" is offered. Says
 * nothing else: no client id, secret or redirect URI.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { googleConfig } from '@/lib/google-oauth';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return res.status(200).json({ enabled: googleConfig().ok });
}
