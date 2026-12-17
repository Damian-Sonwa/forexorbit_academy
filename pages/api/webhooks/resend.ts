/**
 * POST: Resend delivery events (Phase 14). No session: the request must carry a valid Svix
 * signature over the raw body made with RESEND_WEBHOOK_SECRET, and a timestamp within five
 * minutes. Each event id is applied once (duplicates answer 200 without changing anything).
 * Delivered, bounced, complained and failed update the notification's email state; hard bounces
 * and complaints suppress the address. Answers carry no internal details.
 *
 * Communication Centre: inbound mail to the Support or Feedback address is stored by
 * lib/communication/inbox.js. `inbox.email.received` (Resend Inboxes) and `email.received`
 * (classic domain Receiving) are both accepted; each fetches the email from Resend's API and routes
 * it server-side. Other inbox.* events are acknowledged and ignored; delivery events for administrator replies update the reply's delivery state. Logs
 * carry the event type and outcome only, never addresses, subjects or bodies.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getDb } from '@/lib/mongodb';
import { verify } from '@/lib/communication/resend-webhook';
import { applyProviderEvent } from '@/lib/communication/delivery';
import { applyOutboundEvent, ingestInboxReceived, ingestReceived, staffNotifier } from '@/lib/communication/inbox';
import { createInboxProvider } from '@/lib/communication/inbox-provider';
import { deliverToRecipients } from '@/lib/communication/deliver';
import { recordWebhookFailure, sendWebhookLimited, webhookGate } from '@/lib/webhook-rate-limit';

export const config = { api: { bodyParser: false } };
const MAX_BYTES = 256 * 1024;

async function rawBody(req: NextApiRequest): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BYTES) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    // Rate limits run before the body is read or the signature is computed (lib/webhook-rate-limit.js).
    const gate = await webhookGate('resend', req, { getDb });
    if (!gate.allowed) {
      console.warn(JSON.stringify({ event: 'resendWebhook', result: 'rate_limited', reason: gate.reason }));
      return sendWebhookLimited(res, gate);
    }
    const body = await rawBody(req);
    if (body === null) return res.status(413).json({ error: 'Too large' });
    const checked = verify(body, req.headers as Record<string, string | string[] | undefined>, process.env.RESEND_WEBHOOK_SECRET || '');
    if (!checked.ok) {
      // Bad or missing signature, stale timestamp or broken body count towards the failure limit;
      // 503 (secret not configured here) is our fault, not the sender's, and does not.
      if (checked.status !== 503) recordWebhookFailure('resend', req);
      console.warn(JSON.stringify({ event: 'resendWebhook', result: 'refused', status: checked.status }));
      return res.status(checked.status).json({ error: 'Refused' });
    }
    const db = await getDb();
    const type = checked.event.type;
    if (type === 'email.received' || type === 'inbox.email.received') {
      const ingest = type === 'inbox.email.received' ? ingestInboxReceived : ingestReceived;
      const inbound = await ingest(db, checked.event.data, { provider: createInboxProvider(), notify: staffNotifier(db, deliverToRecipients), eventId: checked.event.eventId });
      console.log(JSON.stringify({ event: 'resendWebhook', type, outcome: inbound.outcome, ...(inbound.category ? { category: inbound.category, spam: Boolean(inbound.spam), welfare: Boolean(inbound.welfare) } : {}) }));
      return res.status(200).json({ received: true });
    }
    if (type.startsWith('inbox.')) {
      // Thread, label, draft and sent events from Resend Inboxes: nothing to store here.
      console.log(JSON.stringify({ event: 'resendWebhook', type, outcome: 'ignored' }));
      return res.status(200).json({ received: true });
    }
    const result = await applyProviderEvent(db, checked.event);
    const reply = result.matched ? null : await applyOutboundEvent(db, checked.event);
    console.log(JSON.stringify({ event: 'resendWebhook', type: checked.event.type, matched: result.matched || Boolean(reply && reply.matched), duplicate: result.duplicate || Boolean(reply && reply.duplicate) }));
    return res.status(200).json({ received: true });
  } catch {
    console.error(JSON.stringify({ event: 'resendWebhook', result: 'failed' }));
    return res.status(500).json({ error: 'Unexpected error' });
  }
}
