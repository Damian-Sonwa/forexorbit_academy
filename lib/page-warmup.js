'use strict';

/**
 * Builds the public course and preview pages after the server starts (production only).
 *
 * These pages are pre-rendered on their first request and then served from the cache
 * (pages/courses/[id].tsx, pages/courses/[id]/preview.tsx). The cache lives on the instance's disk;
 * a Render free instance that sleeps and wakes, or a new deploy, starts with an empty cache, so the
 * first visitor (or crawler) of each page would wait for the database. Shortly after start the
 * server requests each such page from itself, one at a time, so they are ready before people ask.
 *
 * Read-only: GET requests to the server's own pages; nothing is written. A failure is logged as a
 * count and otherwise ignored.
 */

const WARMUP_DELAY_MS = 15000;
const MAX_PAGES = 200;

/** Course and preview paths from a sitemap, on the given origin only. */
function warmupPaths(sitemapXml, origin) {
  const out = [];
  for (const m of String(sitemapXml || '').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const loc = m[1].replace(/&amp;/g, '&');
    if (!loc.startsWith(`${origin}/`)) continue;
    const p = loc.slice(origin.length);
    if (/^\/courses\/[a-z0-9-]+(\/preview)?$/.test(p) && !out.includes(p)) out.push(p);
  }
  return out.slice(0, MAX_PAGES);
}

/**
 * After `delayMs`, fetch /sitemap.xml from this server, then each course and preview page in turn.
 * `base` is this server's own address (http://127.0.0.1:<port>).
 */
function schedulePageWarmup({ base, origin, delayMs = WARMUP_DELAY_MS, fetchImpl = globalThis.fetch, log = console.log }) {
  if (typeof fetchImpl !== 'function') return null;
  const run = async () => {
    const started = Date.now();
    let ok = 0;
    let failed = 0;
    try {
      const sitemap = await (await fetchImpl(`${base}/sitemap.xml`)).text();
      for (const p of warmupPaths(sitemap, origin)) {
        try {
          const r = await fetchImpl(`${base}${p}`, { redirect: 'manual', headers: { 'user-agent': 'ForexOrbit-warmup' } });
          if (r.status === 200) ok += 1; else failed += 1;
          if (r.body && typeof r.body.cancel === 'function') await r.body.cancel().catch(() => {});
        } catch {
          failed += 1;
        }
      }
    } catch {
      failed += 1;
    }
    log(JSON.stringify({ event: 'pageWarmup', pages: ok, failed, ms: Date.now() - started }));
  };
  const timer = setTimeout(() => { run().catch(() => {}); }, delayMs);
  if (timer && typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = { MAX_PAGES, WARMUP_DELAY_MS, schedulePageWarmup, warmupPaths };
