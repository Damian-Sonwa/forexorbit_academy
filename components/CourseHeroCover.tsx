/**
 * The cover at the top of a course page (and the builder's preview of it).
 * An instructor's uploaded cover already shows the course name, so the page does not print the
 * title over it: the picture is shown clean, the level/category chips sit below it, and the
 * heading stays in the page for screen readers. Over a stock catalog photo (no cover, or one that
 * failed to load) the title is drawn on the image as before.
 */
import { useState, type ReactNode } from 'react';
import CourseCover from '@/components/CourseCover';
import { coverCarriesTitle } from '@/lib/course-cover-title';

interface Props {
  course: { _id?: string; id?: string; title?: string; thumbnail?: string | null };
  title: string;
  chips: ReactNode;
  priority?: boolean;
}

export default function CourseHeroCover({ course, title, chips, priority = false }: Props) {
  const [titleOnCover, setTitleOnCover] = useState(() => coverCarriesTitle(course));
  const cover = (
    <CourseCover
      course={course}
      aspect="aspect-[16/9] sm:aspect-[21/9]"
      priority={priority}
      className="rounded-none"
      onStockPhoto={(stock) => setTitleOnCover(!stock)}
    />
  );

  if (titleOnCover) {
    return (
      <div data-testid="course-hero-cover" data-title-on-cover="true">
        {cover}
        <div className="px-5 pt-5 sm:px-7">
          <div className="flex flex-wrap items-center gap-2">{chips}</div>
          <h1 className="sr-only">{title}</h1>
        </div>
      </div>
    );
  }

  return (
    <div className="relative" data-testid="course-hero-cover" data-title-on-cover="false">
      {cover}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--fo-surface-1)] via-[color-mix(in_srgb,var(--fo-surface-1)_35%,transparent)] to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
        <div className="mb-3 flex flex-wrap items-center gap-2">{chips}</div>
        <h1 className="page-title break-words sm:!text-[2.5rem]">{title}</h1>
      </div>
    </div>
  );
}
