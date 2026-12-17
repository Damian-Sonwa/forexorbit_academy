'use strict';

/**
 * Communication Centre: classification of a received email (pure; no I/O).
 *
 * Every inbound email gets a category and, separately, two flags:
 *   category  support | feedback | genuine | marketing | suspicious | uncertain
 *   spam      true only for clear unsolicited marketing, a blocked sender or a flood from one sender.
 *             Spam is moved to the Spam view (never deleted) and raises no staff notification.
 *             An administrator can restore it at any time.
 *   welfare   the text may describe someone at risk of harm (self-harm, a farewell, "my will"...).
 *             Welfare is NEVER spam: a flagged email always stays in the inbox, is listed under
 *             "Needs review" for a person to read, and nothing is sent automatically. ForexOrbit is
 *             not a crisis service and the code makes no promise of help.
 *
 * The rules are deliberately conservative: a single marketing phrase only makes an email
 * "uncertain"; it takes several independent signals to call it spam, so a real student who
 * mentions "Google" or "ranking" is not filtered. Display names and From addresses are never
 * treated as proof of identity; they are only evidence for the reasons list.
 */

const CATEGORIES = Object.freeze(['support', 'feedback', 'genuine', 'marketing', 'suspicious', 'uncertain']);

// Phrases typical of unsolicited SEO / marketing / directory-listing offers. Each matched group
// counts once.
const MARKETING = Object.freeze([
  ['seo', /\b(seo|search engine optimi[sz]ation|backlinks?|link[- ]building|domain authority|\bDA\b\s*\d)/i],
  ['ranking', /\b(first page of google|top of google|rank(ing)? (higher|on google|#?1)|page one of (google|search))/i],
  ['search_registration', /\b(search (engine|index) (registration|submission)|submit your (site|website)|register your (domain|site|website) with|domain (listing|registration) (service|notice)|search index registration)/i],
  ['web_services', /\b(web(site)? (design|redesign|development) (services?|agency|package)|app development (agency|services?)|digital marketing (agency|services?|experts?)|social media (marketing|management) services?)/i],
  ['leads_traffic', /\b(lead generation|more (traffic|leads|customers) to your (site|website)|increase your (website )?traffic|targeted traffic|guest post(ing)?|sponsored post)/i],
  ['pitch', /\b(i (came across|was (going through|browsing|checking)) your (website|site)|i noticed (that )?your (website|site)|we (can|will) (help|get) your (business|website|site)|(?:affordable|competitive) (price|pricing|rates?)|free (audit|quote|consultation|proposal) for your (site|website|business))/i],
  ['bulk', /\b(unsubscribe|opt[- ]out|to stop receiving|remove me from (this|your) list|reply (with )?["“]?(stop|no|remove)["”]?)/i],
]);

// Signs of phishing, fraud or impersonation. Each matched group counts once.
const SUSPICIOUS = Object.freeze([
  ['credentials', /\b(verify your (account|identity|password)|confirm your (password|login|bank)|your account (will be|has been) (suspended|closed|locked)|reset your password (here|now)|login details)/i],
  ['money', /\b(wire transfer|western union|moneygram|gift cards?|bitcoin|usdt|crypto(currency)? (wallet|investment)|seed phrase|private key|inheritance|next of kin|beneficiary|unclaimed (funds|fortune)|million (dollars|usd|pounds|euros))/i],
  ['payment_pressure', /\b(invoice (attached|overdue)|overdue payment|urgent payment|payment (is )?(due|required) (today|immediately)|final notice)/i],
]);

// Text that may describe a person at risk. Matched words only route the email to a human; they are
// never used to judge or answer the person.
const WELFARE = /\b(suicid\w*|kill (my ?self|myself)|end (my|it all|my own) life|take my (own )?life|want to die|wish i (was|were) dead|don'?t want to (live|be alive|go on)|no (reason|point) (to|in) (live|living|going on)|self[- ]?harm|hurt(ing)? myself|cut(ting)? myself|my (last|final) (words|letter|message|goodbye)|goodbye (forever|everyone)|by the time you read this|my will\b|last will|i can'?t (go on|take it anymore|cope anymore))/i;

const URL = /\bhttps?:\/\/[^\s<>"')]+/gi;
const SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|rb\.gy|tiny\.cc)$/i;

/** The host names of http(s) links in a text (bounded). */
function linkHosts(text) {
  const hosts = [];
  for (const raw of String(text || '').slice(0, 200_000).match(URL) || []) {
    try {
      hosts.push(new globalThis.URL(raw).hostname.toLowerCase());
    } catch {
      // not a parsable URL: ignored
    }
    if (hosts.length >= 200) break;
  }
  return hosts;
}

const domainOf = (email) => (typeof email === 'string' && email.includes('@') ? email.split('@').pop().toLowerCase() : '');

/**
 * Classifies one normalised inbound email (lib/communication/inbox.js normaliseReceived).
 *   n          { from: { email, name }, subject, text, html, authentication, automated, attachments, listUnsubscribe? }
 *   context    { inbox: 'support' | 'feedback', blocked: null | { scope, value }, recentFromSender, repeatedContent }
 * Returns { category, spam, welfare, reasons: string[], score }.
 */
function classify(n, context = {}) {
  const inbox = context.inbox === 'feedback' ? 'feedback' : 'support';
  const subject = typeof n.subject === 'string' ? n.subject : '';
  const text = `${subject}\n${typeof n.text === 'string' ? n.text : ''}`.slice(0, 200_000);
  const reasons = [];
  let marketing = 0;
  let suspicious = 0;

  for (const [name, re] of MARKETING) if (re.test(text)) { marketing += 1; reasons.push(`marketing:${name}`); }
  for (const [name, re] of SUSPICIOUS) if (re.test(text)) { suspicious += 1; reasons.push(`suspicious:${name}`); }

  const hosts = linkHosts(`${text}\n${typeof n.html === 'string' ? n.html.replace(/<[^>]*\bhref\s*=\s*["']?([^"'\s>]+)[^>]*>/gi, ' $1 ') : ''}`);
  const distinct = [...new Set(hosts)];
  if (distinct.length >= 6) { marketing += 1; reasons.push('links:many'); }
  if (distinct.some((h) => SHORTENERS.test(h))) { suspicious += 1; reasons.push('links:shortener'); }
  if (distinct.some((h) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h))) { suspicious += 1; reasons.push('links:ip_address'); }

  const auth = n.authentication || null;
  if (auth && auth.dmarc === 'fail') { suspicious += 1; reasons.push('auth:dmarc_fail'); }
  if (auth && auth.spf === 'fail' && auth.dkim === 'fail') { suspicious += 1; reasons.push('auth:spf_dkim_fail'); }

  // A display name that claims to be ForexOrbit from an address outside the site's own domain.
  const name = n.from && typeof n.from.name === 'string' ? n.from.name : '';
  const fromDomain = domainOf(n.from && n.from.email);
  if (/forex\s*orbit/i.test(name) && fromDomain && !/(^|\.)forexorbit-academy\.top$/.test(fromDomain)) { suspicious += 1; reasons.push('identity:claims_forexorbit'); }

  if (n.automated) { marketing += 1; reasons.push('header:auto_submitted'); }
  if (n.listUnsubscribe) { marketing += 1; reasons.push('header:list_unsubscribe'); }

  const welfare = WELFARE.test(text);
  if (welfare) reasons.push('welfare:possible_risk');

  const blocked = context.blocked && context.blocked.value ? context.blocked : null;
  if (blocked) reasons.push(`blocked:${blocked.scope}`);
  const flood = Number(context.recentFromSender) >= 10;
  if (flood) reasons.push('volume:sender_flood');
  if (context.repeatedContent) { marketing += 1; reasons.push('volume:repeated_content'); }

  let category;
  if (suspicious >= 2 || (suspicious >= 1 && marketing >= 1)) category = 'suspicious';
  else if (marketing >= 2) category = 'marketing';
  else if (suspicious === 1 || marketing === 1) category = 'uncertain';
  else category = inbox === 'feedback' ? 'feedback' : 'support';

  // Spam: clear marketing, a blocked sender, or a flood. Suspicious mail stays visible (it may be a
  // confused real customer); a welfare match is never spam.
  let spam = !welfare && (blocked !== null || flood || (category === 'marketing' && marketing >= 3) || (category === 'marketing' && marketing >= 2 && (n.automated || n.listUnsubscribe || distinct.length >= 3)));
  // A welfare match is not marketing: it goes back to the inbox's own category for a person to read.
  if (welfare && category === 'marketing') category = inbox === 'feedback' ? 'feedback' : 'support';
  if (welfare) spam = false;

  return { category, spam, welfare, reasons: reasons.slice(0, 30), score: { marketing, suspicious, links: distinct.length } };
}

module.exports = { CATEGORIES, WELFARE, classify, domainOf, linkHosts };
