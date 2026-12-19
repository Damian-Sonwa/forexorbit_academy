import { unexpectedBody } from '@/lib/public-error';
/**
 * Daily Challenges API Route
 * GET: Get daily challenges
 * POST: Complete challenge (students only)
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { completeChallenge as recordCompletion, publicChallenge } from '@/lib/daily-challenges';

async function getChallenges(req: AuthRequest, res: NextApiResponse) {
  try {
    const db = await getDb();
    const challenges = db.collection('challenges');
    const challengeCompletions = db.collection('challengeCompletions');

    // Get today's challenges
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const challengesList = await challenges
      .find({
        date: {
          $gte: today,
          $lt: tomorrow,
        },
      })
      .toArray();

    // For students, include completion status
    if (req.user!.role === 'student') {
      const userId = req.user!.userId;
      const enrichedChallenges = await Promise.all(
        challengesList.map(async (challenge) => {
          const completion = await challengeCompletions.findOne({
            userId,
            challengeId: challenge._id.toString(),
          });

          return {
            ...publicChallenge(challenge),
            completed: !!completion,
            completedAt: completion?.completedAt || null,
          };
        })
      );

      return res.json(enrichedChallenges);
    }

    // The stored answer stays on the server for every role (lib/daily-challenges.js).
    res.json(challengesList.map(publicChallenge));
  } catch (error: any) {
    console.error('Get challenges error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function completeChallenge(req: AuthRequest, res: NextApiResponse) {
  try {
    if (req.user!.role !== 'student') {
      return res.status(403).json({ error: 'Students only' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const db = await getDb();
    // Answer required and checked on the server; one completion per student, atomically.
    const result = await recordCompletion(db, {
      userId: req.user!.userId,
      challengeId: (body as { challengeId?: unknown }).challengeId,
      answer: (body as { answer?: unknown }).answer,
    });
    res.status(result.status).json(result.body);
  } catch (error: any) {
    console.error('Complete challenge error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function handler(req: AuthRequest, res: NextApiResponse) {
  if (req.method === 'GET') {
    return getChallenges(req, res);
  } else if (req.method === 'POST') {
    return completeChallenge(req, res);
  } else {
    return res.status(405).json({ error: 'Method not allowed' });
  }
}

export default withAuth(handler);












