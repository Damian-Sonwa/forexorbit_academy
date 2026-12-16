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
  '/cookies': 'pages/cookies.tsx',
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
    assert.doesNotMatch(read(file), /registered company/, `${file}: the phrase was removed at the owner's request`);
  }
});

test('founder: only the details the owner approved (16 Dec 2026); abstract emblem, no photo', () => {
  // Approved: name, a descriptor, role and a short story. Nothing else personal.
  assert.match(identity, /founderName: 'Mr\. Damian SM',/);
  assert.match(identity, /founderPlainName: 'Damian SM',/);
  assert.match(identity, /founderHonorific: 'Mr\.',/);
  assert.match(identity, /founderDescriptor: 'Software developer with a passion for the currency markets',/);
  assert.match(identity, /founderPhoto: null,/, 'no photograph');
  for (const field of ['Address', 'Phone', 'Email', 'Birth', 'Qualification', 'Employer']) {
    assert.doesNotMatch(identity, new RegExp(`founder${field}`), `no founder${field}`);
  }
  const about = read('pages/about.tsx');
  assert.match(about, /const hasFounder = Boolean\(OPERATOR\.founderName\);/);
  assert.match(about, /\{hasFounder && \(/, 'the founder card renders only with an approved name');
  assert.match(about, /<FounderEmblem className=/, 'the abstract emblem stands in for a photo');
  assert.match(read('components/trust/FounderEmblem.tsx'), /role="img" aria-label=\{title\}/);
  // The Person node carries only the visible, approved facts.
  const person = about.slice(about.indexOf("'@type': 'Person'"), about.indexOf('breadcrumbLd(['));
  for (const key of ['image', 'address', 'telephone', 'email', 'sameAs', 'alumniOf', 'hasCredential', 'award', 'birthDate']) {
    assert.ok(!person.includes(`${key}:`), `founder has no ${key}`);
  }
  // The site-wide organization never carries a person, address or phone number.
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

test('policies: no phone number; 18+ (or older where the law requires); services match what is live', () => {
  for (const file of ['pages/terms.tsx', 'pages/privacy.tsx', 'pages/support/index.tsx', 'pages/about.tsx']) {
    assert.doesNotMatch(read(file), /tel:|\+234|813 244/, `${file}: no phone number`);
  }
  assert.match(read('pages/terms.tsx'), /at least 18 years old to create an account, or older if the law where you live sets a higher age/);
  const privacy = read('pages/privacy.tsx');
  assert.match(privacy, /\['Zoom or Google Meet', 'Consultation meetings'/);
  // No in-app video-call or advertising provider is listed (none is live); the policy may say it uses no ad cookies.
  assert.doesNotMatch(privacy, /Agora|\['Advertising|ad network|ads in some free lessons/i, 'no in-app video calls or ads are live');
});

test('governing law: Nigeria; talk first, voluntary mediation, Nigerian courts; consumers keep home protections', () => {
  const terms = read('pages/terms.tsx');
  assert.match(terms, /are governed by the laws of the Federal Republic of Nigeria\./);
  assert.match(terms, /independently founded and operated by an individual in Nigeria\./);
  assert.match(terms, /Mediation is voluntary and does not stop either of us from going to court\./);
  assert.match(terms, /The courts of Nigeria have jurisdiction over disputes\. If you are a consumer living outside Nigeria, you may also bring a claim in the courts where you live, and the mandatory consumer law of that country still protects you\./);
  assert.match(terms, /Federal Competition and Consumer Protection Act 2018/);
  assert.match(terms, /Nigeria Data Protection Act 2023/);
  // Never a forced-arbitration clause or a class-action waiver against consumers.
  assert.doesNotMatch(terms, /arbitrat|class action|waive your right/i);
  // Education only: no licence or regulatory approval is claimed.
  assert.match(terms, /It holds no licence from, and is not regulated by, any financial regulator, including the Securities and Exchange Commission, Nigeria and the Central Bank of Nigeria, and it does not claim to be\./);
  const privacy = read('pages/privacy.tsx');
  assert.match(privacy, /<TrustSection id="laws" title="2\. Which laws apply">/);
  assert.match(privacy, /the <strong>Nigeria Data Protection Act 2023<\/strong> applies/);
  assert.match(privacy, /the <strong>GDPR<\/strong> or the <strong>UK GDPR<\/strong> also applies to your data/);
  assert.match(read('pages/refunds.tsx'), /Federal Competition and Consumer Protection Commission/);
});
