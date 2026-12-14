#!/usr/bin/env node
'use strict';

/**
 * Lesson size report (read-only). For every course: its lessons' total stored size and the size of
 * each field that can be large (blocks, content, description, resources), so an oversized document
 * can be found. Written for the December 2026 preview performance work: preview pages were slow
 * because every request read every lesson in full, including pre-builder fields.
 *
 *   SIZE_REPORT_MONGO_URI=<connection string of a read-only user> SIZE_REPORT_DB=Forex_elearning \
 *     node scripts/lesson-size-report.js [--json]
 *
 * Never writes. The connection string is never printed.
 */

const { MongoClient } = require('mongodb');

const FIELDS = ['blocks', 'content', 'description', 'resources'];
const kb = (n) => Math.round((Number(n) || 0) / 1024);

async function report(db) {
  const sizeOf = (f) => ({ $cond: [{ $gt: [{ $ifNull: [`$${f}`, null] }, null] }, { $bsonSize: { v: `$${f}` } }, 0] });
  const rows = await db.collection('lessons').aggregate([
    { $project: { courseId: 1, total: { $bsonSize: '$$ROOT' }, ...Object.fromEntries(FIELDS.map((f) => [f, sizeOf(f)])) } },
    { $group: { _id: '$courseId', lessons: { $sum: 1 }, total: { $sum: '$total' }, largest: { $max: '$total' }, ...Object.fromEntries(FIELDS.map((f) => [f, { $sum: `$${f}` }])) } },
    { $sort: { total: -1 } },
  ]).toArray();
  const titles = new Map((await db.collection('courses').find({}, { projection: { title: 1 } }).toArray()).map((c) => [String(c._id), c.title]));
  return rows.map((r) => ({
    course: String(titles.get(String(r._id)) || r._id).slice(0, 40),
    lessons: r.lessons,
    totalKB: kb(r.total),
    largestLessonKB: kb(r.largest),
    ...Object.fromEntries(FIELDS.map((f) => [`${f}KB`, kb(r[f])])),
  }));
}

async function main() {
  const uri = process.env.SIZE_REPORT_MONGO_URI;
  const dbName = process.env.SIZE_REPORT_DB;
  if (!uri || !dbName) {
    console.error('Set SIZE_REPORT_MONGO_URI (a read-only user) and SIZE_REPORT_DB.');
    process.exit(2);
  }
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000, readPreference: 'secondaryPreferred' }).connect();
  try {
    const rows = await report(client.db(dbName));
    if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
    else console.table(rows);
  } finally {
    await client.close();
  }
}

module.exports = { report };

if (require.main === module) main().catch((e) => { console.error(e && e.name ? e.name : 'Error', e && e.message ? String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : ''); process.exit(1); });
