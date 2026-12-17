/**
 * The CI pipeline's own rules (.github/workflows/*.yml, .github/dependabot.yml, .gitleaks.toml,
 * .gitleaksignore, scripts/audit-gate.js, package.json). These are read as text on purpose: the
 * point is that a later edit cannot quietly weaken them (an unpinned action, a write permission,
 * pull_request_target, an untrusted event field inside a script, a test file nobody runs).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { gate } = require('../scripts/audit-gate');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/** Workflow text without full-line comments, so explanations do not trip the checks. */
const code = (f) => read(f).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const WORKFLOWS = fs.readdirSync(path.join(ROOT, '.github/workflows')).filter((f) => /\.ya?ml$/.test(f)).map((f) => `.github/workflows/${f}`);

/** Splits a workflow into its jobs: { name: text }. */
function jobs(src) {
  const body = src.split(/^jobs:\s*$/m)[1] || '';
  const out = {};
  let current = null;
  for (const line of body.split('\n')) {
    const m = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (m) { current = m[1]; out[current] = ''; continue; }
    if (current) out[current] += `${line}\n`;
  }
  return out;
}

/** The text of every `run:` script (single-line and block). */
function runScripts(src) {
  const scripts = [];
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^(\s*)(?:- )?run:\s*(.*)$/);
    if (!m) continue;
    if (m[2] && m[2] !== '|' && m[2] !== '>') { scripts.push(m[2]); continue; }
    const indent = m[1].length;
    let block = '';
    for (i += 1; i < lines.length && (lines[i].trim() === '' || lines[i].match(/^\s*/)[0].length > indent); i += 1) block += `${lines[i]}\n`;
    i -= 1;
    scripts.push(block);
  }
  return scripts;
}

test('workflows exist for CI, CodeQL, dependency review and the history secret scan', () => {
  for (const f of ['ci.yml', 'codeql.yml', 'dependency-review.yml', 'secret-history.yml']) assert.ok(WORKFLOWS.includes(`.github/workflows/${f}`), f);
  assert.ok(fs.existsSync(path.join(ROOT, '.github/dependabot.yml')));
});

test('least privilege: nothing by default, read-only jobs, the only write is CodeQL uploading results', () => {
  for (const f of WORKFLOWS) {
    const src = read(f);
    assert.match(src, /^permissions: \{\}\s*$/m, `${f}: top-level permissions: {}`);
    for (const [name, text] of Object.entries(jobs(src))) {
      assert.match(text, /^ {4}permissions:\s*$/m, `${f} ${name}: explicit job permissions`);
      assert.match(text, /^ {4}timeout-minutes: \d+/m, `${f} ${name}: timeout`);
      const writes = [...text.matchAll(/^\s+([a-z-]+): write/gm)].map((m) => m[1]);
      const allowed = f.endsWith('codeql.yml') ? ['security-events'] : [];
      assert.deepEqual(writes.filter((w) => !allowed.includes(w)), [], `${f} ${name}: no write permissions`);
    }
  }
});

test('no pull_request_target, no secrets, no persisted checkout credentials', () => {
  for (const f of WORKFLOWS) {
    const src = code(f);
    assert.ok(!/pull_request_target|workflow_run/.test(src), `${f}: privileged triggers are not used`);
    assert.ok(!/\$\{\{\s*secrets\./.test(src), `${f}: CI needs no repository secrets`);
    const checkouts = src.match(/actions\/checkout@/g) || [];
    const persisted = src.match(/persist-credentials: false/g) || [];
    assert.equal(persisted.length, checkouts.length, `${f}: every checkout drops the token`);
  }
});

test('every action is pinned to a full commit SHA with its version noted', () => {
  for (const f of WORKFLOWS) {
    for (const m of read(f).matchAll(/uses:\s*([^\s#]+)(\s*#\s*(\S+))?/g)) {
      assert.match(m[1], /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/, `${f}: ${m[1]} pinned to a SHA`);
      assert.match(m[3] || '', /^v\d+\.\d+\.\d+$/, `${f}: ${m[1]} has a version comment`);
    }
  }
});

test('no untrusted event data inside scripts (script injection)', () => {
  const untrusted = /\$\{\{\s*github\.(event\.|head_ref|base_ref)/;
  for (const f of WORKFLOWS) {
    for (const script of runScripts(read(f))) assert.ok(!untrusted.test(script), `${f}: event fields must be passed through env:, not inlined:\n${script}`);
  }
});

test('downloaded tools are checksum-verified', () => {
  for (const f of WORKFLOWS) {
    const src = read(f);
    if (!/curl /.test(src)) continue;
    assert.match(src, /sha256sum -c -/, `${f}: downloads are verified`);
  }
});

test('CI runs every test: npm test lists every unit test file, and the Mongo job runs every test:mongo script', () => {
  const pkg = JSON.parse(read('package.json'));
  const listed = new Set(pkg.scripts.test.match(/tests\/[^\s]+\.test\.js/g));
  const files = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.js')).map((f) => `tests/${f}`);
  assert.deepEqual(files.filter((f) => !listed.has(f)), [], 'test files not run by npm test');
  for (const f of listed) assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} listed but missing`);
  const ci = read('.github/workflows/ci.yml');
  for (const name of Object.keys(pkg.scripts).filter((s) => s.startsWith('test:mongo'))) {
    assert.ok(new RegExp(`(^|\\s)${name.replace(/[:]/g, '\\:')}(\\s|;|$)`, 'm').test(ci), `ci.yml runs ${name}`);
  }
  const integration = fs.readdirSync(path.join(ROOT, 'tests/integration')).filter((f) => f.endsWith('.test.js'));
  const mongoScripts = Object.entries(pkg.scripts).filter(([k]) => k.startsWith('test:mongo')).map(([, v]) => v).join(' ');
  assert.deepEqual(integration.filter((f) => !mongoScripts.includes(f)), [], 'integration suites without a test:mongo script');
  for (const s of ['test:webhooks', 'test:access']) assert.ok(ci.includes(`npm run ${s}`), s);
});

test('CI never points at a real database and the Mongo job binds to the runner only', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.ok(!/mongodb\+srv|mongodb\.net/.test(ci));
  assert.match(ci, /MONGODB_DB_NAME_TEST: \S+_test/);
  assert.match(ci, /-p 127\.0\.0\.1:27017:27017/);
  assert.ok(!/^\s+(MONGO_URI|MONGODB_URI):/m.test(ci),'the application connection variables are never set in CI');
});

test('secret scanning: built-in rules kept, no path- or rule-wide allowlist, ignores are reviewed fingerprints', () => {
  const cfg = read('.gitleaks.toml');
  assert.match(cfg, /useDefault = true/);
  assert.ok(!/^\[allowlist\]/m.test(cfg) && !/^\s*paths\s*=/m.test(cfg), 'no global or path allowlist');
  for (const id of ['mongodb-uri-with-password', 'paystack-secret-key', 'resend-api-key', 'svix-webhook-secret', 'google-oauth-client-secret', 'render-api-key']) assert.ok(cfg.includes(`id = "${id}"`), id);
  const lines = read('.gitleaksignore').split('\n').filter((l) => l && !l.startsWith('#'));
  assert.ok(lines.length > 0);
  for (const l of lines) assert.match(l, /^([0-9a-f]{40}:)?[^:]+:[a-z0-9-]+:\d+$/, `fingerprint: ${l}`);
  const src = read('.gitleaksignore');
  for (const l of lines) assert.ok(new RegExp(`#[^\\n]+\\n${l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(src), `${l} has a reason comment`);
  assert.ok(!/tcjhicx/.test(src), 'real credentials are never ignored');
  for (const f of ['ci.yml', 'secret-history.yml']) assert.match(read(`.github/workflows/${f}`), /gitleaks (git|dir) --redact/);
});

test('dependency gate: blocks unaccepted or expired high/critical advisories, reports stale exceptions', () => {
  const report = { vulnerabilities: {
    a: { via: [{ url: 'https://github.com/advisories/GHSA-aaaa', severity: 'critical', title: 'A' }] },
    b: { via: [{ url: 'https://github.com/advisories/GHSA-bbbb', severity: 'high', title: 'B' }, 'a'] },
    c: { via: [{ url: 'https://github.com/advisories/GHSA-cccc', severity: 'moderate', title: 'C' }] },
  } };
  const now = new Date('2026-12-17T00:00:00Z');
  const none = gate(report, [], now);
  assert.deepEqual(none.failures.map((f) => f.id).sort(), ['GHSA-aaaa', 'GHSA-bbbb']);
  assert.deepEqual(none.notes.map((f) => f.id), ['GHSA-cccc'], 'moderate is reported, not blocking');
  const accepted = gate(report, [{ package: 'a', id: 'GHSA-aaaa', expires: '2027-01-31' }, { package: 'z', id: 'GHSA-zzzz', expires: '2027-01-31' }], now);
  assert.deepEqual(accepted.failures.map((f) => f.id), ['GHSA-bbbb']);
  assert.deepEqual(accepted.stale.map((e) => e.id), ['GHSA-zzzz']);
  const expired = gate(report, [{ package: 'a', id: 'GHSA-aaaa', expires: '2026-12-01' }], now);
  assert.ok(expired.failures.some((f) => f.id === 'GHSA-aaaa' && /expired/.test(f.why)));
  const noDate = gate(report, [{ package: 'a', id: 'GHSA-aaaa' }], now);
  assert.ok(noDate.failures.some((f) => f.id === 'GHSA-aaaa'), 'an exception needs an expiry');
  const exceptions = JSON.parse(read('security/audit-exceptions.json')).exceptions;
  for (const e of exceptions) {
    assert.ok(e.reason && e.reason.length > 40 && e.expires && e.package && /^GHSA-/.test(e.id), JSON.stringify(e));
    assert.ok(new Date(e.expires) - now < 120 * 864e5, 'exceptions are short-lived');
  }
});

test('dependabot never proposes major versions and waits before new releases', () => {
  const d = read('.github/dependabot.yml');
  assert.match(d, /version-update:semver-major/);
  assert.match(d, /package-ecosystem: npm/);
  assert.match(d, /package-ecosystem: github-actions/);
  assert.match(d, /cooldown:/);
});
