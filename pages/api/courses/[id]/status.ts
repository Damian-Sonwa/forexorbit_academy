/**
 * POST /api/courses/:id/status   Body: { status: 'draft' | 'in_review' | 'published' | 'archived' }
 *
 * Course lifecycle change (Phase 4, Decision 1). Who may make which change is decided in
 * lib/course-lifecycle.js; the change is written only if the course is still in the state that
 * was checked, so two simultaneous changes cannot both apply. Every change is recorded in the
 * admin audit log.
 */
import type { NextApiResponse } from 'next';
import { ObjectId } from 'mongodb';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { isStoredId } from '@/lib/account-access';
import { decideCourseTransition, publicCourseFilter } from '@/lib/course-lifecycle';
import { isValidSlug, slugToStore } from '@/lib/course-slug';
import { courseReadiness } from '@/lib/course-content';
import { quizSummaries } from '@/lib/course-curriculum';
import { AUDIT_COLLECTION } from '@/lib/course-payment';
import { allowRequest, authoringLimiter } from '@/lib/content-rate-limit';
import { unexpectedBody } from '@/lib/public-error';
import { notifyCourseChange } from '@/lib/indexnow';

async function handler(req: AuthRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const courseId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!isStoredId(courseId)) {
    return res.status(400).json({ error: 'Invalid course ID' });
  }
  try {
    const db = await getDb();
    if (!(await allowRequest(authoringLimiter, { userId: req.user!.userId, res, getDb }))) return;
    const course = await db.collection('courses').findOne(
      { _id: new ObjectId(courseId) },
      { projection: { instructorId: 1, status: 1, title: 1, slug: 1, description: 1, category: 1, difficulty: 1, summary: 1, thumbnail: 1, objectives: 1, modules: 1, assets: 1 } }
    );
    const member = { userId: req.user!.userId, role: req.user!.role };
    const to = req.body && typeof req.body === 'object' ? req.body.status : undefined;
    const decision = decideCourseTransition({ member, course, to });
    if (!decision.ok) {
      return res.status(decision.status).json({ error: decision.error, code: decision.code });
    }
    // Course builder: a course goes to review or is published only when it is complete enough to
    // teach from (title, description, category, difficulty, at least one lesson, every lesson with a
    // title and content, no empty media blocks). Archiving and restoring are not checked.
    if ((decision.to === 'in_review' || decision.to === 'published') && decision.from !== 'archived') {
      const lessons = await db.collection('lessons')
        .find({ courseId: decision.courseId }, { projection: { title: 1, order: 1, moduleId: 1, blocks: 1, description: 1, content: 1, videoUrl: 1, pdfUrl: 1, resources: 1 } })
        .limit(500)
        .toArray();
      const quizzes = await quizSummaries(db, lessons.map((l) => String(l._id)));
      const assetIds = new Set(((course!.assets as Array<{ id: string }>) || []).map((a) => a.id));
      const readiness = courseReadiness({ course, lessons, quizzes, assetIds });
      if (!readiness.ready) {
        return res.status(409).json({
          error: `The course is not ready yet: ${readiness.issues.find((i) => i.level === 'error')!.message}`,
          code: 'course_not_ready',
          issues: readiness.issues.filter((i) => i.level === 'error'),
        });
      }
    }
    const now = new Date();
    // Readable URL (lib/course-slug.js): a course gets its permanent slug when it is first published.
    const slug = decision.to === 'published' && !isValidSlug(course!.slug)
      ? await slugToStore(db, { _id: course!._id, title: course!.title, slug: course!.slug }, { publicFilter: publicCourseFilter() })
      : null;
    const written = await db.collection('courses').updateOne(
      { _id: new ObjectId(decision.courseId), ...decision.filter },
      { $set: { status: decision.to, statusChangedAt: now, statusChangedBy: String(member.userId), updatedAt: now, ...(slug ? { slug } : {}) } }
    );
    if (!written.matchedCount) {
      return res.status(409).json({ error: 'The course changed meanwhile. Reload and try again.', code: 'course_changed' });
    }
    try {
      await db.collection(AUDIT_COLLECTION).insertOne({
        entityType: 'course',
        entityId: decision.courseId,
        reference: null,
        action: `course_${decision.to}`,
        reason: '',
        before: { status: decision.from },
        after: { status: decision.to },
        actor: { userId: String(member.userId), email: typeof req.user!.email === 'string' ? req.user!.email : null },
        createdAt: now,
      });
    } catch {
      console.error(JSON.stringify({ event: 'courseStatus', courseId: decision.courseId, result: 'audit_write_failed' }));
    }
    // A course page appeared or disappeared: tell IndexNow search engines (production with a key
    // only; never blocks or fails this request).
    if (decision.to === 'published' || decision.from === 'published') {
      notifyCourseChange({ id: decision.courseId, slug: slug || course!.slug });
    }
    return res.status(200).json({ success: true, courseId: decision.courseId, from: decision.from, status: decision.to });
  } catch {
    console.error(JSON.stringify({ event: 'courseStatus', result: 'failed' }));
    return res.status(500).json(unexpectedBody('api'));
  }
}

export default withAuth(handler, ['instructor', 'admin', 'superadmin']);
