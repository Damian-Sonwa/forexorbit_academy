'use strict';

/**
 * Search-engine rules (Phase 15; extended by the SEO audit, docs/audits/
 * FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md). Pure.
 *
 * Public, indexable pages are listed in the sitemap; private areas (dashboards, portals, settings,
 * the API) are disallowed in robots.txt AND served with `X-Robots-Tag: noindex, nofollow`
 * (next.config.js), so a private page is not indexed even when a link to it leaks: robots.txt alone
 * only asks crawlers not to fetch, it does not stop indexing of a known URL. Neither is access
 * control: every private page and API keeps its own session and role checks.
 *
 * Account pages (sign in, sign up, password reset, email verification) are crawlable but
 * `noindex, follow`: they are not search results, and a crawler must be able to fetch them to see
 * the noindex.
 */

/** The one canonical origin. Canonical URLs, Open Graph URLs and the sitemap always use it. */
const SITE_ORIGIN = 'https://forexorbit-academy.top';
const SITE_NAME = 'ForexOrbit Academy';
/**
 * Other names people use for the site: the short form. Google may use it for the site name in results
 * (WebSite.alternateName). Never another business's name. (The logo now reads "ForexOrbit Academy",
 * December 2026; the older "FX Orbit Academy" wording is retired.)
 */
const ALTERNATE_NAMES = Object.freeze(['ForexOrbit']);
/** One line of positioning, used in structured data and kept consistent with the page copy. */
const SITE_DESCRIPTION = 'Online forex trading education and practice platform: structured courses, a simulated market with virtual funds, and instructor feedback.';
/**
 * Official social profiles (schema.org sameAs). Only accounts the owner has confirmed belong to
 * ForexOrbit Academy go here; none are confirmed yet (docs/audits/FOREXORBIT_GOOGLE_BRAND_VISIBILITY_AUDIT.md).
 */
const OFFICIAL_PROFILES = Object.freeze([]);
/** Shared preview image for pages without their own (1200x630). */
const DEFAULT_OG_IMAGE = '/images/og/forexorbit-academy-og.png';
const LOGO_PATH = '/icons/icon-512.png';

const PUBLIC_PAGES = Object.freeze(['/', '/courses', '/about', '/how-it-works', '/pricing', '/help', '/support', '/legal', '/privacy', '/terms', '/refunds', '/risk-disclosure', '/disclaimer', '/cookies', '/login', '/signup']);

/** Crawlable, never indexed. */
const NOINDEX_PAGES = Object.freeze(['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email']);

const PRIVATE_PREFIXES = Object.freeze([
  '/api', '/admin', '/instructor', '/dashboard', '/student-dashboard', '/settings', '/notifications', '/announcements',
  '/progress', '/profile', '/payments', '/certificates', '/badges', '/leaderboard', '/community', '/consultations',
  '/ai-assistant', '/onboarding', '/demo-trading', '/builder', '/saved',
]);

/**
 * Public files under a private prefix that crawlers may fetch: course covers and lesson
 * illustrations (pages/api/course-images), shown on the public course, catalogue and preview pages.
 * The more specific Allow wins over "Disallow: /api" (RFC 9309 longest match).
 */
const ALLOWED_UNDER_PRIVATE = Object.freeze(['/api/course-images/']);

const xml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Student lesson pages (full lessons, signed-in) are never indexed; public course previews are. */
const PRIVATE_PATTERNS = Object.freeze(['/courses/*/lessons/']);
const PRIVATE_HEADER_SOURCES = Object.freeze(['/courses/:id/lessons', '/courses/:id/lessons/:path*']);

const isCourseId = (id) => /^[a-f0-9]{24}$/i.test(String(id));
const { isValidSlug } = require('./course-slug');
const { plainText } = require('./course-content');
/** A course's URL path: /courses/<slug> when it has one (lib/course-slug.js), else /courses/<id>. */
const coursePath = (c) => `/courses/${isValidSlug(c && c.slug) ? c.slug : c.id}`;

/**
 * robots.txt (docs/audits/FOREXORBIT_ROBOTS_TXT_AUDIT.md): everything may be crawled except the
 * private areas. Pages, /_next scripts and styles, images and fonts stay crawlable so Google can
 * render pages; course and lesson images under /api are allowed explicitly (the longer rule wins).
 * Account pages are not disallowed: they carry noindex, which a crawler must fetch to see.
 */
function robotsTxt(origin) {
  const lines = [
    'User-agent: *',
    'Allow: /',
    ...ALLOWED_UNDER_PRIVATE.map((p) => `Allow: ${p}`),
    ...PRIVATE_PREFIXES.map((p) => `Disallow: ${p}`),
    ...PRIVATE_PATTERNS.map((p) => `Disallow: ${p}`),
  ];
  if (origin) lines.push('', `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join('\n')}\n`;
}

/** A stored date as YYYY-MM-DD, or null when it is missing or invalid (never "today" as a guess). */
function lastmodDay(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * courses: [{ id, slug?, updatedAt?, preview? }] (published, public); `preview`: it has a free text
 * preview. `lastmod` is written only where a real modification date is known (a course's
 * updatedAt); static pages carry none rather than a made-up one. No <priority>: search engines
 * ignore it.
 */
function sitemapXml(origin, courses = []) {
  const valid = courses.slice(0, 5000).filter((c) => c && isCourseId(c.id));
  const urls = [
    ...PUBLIC_PAGES.filter((p) => !NOINDEX_PAGES.includes(p)).map((p) => ({ loc: `${origin}${p}` })),
    ...valid.map((c) => ({ loc: `${origin}${coursePath(c)}`, lastmod: lastmodDay(c.updatedAt) })),
    ...valid.filter((c) => c.preview === true).map((c) => ({ loc: `${origin}${coursePath(c)}/preview`, lastmod: lastmodDay(c.updatedAt) })),
  ];
  const entry = (u) => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(entry).join('\n')}\n</urlset>\n`;
}

/**
 * /llms.txt (https://llmstxt.org): a plain Markdown guide to the site for AI agents. The same public
 * pages and courses as the sitemap, with their titles and descriptions, plus a few verified facts
 * (what the platform is and is not, how pricing works). No claims beyond what the pages say.
 *
 * courses: [{ id, slug?, title, description?, difficulty?, preview? }] (published, public).
 * priceLabel: the paid-course price as shown on /pricing (lib/course-price.js).
 */
function llmsTxt(origin, courses = [], { priceLabel } = {}) {
  // Text inside a Markdown link label or a list line: words only (course fields written with the old
  // rich-text editor hold HTML such as "<p>Support &amp; resistance</p>"), one line, no brackets
  // that would break the link.
  const inline = (s) => plainText(String(s || '')).replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
  const page = (p) => {
    const m = PAGE_SEO[p];
    const name = inline(m.title.replace(/\s*\|\s*ForexOrbit Academy$/, ''));
    return `- [${name}](${origin}${p === '/' ? '/' : p}): ${inline(m.description)}`;
  };
  const valid = courses.slice(0, 500).filter((c) => c && isCourseId(c.id) && inline(c.title));
  const courseLine = (c) => {
    const level = levelLabel(c.difficulty);
    const about = clip(inline(c.description), 200);
    const extra = [level && `${level} level`, c.preview === true && `free preview: ${origin}${coursePath(c)}/preview`].filter(Boolean).join('; ');
    return `- [${inline(c.title)}](${origin}${coursePath(c)})${about ? `: ${about}` : ''}${extra ? ` (${extra})` : ''}`;
  };
  const main = ['/', '/courses', '/how-it-works', '/pricing', '/about', '/help', '/support'];
  const policies = PUBLIC_PAGES.filter((p) => !main.includes(p) && !NOINDEX_PAGES.includes(p) && PAGE_SEO[p]);
  return [
    `# ${SITE_NAME}`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    `${SITE_NAME} (${origin}/) teaches forex trading step by step: short lessons with quizzes, practical tasks, a practice desk that trades a simulated market with virtual funds, and written feedback from instructors.`,
    '',
    '- It is an education platform. It is not a broker, does not execute trades or hold money, and does not give personal financial advice.',
    '- Practice-desk results use virtual funds and do not represent real trading performance. Forex trading involves substantial risk.',
    `- Some courses and lesson previews are free. A paid course is a one-time payment${priceLabel ? ` of ${priceLabel}` : ''} (plus the Paystack fee), with no subscription. Details: ${origin}/pricing`,
    '- Course pages and free lesson previews are public; full lessons, dashboards and the practice desk need an account.',
    '',
    '## Main pages',
    '',
    ...main.filter((p) => PAGE_SEO[p]).map(page),
    '',
    '## Courses',
    '',
    ...(valid.length ? valid.map(courseLine) : [`- The current course list: ${origin}/courses`]),
    '',
    '## Optional',
    '',
    ...policies.map(page),
    `- [Sitemap](${origin}/sitemap.xml): every public URL`,
    '',
  ].join('\n');
}

/** next.config.js header rules: noindex for every private prefix; noindex-but-follow for account pages. */
function noindexHeaderRules() {
  return [
    ...[...PRIVATE_PREFIXES.flatMap((p) => [p, `${p}/:path*`]), ...PRIVATE_HEADER_SOURCES].map((source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] })),
    ...NOINDEX_PAGES.map((source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, follow' }] })),
  ];
}

// ---------------------------------------------------------------------------------------------
// Page metadata
// ---------------------------------------------------------------------------------------------

/**
 * The canonical URL of a path on the production origin: no query string or fragment, no trailing
 * slash (the site redirects /x/ to /x), the home page as "/".
 */
function canonicalUrl(path = '/') {
  let p = String(path || '/').split(/[?#]/)[0] || '/';
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return `${SITE_ORIGIN}${p}`;
}

/** An absolute URL for an image path (or an already absolute https URL); null otherwise. */
function absoluteUrl(src) {
  if (typeof src !== 'string' || !src) return null;
  if (/^https:\/\//i.test(src)) return src;
  if (src.startsWith('/') && !src.startsWith('//')) return `${SITE_ORIGIN}${src}`;
  return null;
}

/**
 * Unique titles and descriptions for the static public pages, written from what each page says.
 * Titles carry the brand once, at the end.
 */
const PAGE_SEO = Object.freeze({
  '/': {
    title: 'ForexOrbit Academy: online forex trading education and practice',
    description: 'ForexOrbit Academy teaches forex step by step: structured courses, practice on a simulated market with virtual funds, instructor feedback and free lessons.',
  },
  '/courses': {
    title: 'Forex trading courses, beginner to advanced | ForexOrbit Academy',
    description: 'ForexOrbit Academy courses, beginner to advanced: forex fundamentals, technical analysis, trading strategies and spotting scams. Read a free lesson first.',
  },
  '/about': {
    title: 'About ForexOrbit Academy and its founder',
    description: 'About ForexOrbit Academy: an independently run forex education and practice platform with structured courses, a virtual-funds desk and instructor reviews.',
  },
  '/how-it-works': {
    title: 'How it works | ForexOrbit Academy',
    description: 'How ForexOrbit Academy works: learn lesson by lesson, practise on a simulated market with virtual funds, get instructor feedback and track your progress.',
  },
  '/pricing': {
    title: 'Pricing | ForexOrbit Academy',
    description: 'ForexOrbit Academy pricing: pay once per course, with no subscription. Sign-up, enrolling, the scam-awareness course and the practice desk are free.',
  },
  '/help': {
    title: 'Help centre | ForexOrbit Academy',
    description: 'ForexOrbit Academy help centre: getting started, courses and lessons, tracking your progress and fixing problems with your account.',
  },
  '/support': {
    title: 'Contact us | ForexOrbit Academy',
    description: 'Contact ForexOrbit Academy: general enquiries, technical support, student help, business enquiries, feedback and complaints, all answered by email.',
  },
  '/legal': {
    title: 'Legal and trust | ForexOrbit Academy',
    description: 'ForexOrbit Academy policies in one place: terms of service, privacy, refunds, risk disclosure, the educational disclaimer and who runs the platform.',
  },
  '/privacy': {
    title: 'Privacy policy | ForexOrbit Academy',
    description: 'How ForexOrbit Academy collects, uses and protects your personal data, the services that process it, and the choices you have about it.',
  },
  '/terms': {
    title: 'Terms of service | ForexOrbit Academy',
    description: 'The terms that apply when you use ForexOrbit Academy, its courses and its simulated trading tools.',
  },
  '/refunds': {
    title: 'Refund policy | ForexOrbit Academy',
    description: 'How ForexOrbit Academy course payments work through Paystack, and how refund requests are reviewed and paid back.',
  },
  '/risk-disclosure': {
    title: 'Forex risk disclosure | ForexOrbit Academy',
    description: 'The real risks of trading forex: market moves, leverage, and why results on the ForexOrbit Academy practice desk are simulated, not real.',
  },
  '/disclaimer': {
    title: 'Educational disclaimer | ForexOrbit Academy',
    description: 'What ForexOrbit Academy lessons, instructor feedback and the practice desk are, and why they are general education rather than personal advice.',
  },
  '/cookies': {
    title: 'Cookie Policy | ForexOrbit Academy',
    description: 'The cookies and browser storage ForexOrbit Academy uses, why, and how to change your choices. No analytics, tracking or advertising cookies.',
  },
  '/login': { title: 'Sign in | ForexOrbit Academy', description: 'Sign in to your ForexOrbit Academy account.' },
  '/signup': { title: 'Create an account | ForexOrbit Academy', description: 'Create a ForexOrbit Academy account to start learning forex.' },
  '/forgot-password': { title: 'Reset your password | ForexOrbit Academy', description: 'Get a password reset link for your ForexOrbit Academy account.' },
  '/reset-password': { title: 'Choose a new password | ForexOrbit Academy', description: 'Choose a new password for your ForexOrbit Academy account.' },
  '/verify-email': { title: 'Verify your email | ForexOrbit Academy', description: 'Confirm the email address of your ForexOrbit Academy account.' },
});

/** Plain text cut at a word boundary to about `max` characters, with an ellipsis when cut. */
function clip(text, max = 158) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[,;:.\s]+$/, '')}…`;
}

const titleCase = (s) => String(s || '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase());

/** "beginner" -> "Beginner"; unknown levels are left out. */
function levelLabel(difficulty) {
  return ['beginner', 'intermediate', 'advanced'].includes(difficulty) ? titleCase(difficulty) : '';
}

/**
 * A course page's title and description, from the course's own fields only. The title is unique
 * because course titles are; the level is added when it fits the usual ~70 character display.
 */
function courseMeta(course) {
  const name = String(course.title || '').trim();
  const level = levelLabel(course.difficulty);
  const withLevel = `${name}: ${level ? `${level.toLowerCase()} ` : ''}forex course | ${SITE_NAME}`;
  const title = withLevel.length <= 70 ? withLevel : `${name} | ${SITE_NAME}`;
  const source = course.summaryText || course.descriptionText || '';
  const facts = [level && `${level} level`, course.lessonCount ? `${course.lessonCount} lessons` : '', course.free ? 'free course' : ''].filter(Boolean).join(', ');
  let description = clip(source, 158);
  if (!description) description = clip(`${name}: a forex course at ${SITE_NAME}${facts ? ` (${facts})` : ''}.`);
  else if (description.length < 110 && facts) description = clip(`${description.replace(/[.\s]*$/, '.')} ${facts.charAt(0).toUpperCase()}${facts.slice(1)}.`);
  return { title, description };
}

// ---------------------------------------------------------------------------------------------
// Structured data (JSON-LD). Only what the page itself shows; no ratings, prices, counts or claims.
// ---------------------------------------------------------------------------------------------

/** JSON for a <script type="application/ld+json">: "<", ">" and "&" escaped so it cannot close the tag. */
function jsonLdScript(data) {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const ORG_ID = `${SITE_ORIGIN}/#organization`;
const SITE_ID = `${SITE_ORIGIN}/#website`;

function organizationLd({ email } = {}) {
  const org = { '@type': 'EducationalOrganization', '@id': ORG_ID, name: SITE_NAME, alternateName: [...ALTERNATE_NAMES], description: SITE_DESCRIPTION, url: `${SITE_ORIGIN}/`, logo: { '@type': 'ImageObject', url: absoluteUrl(LOGO_PATH), width: 512, height: 512 } };
  if (OFFICIAL_PROFILES.length) org.sameAs = [...OFFICIAL_PROFILES];
  if (email) {
    org.email = email;
    // Verified public inboxes only (lib/contact.ts). No telephone or address: none is verified for publication.
    org.contactPoint = [{ '@type': 'ContactPoint', contactType: 'customer support', email, availableLanguage: 'en' }];
  }
  return org;
}

function websiteLd() {
  return { '@type': 'WebSite', '@id': SITE_ID, name: SITE_NAME, alternateName: [...ALTERNATE_NAMES], description: SITE_DESCRIPTION, url: `${SITE_ORIGIN}/`, inLanguage: 'en', publisher: { '@id': ORG_ID } };
}

/** items: [[name, path], ...] from the home page down to the current page. */
function breadcrumbLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: canonicalUrl(path) })),
  };
}

/**
 * A schema.org Course for a public course page. Fields come from the stored course and the page
 * shows each of them, including the price (`price`: { amount, currency } for a paid course; a free
 * course is offered at 0). No rating, review, enrolment count or instructor credentials: none is
 * shown on the page or stored as public fact.
 *
 * Google's course info result also needs hasCourseInstance with a workload or schedule: given only
 * when the course states its estimated hours (self-paced, online), never guessed.
 */
function courseLd(course, { price } = {}) {
  const url = canonicalUrl(coursePath(course));
  const ld = {
    '@type': 'Course',
    '@id': `${url}#course`,
    name: course.title,
    description: clip(course.summaryText || course.descriptionText || course.title, 500),
    url,
    inLanguage: 'en',
    provider: { '@type': 'EducationalOrganization', '@id': ORG_ID, name: SITE_NAME, url: `${SITE_ORIGIN}/` },
  };
  const level = levelLabel(course.difficulty);
  if (level) ld.educationalLevel = level;
  const image = absoluteUrl(course.thumbnail);
  if (image) ld.image = image;
  if (Array.isArray(course.objectives) && course.objectives.length) ld.teaches = course.objectives.slice(0, 20);
  if (course.prerequisites) ld.coursePrerequisites = clip(course.prerequisites, 300);
  if (course.category) ld.about = titleCase(course.category);
  if (course.free) ld.isAccessibleForFree = true;
  if (course.free) {
    ld.offers = [{ '@type': 'Offer', category: 'Free', price: 0, priceCurrency: price && price.currency ? price.currency : 'NGN', url }];
  } else if (price && Number.isFinite(price.amount) && price.amount > 0 && price.currency) {
    ld.offers = [{ '@type': 'Offer', category: 'Paid', price: price.amount, priceCurrency: price.currency, url }];
  }
  if (typeof course.estimatedHours === 'number' && course.estimatedHours > 0) {
    ld.hasCourseInstance = [{ '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: `PT${Math.round(course.estimatedHours * 60)}M` }];
  }
  if (Array.isArray(course.syllabus) && course.syllabus.length) {
    ld.syllabusSections = course.syllabus.slice(0, 50).map((s) => ({ '@type': 'Syllabus', name: s.title, description: clip(s.lessons.map((l) => (typeof l === 'string' ? l : l.title)).join('; '), 300) }));
  }
  return ld;
}

/** The catalogue as an ItemList of course pages, in the order shown. */
function courseListLd(courses) {
  return {
    '@type': 'ItemList',
    itemListElement: courses.filter((c) => isCourseId(c.id)).slice(0, 100).map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: canonicalUrl(coursePath(c)), name: c.title })),
  };
}

/** Wraps nodes in one @graph document. */
function ldGraph(...nodes) {
  return { '@context': 'https://schema.org', '@graph': nodes.flat().filter(Boolean) };
}

module.exports = {
  ALLOWED_UNDER_PRIVATE,
  DEFAULT_OG_IMAGE,
  NOINDEX_PAGES,
  OFFICIAL_PROFILES,
  PAGE_SEO,
  PRIVATE_HEADER_SOURCES,
  PRIVATE_PATTERNS,
  PRIVATE_PREFIXES,
  PUBLIC_PAGES,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  absoluteUrl,
  breadcrumbLd,
  canonicalUrl,
  clip,
  courseLd,
  courseListLd,
  courseMeta,
  coursePath,
  jsonLdScript,
  ldGraph,
  levelLabel,
  noindexHeaderRules,
  organizationLd,
  robotsTxt,
  sitemapXml,
  llmsTxt,
  websiteLd,
};
