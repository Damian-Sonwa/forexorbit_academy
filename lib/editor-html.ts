/**
 * HTML from the rich-text editor (components/RichTextEditor.tsx, react-quill-new / Quill 2).
 * Quill 2.0.3's getSemanticHTML writes every space as &nbsp;, which would stop saved text from
 * wrapping; ordinary spaces are restored. An editor holding only an empty paragraph saves ''.
 */
export function normalizeEditorHtml(html: string): string {
  const text = typeof html === 'string' ? html.replace(/&nbsp;/g, ' ').replace(/ /g, ' ') : '';
  return /^<p>(<br\s*\/?>)?\s*<\/p>$/i.test(text.trim()) ? '' : text;
}
