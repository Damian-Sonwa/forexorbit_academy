#!/usr/bin/env node
'use strict';

/**
 * Submit every URL in the live sitemap to IndexNow (lib/indexnow.js), e.g. once after the first
 * deploy with INDEXNOW_KEY set, or after a large content change. Course publish/unpublish is
 * submitted automatically; this is for everything at once.
 *
 *   INDEXNOW_KEY=<key> node scripts/indexnow-submit.js           dry run: lists what would be sent
 *   INDEXNOW_KEY=<key> node scripts/indexnow-submit.js --apply   sends it
 *
 * Before --apply, https://forexorbit-academy.top/indexnow-key.txt must already return the same key
 * (the search engine fetches it to verify the submission). Reads only public URLs; writes nothing.
 */

const { SITE_ORIGIN } = require('../lib/seo');
const { KEY_PATH, indexNowKey, publicUrls, submitToIndexNow } = require('../lib/indexnow');

async function main() {
  const apply = process.argv.includes('--apply');
  const key = indexNowKey();
  if (!key) {
    console.error('INDEXNOW_KEY is missing or invalid (8-128 characters: letters, digits, "-").');
    process.exit(1);
  }

  const live = await fetch(`${SITE_ORIGIN}${KEY_PATH}`).then(async (r) => (r.ok ? (await r.text()).trim() : `HTTP ${r.status}`)).catch((e) => `error: ${e.message}`);
  const keyOk = live === key;
  console.log(`${SITE_ORIGIN}${KEY_PATH}: ${keyOk ? 'serves this key' : `does NOT serve this key (${live.slice(0, 40)})`}`);

  const res = await fetch(`${SITE_ORIGIN}/sitemap.xml`);
  if (!res.ok) {
    console.error(`sitemap.xml returned HTTP ${res.status}`);
    process.exit(1);
  }
  const xml = await res.text();
  const urls = publicUrls([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&')));
  console.log(`${urls.length} public URLs in the sitemap:`);
  for (const u of urls) console.log(`  ${u}`);

  if (!apply) {
    console.log('\nDry run. Nothing was sent. Re-run with --apply to submit.');
    return;
  }
  if (!keyOk) {
    console.error('\nNot sent: deploy with INDEXNOW_KEY set first, so the key file verifies.');
    process.exit(1);
  }
  const result = await submitToIndexNow(urls, { force: true });
  console.log(`\nIndexNow: ${result.sent ? `accepted (HTTP ${result.status})` : `not accepted (${result.status ? `HTTP ${result.status}` : result.reason})`}`);
  if (!result.sent) process.exit(1);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
