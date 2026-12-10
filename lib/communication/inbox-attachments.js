'use strict';

/**
 * Attachment policy for the Communication Centre. Resend keeps received attachments and hands out
 * a signed download URL that lasts about an hour (GET /emails/receiving/{email_id}/attachments/{id}).
 * ForexOrbit stores only the metadata. When an administrator downloads a file, the server asks
 * Resend for a fresh URL, fetches the bytes with a size cap and checks the leading bytes against
 * the declared type. It then serves the file as a download with a fixed, allowlisted content type,
 * a sanitised filename, nosniff and a sandbox CSP (pages/api/admin/inbox/attachment.ts). Filenames
 * from the email are never used as paths or storage keys, and no public URL is ever issued.
 *
 * Allowed: PDF, PNG, JPEG, GIF, WebP, plain text, CSV, DOCX, XLSX; at most 10 MB each. Everything
 * else (executables, archives, HTML, SVG, macro-enabled Office files and the like) is listed in the
 * conversation but cannot be downloaded through the app.
 */

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ZIP = (b) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07);
const TEXT = (b) => !b.subarray(0, 4096).includes(0);

/** content type -> { ext: allowed extensions, magic: check on the leading bytes } */
const ALLOWED = Object.freeze({
  'application/pdf': { ext: ['pdf'], magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  'image/png': { ext: ['png'], magic: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/jpeg': { ext: ['jpg', 'jpeg'], magic: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/gif': { ext: ['gif'], magic: (b) => /^GIF8[79]a/.test(b.subarray(0, 6).toString('latin1')) },
  'image/webp': { ext: ['webp'], magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  'text/plain': { ext: ['txt', 'log'], magic: TEXT },
  'text/csv': { ext: ['csv'], magic: TEXT },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: ['docx'], magic: ZIP },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: ['xlsx'], magic: ZIP },
});

const ID = /^[A-Za-z0-9-]{8,64}$/;

/** A display filename: no path, no control or reserved characters, bounded; never a storage key. */
function safeFilename(value) {
  const base = typeof value === 'string' ? value.split(/[\\/]/).pop() : '';
  const clean = String(base || '')
    .replace(/[\u0000-\u001f\u007f"<>:|?*%]/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return clean || 'attachment';
}

const extensionOf = (name) => {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1].toLowerCase() : '';
};

const normalType = (value) => (typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '');

/**
 * Decides whether an attachment may be downloaded: { allowed, reason }. `size` is optional (the
 * webhook metadata has none; the API response has it).
 */
function attachmentPolicy({ filename, contentType, size }) {
  const type = normalType(contentType);
  const rule = ALLOWED[type];
  if (!rule) return { allowed: false, reason: 'type_not_allowed' };
  if (!rule.ext.includes(extensionOf(safeFilename(filename)))) return { allowed: false, reason: 'extension_mismatch' };
  if (typeof size === 'number' && (size > MAX_ATTACHMENT_BYTES || size < 0)) return { allowed: false, reason: 'too_large' };
  return { allowed: true, reason: null };
}

/** Normalises one attachment entry from Resend (webhook or API) into stored metadata, or null. */
function normaliseAttachment(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !ID.test(raw.id)) return null;
  const filename = safeFilename(raw.filename);
  const contentType = normalType(raw.content_type) || 'application/octet-stream';
  const size = Number.isFinite(raw.size) && raw.size >= 0 ? Math.floor(raw.size) : null;
  const policy = attachmentPolicy({ filename, contentType, size: size ?? undefined });
  return {
    id: raw.id,
    filename,
    contentType,
    size,
    inline: raw.content_disposition === 'inline',
    allowed: policy.allowed,
    refusedReason: policy.reason,
  };
}

/** A content type for a filename whose extension is on the allowlist; otherwise octet-stream. */
function typeForFilename(name) {
  const ext = extensionOf(safeFilename(name));
  const hit = Object.entries(ALLOWED).find(([, rule]) => rule.ext.includes(ext));
  return hit ? hit[0] : 'application/octet-stream';
}

/** Checks downloaded bytes before they are served: size and leading bytes against the type. */
function checkDownloaded(buffer, { contentType, filename }) {
  if (!Buffer.isBuffer(buffer)) return { ok: false, reason: 'unreadable' };
  if (buffer.length > MAX_ATTACHMENT_BYTES) return { ok: false, reason: 'too_large' };
  const policy = attachmentPolicy({ filename, contentType, size: buffer.length });
  if (!policy.allowed) return { ok: false, reason: policy.reason };
  if (!ALLOWED[normalType(contentType)].magic(buffer)) return { ok: false, reason: 'content_mismatch' };
  return { ok: true };
}

/** The Content-Disposition header: ASCII fallback plus RFC 5987 UTF-8 name. */
function dispositionHeader(filename) {
  const name = safeFilename(filename);
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/[\\"]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** A download URL from the provider must be plain https to a public host name. */
function safeDownloadUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || /^[\d.]+$/.test(host) || host.includes(':')) return null;
  return url.toString();
}

module.exports = {
  ALLOWED,
  MAX_ATTACHMENT_BYTES,
  attachmentPolicy,
  checkDownloaded,
  dispositionHeader,
  normaliseAttachment,
  safeDownloadUrl,
  safeFilename,
  typeForFilename,
};
