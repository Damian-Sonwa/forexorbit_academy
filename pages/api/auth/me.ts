import { unexpectedBody } from '@/lib/public-error';
/**
 * Get Current User API Route
 * Returns authenticated user information
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { onboardingPending } from '@/lib/onboarding-gate';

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

    const role = user.role;

    // Determine learning level
    // CRITICAL: For students, use tradingLevel from onboarding if learningLevel is not set
    let learningLevel = user.learningLevel;
    if (role === 'student') {
      // Use learningLevel if set, otherwise fall back to tradingLevel from onboarding
      learningLevel = user.learningLevel || 
                     (user.studentDetails?.tradingLevel as 'beginner' | 'intermediate' | 'advanced') || 
                     'beginner';
    } else if (role !== 'student') {
      // Instructors, admins, and super admins have access to all levels
      learningLevel = 'advanced';
    }

    res.json({
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role,
      status: user.status || 'approved', // Include status field
      points: user.points || 0, // Include points for gamification
      studentDetails: user.studentDetails || null, // Include student onboarding data
      onboardingCompleted: user.onboardingCompleted || false, // Include onboarding completion status
      // Required onboarding (lib/onboarding-gate.js): set at signup for new students only.
      onboardingRequired: role === 'student' && user.onboardingRequired === true,
      onboardingPending: onboardingPending(user),
      profilePhoto: user.profilePhoto || null, // Include profile photo
      learningLevel, // Include learning level for access control
    });
  } catch (error: any) {
    console.error('Get user error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

// Open during required onboarding (lib/onboarding-gate.js): the onboarding page needs it.
export default withAuth(handler, undefined, { duringOnboarding: true });

