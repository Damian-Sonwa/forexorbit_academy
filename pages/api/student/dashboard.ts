/**
 * GET /api/student/dashboard?range=7|30|90|all  (Phase 11)
 * The signed-in student's dashboard in one response (lib/student-analytics.js): overview, continue
 * learning, courses, learning series, assessments, upcoming work, milestones, recommendations,
 * recent activity and practice trading. Students only; read-only; private.
 */
import { ObjectId } from 'mongodb';
import { queryText, studentAnalyticsRoute } from '@/lib/student-analytics-route';
import { parseRange, studentDashboard } from '@/lib/student-analytics';

export default studentAnalyticsRoute('studentDashboard', async (req, res, db, userId) => {
  // The first name is read alongside the dashboard (it used to be read first, on its own).
  const name = ObjectId.isValid(userId)
    ? db.collection('users').findOne({ _id: new ObjectId(userId) }, { projection: { name: 1 } }).then((user) => (user && typeof user.name === 'string' ? user.name : null))
    : null;
  return res.json(await studentDashboard(db, { userId, name, range: parseRange(queryText(req.query.range)) }));
});
