#!/usr/bin/env node
'use strict';

/**
 * Stores the readable URL slug of every PUBLISHED course that has none yet (lib/course-slug.js).
 *
 * Until this runs, the site derives each public course's slug from its title, so readable URLs work
 * from the moment the code is deployed. Storing them freezes those URLs: a later title change then
 * keeps the same address. The slug stored is exactly the one the site serves now, so no URL changes.
 * Courses published after deploy get their slug when they are published; this is a one-off backfill.
 *
 *   COURSE_SLUGS_MONGO_URI=<connection string> COURSE_SLUGS_DB=Forex_elearning node scripts/course-slugs.js
 *       dry run (default): lists each course, its URL now and the slug that would be stored. No writes.
 *   ... node scripts/course-slugs.js --apply
 *       writes `slug` to those courses only, each guarded by { slug: { $exists: false } }; touches no
 *       other field (not even updatedAt). Prints the ids written.
 *   ... node scripts/course-slugs.js --rollback <id,id,...>
 *       removes `slug` again from the listed course ids (the ids --apply printed). The site then
 *       derives the same slugs from the titles as before.
 *
 * The connection string is never printed.
 */

const { MongoClient, ObjectId } = require('mongodb');
const { publicCourseFilter } = require('../lib/course-lifecycle');
const { isValidSlug, publicSlugMap } = require('../lib/course-slug');

/** Planned writes: [{ id, title, slug }] for public courses without a stored slug. */
async function plan(db) {
  const publicFilter = publicCourseFilter();
  const slugs = await publicSlugMap(db, { publicFilter });
  const rows = await db.collection('courses').find(publicFilter, { projection: { title: 1, slug: 1 } }).toArray();
  const storedElsewhere = new Set((await db.collection('courses').find({ slug: { $exists: true } }, { projection: { slug: 1 } }).toArray()).map((c) => c.slug).filter(isValidSlug));
  return rows
    .filter((c) => !isValidSlug(c.slug))
    .map((c) => ({ id: String(c._id), title: String(c.title || ''), slug: slugs.get(String(c._id)) }))
    .map((r) => ({ ...r, conflict: storedElsewhere.has(r.slug) }));
}

async function apply(db, rows) {
  const written = [];
  for (const r of rows) {
    if (r.conflict || !isValidSlug(r.slug)) continue;
    const res = await db.collection('courses').updateOne({ _id: new ObjectId(r.id), slug: { $exists: false } }, { $set: { slug: r.slug } });
    if (res.modifiedCount) written.push(r.id);
  }
  return written;
}

async function rollback(db, ids) {
  const valid = ids.filter((id) => /^[a-f0-9]{24}$/i.test(id));
  const res = await db.collection('courses').updateMany({ _id: { $in: valid.map((id) => new ObjectId(id)) } }, { $unset: { slug: '' } });
  return res.modifiedCount;
}

async function main() {
  const uri = process.env.COURSE_SLUGS_MONGO_URI;
  const dbName = process.env.COURSE_SLUGS_DB;
  if (!uri || !dbName) {
    console.error('Set COURSE_SLUGS_MONGO_URI and COURSE_SLUGS_DB.');
    process.exit(2);
  }
  const args = process.argv.slice(2);
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000 }).connect();
  try {
    const db = client.db(dbName);
    if (args[0] === '--rollback') {
      console.log(`Removed slug from ${await rollback(db, String(args[1] || '').split(','))} course(s).`);
      return;
    }
    const rows = await plan(db);
    console.table(rows.map((r) => ({ course: r.title.slice(0, 50), url: `/courses/${r.slug}`, conflict: r.conflict ? 'YES: review' : '' })));
    if (!rows.length) console.log('Every published course already has a stored slug.');
    if (args[0] !== '--apply') {
      console.log('Dry run: nothing written. Re-run with --apply to store these slugs.');
      return;
    }
    const written = await apply(db, rows);
    console.log(`Stored a slug on ${written.length} course(s). Rollback ids: ${written.join(',') || '(none)'}`);
  } finally {
    await client.close();
  }
}

module.exports = { apply, plan, rollback };

if (require.main === module) main().catch((e) => { console.error(e && e.name ? e.name : 'Error', e && e.message ? String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : ''); process.exit(1); });
