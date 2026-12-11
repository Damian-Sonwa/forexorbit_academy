/**
 * Lesson heading (course builder): the headline size and a one-line tagline, validated on the
 * server, saved with the lesson, and shown to students above the lesson (components/course/
 * LessonHeader.tsx) at the size the author chose. The tagline is plain text, never markup.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const A = require('../lib/account-access');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function compileHeader() {
  const code = ts.transpileModule(read('components/course/LessonHeader.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  const localRequire = (id) => (id === '@/lib/html-sanitizer' ? { sanitizeForStudentView: (s) => s } : require(id));
  new Function('exports', 'require', 'module', code)(mod.exports, localRequire, mod);
  return mod.exports.default;
}

test('server: the tagline is one line of plain text up to 160 characters; empty clears it', () => {
  let r = A.checkLessonInput({ tagline: '  Why your stop-loss\n keeps getting   hit  ' });
  assert.equal(r.ok, true);
  assert.equal(r.patch.tagline, 'Why your stop-loss keeps getting hit');
  assert.equal(A.checkLessonInput({ tagline: '' }).patch.tagline, '');
  assert.equal(A.checkLessonInput({ tagline: null }).patch.tagline, '');
  r = A.checkLessonInput({ tagline: 'x'.repeat(161) });
  assert.equal(r.ok, false);
  assert.match(r.error, /at most 160/);
  assert.equal(A.checkLessonInput({ tagline: { $ne: 1 } }).ok, false, 'objects are refused');
  assert.equal('tagline' in A.checkLessonInput({ title: 'T' }).patch, false, 'untouched when not sent');
});

test('server: the headline size is standard, large or display', () => {
  for (const size of ['standard', 'large', 'display']) assert.equal(A.checkLessonInput({ titleSize: size }).patch.titleSize, size);
  for (const bad of ['huge', '', 3, null]) assert.equal(A.checkLessonInput({ titleSize: bad }).ok, false, String(bad));
});

test('server: a duplicated lesson keeps its heading; students (and the outline) receive it', () => {
  const member = { userId: '64b000000000000000000001', role: 'admin' };
  const course = { _id: '64b000000000000000000002', instructorId: member.userId, status: 'draft' };
  const made = A.decideLessonCreate({ member, course, body: { title: 'Support (copy)', tagline: 'Spot a real level', titleSize: 'large' } });
  assert.equal(made.ok, true);
  assert.equal(made.document.tagline, 'Spot a real level');
  assert.equal(made.document.titleSize, 'large');
  const stored = { _id: 'l1', title: 'Support', tagline: 'Spot a real level', titleSize: 'display', content: 'secret' };
  const locked = A.presentLessonRead(stored, false, 'c1');
  assert.equal(locked.tagline, 'Spot a real level', 'part of the heading, like the title');
  assert.equal(locked.titleSize, 'display');
  assert.equal(locked.content, undefined, 'protected content stays protected');
});

test('students: the heading renders at the chosen size; the tagline is text, never markup', () => {
  const LessonHeader = compileHeader();
  const html = (props) => renderToStaticMarkup(React.createElement(LessonHeader, { title: 'Support', position: 2, total: 9, ...props }));
  assert.match(html({}), /class="lesson-title"/);
  assert.doesNotMatch(html({}), /lesson-tagline/, 'no empty tagline line');
  assert.match(html({ titleSize: 'large' }), /class="lesson-title lesson-title-large"/);
  assert.match(html({ titleSize: 'display' }), /class="lesson-title lesson-title-display"/);
  assert.match(html({ titleSize: 'bogus' }), /class="lesson-title"/);
  const withTag = html({ tagline: '<img src=x onerror=alert(1)> Why levels hold' });
  assert.match(withTag, /<p class="lesson-tagline" data-testid="lesson-tagline">&lt;img src=x onerror=alert\(1\)&gt; Why levels hold<\/p>/);
  const css = read('styles/globals.css');
  for (const c of ['.lesson-title-large', '.lesson-title-display', '.lesson-tagline']) assert.ok(css.includes(c), c);
});

test('builder: the heading is a card like the blocks, with a size control, a tagline and autosave', () => {
  const editor = read('components/builder/LessonEditor.tsx');
  assert.match(editor, /<HeadingCard\b/);
  assert.match(editor, /className="rounded-2xl border border-line bg-surface-1 transition-colors focus-within:border-primary-500\/60" aria-label="Lesson heading"/, 'framed like BlockFrame');
  assert.match(editor, /role="radiogroup" aria-label="Headline size"/);
  assert.match(editor, /<textarea[\s\S]*?data-testid="lesson-title"/, 'long headlines wrap');
  assert.match(editor, /data-testid="lesson-tagline-input"/);
  assert.match(editor, /tagline=\{draft\.tagline\}\s*titleSize=\{draft\.titleSize\}/, 'the preview shows the draft heading');
  const autosave = read('components/builder/useLessonAutosave.ts');
  assert.match(autosave, /tagline: snapshot\.tagline, titleSize: snapshot\.titleSize/);
  assert.match(autosave, /a\.tagline === b\.tagline && a\.titleSize === b\.titleSize/);
  assert.match(read('pages/courses/[id]/lessons/[lessonId].tsx'), /<LessonHeader title=\{displayTitleHtml\} tagline=/);
});
