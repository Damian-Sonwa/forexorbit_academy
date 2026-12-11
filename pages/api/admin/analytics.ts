import { unexpectedBody } from '@/lib/public-error';
/**
 * Admin Analytics API Route
 * GET: Get real-time analytics (admin only)
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { activeEnrollmentFilter } from '@/lib/enrollment-state';

async function handler(req: AuthRequest, res: NextApiResponse) {
  if (req.user!.role !== 'admin' && req.user!.role !== 'superadmin') {
    return res.status(403).json({ error: 'Admin only' });
  }

  try {
    const db = await getDb();
    const users = db.collection('users');
    const courses = db.collection('courses');
    const progress = db.collection('progress');
    const messages = db.collection('messages');

    // Every figure below is independent, so they are read concurrently. They used to be awaited
    // one by one: about 20 database round trips in a row (3.7 s with the database ~150 ms away).
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const trendDays = [6, 5, 4, 3, 2, 1, 0].map((i) => {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);
      const nextDate = new Date(date);
      nextDate.setDate(nextDate.getDate() + 1);
      return { date, nextDate };
    });
    const [
      totalUsers,
      totalCourses,
      totalEnrollments,
      recentMessages,
      // Active users: users with progress in the last 7 days.
      activeUsers,
      students,
      instructors,
      admins,
      beginner,
      intermediate,
      advanced,
      trendCounts,
      // Phase 13: five courses, titles only (it read every full course document before).
      allCoursesList,
    ] = await Promise.all([
      users.countDocuments(),
      courses.countDocuments(),
      progress.countDocuments(activeEnrollmentFilter()),
      messages.countDocuments({ createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }),
      progress.distinct('userId', { updatedAt: { $gte: sevenDaysAgo }, ...activeEnrollmentFilter() }),
      users.countDocuments({ role: 'student' }),
      users.countDocuments({ role: 'instructor' }),
      users.countDocuments({ role: 'admin' }),
      courses.countDocuments({ difficulty: 'beginner' }),
      courses.countDocuments({ difficulty: 'intermediate' }),
      courses.countDocuments({ difficulty: 'advanced' }),
      Promise.all(trendDays.map(({ date, nextDate }) => progress.countDocuments({ createdAt: { $gte: date, $lt: nextDate } }))),
      courses.find({}, { projection: { title: 1 } }).limit(5).toArray(),
    ]);

    const usersByRole = { student: students, instructor: instructors, admin: admins };
    const coursesByDifficulty = { beginner, intermediate, advanced };
    // Enrollment trends (last 7 days, oldest first).
    const enrollmentTrends = trendDays.map(({ date }, i) => ({ day: days[date.getDay()], enrollments: trendCounts[i] }));

    // Course completion rates
    const courseCompletion = await Promise.all(
      allCoursesList.map(async (course) => {
        const courseId = course._id.toString();
        const [enrolled, completed] = await Promise.all([
          progress.countDocuments({ courseId, ...activeEnrollmentFilter() }),
          progress.countDocuments({ courseId, progress: { $gte: 100 }, ...activeEnrollmentFilter() }),
        ]);
        return {
          course: String(course.title || 'Course').length > 15 ? String(course.title || 'Course').substring(0, 15) + '...' : String(course.title || 'Course'),
          enrolled,
          completed,
        };
      })
    );

    res.json({
      totalUsers,
      totalCourses,
      totalEnrollments,
      activeUsers: activeUsers.length,
      recentMessages,
      usersByRole,
      coursesByDifficulty,
      enrollmentTrends,
      courseCompletion,
    });
  } catch (error: unknown) {
    console.error('Get analytics error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

export default withAuth(handler, ['admin', 'superadmin']);

