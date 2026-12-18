#!/usr/bin/env node
'use strict';

/**
 * Video credit audit (lib/video-credit.js): every video every lesson embeds, and who published each
 * YouTube video.
 *
 *   VIDEO_CREDITS_MONGO_URI=<connection string> VIDEO_CREDITS_DB=Forex_elearning node scripts/video-credits.js
 *       inventory only (default): course, lesson, video, stored credit and status. Read-only.
 *   ... node scripts/video-credits.js --lookup
 *       also asks YouTube's official oEmbed endpoint about each YouTube video without a creator and
 *       prints what it answered. Still read-only: nothing is stored.
 *   ... node scripts/video-credits.js --lookup --apply
 *       stores those answers in videoCredits. Credits entered by staff or taken from existing data
 *       are never replaced; unavailable videos are marked as such. Needs the app role to include
 *       videoCredits (scripts/atlas-role.js) or an operator account.
 *   --csv <file>   also writes the inventory (after any lookup) as CSV.
 *
 * Nothing is guessed: a creator comes only from stored data, YouTube's oEmbed answer, or staff
 * (/admin/video-credits). The connection string is never printed.
 */

const fs = require('fs');
const { MongoClient } = require('mongodb');
const V = require('../lib/video-credit');

const args = process.argv.slice(2);
const LOOKUP = args.includes('--lookup');
const APPLY = args.includes('--apply');
const csvAt = args.indexOf('--csv');
const CSV = csvAt >= 0 ? args[csvAt + 1] : null;

const STATUS_TEXT = { verified: 'Verified', needs_review: 'Needs manual review', unavailable: 'Unavailable', invalid_link: 'Link not readable', not_youtube: 'Not YouTube' };
const SOURCE_TEXT = { youtube_oembed: 'YouTube metadata', manual: 'Manual', existing_metadata: 'Existing data' };

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const uri = process.env.VIDEO_CREDITS_MONGO_URI;
  const dbName = process.env.VIDEO_CREDITS_DB;
  if (!uri || !dbName) {
    console.error('Set VIDEO_CREDITS_MONGO_URI and VIDEO_CREDITS_DB.');
    process.exit(2);
  }
  if (APPLY && !LOOKUP) {
    console.error('--apply only stores YouTube lookups; use it with --lookup.');
    process.exit(2);
  }
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db(dbName);
    let inv = await V.videoInventory(db);

    if (LOOKUP) {
      const ids = [...new Set(inv.rows.filter((r) => r.videoId && !(r.credit && r.credit.creatorName)).map((r) => r.videoId))];
      console.log(`Asking YouTube oEmbed about ${ids.length} video(s) without a creator${APPLY ? ' and storing the answers' : ' (dry run: nothing stored)'}…`);
      const answers = new Map();
      for (const id of ids) {
        answers.set(id, await V.fetchYouTubeOEmbed(id));
        await new Promise((r) => setTimeout(r, 200));
      }
      if (APPLY) {
        const now = new Date();
        for (const [id, lookup] of answers) {
          const existing = await db.collection(V.COLLECTION).findOne({ _id: V.creditId(id) });
          const next = V.mergeLookup(existing, id, lookup, now);
          next.updatedBy = { via: 'scripts/video-credits.js' };
          await db.collection(V.COLLECTION).replaceOne({ _id: next._id }, next, { upsert: true });
        }
        inv = await V.videoInventory(db);
      } else {
        // Show what --apply would store, without writing.
        for (const row of inv.rows) {
          const a = row.videoId && answers.get(row.videoId);
          if (!a) continue;
          const preview = V.mergeLookup(null, row.videoId, a, new Date());
          row.credit = V.creditView(preview, row.videoId);
          row.status = row.credit.status;
          row.lookup = a.status;
        }
      }
    }

    const rows = inv.rows;
    console.log('');
    for (const r of rows) {
      const c = r.credit;
      console.log([
        r.courseTitle, r.lessonTitle,
        c && c.title ? c.title : '-',
        r.url || '(uploaded file)',
        c && c.creatorName ? c.creatorName : 'Unknown',
        c && c.creatorChannelUrl ? c.creatorChannelUrl : 'unavailable',
        c && c.attributionSource ? SOURCE_TEXT[c.attributionSource] : '-',
        STATUS_TEXT[r.status] || r.status,
      ].join(' | '));
    }
    const yt = rows.filter((r) => r.provider === 'youtube');
    const distinct = [...new Set(yt.map((r) => r.videoId).filter(Boolean))];
    const statusOf = (id) => (yt.find((r) => r.videoId === id) || {}).status;
    console.log('');
    console.log(`Video embeds: ${rows.length} (${yt.length} YouTube, ${rows.length - yt.length} other)`);
    console.log(`Distinct YouTube videos: ${distinct.length}`);
    console.log(`  verified: ${distinct.filter((id) => statusOf(id) === 'verified').length}`);
    console.log(`  needs manual review: ${distinct.filter((id) => statusOf(id) === 'needs_review').length}`);
    console.log(`  unavailable: ${distinct.filter((id) => statusOf(id) === 'unavailable').length}`);
    console.log(`  unreadable YouTube links: ${yt.filter((r) => !r.videoId).length}`);

    if (CSV) {
      const head = ['Course', 'Lesson', 'Video title', 'YouTube URL', 'Creator', 'Channel URL', 'Attribution source', 'Status'];
      const lines = rows.filter((r) => r.provider === 'youtube').map((r) => {
        const c = r.credit;
        return [r.courseTitle, r.lessonTitle, c && c.title, r.url, c && c.creatorName ? c.creatorName : 'Unknown', c && c.creatorChannelUrl ? c.creatorChannelUrl : 'unavailable', c && c.attributionSource ? SOURCE_TEXT[c.attributionSource] : '', STATUS_TEXT[r.status] || r.status].map(csvCell).join(',');
      });
      fs.writeFileSync(CSV, [head.join(','), ...lines].join('\n') + '\n');
      console.log(`CSV written: ${CSV}`);
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Video credit audit failed:', String(err && err.message ? err.message : err).replace(/mongodb(\+srv)?:\/\/[^@\s]+@/g, 'mongodb://***@'));
  process.exit(1);
});
