'use strict';

/**
 * YouTube video ids from links. No dependencies, so the browser (components/course/LessonBlocks)
 * and the server (lib/video-credit.js) read links the same way.
 */

const ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_URL = 500;

function parseHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > MAX_URL) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

function isYouTubeHost(host) {
  const h = String(host || '').toLowerCase();
  return h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'youtube-nocookie.com' || h.endsWith('.youtube-nocookie.com');
}

/** The video id of a YouTube watch, youtu.be, embed, shorts or live link; null for anything else. */
function youtubeVideoId(raw) {
  const url = parseHttpUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  let id = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = url.pathname.split('/')[1] || null;
  } else if (isYouTubeHost(host)) {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0])) id = parts[1] || null;
  }
  return id && ID.test(id) ? id : null;
}

function canonicalWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

module.exports = { VIDEO_ID: ID, parseHttpUrl, isYouTubeHost, youtubeVideoId, canonicalWatchUrl };
