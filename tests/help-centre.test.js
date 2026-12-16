'use strict';

/**
 * Help Centre accuracy (docs/audits/FOREXORBIT_HELP_CENTRE_AUDIT.md).
 *
 * Every button or page name the Help Centre shows in bold (<UI>…</UI>) must still exist in the app's
 * code, so renaming a button without updating the help fails here. Claims the audit found false
 * (lesson chat, chat rooms, an Admin sign-up role, certificates) must not come back.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const help = read('pages/help.tsx');

function sourceFiles(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return rel === 'pages/api' ? [] : sourceFiles(rel);
    return /\.(tsx?|js)$/.test(e.name) && !e.name.endsWith('.d.ts') ? [rel] : [];
  });
}

const appCode = [...sourceFiles('pages'), ...sourceFiles('components'), ...sourceFiles('lib')]
  .filter((f) => f !== 'pages/help.tsx')
  .map((f) => read(f).replace(/&rsquo;/g, '’'))
  .join('\n');

test('help centre: every named button and page still exists in the app', () => {
  const labels = [...new Set([...help.matchAll(/<UI>([^<{]+)<\/UI>/g)].map((m) => m[1].replace(/&rsquo;/g, '’').trim()))];
  assert.ok(labels.length >= 60, `the help centre names the real controls (${labels.length})`);
  const missing = labels.filter((label) => !appCode.includes(label));
  assert.deepEqual(missing, [], `labels in the help centre that the app no longer shows: ${missing.join(', ')}`);
});

test('help centre: the claims the audit found false do not come back', () => {
  const text = help.replace(/\/\*[\s\S]*?\*\//, '');
  for (const wrong of [/lesson chat/i, /chat room/i, /level-based/i, /emoji/i, /audio recording/i, /\bAdmin\b/, /certificate/i, /automatically saved/i, /Upcoming Classes/i, /Expert Consultation" page/]) {
    assert.doesNotMatch(text, wrong, String(wrong));
  }
  // Facts checked against the code.
  assert.match(text, /only when you choose <UI>Mark lesson complete<\/UI>/);
  assert.match(text, /JPEG, PNG, GIF or WebP image of 5 MB or less/);
  assert.match(read('components/profile/prepare-photo.ts'), /Choose a photo of 5 MB or less\./);
  assert.match(read('lib/cloudinary.ts'), /HEIC photos \(the iPhone default\) cannot be used/);
  assert.match(text, /signed out after 30 minutes without activity, and after 12 hours/);
  const session = read('lib/session-core.js');
  assert.match(session, /const IDLE_TIMEOUT_MS = 30 \* MINUTE;/);
  assert.match(session, /const ABSOLUTE_LIFETIME_MS = 12 \* 60 \* MINUTE;/);
  assert.match(text, /leverage is 1:30 with a minimum of 1,000 units; one trade may risk at most 2% of your equity, and all open trades together 5%/);
  const instruments = read('lib/trading/instruments.js');
  assert.match(instruments, /const MIN_UNITS = 1000n;/);
  assert.match(instruments, /const MAX_RISK_PER_TRADE_PERCENT = 2n;/);
  assert.match(instruments, /const MAX_TOTAL_RISK_PERCENT = 5n;/);
  assert.match(instruments, /const STOP_OUT_LEVEL = 5000n;/, 'stop-out at a 50% margin level');
  assert.match(read('lib/trading/engine.js'), /An account can be reset once every 30 days\./);
  // Free consultations and Meet/Zoom links, as the booking code says.
  assert.match(read('lib/consultation-booking.js'), /Meetings are external Google Meet or Zoom links\./);
  // The page keeps its metadata and contact options.
  assert.match(help, /<PageSeo path="\/help" \/>/);
  assert.match(help, /<ContactChannels compact \/>/);
});
