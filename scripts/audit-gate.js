#!/usr/bin/env node
/**
 * Dependency vulnerability gate for CI (docs/security/GITHUB_CI_CD_IMPLEMENTATION_REPORT.md).
 *
 * Runs `npm audit --omit=dev --json` (or reads a saved report: node scripts/audit-gate.js report.json)
 * and fails when a production dependency has a high or critical advisory, unless that advisory is
 * listed in security/audit-exceptions.json with a reason and an expiry date that has not passed.
 * Expired exceptions fail the gate; exceptions that no longer match anything are reported so they
 * can be removed. Moderate and low advisories are printed but do not fail.
 *
 * Prints package names, advisory ids, severities and titles only: npm audit output never contains
 * secrets, and nothing from the environment is printed.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BLOCKING = new Set(['high', 'critical']);

function loadReport(file) {
  if (file) return JSON.parse(fs.readFileSync(file, 'utf8'));
  let out;
  try {
    out = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['audit', '--omit=dev', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' });
  } catch (error) {
    out = error.stdout; // npm audit exits non-zero when it finds anything
  }
  return JSON.parse(out);
}

function advisories(report) {
  const list = [];
  for (const [name, vuln] of Object.entries(report.vulnerabilities || {})) {
    for (const via of vuln.via || []) {
      if (typeof via !== 'object') continue;
      const id = String(via.url || '').split('/').pop() || String(via.source);
      list.push({ package: name, id, severity: via.severity, title: via.title, range: via.range });
    }
  }
  return list;
}

function gate(report, exceptions, now = new Date()) {
  const found = advisories(report);
  const failures = [];
  const excepted = [];
  const notes = [];
  for (const a of found) {
    if (!BLOCKING.has(a.severity)) { notes.push(a); continue; }
    const ex = exceptions.find((e) => e.id === a.id && e.package === a.package);
    if (!ex) { failures.push({ ...a, why: 'no exception' }); continue; }
    if (!ex.expires || Number.isNaN(Date.parse(ex.expires)) || new Date(ex.expires) < now) {
      failures.push({ ...a, why: `exception expired (${ex.expires})` });
      continue;
    }
    excepted.push({ ...a, expires: ex.expires });
  }
  const stale = exceptions.filter((e) => !found.some((a) => a.id === e.id && a.package === e.package));
  return { failures, excepted, notes, stale };
}

function main() {
  const report = loadReport(process.argv[2]);
  const exceptionsFile = path.join(ROOT, 'security', 'audit-exceptions.json');
  const exceptions = fs.existsSync(exceptionsFile) ? JSON.parse(fs.readFileSync(exceptionsFile, 'utf8')).exceptions || [] : [];
  const { failures, excepted, notes, stale } = gate(report, exceptions);
  const line = (a) => `  ${a.severity.padEnd(8)} ${a.package} ${a.id} ${a.title}`;
  if (notes.length) console.log(`Not blocking (moderate/low), ${notes.length}:\n${notes.map(line).join('\n')}`);
  if (excepted.length) console.log(`Accepted until the listed date (security/audit-exceptions.json), ${excepted.length}:\n${excepted.map((a) => `${line(a)} (until ${a.expires})`).join('\n')}`);
  if (stale.length) console.log(`Exceptions that no longer match an advisory (remove them): ${stale.map((e) => `${e.package} ${e.id}`).join(', ')}`);
  if (failures.length) {
    console.log(`Blocking high/critical advisories in production dependencies, ${failures.length}:\n${failures.map((a) => `${line(a)} [${a.why}]`).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log('Dependency gate passed: no unaccepted high or critical advisory in production dependencies.');
}

if (require.main === module) main();
module.exports = { advisories, gate };
