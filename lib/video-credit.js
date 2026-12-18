'use strict';

/**
 * Video credits: who made a third-party YouTube video that a lesson embeds.
 *
 * Lesson videos are `video` blocks (lib/course-content.js) or, for lessons saved before the course
 * builder, the lesson's `videoUrl` (shown as a video block by legacyBlocks()). Neither stores any
 * creator information, so credits live in their own collection, one record per YouTube video:
 *
 *   videoCredits  _id 'youtube:<videoId>'
 *     provider            'youtube'
 *     videoId             the 11-character YouTube id
 *     title               video title (from YouTube oEmbed or entered by staff), or null
 *     creatorName         the publishing channel's name, or null while unknown
 *     creatorChannelUrl   https://www.youtube.com/@handle | /channel/<id> | /c/<name> | /user/<name>, or null
 *     originalVideoUrl    the video on YouTube (canonical watch link unless staff corrected it)
 *     attributionSource   'existing_metadata' | 'youtube_oembed' | 'manual' | null
 *     attributionVerified true when the name came from YouTube's own oEmbed answer or from staff
 *     lookup              { status: 'found' | 'unavailable' | 'error', httpStatus, checkedAt } of the last oEmbed call
 *     updatedAt, updatedBy
 *
 * Keyed by video, not by lesson: the same video used in two lessons is credited once, and no lesson
 * write path (builder autosave, AI apply, duplication, the older instructor editor) can lose a
 * credit, because none of them touches this collection.
 *
 * Rules (owner brief):
 *  - Creators come from existing data, then YouTube's official oEmbed endpoint, then staff. Nothing
 *    is guessed: never from the title, the thumbnail or the person on screen; no page scraping.
 *  - oEmbed never overwrites a credit that staff entered or that came from existing data.
 *  - When the creator is unknown the lesson still shows the credit box with a neutral placeholder.
 */

const COLLECTION = 'videoCredits';
const SOURCES = Object.freeze(['existing_metadata', 'youtube_oembed', 'manual']);
const LIMITS = Object.freeze({ name: 120, title: 300, url: 500 });
const OEMBED_ENDPOINT = 'https://www.youtube.com/oembed';
const OEMBED_TIMEOUT_MS = 8000;

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

const { VIDEO_ID: ID, parseHttpUrl: parseUrl, isYouTubeHost, youtubeVideoId, canonicalWatchUrl } = require('./youtube-id');

/**
 * A YouTube channel link in a fixed form, or null. Only channel addresses on youtube.com are
 * accepted, so a credit never links anywhere else.
 */
function channelUrl(raw) {
  const url = parseUrl(raw);
  if (!url || url.protocol !== 'https:' || !isYouTubeHost(url.hostname) || url.hostname.toLowerCase().includes('nocookie')) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length === 1 && /^@[A-Za-z0-9._-]{3,100}$/.test(parts[0])) return `https://www.youtube.com/${parts[0]}`;
  if (parts.length === 2 && parts[0] === 'channel' && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1])) return `https://www.youtube.com/channel/${parts[1]}`;
  if (parts.length === 2 && (parts[0] === 'c' || parts[0] === 'user') && /^[A-Za-z0-9._-]{1,100}$/.test(parts[1])) return `https://www.youtube.com/${parts[0]}/${parts[1]}`;
  return null;
}

function creditId(videoId) {
  return `youtube:${videoId}`;
}

function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : null;
}

// ---------------------------------------------------------------------------
// What a lesson shows
// ---------------------------------------------------------------------------

/**
 * Status of a credit for the audit and the admin page:
 *   verified      a creator name from YouTube oEmbed, staff, or reliable existing data
 *   unavailable   YouTube says the video is private, removed or not embeddable, and staff added nothing
 *   needs_review  no creator yet (never looked up, or the lookup failed)
 */
function creditStatus(record) {
  if (record && record.creatorName && record.attributionVerified) return 'verified';
  if (record && record.creatorName) return 'needs_review';
  if (record && record.lookup && record.lookup.status === 'unavailable') return 'unavailable';
  return 'needs_review';
}

/**
 * The credit a lesson renders for one YouTube video. Always returns something to show: an unknown
 * creator is null (the box then reads "Original video creator"), and the original video link falls
 * back to the embedded video's own watch page.
 */
function creditView(record, videoId) {
  const r = record || {};
  const original = youtubeVideoId(r.originalVideoUrl) ? r.originalVideoUrl : canonicalWatchUrl(videoId);
  return {
    videoId,
    title: cleanText(r.title, LIMITS.title),
    creatorName: cleanText(r.creatorName, LIMITS.name),
    creatorChannelUrl: channelUrl(r.creatorChannelUrl),
    originalVideoUrl: original,
    attributionSource: SOURCES.includes(r.attributionSource) ? r.attributionSource : null,
    attributionVerified: r.attributionVerified === true,
    status: creditStatus(r),
  };
}

/** YouTube video ids embedded by these blocks (video blocks with a YouTube link), in order, once each. */
function youtubeIdsInBlocks(blocks) {
  const ids = [];
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b || b.type !== 'video' || typeof b.url !== 'string') continue;
    const id = youtubeVideoId(b.url);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Credits for the YouTube videos in a lesson's blocks, keyed by video id. A database failure (for
 * example the app role not yet granted this collection) yields placeholders, never an error: the
 * lesson must still open.
 */
async function creditsForBlocks(db, blocks) {
  const ids = youtubeIdsInBlocks(blocks);
  if (!ids.length) return {};
  let records = [];
  try {
    records = await db.collection(COLLECTION).find({ _id: { $in: ids.map(creditId) } }).toArray();
  } catch {
    console.error(JSON.stringify({ event: 'videoCreditRead', result: 'failed' }));
    records = [];
  }
  const byId = new Map(records.map((r) => [r.videoId, r]));
  return Object.fromEntries(ids.map((id) => [id, creditView(byId.get(id), id)]));
}

// ---------------------------------------------------------------------------
// YouTube oEmbed (official endpoint only)
// ---------------------------------------------------------------------------

/** The fields we take from an oEmbed answer. A missing or malformed author yields no creator. */
function parseOEmbed(body) {
  if (!body || typeof body !== 'object') return null;
  const creatorName = cleanText(body.author_name, LIMITS.name);
  const title = cleanText(body.title, LIMITS.title);
  // author_url is the channel page; anything that is not a YouTube channel link is dropped.
  const creatorChannelUrl = channelUrl(body.author_url);
  return { creatorName, creatorChannelUrl, title };
}

/**
 * Ask YouTube's official oEmbed endpoint about one video.
 *   { status: 'found', creatorName, creatorChannelUrl, title, httpStatus }
 *   { status: 'unavailable', httpStatus }  no such video, private, removed, or embedding disabled (400/401/403/404)
 *   { status: 'error', httpStatus? }       network failure, timeout, rate limit or bad answer
 */
async function fetchYouTubeOEmbed(videoId, { fetchImpl = globalThis.fetch, timeoutMs = OEMBED_TIMEOUT_MS } = {}) {
  if (!ID.test(String(videoId || ''))) return { status: 'error' };
  const url = `${OEMBED_ENDPOINT}?url=${encodeURIComponent(canonicalWatchUrl(videoId))}&format=json`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, { headers: { Accept: 'application/json' }, redirect: 'error', signal: controller ? controller.signal : undefined });
    // We always send a well-formed watch link, so 400 means YouTube has no such video; 401 and 403:
    // private or embedding disabled; 404: removed.
    if ([400, 401, 403, 404].includes(res.status)) return { status: 'unavailable', httpStatus: res.status };
    if (!res.ok) return { status: 'error', httpStatus: res.status };
    const parsed = parseOEmbed(await res.json());
    if (!parsed || !parsed.creatorName) return { status: 'error', httpStatus: res.status };
    return { status: 'found', httpStatus: res.status, ...parsed };
  } catch {
    return { status: 'error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The record after an oEmbed lookup, or null when nothing should change.
 * Staff and existing-data credits are never replaced; an earlier oEmbed credit is refreshed; an
 * unknown creator is filled in. The lookup outcome itself is always recorded.
 */
function mergeLookup(existing, videoId, lookup, now) {
  const base = existing || {
    _id: creditId(videoId), provider: 'youtube', videoId,
    title: null, creatorName: null, creatorChannelUrl: null, originalVideoUrl: canonicalWatchUrl(videoId),
    attributionSource: null, attributionVerified: false,
  };
  const next = { ...base, lookup: { status: lookup.status, httpStatus: lookup.httpStatus || null, checkedAt: now } };
  const protectedCredit = base.creatorName && (base.attributionSource === 'manual' || base.attributionSource === 'existing_metadata');
  if (lookup.status === 'found' && !protectedCredit) {
    next.creatorName = lookup.creatorName;
    next.creatorChannelUrl = lookup.creatorChannelUrl;
    next.title = lookup.title || base.title;
    next.attributionSource = 'youtube_oembed';
    next.attributionVerified = true;
  } else if (lookup.status === 'found' && !base.title && lookup.title) {
    // A protected credit may still gain the official title; the creator is left alone.
    next.title = lookup.title;
  }
  next.updatedAt = now;
  return next;
}

/**
 * Look up the given videos on YouTube and store what may be stored. Sequential with a small pause,
 * to stay polite to YouTube. Returns one outcome per video.
 */
async function lookupCredits(db, videoIds, { fetchImpl, actor, now = () => new Date(), pauseMs = 150 } = {}) {
  const ids = [...new Set((Array.isArray(videoIds) ? videoIds : []).filter((id) => ID.test(String(id))))].slice(0, 50);
  const results = [];
  for (const id of ids) {
    const existing = await db.collection(COLLECTION).findOne({ _id: creditId(id) });
    const lookup = await fetchYouTubeOEmbed(id, { fetchImpl });
    const at = now();
    const next = mergeLookup(existing, id, lookup, at);
    next.updatedBy = actor ? { userId: String(actor.userId), via: 'youtube_oembed' } : { via: 'youtube_oembed' };
    await db.collection(COLLECTION).replaceOne({ _id: next._id }, next, { upsert: true });
    const changedCredit = !existing || existing.creatorName !== next.creatorName || existing.creatorChannelUrl !== next.creatorChannelUrl;
    if (changedCredit && actor) await appendCreditAudit(db, { videoId: id, action: 'video_credit_lookup', before: existing, after: next, actor, now: at });
    results.push({ videoId: id, lookup: lookup.status, credit: creditView(next, id) });
    if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return results;
}

// ---------------------------------------------------------------------------
// Staff edits
// ---------------------------------------------------------------------------

function refuse(error, field) {
  return { ok: false, status: 400, error, field };
}

/**
 * A staff edit, checked. Empty name means "unknown" (the placeholder shows). A channel link must be
 * a YouTube channel address; the original video must be a YouTube video link.
 */
function checkManualCredit(input, videoId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return refuse('Send the credit as an object.');
  const nameRaw = typeof input.creatorName === 'string' ? input.creatorName : '';
  if (nameRaw.length > LIMITS.name) return refuse(`Keep the creator name under ${LIMITS.name} characters.`, 'creatorName');
  const creatorName = cleanText(nameRaw, LIMITS.name);
  const channelRaw = typeof input.creatorChannelUrl === 'string' ? input.creatorChannelUrl.trim() : '';
  const creatorChannelUrl = channelRaw ? channelUrl(channelRaw) : null;
  if (channelRaw && !creatorChannelUrl) return refuse('Enter a YouTube channel link, such as https://www.youtube.com/@channelname.', 'creatorChannelUrl');
  if (creatorChannelUrl && !creatorName) return refuse('Add the creator name for this channel link.', 'creatorName');
  const originalRaw = typeof input.originalVideoUrl === 'string' ? input.originalVideoUrl.trim() : '';
  const originalId = originalRaw ? youtubeVideoId(originalRaw) : videoId;
  if (originalRaw && !originalId) return refuse('Enter a YouTube video link for the original video.', 'originalVideoUrl');
  const titleRaw = typeof input.title === 'string' ? input.title : '';
  if (titleRaw.length > LIMITS.title) return refuse(`Keep the title under ${LIMITS.title} characters.`, 'title');
  return {
    ok: true,
    value: { creatorName, creatorChannelUrl, originalVideoUrl: canonicalWatchUrl(originalId), title: cleanText(titleRaw, LIMITS.title) },
  };
}

async function appendCreditAudit(db, { videoId, action, before, after, actor, now }) {
  const pick = (r) => (r ? { creatorName: r.creatorName || null, creatorChannelUrl: r.creatorChannelUrl || null, originalVideoUrl: r.originalVideoUrl || null, attributionSource: r.attributionSource || null } : null);
  try {
    await db.collection('adminAuditLog').insertOne({
      entityType: 'video_credit',
      entityId: creditId(videoId),
      reference: videoId,
      action,
      reason: '',
      before: pick(before),
      after: pick(after),
      actor: { userId: String(actor.userId), email: typeof actor.email === 'string' ? actor.email : null, role: typeof actor.role === 'string' ? actor.role : null },
      createdAt: now,
    });
  } catch {
    // The credit is saved; a missing audit row is logged, never a failed save.
    console.error(JSON.stringify({ event: 'videoCreditAudit', result: 'failed' }));
  }
}

/** Save a staff credit for one video (source 'manual'). */
async function saveManualCredit(db, videoId, input, { actor, now = new Date() } = {}) {
  if (!ID.test(String(videoId || ''))) return { ok: false, status: 400, error: 'This is not a YouTube video id.' };
  const checked = checkManualCredit(input, videoId);
  if (!checked.ok) return checked;
  const existing = await db.collection(COLLECTION).findOne({ _id: creditId(videoId) });
  const { creatorName, creatorChannelUrl, originalVideoUrl, title } = checked.value;
  const next = {
    _id: creditId(videoId), provider: 'youtube', videoId,
    title: title || (existing && existing.title) || null,
    creatorName, creatorChannelUrl, originalVideoUrl,
    // Clearing the name returns the video to "needs review"; a named credit from staff is verified.
    attributionSource: creatorName ? 'manual' : null,
    attributionVerified: Boolean(creatorName),
    lookup: existing && existing.lookup ? existing.lookup : null,
    updatedAt: now,
    updatedBy: { userId: String(actor.userId), via: 'manual' },
  };
  await db.collection(COLLECTION).replaceOne({ _id: next._id }, next, { upsert: true });
  await appendCreditAudit(db, { videoId, action: 'video_credit_edit', before: existing, after: next, actor, now });
  return { ok: true, credit: creditView(next, videoId) };
}

// ---------------------------------------------------------------------------
// Inventory (admin page and the audit script)
// ---------------------------------------------------------------------------

const INVENTORY_LESSON_PROJECTION = Object.freeze({ title: 1, courseId: 1, order: 1, videoUrl: 1, 'blocks.type': 1, 'blocks.url': 1, 'blocks.id': 1, 'blocks.assetId': 1 });

/** The embedded videos of one lesson: builder blocks, or the legacy videoUrl. */
function lessonVideoRefs(lesson) {
  if (Array.isArray(lesson.blocks)) {
    return lesson.blocks.filter((b) => b && b.type === 'video').map((b) => ({ blockId: b.id || null, url: typeof b.url === 'string' ? b.url : '', uploaded: Boolean(b.assetId) }));
  }
  return typeof lesson.videoUrl === 'string' && lesson.videoUrl.trim() ? [{ blockId: 'legacyvideo', url: lesson.videoUrl.trim(), uploaded: false }] : [];
}

function providerOf(url) {
  const parsed = parseUrl(url);
  if (!parsed) return 'none';
  const h = parsed.hostname.toLowerCase();
  if (h === 'youtu.be' || isYouTubeHost(h)) return 'youtube';
  if (h === 'vimeo.com' || h.endsWith('.vimeo.com')) return 'vimeo';
  return 'other';
}

/**
 * Every video every lesson embeds, with its course, lesson and credit. YouTube links whose id
 * cannot be read are listed too (status 'invalid_link'), so nothing is silently left out.
 */
async function videoInventory(db) {
  const { ObjectId } = require('mongodb');
  const lessons = await db.collection('lessons')
    .find({ $or: [{ 'blocks.type': 'video' }, { videoUrl: { $type: 'string', $ne: '' } }] }, { projection: INVENTORY_LESSON_PROJECTION })
    .toArray();
  const courseIds = [...new Set(lessons.map((l) => String(l.courseId || '')))].filter((id) => /^[a-f0-9]{24}$/i.test(id));
  const courses = courseIds.length
    ? await db.collection('courses').find({ _id: { $in: courseIds.map((id) => new ObjectId(id)) } }, { projection: { title: 1, status: 1 } }).toArray()
    : [];
  const courseById = new Map(courses.map((c) => [String(c._id), c]));
  const rows = [];
  for (const lesson of lessons) {
    for (const ref of lessonVideoRefs(lesson)) {
      const course = courseById.get(String(lesson.courseId || ''));
      rows.push({
        courseId: String(lesson.courseId || ''),
        courseTitle: course && typeof course.title === 'string' ? course.title : '(course not found)',
        courseStatus: course && typeof course.status === 'string' ? course.status : null,
        lessonId: String(lesson._id),
        lessonTitle: typeof lesson.title === 'string' ? lesson.title : '',
        lessonOrder: Number.isFinite(lesson.order) ? lesson.order : null,
        blockId: ref.blockId,
        url: ref.uploaded ? null : ref.url,
        provider: ref.uploaded ? 'uploaded' : providerOf(ref.url),
        videoId: ref.uploaded ? null : youtubeVideoId(ref.url),
      });
    }
  }
  const ids = [...new Set(rows.map((r) => r.videoId).filter(Boolean))];
  let records = [];
  try {
    records = ids.length ? await db.collection(COLLECTION).find({ _id: { $in: ids.map(creditId) } }).toArray() : [];
  } catch {
    records = [];
  }
  const recordById = new Map(records.map((r) => [r.videoId, r]));
  for (const row of rows) {
    if (row.provider !== 'youtube') { row.credit = null; row.status = 'not_youtube'; continue; }
    if (!row.videoId) { row.credit = null; row.status = 'invalid_link'; continue; }
    const record = recordById.get(row.videoId);
    row.credit = creditView(record, row.videoId);
    row.lookup = record && record.lookup ? record.lookup.status : null;
    row.status = row.credit.status;
  }
  rows.sort((a, b) => a.courseTitle.localeCompare(b.courseTitle) || (a.lessonOrder ?? 0) - (b.lessonOrder ?? 0));
  const youtube = rows.filter((r) => r.provider === 'youtube');
  const distinct = [...new Set(youtube.map((r) => r.videoId).filter(Boolean))];
  const statusOf = (id) => (youtube.find((r) => r.videoId === id) || {}).status;
  return {
    rows,
    totals: {
      embeds: rows.length,
      youtubeEmbeds: youtube.length,
      youtubeVideos: distinct.length,
      verified: distinct.filter((id) => statusOf(id) === 'verified').length,
      automatic: distinct.filter((id) => { const r = recordById.get(id); return r && r.attributionSource === 'youtube_oembed' && r.creatorName; }).length,
      manual: distinct.filter((id) => { const r = recordById.get(id); return r && r.attributionSource === 'manual' && r.creatorName; }).length,
      needsReview: distinct.filter((id) => statusOf(id) === 'needs_review').length,
      unavailable: distinct.filter((id) => statusOf(id) === 'unavailable').length,
      invalidLinks: youtube.filter((r) => !r.videoId).length,
      otherProviders: rows.filter((r) => r.provider !== 'youtube').length,
    },
  };
}

module.exports = {
  COLLECTION,
  SOURCES,
  LIMITS,
  youtubeVideoId,
  canonicalWatchUrl,
  channelUrl,
  creditId,
  creditStatus,
  creditView,
  youtubeIdsInBlocks,
  creditsForBlocks,
  parseOEmbed,
  fetchYouTubeOEmbed,
  mergeLookup,
  lookupCredits,
  checkManualCredit,
  saveManualCredit,
  lessonVideoRefs,
  videoInventory,
};
