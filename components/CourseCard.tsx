/**
 * CourseCard Component
 * Displays course information with progress and enrollment
 */

import { useState } from 'react';
import Link from 'next/link';
import { Course } from '@/hooks/useCourses';
import { messageFromUnknown } from '@/lib/public-error';
import { useAuth } from '@/hooks/useAuth';
import { previewText } from '@/lib/plain-text';
import CourseCover from '@/components/CourseCover';
import { coverCarriesTitle } from '@/lib/course-cover-title';
import OrbitProgress from '@/components/ui/OrbitProgress';
import { difficultyChip } from '@/lib/difficulty-style';
import { signupHref } from '@/lib/login-redirect';

interface CourseCardProps {
  course: Course;
  onEnroll?: (courseId: string) => void | Promise<void>;
  onUnenroll?: (courseId: string) => void | Promise<void>;
  /** The course has a free text preview (lib/lesson-preview.js): link to it, with its lesson title. */
  previewLesson?: string | null;
}


export default function CourseCard({ course, onEnroll, onUnenroll, previewLesson = null }: CourseCardProps) {
  const { isAuthenticated } = useAuth();
  const courseId = course._id || course.id || '';
  const progress = Math.max(0, Math.min(100, Math.round(course.progress ?? 0)));
  const descriptionPlain = previewText(course.description);
  // One enrollment action at a time; the server's answer is shown on the card.
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // The course's own cover already shows its name; print the title only over a stock photo.
  const [stockPhoto, setStockPhoto] = useState(() => !coverCarriesTitle(course));
  const run = async (action?: (id: string) => void | Promise<void>) => {
    if (!action || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await action(courseId);
    } catch (error) {
      setActionError(messageFromUnknown(error));
    } finally {
      setBusy(false);
    }
  };
  const completed = Boolean(course.completed || (course.enrolled && (course.progress ?? 0) >= 100));
  // A free course (every lesson a free preview): visitors go straight to sign-up, then to the course.
  const free = course.free === true;
  // Readable URL when the course has one (lib/course-slug.js); id URLs redirect to it anyway.
  const coursePath = `/courses/${course.slug || courseId}`;
  const openHref = free && !isAuthenticated ? `${signupHref(coursePath)}&role=student` : coursePath;

  return (
    <article className="card card-interactive group flex h-full flex-col overflow-hidden !p-0">
      <Link href={coursePath} aria-label={course.title} tabIndex={-1} className="relative block overflow-hidden">
        <CourseCover course={course} onStockPhoto={setStockPhoto} className="rounded-none transition-transform duration-500 ease-orbit motion-safe:group-hover:scale-[1.03]" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--fo-surface-1)] to-transparent" />
        {free && <span className="chip absolute right-3 top-3 border-transparent !bg-[var(--fo-brand)] font-semibold uppercase tracking-[0.08em] !text-action-on shadow-sm" data-testid="course-card-free">Free course</span>}
        <span className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {course.difficulty && (
            <span className={`chip backdrop-blur-md ${difficultyChip(course.difficulty)}`}>{course.difficulty}</span>
          )}
          {course.status === 'archived' ? <span className="chip !bg-[color-mix(in_srgb,var(--fo-bg)_72%,transparent)] backdrop-blur-md">Archived</span> : null}
        </span>
      </Link>

      <div className="flex flex-grow flex-col px-5 pb-5 pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {course.category && <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">{course.category.replace(/-/g, ' ')}</span>}
          {completed ? <span className="chip chip-up">Completed</span> : null}
          {course.owned ? <span className="chip chip-brand">Full access</span> : null}
        </div>

        {/* Kept for screen readers and search even when the cover already shows the name. */}
        <h3 className={stockPhoto ? 'font-display text-lg font-semibold leading-snug tracking-tight text-ink' : 'sr-only'} data-testid="course-card-title">
          <Link href={coursePath} tabIndex={stockPhoto ? undefined : -1} className="transition-colors hover:text-primary-600 dark:hover:text-primary-400">
            {course.title}
          </Link>
        </h3>

        {descriptionPlain ? (
          <p className="mb-5 mt-2 line-clamp-3 flex-grow text-sm leading-relaxed text-ink-muted">{descriptionPlain}</p>
        ) : (
          <div className="flex-grow" />
        )}

        {free && !course.enrolled && (
          <p className="mb-3 text-sm font-semibold text-ink">Free <span className="font-normal text-ink-muted">· every lesson open with a free account</span></p>
        )}
        <div className="flex items-center gap-3 border-t border-line pt-4">
          {course.progress !== undefined && (course.enrolled || course.progress > 0) && (
            <OrbitProgress value={progress} size={44} stroke={3.5} label={`${course.title} progress`} tone={progress >= 100 ? 'complete' : 'brand'} />
          )}
          <Link
            href={openHref}
            className={`btn flex-1 ${course.enrolled || (free && !isAuthenticated) ? 'btn-primary' : 'btn-secondary'}`}
          >
            {!course.enrolled ? (free ? 'Open course' : 'View course') : (course.progress ?? 0) >= 100 ? 'Review' : (course.progress ?? 0) > 0 ? 'Continue' : 'Start'}
          </Link>

          {isAuthenticated && (
            <>
              {course.enrolled ? (
                <button type="button" onClick={() => void run(onUnenroll)} disabled={busy} className="btn btn-ghost px-3 text-xs">
                  {busy ? 'Leaving…' : 'Unenroll'}
                </button>
              ) : (
                <button type="button" onClick={() => void run(onEnroll)} disabled={busy} className="btn btn-primary">
                  {busy ? 'Enrolling…' : 'Enroll'}
                </button>
              )}
            </>
          )}
        </div>
        {previewLesson && !course.enrolled && !free && (
          <Link href={`${coursePath}/preview`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline dark:text-primary-300" data-testid="course-card-preview">
            Read a free lesson: <span className="truncate font-medium text-ink-muted">{previewLesson}</span>
          </Link>
        )}
        {actionError ? <p role="alert" className="mt-2 text-sm text-down">{actionError}</p> : null}
      </div>
    </article>
  );
}
