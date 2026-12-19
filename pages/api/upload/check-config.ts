/**
 * Cloudinary Configuration Check API
 * Diagnostic endpoint to check if Cloudinary is properly configured
 * Only accessible to authenticated users
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { isCloudinaryConfigured } from '@/lib/cloudinary';

async function checkConfig(req: AuthRequest, res: NextApiResponse) {
  // Read-only route: other methods are refused (penetration test 2026-12-18, F-06).
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.json({ configured: isCloudinaryConfigured() });
}

export default withAuth(checkConfig);

