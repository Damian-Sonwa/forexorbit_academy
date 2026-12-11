import { unexpectedBody } from '@/lib/public-error';
/**
 * Instructor Analytics API Route
 * Returns comprehensive analytics for instructor's courses
 * Includes: total students, enrolled students, courses in progress, completed tasks
 */

import type { NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { isActiveEnrollment } from '@/lib/enrollment-state';

async function handler(req: AuthRequest, res: NextApiResponse) {
  try {
    const db = await getDb();
    const courses = db.collection('courses');
    const lessons = db.collection('lessons');
    const progress = db.collection('progress');
    const tasks = db.collection('demoTasks');
    const submissions = db.collection('demoTaskSubmissions');

    const instructorId = req.user!.userId;

    // The instructor's courses and practice tasks (ids only; both kinds of stored instructorId),
    // read together. These and the counts below used to be read one after another, with whole
    // course, progress and task documents, though only ids and a few fields are used.
    const owned = { $or: [{ instructorId: instructorId }, { instructorId: new ObjectId(instructorId) }] };
    const [myCourses, instructorTasks] = await Promise.all([
      courses.find(owned, { projection: { _id: 1 } }).toArray(),
      tasks.find(owned, { projection: { _id: 1 } }).toArray(),
    ]);

    if (myCourses.length === 0) {
      // Return zeros if no courses found
      return res.json({
        totalCourses: 0,
        totalLessons: 0,
        totalStudents: 0,
        enrolledStudents: 0,
        coursesInProgress: 0,
        completedTasks: 0,
        totalEnrollments: 0,
      });
    }

    const courseIds = myCourses.map((c) => c._id.toString());

    const taskIds = instructorTasks.map((t) => t._id.toString());
    const [totalLessons, enrollmentRows, completedTasks] = await Promise.all([
      lessons.countDocuments({ courseId: { $in: courseIds } }),
      // Enrollments in the instructor's courses: only the fields used below.
      progress.find({ courseId: { $in: courseIds } }, { projection: { userId: 1, progress: 1, active: 1, withdrawnAt: 1 } }).toArray(),
      // Completed tasks: submissions with a grade or a review.
      submissions.countDocuments({ taskId: { $in: taskIds }, $or: [{ grade: { $ne: null } }, { reviewedAt: { $ne: null } }] }),
    ]);
    const enrollments = enrollmentRows.filter((row) => isActiveEnrollment(row));

    // Get unique students enrolled
    const uniqueStudentIds = Array.from(new Set(enrollments.map((e) => e.userId)));
    const totalStudents = uniqueStudentIds.length;
    const enrolledStudents = enrollments.length;

    // Calculate courses in progress (progress > 0 and < 100)
    const coursesInProgress = enrollments.filter(
      (e) => e.progress && e.progress > 0 && e.progress < 100
    ).length;

    res.json({
      totalCourses: myCourses.length,
      totalLessons,
      totalStudents,
      enrolledStudents,
      coursesInProgress,
      completedTasks,
      totalEnrollments: enrollments.length,
    });
  } catch (error: any) {
    console.error('[Instructor Analytics] Error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

export default withAuth(handler, ['instructor', 'admin', 'superadmin']);




