/**
 * The signed-in account's profile as the browser sees it: the body of GET /api/auth/me, and the
 * `user` in a successful POST /api/auth/login (so the sign-in page does not need a second round
 * trip to /auth/me before it can route the person). Never includes the password hash or the
 * stored photo data.
 */
import { onboardingPending } from '@/lib/onboarding-gate';

type StoredUser = Record<string, any> & { _id: { toString(): string } };

export function accountProfile(user: StoredUser) {
  const role = user.role;
  // Students: learningLevel, else the tradingLevel from onboarding, else beginner. Staff see all levels.
  const learningLevel = role === 'student'
    ? user.learningLevel || (user.studentDetails?.tradingLevel as 'beginner' | 'intermediate' | 'advanced') || 'beginner'
    : 'advanced';
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role,
    status: user.status || 'approved',
    points: user.points || 0,
    studentDetails: user.studentDetails || null,
    onboardingCompleted: user.onboardingCompleted || false,
    // Required onboarding (lib/onboarding-gate.js): set at signup for new students only.
    onboardingRequired: role === 'student' && user.onboardingRequired === true,
    onboardingPending: onboardingPending(user),
    profilePhoto: user.profilePhoto || null,
    learningLevel,
  };
}
