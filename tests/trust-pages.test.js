'use strict';

/**
 * Founder identity, business transparency and trust pages
 * (docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md).
 *
 * Guards the facts: an individually operated education platform, never described as a registered
 * company, broker or licensed firm; no invented founder details, addresses or credentials; only the
 * verified inboxes; every trust page public, in the sitemap and linked from the footer.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const seo = require('../lib/seo');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ORIGIN = 'https://forexorbit-academy.top';

const TRUST_FILES = {
  '/about': 'pages/about.tsx',
  '/support': 'pages/support/index.tsx',
  '/terms': 'pages/terms.tsx',
  '/privacy': 'pages/privacy.tsx',
  '/refunds': 'pages/refunds.tsx',
  '/risk-disclosure': 'pages/risk-disclosure.tsx',
  '/disclaimer': 'pages/disclaimer.tsx',
  '/legal': 'pages/legal/index.tsx',
};

const identity = read('lib/site-identity.ts');

test('trust pages: every page in the index exists, is public, indexable and in the sitemap', () => {
  const hrefs = [...identity.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(hrefs.sort(), Object.keys(TRUST_FILES).sort());
  const sitemap = seo.sitemapXml(ORIGIN, []);
  for (const [href, file] of Object.entries(TRUST_FILES)) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} exists`);
    assert.ok(seo.PUBLIC_PAGES.includes(href), `${href} is public`);
    assert.ok(!seo.NOINDEX_PAGES.includes(href), `${href} is indexable`);
    assert.ok(!seo.PRIVATE_PREFIXES.some((p) => href === p || href.startsWith(`${p}/`)), `${href} is not private`);
    assert.ok(seo.PAGE_SEO[href], `${href} has a title and description`);
    assert.ok(sitemap.includes(`<loc>${ORIGIN}${href}</loc>`), `${href} is in the sitemap`);
    assert.match(read(file), /<TrustLayout/, `${href} uses the shared trust layout`);
  }
});

test('trust pages: never claim a company registration, licence, regulation or guaranteed profit', () => {
  const affirmative = [
    /\b(?:we are|it is|is) (?:a |an )?(?:licen[cs]ed|regulated|registered|authori[sz]ed)\b/i,
    /\bregistered (?:in|with|under)\b/i,
    /\b(?:RC|BN)[\s-]?\d{4,}/,
    /\b(?:Ltd|Limited|Inc\.?|LLC|PLC)\b/,
    /\bCorporate Affairs Commission|Companies House\b/i,
    /\b(?:aggregateRating|ratingValue|reviewCount)\b/,
  ];
  for (const [href, file] of Object.entries(TRUST_FILES)) {
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const pattern of affirmative) assert.doesNotMatch(text, pattern, `${href}: ${pattern}`);
    // "Guarantee" only ever appears in a negative or warning sentence.
    for (const sentence of text.split(/[.:;]\s/).filter((s) => /guarantee/i.test(s))) {
      assert.match(sentence, /\b(?:not|no|never|nothing|wary|cannot)\b/i, `${href}: "${sentence.trim().slice(0, 100)}"`);
    }
  }
  // The operating model is stated plainly where it matters.
  for (const file of ['pages/about.tsx', 'pages/support/index.tsx', 'pages/terms.tsx', 'pages/privacy.tsx']) {
    assert.match(read(file), /independently founded and operated by an individual/, file);
    assert.match(read(file), /not a registered company/, file);
  }
});

test('founder: no personal details until the owner supplies and approves them', () => {
  for (const field of ['founderName', 'founderRole', 'founderStory', 'founderPhoto']) {
    assert.match(identity, new RegExp(`\\b${field}: null,`), `${field} stays null until approved`);
  }
  const about = read('pages/about.tsx');
  assert.match(about, /const hasFounder = Boolean\(OPERATOR\.founderName\);/);
  assert.match(about, /\{hasFounder && \(/, 'the founder card renders only with an approved name');
  // Structured data never carries a person, address or phone number.
  const org = seo.organizationLd({ email: 'support@mail.forexorbit-academy.top' });
  for (const key of ['founder', 'address', 'telephone', 'legalName', 'taxID', 'vatID', 'aggregateRating', 'award']) {
    assert.ok(!(key in org), `organization has no ${key}`);
  }
  assert.deepEqual(org.contactPoint, [{ '@type': 'ContactPoint', contactType: 'customer support', email: 'support@mail.forexorbit-academy.top', availableLanguage: 'en' }]);
});

test('contact: the five kinds of enquiry, using only the verified inboxes', () => {
  const page = read('pages/support/index.tsx');
  for (const id of ['general', 'technical', 'students', 'business', 'feedback']) assert.match(page, new RegExp(`id: '${id}'`));
  assert.doesNotMatch(page, /@[a-z0-9-]+\.[a-z]/i, 'no hard-coded addresses: lib/contact.ts only');
  assert.doesNotMatch(page, /tel:|\+\d{6,}/, 'no phone number on the contact page');
  assert.match(read('next.config.js'), /\{ source: '\/contact', destination: '\/support', permanent: true \}/);
  // Every email address on any trust page is one of the two verified inboxes.
  const verified = new Set(['support@mail.forexorbit-academy.top', 'feedback@mail.forexorbit-academy.top']);
  for (const file of Object.values(TRUST_FILES)) {
    for (const m of read(file).matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)) assert.ok(verified.has(m[0]), `${file}: ${m[0]}`);
  }
});

test('navigation: footers link every policy; policies carry a fixed revision date, not the render date', () => {
  const footer = read('components/Footer.tsx');
  const landing = read('pages/index.tsx');
  for (const href of ['/terms', '/privacy', '/refunds', '/risk-disclosure', '/disclaimer']) {
    assert.ok(footer.includes(`href: '${href}'`), `Footer links ${href}`);
    assert.ok(landing.includes(`['${href}'`), `landing footer links ${href}`);
  }
  for (const file of ['pages/terms.tsx', 'pages/privacy.tsx']) assert.doesNotMatch(read(file), /new Date\(\)/, `${file}: no render-time date`);
  assert.match(identity, /terms: '\d{4}-\d{2}-\d{2}'/);
});

test('risk disclosure: substantial risk stated and simulated results never presented as real', () => {
  const risk = read('pages/risk-disclosure.tsx');
  assert.match(risk, /Forex trading involves substantial risk/);
  assert.match(risk, /do not represent real trading performance/);
  assert.match(risk, /data-nosnippet/, 'the warning box stays out of search snippets');
  assert.match(read('pages/disclaimer.tsx'), /not financial, investment, tax or legal advice/);
});
