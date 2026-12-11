/**
 * The lesson heading as students see it ("Lesson 3 of 12", module, title, tagline). Shared by the
 * student lesson page and the builder's previews. Older titles may contain markup; they pass
 * through the student sanitizer as before. The tagline is plain text (rendered as text, never as
 * markup). `titleSize` is the author's choice in the course builder: standard, large or display.
 */

import { sanitizeForStudentView } from '@/lib/html-sanitizer';

export type LessonTitleSize = 'standard' | 'large' | 'display';

const SIZE_CLASS: Record<LessonTitleSize, string> = {
  standard: 'lesson-title',
  large: 'lesson-title lesson-title-large',
  display: 'lesson-title lesson-title-display',
};

export default function LessonHeader({ title, tagline, titleSize = 'standard', position, total, moduleTitle }: {
  title: string;
  tagline?: string | null;
  titleSize?: LessonTitleSize | string | null;
  position: number;
  total: number;
  moduleTitle?: string | null;
}) {
  const size: LessonTitleSize = titleSize === 'large' || titleSize === 'display' ? titleSize : 'standard';
  const line = typeof tagline === 'string' ? tagline.trim() : '';
  return (
    <div className="mb-5 sm:mb-6" data-testid="lesson-header" data-title-size={size}>
      {position > 0 && (
        <p className="page-kicker mb-2" data-testid="lesson-position">
          Lesson {position} of {total}
          {moduleTitle ? <span className="text-ink-subtle"> · {moduleTitle}</span> : null}
        </p>
      )}
      <h1
        className={SIZE_CLASS[size]}
        dangerouslySetInnerHTML={{ __html: sanitizeForStudentView(title || 'Lesson') }}
      />
      {line && <p className="lesson-tagline" data-testid="lesson-tagline">{line}</p>}
    </div>
  );
}
