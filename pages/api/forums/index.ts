import { unexpectedBody } from '@/lib/public-error';
/**
 * Forums API Route
 * GET: List forum posts for a course/lesson
 * POST: Create forum post
 *
 * Access (penetration test 2026-12-18, F-04): every read and post names a course or a lesson, and
 * the member must be allowed to open that course's lessons (lib/account-access.js
 * decideLessonCatalog: admins, the course's instructor, or a student enrolled in an open course).
 * Before this, any signed-in account could list every post on the platform and post into any
 * course, including paid and draft ones. Authors are shown by name only.
 */

import type { NextApiResponse } from 'next';
import type { Db } from 'mongodb';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { decideLessonCatalog, isStoredId } from '@/lib/account-access';

const MAX_TITLE = 200;
const MAX_CONTENT = 5000;
const MAX_POSTS = 100;

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const idOrNull = (v: unknown) => {
  const s = one(v);
  return typeof s === 'string' && isStoredId(s) ? s : null;
};

type Place = { ok: true; courseId: string; lessonId: string | null } | { ok: false; status: number; error: string };

/** The course (and lesson) a request is about, if this member may use its forum. */
async function forumPlace(db: Db, req: AuthRequest, rawCourseId: unknown, rawLessonId: unknown): Promise<Place> {
  let courseId = idOrNull(rawCourseId);
  const lessonId = idOrNull(rawLessonId);
  if (!courseId && !lessonId) return { ok: false, status: 400, error: 'courseId or lessonId required' };
  if (lessonId) {
    const lesson = await db.collection('lessons').findOne({ _id: new ObjectId(lessonId) }, { projection: { courseId: 1 } });
    if (!lesson) return { ok: false, status: 404, error: 'Lesson not found' };
    const owner = String(lesson.courseId || '');
    if (courseId && courseId !== owner) return { ok: false, status: 400, error: 'This lesson is not part of that course' };
    courseId = owner;
  }
  if (!courseId || !isStoredId(courseId)) return { ok: false, status: 404, error: 'Course not found' };
  const course = await db.collection('courses').findOne({ _id: new ObjectId(courseId) }, { projection: { instructorId: 1, status: 1 } });
  const enrollment = course && req.user!.role === 'student'
    ? await db.collection('progress').findOne({ userId: req.user!.userId, $or: [{ courseId }, { courseId: course._id }] })
    : null;
  const decision = decideLessonCatalog({ member: { userId: req.user!.userId, role: req.user!.role }, course, enrollment: enrollment as { userId?: unknown; courseId?: unknown } | null });
  if (!decision.ok) return { ok: false, status: decision.status, error: decision.error };
  return { ok: true, courseId, lessonId };
}

async function getForumPosts(req: AuthRequest, res: NextApiResponse) {
  try {
    const db = await getDb();
    const place = await forumPlace(db, req, req.query.courseId, req.query.lessonId);
    if (!place.ok) return res.status(place.status).json({ error: place.error });
    const forumPosts = db.collection('forumPosts');
    const users = db.collection('users');

    const query: Record<string, unknown> = { courseId: place.courseId, parentPostId: null };
    if (place.lessonId) query.lessonId = place.lessonId;
    const posts = await forumPosts.find(query).sort({ createdAt: -1 }).limit(MAX_POSTS).toArray();

    // Enrich with user details and replies
    const enrichedPosts = await Promise.all(
      posts.map(async (post) => {
        // Authors are shown by name only: other members' email addresses are not shared.
        const author = isStoredId(String(post.userId)) ? await users.findOne(
          { _id: new ObjectId(String(post.userId)) },
          { projection: { name: 1 } }
        ) : null;

        // Get replies
        const replies = await forumPosts.find({ parentPostId: post._id.toString(), courseId: place.courseId }).limit(MAX_POSTS).toArray();
        const enrichedReplies = await Promise.all(
          replies.map(async (reply) => {
            const replyAuthor = isStoredId(String(reply.userId)) ? await users.findOne(
              { _id: new ObjectId(String(reply.userId)) },
              { projection: { name: 1 } }
            ) : null;
            return {
              ...reply,
              author: replyAuthor ? { name: replyAuthor.name } : null,
            };
          })
        );

        return {
          ...post,
          author: author ? { name: author.name } : null,
          replies: enrichedReplies,
          replyCount: enrichedReplies.length,
        };
      })
    );

    res.json(enrichedPosts);
  } catch (error: unknown) {
    console.error('Get forum posts error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function createForumPost(req: AuthRequest, res: NextApiResponse) {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { title, content, parentPostId } = body as { title?: unknown; content?: unknown; parentPostId?: unknown };
    const userId = req.user!.userId;

    if (typeof title !== 'string' || !title.trim() || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Title and content required' });
    }
    if (title.length > MAX_TITLE || content.length > MAX_CONTENT) {
      return res.status(400).json({ error: `Keep the title under ${MAX_TITLE} and the post under ${MAX_CONTENT} characters.` });
    }

    const db = await getDb();
    const place = await forumPlace(db, req, (body as { courseId?: unknown }).courseId, (body as { lessonId?: unknown }).lessonId);
    if (!place.ok) return res.status(place.status).json({ error: place.error });
    const forumPosts = db.collection('forumPosts');

    let parent: string | null = null;
    if (parentPostId !== undefined && parentPostId !== null && parentPostId !== '') {
      const pid = idOrNull(parentPostId);
      const parentPost = pid ? await forumPosts.findOne({ _id: new ObjectId(pid), courseId: place.courseId }, { projection: { _id: 1 } }) : null;
      if (!parentPost) return res.status(404).json({ error: 'The post you replied to was not found.' });
      parent = pid;
    }

    const doc = {
      courseId: place.courseId,
      lessonId: place.lessonId,
      parentPostId: parent,
      userId,
      title: title.trim(),
      content: content.trim(),
      upvotes: 0,
      downvotes: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const result = await forumPosts.insertOne(doc);

    res.status(201).json({ id: result.insertedId.toString(), ...doc });
  } catch (error: unknown) {
    console.error('Create forum post error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function handler(req: AuthRequest, res: NextApiResponse) {
  if (req.method === 'GET') {
    return getForumPosts(req, res);
  } else if (req.method === 'POST') {
    return createForumPost(req, res);
  } else {
    return res.status(405).json({ error: 'Method not allowed' });
  }
}

export default withAuth(handler);
