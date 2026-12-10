/**
 * GET /api/admin/inbox/attachment?m=<inbound message id>&a=<attachment id>
 * Downloads one attachment of a received email (Admin and Super Admin only). The attachment must
 * be listed on that stored message: an id that is not there is refused, so Resend ids cannot be
 * probed through this route. The server asks Resend for a fresh signed URL (valid about an hour),
 * fetches at most 10 MB and checks the leading bytes against the allowlisted type. It then serves
 * the bytes itself as a download. The response has a fixed content type, a sanitised filename,
 * nosniff, a sandbox CSP and no caching. The signed URL never reaches the browser.
 */
import type { NextApiResponse } from 'next';
import { withAuth, type AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { adminReadLimiter, allowRequest } from '@/lib/content-rate-limit';
import { setPrivateNoStore } from '@/lib/lesson-documents';
import { isMessageDocId } from '@/lib/communication/inbox';
import { createInboxProvider } from '@/lib/communication/inbox-provider';
import { MAX_ATTACHMENT_BYTES, checkDownloaded, dispositionHeader, safeDownloadUrl } from '@/lib/communication/inbox-attachments';

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export default withAuth(async (req: AuthRequest, res: NextApiResponse): Promise<void> => {
  setPrivateNoStore(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    if (!(await allowRequest(adminReadLimiter, { userId: req.user!.userId, res, getDb }))) return;
    const messageId = one(req.query.m);
    const attachmentId = one(req.query.a);
    if (!isMessageDocId(messageId) || !messageId.startsWith('in_') || !/^[A-Za-z0-9-]{8,64}$/.test(attachmentId)) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    const db = await getDb();
    const message = await db.collection('inboxMessages').findOne({ _id: messageId as never, kind: 'inbound' }, { projection: { providerEmailId: 1, attachments: 1, source: 1 } });
    const attachment = message && Array.isArray(message.attachments) ? message.attachments.find((a: { id: string }) => a && a.id === attachmentId) : null;
    if (!message || !attachment) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    if (!attachment.allowed) {
      res.status(415).json({ error: 'This file type is not allowed to be downloaded through ForexOrbit.', code: attachment.refusedReason || 'type_not_allowed' });
      return;
    }
    const provider = createInboxProvider();
    const meta = await provider.getAttachment(message.providerEmailId, attachmentId);
    if (!meta.ok) {
      const gone = meta.error.name === 'not_found' || meta.error.status === 404;
      // Resend documents attachment downloads for Receiving emails only; for an email that arrived
      // through Resend Inboxes the Receiving endpoint may not know it.
      const inboxEmail = message.source === 'inbox';
      res.status(gone ? 410 : 502).json({ error: gone ? (inboxEmail ? 'Resend does not provide this Inbox attachment through its API. Open the email in Resend (Inboxes) to download it.' : 'The email provider no longer has this attachment.') : 'The attachment could not be fetched from the email provider. Try again shortly.' });
      return;
    }
    const url = safeDownloadUrl(meta.data && meta.data.download_url);
    if (!url) {
      res.status(502).json({ error: 'The email provider returned an unusable download link.' });
      return;
    }
    const size = meta.data && typeof meta.data.size === 'number' && Number.isFinite(meta.data.size) ? meta.data.size : null;
    if (size !== null && size > MAX_ATTACHMENT_BYTES) {
      res.status(413).json({ error: 'This attachment is larger than 10 MB.' });
      return;
    }
    const got = await provider.download(url, MAX_ATTACHMENT_BYTES);
    if (!got.ok) {
      const status = got.error.name === 'too_large' ? 413 : got.error.name === 'expired' ? 410 : 502;
      res.status(status).json({ error: status === 413 ? 'This attachment is larger than 10 MB.' : status === 410 ? 'The download link expired. Try again.' : 'The attachment could not be downloaded.' });
      return;
    }
    const checked = checkDownloaded(got.data, { contentType: attachment.contentType, filename: attachment.filename });
    if (!checked.ok) {
      res.status(415).json({ error: 'The file does not match its declared type, so it was not served.', code: checked.reason });
      return;
    }
    res.setHeader('Content-Type', attachment.contentType);
    res.setHeader('Content-Length', String(got.data.length));
    res.setHeader('Content-Disposition', dispositionHeader(attachment.filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.status(200).send(got.data);
  } catch {
    console.error(JSON.stringify({ event: 'adminInboxAttachment', result: 'failed' }));
    res.status(500).json({ error: 'Unexpected error' });
  }
}, ['admin', 'superadmin']);
