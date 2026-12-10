'use strict';

/**
 * The Resend calls the Communication Centre makes, behind one small interface so the service can
 * be tested with a fake provider and no real email is ever sent by the test suite:
 *
 *   getReceived(emailId)              GET  /emails/receiving/{id}?html_format=cid
 *   getInboxEmail(inbox, thread, id)  GET  /inboxes/{inbox}/threads/{thread_id}/emails/{email_id}
 *                                     (Resend Inboxes; {inbox} may be the inbox address. SDK 6.13
 *                                     has no inboxes helper, so the SDK's generic get() is used.)
 *   getAttachment(emailId, id)        GET  /emails/receiving/{email_id}/attachments/{id}
 *   send(payload, idempotencyKey)     POST /emails with an Idempotency-Key (kept 24 h by Resend)
 *   download(url, maxBytes)           fetch a signed attachment URL with a byte cap
 *
 * Every method resolves to { ok: true, data } or { ok: false, error: { name, status? } } and never
 * throws. The API key (RESEND_API_KEY) stays on the server; nothing here is logged.
 */

const TIMEOUT_MS = 10_000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve({ __timeout: true }), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function errorOf(error) {
  if (!error || typeof error !== 'object') return { name: 'unknown' };
  const name = typeof error.name === 'string' && /^[a-z_]{1,64}$/i.test(error.name) ? error.name : 'unknown';
  const status = Number.isInteger(error.statusCode) ? error.statusCode : undefined;
  return status ? { name, status } : { name };
}

function createInboxProvider({ env = process.env, client = null, fetchImpl = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  const apiKey = () => (typeof env.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : '');
  let instance = client;
  const resend = () => {
    if (!instance) instance = new (require('resend').Resend)(apiKey());
    return instance;
  };
  const configured = () => Boolean(client || apiKey());

  async function call(run) {
    if (!configured()) return { ok: false, error: { name: 'missing_api_key' } };
    try {
      const pending = run(resend());
      const result = await withTimeout(pending, timeoutMs);
      if (result && result.__timeout) {
        Promise.resolve(pending).catch(() => {});
        return { ok: false, error: { name: 'timeout' } };
      }
      if (!result || result.error) return { ok: false, error: errorOf(result && result.error) };
      return { ok: true, data: result.data };
    } catch {
      return { ok: false, error: { name: 'exception' } };
    }
  }

  return {
    configured,
    getReceived: (emailId) => call((r) => r.emails.receiving.get(emailId, { html_format: 'cid' })),
    getInboxEmail: (inbox, threadId, emailId) => call((r) => r.get(`/inboxes/${encodeURIComponent(inbox)}/threads/${encodeURIComponent(threadId)}/emails/${encodeURIComponent(emailId)}`)),
    getAttachment: (emailId, id) => call((r) => r.emails.receiving.attachments.get({ emailId, id })),
    send: (payload, idempotencyKey) => call((r) => r.emails.send(payload, { idempotencyKey })),
    async download(url, maxBytes) {
      if (typeof fetchImpl !== 'function') return { ok: false, error: { name: 'no_fetch' } };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs * 3);
      try {
        const res = await fetchImpl(url, { signal: controller.signal, redirect: 'error' });
        if (!res.ok) return { ok: false, error: { name: res.status === 403 || res.status === 404 ? 'expired' : 'http_error', status: res.status } };
        const declared = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : NaN);
        if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, error: { name: 'too_large' } };
        const chunks = [];
        let size = 0;
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > maxBytes) {
              controller.abort();
              return { ok: false, error: { name: 'too_large' } };
            }
            chunks.push(Buffer.from(value));
          }
        } else {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > maxBytes) return { ok: false, error: { name: 'too_large' } };
          chunks.push(buf);
        }
        return { ok: true, data: Buffer.concat(chunks) };
      } catch {
        return { ok: false, error: { name: controller.signal.aborted ? 'timeout' : 'exception' } };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

module.exports = { createInboxProvider };
