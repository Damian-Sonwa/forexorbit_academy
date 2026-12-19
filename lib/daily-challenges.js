'use strict';

/**
 * Daily challenges (pages/api/challenges). Security rules (penetration test 2026-12-18, F-01):
 *  - The stored answer never leaves the server (publicChallenge strips it).
 *  - A challenge that has an answer is only correct with a matching text answer; leaving the
 *    answer out is wrong, not "correct by default".
 *  - Only today's challenges can be completed (the same window GET shows).
 *  - One completion per student and challenge, enforced by the database: the completion's _id is
 *    "<userId>:<challengeId>", so concurrent requests collide on the primary key and only the one
 *    that inserted awards points. No extra index is needed. Completions saved before this change
 *    (ObjectId _id) are still found by the earlier { userId, challengeId } lookup.
 */

const { ObjectId } = require('mongodb');

const SECRET_FIELDS = Object.freeze(['answer', 'correctAnswer', 'solution', 'answers']);
const MAX_ANSWER = 200;
const MAX_POINTS = 1000;

function publicChallenge(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const out = { ...doc };
  for (const key of SECRET_FIELDS) delete out[key];
  return out;
}

const normalize = (s) => String(s).toLowerCase().trim().replace(/\s+/g, ' ');

/** { ok: true, isCorrect } or a refusal for a malformed answer. */
function decideAnswer(challenge, answer) {
  const expected = challenge && typeof challenge.answer === 'string' && challenge.answer.trim() ? challenge.answer : null;
  if (answer !== undefined && answer !== null && (typeof answer !== 'string' || answer.length > MAX_ANSWER)) {
    return { ok: false, status: 400, error: `Answer with text of up to ${MAX_ANSWER} characters.` };
  }
  if (!expected) return { ok: true, isCorrect: true };
  if (typeof answer !== 'string' || !answer.trim()) return { ok: true, isCorrect: false };
  return { ok: true, isCorrect: normalize(answer) === normalize(expected) };
}

function todayWindow(now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function pointsOf(challenge) {
  const n = Number(challenge && challenge.points);
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_POINTS) : 0;
}

const completionId = (userId, challengeId) => `${userId}:${challengeId}`;

/**
 * Records one student's completion. Returns { ok, status, body }.
 * `db` is a MongoDB Db; `now` is injectable for tests.
 */
async function completeChallenge(db, { userId, challengeId, answer, now = new Date() }) {
  if (typeof challengeId !== 'string' || !/^[a-f0-9]{24}$/i.test(challengeId)) {
    return { ok: false, status: 400, body: { error: 'Challenge ID required' } };
  }
  const challenge = await db.collection('challenges').findOne({ _id: new ObjectId(challengeId) });
  if (!challenge) return { ok: false, status: 404, body: { error: 'Challenge not found' } };
  const { start, end } = todayWindow(now);
  const date = challenge.date instanceof Date ? challenge.date : new Date(challenge.date);
  if (!(date >= start && date < end)) return { ok: false, status: 409, body: { error: 'This challenge is not open today.' } };

  const decision = decideAnswer(challenge, answer);
  if (!decision.ok) return { ok: false, status: decision.status, body: { error: decision.error } };

  const completions = db.collection('challengeCompletions');
  // Completions saved before this change have an ObjectId _id.
  if (await completions.findOne({ userId, challengeId })) {
    return { ok: false, status: 400, body: { error: 'Challenge already completed' } };
  }
  try {
    await completions.insertOne({
      _id: completionId(userId, challengeId),
      userId,
      challengeId,
      answer: typeof answer === 'string' ? answer.slice(0, MAX_ANSWER) : null,
      isCorrect: decision.isCorrect,
      completedAt: now,
      createdAt: now,
    });
  } catch (err) {
    if (err && err.code === 11000) return { ok: false, status: 400, body: { error: 'Challenge already completed' } };
    throw err;
  }
  const points = decision.isCorrect ? pointsOf(challenge) : 0;
  if (points) await db.collection('users').updateOne({ _id: new ObjectId(userId) }, { $inc: { points } });
  return { ok: true, status: 200, body: { success: true, isCorrect: decision.isCorrect, pointsEarned: points } };
}

module.exports = { SECRET_FIELDS, publicChallenge, decideAnswer, todayWindow, pointsOf, completionId, completeChallenge };
