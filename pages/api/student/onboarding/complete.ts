import { unexpectedBody } from '@/lib/public-error';
/**
 * Mark Onboarding as Complete API Route
 * PUT: Mark student onboarding as complete
 *
 * Accepted only when the answers saved by POST /api/student/onboarding pass the same checks a new
 * submission must pass (lib/onboarding-gate.js), so calling this route directly cannot skip the
 * questions. Repeating it is harmless: the first completion time is kept.
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { ONBOARDING_INCOMPLETE_CODE, storedOnboardingComplete } from '@/lib/onboarding-gate';

async function completeOnboarding(req: AuthRequest, res: NextApiResponse) {
  try {
    if (req.method !== 'PUT') {
      res.setHeader('Allow', ['PUT']);
      return res.status(405).json({ error: 'Method not allowed' });
    }
    // Only students can access this endpoint
    if (req.user!.role !== 'student') {
      return res.status(403).json({ error: 'Only students can complete onboarding' });
    }

    const db = await getDb();
    const users = db.collection('users');
    const _id = new ObjectId(req.user!.userId);

    const account = await users.findOne({ _id }, { projection: { studentDetails: 1, onboardingCompleted: 1 } });
    if (!account) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!storedOnboardingComplete(account.studentDetails)) {
      return res.status(409).json({
        error: 'Answer the onboarding questions before finishing.',
        code: ONBOARDING_INCOMPLETE_CODE,
      });
    }

    if (account.onboardingCompleted !== true) {
      const now = new Date();
      await users.updateOne(
        { _id, onboardingCompleted: { $ne: true } },
        { $set: { onboardingCompleted: true, onboardingCompletedAt: now, updatedAt: now } }
      );
    }

    res.json({
      success: true,
      message: 'Onboarding completed successfully',
    });
  } catch (error: any) {
    console.error('Complete onboarding error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

// Open during required onboarding: it is how onboarding ends.
export default withAuth(completeOnboarding, ['student'], { duringOnboarding: true });
