/**
 * The body of a received email. Plain text is shown by default. The formatted (HTML) version
 * renders only inside a sandboxed iframe: no scripts, forms, popups or same-origin access. A CSP
 * inside it blocks every remote load, including tracking pixels, external images, fonts and styles.
 * DOMPurify strips active content first as a second layer. Customer HTML never touches the
 * dashboard DOM.
 */

import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';

const FRAME_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

function frameDocument(html: string) {
  const clean = typeof window === 'undefined'
    ? ''
    : DOMPurify.sanitize(html, { FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta', 'base', 'frame', 'frameset'], FORBID_ATTR: ['srcset', 'action', 'formaction', 'ping'] });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}"><style>body{margin:0;padding:16px;font:14px/1.6 Inter,Arial,sans-serif;color:#1c1917;background:#fff;word-break:break-word}img{max-width:100%;height:auto}a{color:#B85C0E}</style></head><body>${clean}</body></html>`;
}

export default function EmailBody({ text, html, htmlOmitted, textTruncated }: { text: string; html: string | null; htmlOmitted: boolean; textTruncated: boolean }) {
  const [formatted, setFormatted] = useState(false);
  const doc = useMemo(() => (formatted && html ? frameDocument(html) : ''), [formatted, html]);
  return (
    <div>
      {html && (
        <div className="mb-2 flex justify-end">
          <button type="button" className="text-xs font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setFormatted((v) => !v)} aria-pressed={formatted}>
            {formatted ? 'Show plain text' : 'Show formatted'}
          </button>
        </div>
      )}
      {formatted && html ? (
        <>
          <iframe title="Formatted email" sandbox="" srcDoc={doc} referrerPolicy="no-referrer" className="h-[420px] w-full rounded-lg border border-line bg-white" data-testid="email-frame" />
          <p className="mt-1.5 text-[11px] text-ink-subtle">Remote images and links are blocked in this view. The plain-text view shows link addresses.</p>
        </>
      ) : (
        <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink" data-testid="email-text">{text || <span className="italic text-ink-subtle">This email has no text content.</span>}</div>
      )}
      {(textTruncated || htmlOmitted) && <p className="mt-2 text-xs text-caution">This email was very long, so part of it is not shown.</p>}
    </div>
  );
}
