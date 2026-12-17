#!/usr/bin/env node
'use strict';

/**
 * Sets the branded course covers (public/images/course-covers/<slug>.webp, December 2026) as the
 * cover of each PUBLISHED course whose public slug has one. Deploy the images first: the site must
 * serve /images/course-covers/<slug>.webp before a course points at it.
 *
 *   COURSE_COVERS_MONGO_URI=<connection string> COURSE_COVERS_DB=Forex_elearning node scripts/course-covers.js
 *       dry run (default): lists each course, its cover now and the new cover. No writes.
 *   ... node scripts/course-covers.js --apply
 *       writes `thumbnail` on those courses only, each guarded by the cover it had when planned;
 *       touches no other field. Prints a rollback list (course id = old cover).
 *   ... node scripts/course-covers.js --rollback <id=old,id=old,...>
 *       puts the old covers back (the list --apply printed). The old images were never deleted.
 *
 * The connection string is never printed.
 */

const fs = require('fs');
const path = require('path');
const { MongoClient, ObjectId } = require('mongodb');
const { publicCourseFilter } = require('../lib/course-lifecycle');
const { publicSlugMap } = require('../lib/course-slug');

const COVER_DIR = path.join(__dirname, '..', 'public', 'images', 'course-covers');
const coverPath = (slug) => `/images/course-covers/${slug}.webp`;

/** The slugs that have a branded cover in the repository. */
function coverSlugs(dir = COVER_DIR) {
  return new Set(fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5)));
}

/** Planned writes: [{ id, title, slug, from, to }] for public courses with a cover not yet set. */
async function plan(db, slugsWithCover = coverSlugs()) {
  const publicFilter = publicCourseFilter();
  const slugs = await publicSlugMap(db, { publicFilter });
  const rows = await db.collection('courses').find(publicFilter, { projection: { title: 1, thumbnail: 1 } }).toArray();
  return rows
    .map((c) => ({ id: String(c._id), title: String(c.title || ''), slug: slugs.get(String(c._id)), from: typeof c.thumbnail === 'string' ? c.thumbnail : '' }))
    .filter((r) => r.slug && slugsWithCover.has(r.slug) && r.from !== coverPath(r.slug))
    .map((r) => ({ ...r, to: coverPath(r.slug) }));
}

async function apply(db, rows) {
  const written = [];
  for (const r of rows) {
    const guard = r.from ? { thumbnail: r.from } : { $or: [{ thumbnail: { $exists: false } }, { thumbnail: null }, { thumbnail: '' }] };
    const res = await db.collection('courses').updateOne({ _id: new ObjectId(r.id), ...guard }, { $set: { thumbnail: r.to } });
    if (res.modifiedCount) written.push({ id: r.id, from: r.from });
  }
  return written;
}

/** `id=old,id=old`: restores each listed course's old cover (an empty old value removes the cover). */
async function rollback(db, list) {
  let restored = 0;
  for (const pair of String(list || '').split(',').filter(Boolean)) {
    const at = pair.indexOf('=');
    const id = pair.slice(0, at);
    const from = pair.slice(at + 1);
    if (at < 0 || !/^[a-f0-9]{24}$/i.test(id)) continue;
    const update = from ? { $set: { thumbnail: from } } : { $unset: { thumbnail: '' } };
    const res = await db.collection('courses').updateOne({ _id: new ObjectId(id), thumbnail: { $regex: '^/images/course-covers/' } }, update);
    restored += res.modifiedCount;
  }
  return restored;
}

async function main() {
  const uri = process.env.COURSE_COVERS_MONGO_URI;
  const dbName = process.env.COURSE_COVERS_DB;
  if (!uri || !dbName) {
    console.error('Set COURSE_COVERS_MONGO_URI and COURSE_COVERS_DB.');
    process.exit(2);
  }
  const args = process.argv.slice(2);
  const client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000 }).connect();
  try {
    const db = client.db(dbName);
    if (args[0] === '--rollback') {
      console.log(`Restored the old cover on ${await rollback(db, args[1])} course(s).`);
      return;
    }
    const rows = await plan(db);
    console.table(rows.map((r) => ({ course: r.title.slice(0, 44), now: r.from.slice(0, 60) || '(none)', new: r.to })));
    if (!rows.length) console.log('Every published course with a branded cover already uses it.');
    if (args[0] !== '--apply') {
      console.log('Dry run: nothing written. Re-run with --apply to set these covers.');
      return;
    }
    const written = await apply(db, rows);
    console.log(`Set the new cover on ${written.length} course(s).`);
    console.log(`Rollback: node scripts/course-covers.js --rollback ${written.map((w) => `${w.id}=${w.from}`).join(',') || '(none)'}`);
  } finally {
    await client.close();
  }
}

module.exports = { apply, plan, rollback, coverSlugs, coverPath };

if (require.main === module) main().catch((e) => { console.error(e && e.name ? e.name : 'Error', e && e.message ? String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') : ''); process.exit(1); });
