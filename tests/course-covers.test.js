'use strict';

/**
 * Branded course covers (December 2026): the image files and scripts/course-covers.js, which points
 * each published course at its cover. The database is a small in-memory stand-in.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ObjectId } = require('mongodb');
const covers = require('../scripts/course-covers');

const ROOT = path.join(__dirname, '..');
const SLUGS = ['how-to-spot-forex-scams', 'forex-trading-fundamentals', 'technical-basics', 'technical-analysis', 'trading-strategies', 'algorithmic-trading-and-automation', 'professional-forex-trading'];

function webpSize(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
}

/** Just enough of a Db for the script: find (projection ignored) and updateOne with simple guards. */
function fakeDb(docs) {
  const matches = (doc, q) => Object.entries(q).every(([k, v]) => {
    if (k === '$or') return v.some((alt) => matches(doc, alt));
    if (k === '_id') return String(doc._id) === String(v);
    if (v && typeof v === 'object' && '$exists' in v) return (doc[k] !== undefined) === v.$exists;
    if (v && typeof v === 'object' && '$regex' in v) return typeof doc[k] === 'string' && new RegExp(v.$regex).test(doc[k]);
    return doc[k] === v;
  });
  const col = {
    find: () => { const cursor = { limit: () => cursor, toArray: async () => docs.map((d) => ({ ...d })) }; return cursor; },
    updateOne: async (q, u) => {
      const doc = docs.find((d) => matches(d, q));
      if (!doc) return { modifiedCount: 0 };
      if (u.$set) Object.assign(doc, u.$set);
      if (u.$unset) for (const k of Object.keys(u.$unset)) delete doc[k];
      return { modifiedCount: 1 };
    },
  };
  return { collection: () => col };
}

test('course covers: one 1600x1000 WebP per published course, small enough for a card', () => {
  assert.deepEqual([...covers.coverSlugs()].sort(), [...SLUGS].sort());
  for (const slug of SLUGS) {
    const file = path.join(ROOT, 'public/images/course-covers', `${slug}.webp`);
    assert.deepEqual(webpSize(file), [1600, 1000], slug);
    assert.ok(fs.statSync(file).size < 120 * 1024, `${slug} stays under 120 KB`);
  }
});

test('course-covers script: dry run by default, guarded writes, and a rollback that restores the old cover', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/course-covers.js'), 'utf8');
  assert.match(src, /if \(args\[0\] !== '--apply'\) \{\s*console\.log\('Dry run: nothing written/);
  assert.ok(src.includes(String.raw`.replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>')`), 'the connection string is never printed');

  const scams = { _id: new ObjectId(), title: 'How to Spot Forex Scams', status: 'published', thumbnail: '/api/course-images/eab8c02138cbb0a60ea115da027610e0.png' };
  const basics = { _id: new ObjectId(), title: 'Technical Basics', status: 'published' };
  const other = { _id: new ObjectId(), title: 'A Course Without A Cover', status: 'published', thumbnail: '/api/course-images/x.webp' };
  const db = fakeDb([scams, basics, other]);

  const rows = await covers.plan(db);
  assert.deepEqual(rows.map((r) => [r.slug, r.from, r.to]), [
    ['how-to-spot-forex-scams', scams.thumbnail, '/images/course-covers/how-to-spot-forex-scams.webp'],
    ['technical-basics', '', '/images/course-covers/technical-basics.webp'],
  ]);

  const written = await covers.apply(db, rows);
  assert.equal(written.length, 2);
  assert.equal(scams.thumbnail, '/images/course-covers/how-to-spot-forex-scams.webp');
  assert.equal(basics.thumbnail, '/images/course-covers/technical-basics.webp');
  assert.equal(other.thumbnail, '/api/course-images/x.webp', 'a course without a branded cover is untouched');
  assert.deepEqual(await covers.plan(db), [], 'a second run has nothing to do');

  // A cover changed by an instructor after planning is not overwritten.
  const stale = [{ id: String(other._id), from: '/api/course-images/old.webp', to: '/images/course-covers/x.webp' }];
  assert.deepEqual(await covers.apply(db, stale), []);

  const list = written.map((w) => `${w.id}=${w.from}`).join(',');
  assert.equal(await covers.rollback(db, list), 2);
  assert.equal(scams.thumbnail, '/api/course-images/eab8c02138cbb0a60ea115da027610e0.png');
  assert.equal('thumbnail' in basics, false);
});
