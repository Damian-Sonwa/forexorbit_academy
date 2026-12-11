#!/usr/bin/env node
'use strict';

/**
 * Free text preview report (read-only): for every course, the lesson its public preview comes
 * from and where the preview stops, or why the course needs review. Uses the same code as the
 * site (lib/lesson-preview.js), so the report is what visitors see. Never writes.
 *
 *   PREVIEW_REPORT_MONGO_URI=<connection string of a read-only user> PREVIEW_REPORT_DB=Forex_elearning \
 *     node scripts/text-preview-report.js [--json]
 *
 * Use a database user with read access only. The connection string is never printed.
 */

const { MongoClient } = require('mongodb');
const { LESSON_PREVIEW_PROJECTION, previewStatus } = require('../lib/lesson-preview');
const { publicCourseFilter } = require('../lib/course-lifecycle');
const { plainText } = require('../lib/course-content');

async function report(db) {
  const publicIds = new Set((await db.collection('courses').find(publicCourseFilter(), { projection: { _id: 1 } }).toArray()).map((c) => String(c._id)));
  const courses = await db.collection('courses').find({}, { projection: { title: 1, status: 1, modules: 1, textPreview: 1 } }).sort({ title: 1 }).toArray();
  const rows = [];
  for (const course of courses) {
    const lessons = await db.collection('lessons').find({ courseId: String(course._id) }, { projection: LESSON_PREVIEW_PROJECTION }).toArray();
    const s = previewStatus(course, lessons);
    rows.push({
      course: plainText(course.title || ''),
      courseId: String(course._id),
      public: publicIds.has(String(course._id)),
      preview: s.ok ? 'yes' : s.code === 'disabled' ? 'switched off' : 'needs review',
      sourceLesson: s.ok ? s.lessonTitle : '',
      words: s.ok ? `${s.previewWords} of ${s.totalWords} (${Math.round((s.previewWords / s.totalWords) * 100)}%)` : '',
      endsAfter: s.ok ? s.endsAfter || '(opening only)' : '',
      studentsContinueAt: s.ok ? s.upcoming[0] || '' : '',
      reason: s.ok ? '' : [s.reason, ...s.checked.filter((c) => !c.ok).map((c) => `${c.title}: ${c.reason}`)].join(' | '),
    });
  }
  return rows;
}

async function main() {
  const uri = process.env.PREVIEW_REPORT_MONGO_URI;
  const dbName = process.env.PREVIEW_REPORT_DB;
  if (!uri || !dbName) {
    console.error('Set PREVIEW_REPORT_MONGO_URI (a read-only user) and PREVIEW_REPORT_DB.');
    process.exit(2);
  }
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000, readPreference: 'secondaryPreferred' }).connect();
  try {
    const rows = await report(client.db(dbName));
    if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
    else console.table(rows.map(({ courseId, reason, ...r }) => ({ ...r, reason: reason.slice(0, 80) })));
  } finally {
    await client.close();
  }
}

if (require.main === module) main().catch((e) => { console.error(e && e.name ? e.name : 'Error', e && e.message ? String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : ''); process.exit(1); });

module.exports = { report };
