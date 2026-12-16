'use strict';

/**
 * IndexNow (https://www.indexnow.org): tells Bing, Yandex, Seznam, Naver and the other participating
 * search engines that a public URL was added, changed or removed, so they can recrawl it without
 * waiting. Bing's index also feeds several AI search products.
 *
 * Setup (owner, docs/audits/FOREXORBIT_INDEXNOW_AND_LLMS_TXT.md):
 *   INDEXNOW_KEY   8-128 characters of a-z, A-Z, 0-9 or "-". Served as plain text at
 *                  /indexnow-key.txt (KEY_PATH), which every submission names as its keyLocation,
 *                  so the search engine can confirm the site owns the key.
 * With no valid key, or outside production, nothing is ever sent: development and tests can never
 * ping search engines about production URLs.
 *
 * Only URLs on the canonical origin (lib/seo.js SITE_ORIGIN) are submitted, never a private path.
 * Submissions never throw and never block the request that caused them.
 */

const { SITE_ORIGIN, PRIVATE_PREFIXES } = require('./seo');
const { coursePathSegment } = require('./course-slug');

const ENDPOINT = 'https://api.indexnow.org/indexnow';
const KEY_PATH = '/indexnow-key.txt';
const KEY_PATTERN = /^[a-zA-Z0-9-]{8,128}$/;
const MAX_URLS = 10000;
const TIMEOUT_MS = 8000;

/** The configured key, or null when it is missing or not a valid IndexNow key. */
function indexNowKey(env = process.env) {
  const key = typeof env.INDEXNOW_KEY === 'string' ? env.INDEXNOW_KEY.trim() : '';
  return KEY_PATTERN.test(key) ? key : null;
}

/** Submissions are sent only in production, with a valid key. */
function indexNowEnabled(env = process.env) {
  return env.NODE_ENV === 'production' && Boolean(indexNowKey(env));
}

function isPrivatePath(pathname) {
  return PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) || /^\/courses\/[^/]+\/lessons(\/|$)/.test(pathname);
}

/** Absolute, de-duplicated public URLs on the canonical origin; anything else is dropped. */
function publicUrls(urls, origin = SITE_ORIGIN) {
  const host = new URL(origin).host;
  const out = new Set();
  for (const raw of urls || []) {
    let u;
    try { u = new URL(String(raw), origin); } catch { continue; }
    if (u.protocol !== 'https:' || u.host !== host || isPrivatePath(u.pathname)) continue;
    u.hash = '';
    out.add(u.toString());
    if (out.size >= MAX_URLS) break;
  }
  return [...out];
}

/** The JSON body of an IndexNow submission. */
function submissionBody(urls, key, origin = SITE_ORIGIN) {
  return { host: new URL(origin).host, key, keyLocation: `${origin}${KEY_PATH}`, urlList: publicUrls(urls, origin) };
}

/**
 * POST the URLs to IndexNow. Resolves { sent, status?, reason? }; never rejects.
 * IndexNow answers 200 or 202 when it accepts a submission.
 */
async function submitToIndexNow(urls, { env = process.env, fetchImpl = globalThis.fetch, origin = SITE_ORIGIN, force = false } = {}) {
  const key = indexNowKey(env);
  if (!key) return { sent: false, reason: 'no_key' };
  if (!force && !indexNowEnabled(env)) return { sent: false, reason: 'not_production' };
  const body = submissionBody(urls, key, origin);
  if (!body.urlList.length) return { sent: false, reason: 'no_urls' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const ok = res.status === 200 || res.status === 202;
    console.log(JSON.stringify({ event: 'indexnow', result: ok ? 'accepted' : 'rejected', status: res.status, urls: body.urlList.length }));
    return { sent: ok, status: res.status, count: body.urlList.length };
  } catch {
    console.error(JSON.stringify({ event: 'indexnow', result: 'failed', urls: body.urlList.length }));
    return { sent: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The public URLs affected when a course is published or leaves publication: its page, its free
 * preview and the catalogue. A course that is no longer public answers 404/redirect at those URLs,
 * which is how IndexNow learns it was removed.
 */
function courseUrls(course, origin = SITE_ORIGIN) {
  const seg = coursePathSegment(course);
  if (!seg) return [`${origin}/courses`];
  return [`${origin}/courses/${seg}`, `${origin}/courses/${seg}/preview`, `${origin}/courses`];
}

/** Fire-and-forget notice for a course change; safe to call from a request handler. */
function notifyCourseChange(course, options) {
  submitToIndexNow(courseUrls(course), options).catch(() => {});
}

module.exports = {
  ENDPOINT,
  KEY_PATH,
  courseUrls,
  indexNowEnabled,
  indexNowKey,
  notifyCourseChange,
  publicUrls,
  submissionBody,
  submitToIndexNow,
};
