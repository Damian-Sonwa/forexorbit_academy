'use strict';

/**
 * Video credits (lib/video-credit.js, components/course/VideoCredit.tsx, /admin/video-credits).
 * No network: oEmbed is exercised with a fake fetch. No database: an in-memory stand-in.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ObjectId } = require('mongodb');
const V = require('../lib/video-credit');
const { youtubeVideoId } = require('../lib/youtube-id');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ID = 'dQw4w9WgXcQ';

// ---------------------------------------------------------------- in-memory db
function memoryDb(seed = {}) {
  const data = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, v.map((d) => ({ ...d }))]));
  const matches = (doc, filter) => Object.entries(filter || {}).every(([k, cond]) => {
    if (k === '$or') return true; // the inventory query: seeds hold only matching lessons
    const val = doc[k];
    if (cond && typeof cond === 'object' && '$in' in cond) return cond.$in.some((x) => String(x) === String(val));
    return String(val) === String(cond);
  });
  const col = (name) => {
    data[name] = data[name] || [];
    return {
      find: (filter) => ({ toArray: async () => data[name].filter((d) => matches(d, filter)).map((d) => ({ ...d })) }),
      findOne: async (filter) => { const d = data[name].find((x) => matches(x, filter)); return d ? { ...d } : null; },
      insertOne: async (doc) => { data[name].push({ ...doc }); return { insertedId: doc._id }; },
      replaceOne: async (filter, doc) => {
        const i = data[name].findIndex((x) => matches(x, filter));
        if (i >= 0) data[name][i] = { ...doc }; else data[name].push({ ...doc });
        return { acknowledged: true };
      },
    };
  };
  return { collection: col, data };
}

const response = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const OEMBED_OK = { title: 'Never Gonna Give You Up', author_name: 'Rick Astley', author_url: 'https://www.youtube.com/@RickAstleyYT', type: 'video' };

// ---------------------------------------------------------------- links
test('reads the video id from every YouTube link form and nothing else', () => {
  const ok = [
    `https://www.youtube.com/watch?v=${ID}`, `https://youtube.com/watch?v=${ID}&t=42s`, `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`, `https://youtu.be/${ID}?si=abc`, `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`, `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`,
  ];
  for (const u of ok) assert.equal(youtubeVideoId(u), ID, u);
  for (const u of ['https://vimeo.com/123', `https://evil.example/watch?v=${ID}`, `https://youtube.com.evil.example/watch?v=${ID}`, 'https://www.youtube.com/watch?v=short', 'javascript:alert(1)', '', null, 42, `https://www.youtube.com/@channel`]) {
    assert.equal(youtubeVideoId(u), null, String(u));
  }
});

test('accepts only YouTube channel addresses as channel links', () => {
  assert.equal(V.channelUrl('https://www.youtube.com/@RickAstleyYT'), 'https://www.youtube.com/@RickAstleyYT');
  assert.equal(V.channelUrl('https://youtube.com/@RickAstleyYT/'), 'https://www.youtube.com/@RickAstleyYT');
  assert.equal(V.channelUrl('https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw'), 'https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw');
  assert.equal(V.channelUrl('https://www.youtube.com/c/SomeName'), 'https://www.youtube.com/c/SomeName');
  assert.equal(V.channelUrl('https://www.youtube.com/user/SomeName'), 'https://www.youtube.com/user/SomeName');
  for (const bad of ['http://www.youtube.com/@x1y', 'https://evil.example/@channel', `https://www.youtube.com/watch?v=${ID}`, 'https://www.youtube.com/channel/notvalid', 'https://www.youtube-nocookie.com/@chan', 'https://www.youtube.com/@ab', 'not a link', null]) {
    assert.equal(V.channelUrl(bad), null, String(bad));
  }
});

// ---------------------------------------------------------------- display
test('an unknown video still has a credit to show: no name, a working original link', () => {
  const c = V.creditView(null, ID);
  assert.equal(c.creatorName, null);
  assert.equal(c.creatorChannelUrl, null);
  assert.equal(c.originalVideoUrl, `https://www.youtube.com/watch?v=${ID}`);
  assert.equal(c.status, 'needs_review');
});

test('stored values are re-checked before they are shown', () => {
  const c = V.creditView({ creatorName: '  Ann\u0000 Lee ', creatorChannelUrl: 'https://evil.example/@ann', originalVideoUrl: 'https://evil.example/x', attributionSource: 'manual', attributionVerified: true }, ID);
  assert.equal(c.creatorName, 'Ann Lee');
  assert.equal(c.creatorChannelUrl, null, 'an invalid channel link is not shown');
  assert.equal(c.originalVideoUrl, `https://www.youtube.com/watch?v=${ID}`, 'a non-YouTube original falls back to the embed');
  assert.equal(c.status, 'verified');
});

test('lookup status: unavailable only without a creator', () => {
  assert.equal(V.creditStatus({ lookup: { status: 'unavailable' } }), 'unavailable');
  assert.equal(V.creditStatus({ creatorName: 'X', attributionVerified: true, lookup: { status: 'unavailable' } }), 'verified');
  assert.equal(V.creditStatus({ lookup: { status: 'error' } }), 'needs_review');
});

// ---------------------------------------------------------------- oEmbed
test('oEmbed uses the official endpoint and reads author, channel and title', async () => {
  let called = null;
  const r = await V.fetchYouTubeOEmbed(ID, { fetchImpl: async (url, init) => { called = { url, init }; return response(200, OEMBED_OK); } });
  assert.equal(called.url, `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ID}`)}&format=json`);
  assert.equal(called.init.redirect, 'error');
  assert.deepEqual({ ...r, httpStatus: undefined }, { status: 'found', httpStatus: undefined, creatorName: 'Rick Astley', creatorChannelUrl: 'https://www.youtube.com/@RickAstleyYT', title: 'Never Gonna Give You Up' });
});

test('oEmbed: private, removed or not embeddable is unavailable; failures are errors; nothing invented', async () => {
  for (const s of [400, 401, 403, 404]) assert.equal((await V.fetchYouTubeOEmbed(ID, { fetchImpl: async () => response(s, {}) })).status, 'unavailable');
  assert.equal((await V.fetchYouTubeOEmbed(ID, { fetchImpl: async () => response(429, {}) })).status, 'error');
  assert.equal((await V.fetchYouTubeOEmbed(ID, { fetchImpl: async () => { throw new Error('offline'); } })).status, 'error');
  assert.equal((await V.fetchYouTubeOEmbed(ID, { fetchImpl: async () => response(200, { title: 'No author' }) })).status, 'error', 'no author_name, no creator');
  const odd = await V.fetchYouTubeOEmbed(ID, { fetchImpl: async () => response(200, { ...OEMBED_OK, author_url: 'https://evil.example/x' }) });
  assert.equal(odd.creatorName, 'Rick Astley');
  assert.equal(odd.creatorChannelUrl, null, 'a non-channel author_url is dropped');
  assert.equal((await V.fetchYouTubeOEmbed('bad id', { fetchImpl: async () => { throw new Error('must not call'); } })).status, 'error');
});

test('a lookup never replaces a staff or existing-data credit, but fills and refreshes oEmbed ones', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  const found = { status: 'found', creatorName: 'YouTube Name', creatorChannelUrl: 'https://www.youtube.com/@yt', title: 'T' };
  const filled = V.mergeLookup(null, ID, found, now);
  assert.equal(filled.creatorName, 'YouTube Name');
  assert.equal(filled.attributionSource, 'youtube_oembed');
  assert.equal(filled.attributionVerified, true);
  for (const source of ['manual', 'existing_metadata']) {
    const kept = V.mergeLookup({ _id: V.creditId(ID), videoId: ID, creatorName: 'Staff Name', creatorChannelUrl: null, attributionSource: source, attributionVerified: true, title: null }, ID, found, now);
    assert.equal(kept.creatorName, 'Staff Name', source);
    assert.equal(kept.attributionSource, source);
    assert.equal(kept.title, 'T', 'the official title may still be added');
  }
  const refreshed = V.mergeLookup({ ...filled, creatorName: 'Old' }, ID, found, now);
  assert.equal(refreshed.creatorName, 'YouTube Name');
  const unavailable = V.mergeLookup(null, ID, { status: 'unavailable', httpStatus: 404 }, now);
  assert.equal(unavailable.creatorName, null);
  assert.equal(V.creditStatus(unavailable), 'unavailable');
});

test('lookupCredits stores answers, keeps staff credits and audits changes', async () => {
  const OTHER = 'aaaaaaaaaaa';
  const db = memoryDb({ videoCredits: [{ _id: V.creditId(OTHER), videoId: OTHER, creatorName: 'Staff', attributionSource: 'manual', attributionVerified: true }] });
  const results = await V.lookupCredits(db, [ID, OTHER, 'bad'], { fetchImpl: async () => response(200, OEMBED_OK), actor: { userId: 'u1', role: 'admin' }, pauseMs: 0 });
  assert.equal(results.length, 2, 'invalid ids are skipped');
  assert.equal(results[0].credit.creatorName, 'Rick Astley');
  assert.equal(results[1].credit.creatorName, 'Staff');
  assert.equal(db.data.adminAuditLog.length, 1, 'only the changed credit is audited');
  assert.equal(db.data.adminAuditLog[0].entityType, 'video_credit');
});

// ---------------------------------------------------------------- staff edits
test('manual credits are checked', () => {
  assert.equal(V.checkManualCredit({ creatorName: 'A', creatorChannelUrl: 'https://evil.example/a' }, ID).field, 'creatorChannelUrl');
  assert.equal(V.checkManualCredit({ creatorName: '', creatorChannelUrl: 'https://www.youtube.com/@abc' }, ID).field, 'creatorName');
  assert.equal(V.checkManualCredit({ creatorName: 'A', originalVideoUrl: 'https://vimeo.com/1' }, ID).field, 'originalVideoUrl');
  assert.equal(V.checkManualCredit({ creatorName: 'x'.repeat(121) }, ID).field, 'creatorName');
  assert.equal(V.checkManualCredit('nope', ID).ok, false);
  const ok = V.checkManualCredit({ creatorName: ' Arsalan  Jan ', creatorChannelUrl: 'https://youtube.com/@ArsalanJan', originalVideoUrl: `https://youtu.be/${ID}` }, ID);
  assert.deepEqual(ok.value, { creatorName: 'Arsalan Jan', creatorChannelUrl: 'https://www.youtube.com/@ArsalanJan', originalVideoUrl: `https://www.youtube.com/watch?v=${ID}`, title: null });
});

test('saving a manual credit stores it, audits it, and clearing the name goes back to the placeholder', async () => {
  const db = memoryDb();
  const saved = await V.saveManualCredit(db, ID, { creatorName: 'Ann Lee', creatorChannelUrl: 'https://www.youtube.com/@AnnLee' }, { actor: { userId: 'admin1', email: 'a@x.test', role: 'superadmin' } });
  assert.equal(saved.ok, true);
  assert.equal(saved.credit.attributionSource, 'manual');
  assert.equal(saved.credit.status, 'verified');
  assert.equal(db.data.videoCredits.length, 1);
  assert.equal(db.data.adminAuditLog[0].action, 'video_credit_edit');
  assert.equal(db.data.adminAuditLog[0].actor.role, 'superadmin');
  const cleared = await V.saveManualCredit(db, ID, { creatorName: '' }, { actor: { userId: 'admin1' } });
  assert.equal(cleared.credit.creatorName, null);
  assert.equal(cleared.credit.status, 'needs_review');
  assert.equal((await V.saveManualCredit(db, 'bad', {}, { actor: { userId: 'a' } })).ok, false);
});

// ---------------------------------------------------------------- lessons
test('credits for a lesson: YouTube video blocks only, once each; a failed read gives placeholders', async () => {
  const blocks = [
    { id: 'a', type: 'video', url: `https://youtu.be/${ID}` },
    { id: 'b', type: 'video', url: `https://www.youtube.com/watch?v=${ID}` },
    { id: 'c', type: 'video', url: 'https://vimeo.com/1' },
    { id: 'd', type: 'video', assetId: 'x' },
    { id: 'e', type: 'link', url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' },
  ];
  assert.deepEqual(V.youtubeIdsInBlocks(blocks), [ID]);
  const db = memoryDb({ videoCredits: [{ _id: V.creditId(ID), videoId: ID, creatorName: 'Rick Astley', attributionSource: 'youtube_oembed', attributionVerified: true }] });
  const credits = await V.creditsForBlocks(db, blocks);
  assert.deepEqual(Object.keys(credits), [ID]);
  assert.equal(credits[ID].creatorName, 'Rick Astley');
  const broken = { collection: () => ({ find: () => ({ toArray: async () => { throw new Error('not authorized on videoCredits'); } }) }) };
  const fallback = await V.creditsForBlocks(broken, blocks);
  assert.equal(fallback[ID].creatorName, null);
  assert.equal(fallback[ID].originalVideoUrl, `https://www.youtube.com/watch?v=${ID}`);
  assert.deepEqual(await V.creditsForBlocks(db, []), {});
});

test('the inventory lists every embed, legacy videos and other providers included', async () => {
  const c1 = new ObjectId();
  const db = memoryDb({
    courses: [{ _id: c1, title: 'Fundamentals', status: 'published' }],
    lessons: [
      { _id: new ObjectId(), courseId: String(c1), title: 'Builder lesson', order: 1, blocks: [{ id: 'v1', type: 'video', url: `https://youtu.be/${ID}` }, { id: 'v2', type: 'video', assetId: 'asset1' }] },
      { _id: new ObjectId(), courseId: String(c1), title: 'Legacy lesson', order: 2, videoUrl: 'https://www.youtube.com/watch?v=ccccccccccc' },
      { _id: new ObjectId(), courseId: String(c1), title: 'Bad link', order: 3, blocks: [{ id: 'v3', type: 'video', url: 'https://www.youtube.com/watch?v=broken' }, { id: 'v4', type: 'video', url: 'https://vimeo.com/9' }] },
    ],
    videoCredits: [{ _id: V.creditId(ID), videoId: ID, creatorName: 'Rick Astley', attributionSource: 'youtube_oembed', attributionVerified: true }],
  });
  const inv = await V.videoInventory(db);
  assert.equal(inv.rows.length, 5);
  assert.equal(inv.totals.youtubeVideos, 2);
  assert.equal(inv.totals.verified, 1);
  assert.equal(inv.totals.automatic, 1);
  assert.equal(inv.totals.needsReview, 1);
  assert.equal(inv.totals.invalidLinks, 1);
  assert.equal(inv.totals.otherProviders, 2);
  assert.ok(inv.rows.some((r) => r.blockId === 'legacyvideo' && r.status === 'needs_review'));
  assert.ok(inv.rows.some((r) => r.provider === 'uploaded' && r.url === null), 'uploaded files never expose their stored address');
});

// ---------------------------------------------------------------- wiring
test('the box renders under every YouTube video, for every lesson view', () => {
  const blocks = read('components/course/LessonBlocks.tsx');
  assert.match(blocks, /const youtubeId = uploaded \? null : youtubeVideoId\(url\);/);
  assert.match(blocks, /\{youtubeId && <VideoCreditBox videoId=\{youtubeId\} \/>\}\s*\{block\.caption/);
  const box = read('components/course/VideoCredit.tsx');
  assert.match(box, /Educational content by/);
  assert.match(box, /the original video creator/);
  assert.match(box, /Originally published on YouTube/);
  assert.equal((box.match(/target="_blank" rel="noopener noreferrer"/g) || []).length, 2, 'both external links open safely');
  assert.match(read('pages/courses/[id]/lessons/[lessonId].tsx'), /<VideoCreditsProvider credits=\{displayLesson\.videoCredits\} canEdit=\{user\?\.role === 'admin' \|\| user\?\.role === 'superadmin'\}>/);
  for (const p of ['pages/saved.tsx', 'pages/builder/[courseId].tsx', 'pages/builder/[courseId]/preview.tsx']) {
    const src = read(p);
    assert.match(src, /<VideoCreditsProvider credits=/, p);
    assert.doesNotMatch(src, /canEdit/, `${p} never edits credits`);
  }
});

test('credit editing and lookups are for admins and the Super Admin only', () => {
  assert.match(read('pages/api/admin/video-credits/[videoId].ts'), /withAuth\(handler, \['admin', 'superadmin'\]\)/);
  assert.match(read('pages/api/admin/video-credits/lookup.ts'), /withAuth\(handler, \['admin', 'superadmin'\]\)/);
  assert.match(read('pages/api/admin/video-credits/index.ts'), /adminRoute\(/);
  assert.match(read('pages/api/lessons/[id].ts'), /record\.videoCredits = await creditsForBlocks\(db, lessonBlocks\(record\)\)/);
});

test('the app role may use videoCredits; the audit page can filter credit changes', () => {
  assert.ok(require('../lib/app-database-role').READ_WRITE_COLLECTIONS.includes('videoCredits'));
  assert.ok(require('../lib/admin-portal').AUDIT_TYPES.includes('video_credit'));
  assert.match(read('pages/admin/audit.tsx'), /\['video_credit', 'Video credits'\]/);
});
