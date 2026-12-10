'use strict';

/**
 * Communication Centre inboxes: which receiving addresses belong to which inbox, and the sender
 * identity each inbox replies with. Server-side only; routing never depends on anything the browser
 * sends. The addresses are not secrets, so they have defaults matching the Resend setup
 * (mail.forexorbit-academy.top). Each can be overridden:
 *
 *   INBOX_SUPPORT_ADDRESS   default support@mail.forexorbit-academy.top
 *   INBOX_FEEDBACK_ADDRESS  default feedback@mail.forexorbit-academy.top
 *   INBOX_SUPPORT_FROM_NAME default "ForexOrbit Support"
 *   INBOX_FEEDBACK_FROM_NAME default "ForexOrbit Feedback"
 *
 * Also the small, pure email helpers the inbox needs: address parsing (with RFC 2047 encoded
 * names), header value checks that stop header injection, subjects and message-id lists.
 */

const { isValidEmail } = require('../email-address');

const INBOXES = Object.freeze(['support', 'feedback']);
const DEFAULTS = Object.freeze({
  support: Object.freeze({ address: 'support@mail.forexorbit-academy.top', name: 'ForexOrbit Support', label: 'Support' }),
  feedback: Object.freeze({ address: 'feedback@mail.forexorbit-academy.top', name: 'ForexOrbit Feedback', label: 'Feedback' }),
});

const CONTROL = /[\u0000-\u001f\u007f]/g;

/** A display name safe inside a From header: no control characters, quotes or angle brackets. */
function cleanDisplayName(value, fallback) {
  const text = typeof value === 'string' ? value.replace(CONTROL, ' ').replace(/["<>\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 64) : '';
  return text || fallback;
}

function inboxConfig(env = process.env) {
  const out = {};
  for (const inbox of INBOXES) {
    const key = inbox.toUpperCase();
    const raw = typeof env[`INBOX_${key}_ADDRESS`] === 'string' ? env[`INBOX_${key}_ADDRESS`].trim().toLowerCase() : '';
    const address = raw && isValidEmail(raw) ? raw : DEFAULTS[inbox].address;
    out[inbox] = { inbox, address, name: cleanDisplayName(env[`INBOX_${key}_FROM_NAME`], DEFAULTS[inbox].name), label: DEFAULTS[inbox].label };
  }
  return out;
}

const isInbox = (value) => INBOXES.includes(value);

/** The inbox for a set of recipient addresses: Support first, then Feedback; null if neither. */
function routeInbox(addresses, config = inboxConfig()) {
  const set = new Set((addresses || []).map((a) => parseAddress(a).email).filter(Boolean));
  for (const inbox of INBOXES) if (set.has(config[inbox].address)) return inbox;
  return null;
}

const isOwnAddress = (email, config = inboxConfig()) => INBOXES.some((inbox) => config[inbox].address === email);

/** `ForexOrbit Support <support@...>` for an inbox. */
const senderOf = (inbox, config = inboxConfig()) => `${config[inbox].name} <${config[inbox].address}>`;

/** Decodes RFC 2047 encoded words (=?UTF-8?B?...?= and =?UTF-8?Q?...?=); anything odd is left as is. */
function decodeWords(value) {
  return String(value).replace(/=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g, (whole, charset, enc, data) => {
    try {
      const cs = String(charset).toLowerCase().split('*')[0];
      const nodeCs = cs === 'utf-8' || cs === 'utf8' ? 'utf8' : cs === 'iso-8859-1' || cs === 'latin1' || cs === 'us-ascii' ? 'latin1' : null;
      if (!nodeCs) return whole;
      const bytes = enc.toUpperCase() === 'B'
        ? Buffer.from(data, 'base64')
        : Buffer.from(data.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
      return bytes.toString(nodeCs);
    } catch {
      return whole;
    }
  });
}

/**
 * `"Ada Lovelace" <ada@example.com>`, `ada@example.com` or `<ada@example.com>` ->
 * { email (lower case, validated) | null, name | null }. Never throws.
 */
function parseAddress(value) {
  if (typeof value !== 'string') return { email: null, name: null };
  const raw = value.slice(0, 600).trim();
  let email = raw;
  let name = null;
  const angle = raw.match(/^(.*)<([^<>]+)>\s*$/);
  if (angle) {
    email = angle[2];
    name = angle[1].trim().replace(/^"(.*)"$/, '$1').trim() || null;
  }
  email = email.trim().toLowerCase();
  if (!isValidEmail(email)) email = null;
  if (name) {
    name = decodeWords(name).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
    if (name && email && name.toLowerCase() === email) name = null;
  }
  return { email, name };
}

const addressList = (value) => (Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [])
  .filter((v) => typeof v === 'string')
  .slice(0, 50)
  .map((v) => parseAddress(v).email)
  .filter(Boolean);

/** A subject for storage and display: decoded, no control characters, at most 300 characters. */
function cleanSubject(value) {
  const text = typeof value === 'string' ? decodeWords(value).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  return text || '(no subject)';
}

/** "Re: <subject>" once, never "Re: Re: ...". Header-safe (cleanSubject removed line breaks). */
function replySubject(subject) {
  const base = cleanSubject(subject);
  return /^re\s*:/i.test(base) ? base : `Re: ${base}`.slice(0, 300);
}

/** The thread key of a subject: reply and forward prefixes removed, lower case. */
const subjectKey = (subject) => cleanSubject(subject).replace(/^((re|fwd?|aw|sv)\s*(\[\d+\])?\s*:\s*)+/i, '').toLowerCase();

// A message id is "<local@domain>" made of printable characters without spaces or angle brackets.
const MESSAGE_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/;
const isMessageId = (value) => typeof value === 'string' && MESSAGE_ID.test(value);

/** All valid message ids in a References / In-Reply-To header value (bounded). */
function messageIds(value) {
  if (typeof value !== 'string') return [];
  return [...new Set(value.slice(0, 8000).match(/<[^<>\s]{1,250}>/g) || [])].filter(isMessageId).slice(0, 50);
}

/** Case-insensitive header read from Resend's `headers` object. */
function header(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const want = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === want) return Array.isArray(value) ? String(value[0] ?? '') : typeof value === 'string' ? value : '';
  }
  return '';
}

module.exports = {
  DEFAULTS,
  INBOXES,
  addressList,
  cleanDisplayName,
  cleanSubject,
  decodeWords,
  header,
  inboxConfig,
  isInbox,
  isMessageId,
  isOwnAddress,
  messageIds,
  parseAddress,
  replySubject,
  routeInbox,
  senderOf,
  subjectKey,
};
