import { unexpectedBody } from '@/lib/public-error';
/**
 * Get Current User API Route
 * Returns authenticated user information
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { accountProfile } from '@/lib/account-profile';

async function handler(req: AuthRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const db = await getDb();
    const users = db.collection('users');

    const user = await users.findOne(
      { _id: new ObjectId(req.user!.userId) },
      { projection: { password: 0, profilePhotoData: 0 } }
    );

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Students: learningLevel, else onboarding tradingLevel, else beginner; staff see every level.
    res.json(accountProfile(user));
  } catch (error: any) {
    console.error('Get user error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

// Open during required onboarding (lib/onboarding-gate.js): the onboarding page needs it.
export default withAuth(handler, undefined, { duringOnboarding: true });

