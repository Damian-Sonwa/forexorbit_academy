/**
 * Free text lesson preview (public): /courses/[id]/preview
 *
 * The opening of one real lesson from a published course, cut on the server (lib/lesson-preview.js)
 * and rendered with the same lesson renderer students use. Pre-rendered on the server and cached
 * (see getStaticProps), so visitors and search engines get the preview without signing in; the props hold only the preview, never the rest of
 * the lesson.
 *
 * Layout (one reading column, one decision). Desktop uses the full content width (max-w-7xl, the
 * landing page's width): the header puts the course cover beside the lesson details, and the
 * continuation card sits beside the reading column (sticky) instead of under it. Phones and
 * tablets keep one column with the card after the text.
 *   header     FREE PREVIEW label, course context, the lesson heading and its length (+ cover, lg)
 *   reading    the lesson's opening, ending after "What you will learn"
 *   card       ONE continuation card: what is still to come in the lesson (section titles only),
 *              how it is taught (only what the course really has), what comes after, and the
 *              sign-up. Nothing else competes with it.
 */

import { useEffect, useState } from 'react';
import type { GetStaticPaths, GetStaticProps } from 'next';
import Seo from '@/components/Seo';
import { breadcrumbLd, canonicalUrl, levelLabel } from '@/lib/seo';
import Link from 'next/link';
import { ArrowRight, ChevronRight, ClipboardCheck, Clock, Image as ImageIcon, Layers, LineChart, ListChecks, Lock, PlayCircle } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import LessonHeader from '@/components/course/LessonHeader';
import LessonBlocks from '@/components/course/LessonBlocks';
import CourseCover from '@/components/CourseCover';
import { useAuth } from '@/hooks/useAuth';
import { loginHref, signupHref } from '@/lib/login-redirect';
import type { CoursePreviewBody } from '@/lib/lesson-preview';

type Props = { data: CoursePreviewBody; description: string; slug: string };

const READING_WPM = 200;
const titleCase = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
/** Tags for the closing sections of a lesson, so the reader sees what kind of material follows. */
const tagFor = (heading: string) => (/^summary|^recap|takeaways/i.test(heading) ? 'Recap' : /^practi[cs]e|^exercise/i.test(heading) ? 'Exercises' : /quiz/i.test(heading) ? 'Quiz' : null);

/**
 * Performance (December 2026): this page used to be rendered from the database on every request,
 * which took up to 85 s in production. It is now pre-rendered on its first request and served from
 * the cache, refreshed in the background at most every PREVIEW_REVALIDATE_SECONDS (an instructor's
 * edit shows within that time). If a refresh fails, the last good page keeps being served.
 * lib/page-warmup.js builds these pages after a server restart, so visitors rarely meet a cold one.
 */
const PREVIEW_REVALIDATE_SECONDS = 600;

export const getStaticPaths: GetStaticPaths = async () => ({ paths: [], fallback: 'blocking' });

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const ref = typeof params?.id === 'string' ? params.id : '';
  // require(): CommonJS modules, as in pages/index.tsx getStaticProps (see the note there).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getDb } = require('@/lib/mongodb') as typeof import('@/lib/mongodb');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { loadCoursePreview, previewDescription } = require('@/lib/lesson-preview') as typeof import('@/lib/lesson-preview');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { publicCourseFilter } = require('@/lib/course-lifecycle') as typeof import('@/lib/course-lifecycle');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { resolveCourseRef } = require('@/lib/course-slug') as typeof import('@/lib/course-slug');
  const db = await getDb();
  const publicFilter = publicCourseFilter();
  // Readable URL (lib/course-slug.js): /courses/<slug>/preview; the id URL moved there permanently.
  const found = await resolveCourseRef(db, ref, { publicFilter });
  if (!found || found.kind !== 'public') return { notFound: true, revalidate: PREVIEW_REVALIDATE_SECONDS };
  if (!found.canonical) return { redirect: { destination: `/courses/${found.slug}/preview`, permanent: true }, revalidate: PREVIEW_REVALIDATE_SECONDS };
  const result = await loadCoursePreview(db, found.id, { publicFilter });
  if (result.status !== 200) return { notFound: true, revalidate: PREVIEW_REVALIDATE_SECONDS };
  return { props: { data: result.body, description: previewDescription(result.body), slug: found.slug }, revalidate: PREVIEW_REVALIDATE_SECONDS };
};

export default function CoursePreviewPage({ data, description, slug }: Props) {
  const { isAuthenticated } = useAuth();
  const { course, lesson, preview, support } = data;
  const coursePath = `/courses/${slug || course.id}`;
  const signup = `${signupHref(coursePath)}&role=student`;
  const minutes = Math.max(1, Math.round(preview.totalWords / READING_WPM));
  const remainingWords = Math.max(0, preview.totalWords - preview.previewWords);
  const level = course.difficulty ? titleCase(course.difficulty) : '';
  const category = course.category ? titleCase(course.category) : '';
  // Lessons written before the builder are stored HTML; it is sanitized in the browser, so that
  // part renders after hydration (block lessons render on the server).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const legacyOnly = !preview.blocks.length && Boolean(preview.legacyHtml);
  // The longest form that fits a search result (~70 characters), always ending with the brand.
  const pageTitle = [
    `${lesson.title}: free preview from ${course.title} | ForexOrbit Academy`,
    `${lesson.title}: free lesson preview | ForexOrbit Academy`,
  ].find((t) => t.length <= 70) || `${lesson.title} | ForexOrbit Academy`;
  const previewPath = `${coursePath}/preview`;
  const ctaHref = isAuthenticated ? coursePath : signup;

  // How the rest is taught, said only where it is true (support counts come from the server).
  const taught = [
    ...(support.images > 0 ? [{ Icon: ImageIcon, text: `${support.images} chart illustration${support.images === 1 ? '' : 's'}` }] : []),
    ...(support.videos > 0 ? [{ Icon: PlayCircle, text: 'Selected video walkthroughs' }] : []),
    ...(support.practice ? [{ Icon: ListChecks, text: 'Practice questions with answers' }] : []),
    ...(support.quiz ? [{ Icon: ClipboardCheck, text: 'A short quiz' }] : []),
  ];
  const otherLessons = Math.max(0, lesson.total - 1);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Keyed tags (components/Seo.tsx) replace the site defaults instead of adding a second description. */}
      <Seo
        title={pageTitle}
        description={description || `Read the opening of "${lesson.title}", a lesson from ${course.title}, free and without an account.`}
        path={previewPath}
        type="article"
        image={course.thumbnail}
        imageAlt={`${course.title} course cover`}
        jsonLd={[
          {
            '@type': 'LearningResource',
            name: lesson.title,
            url: canonicalUrl(previewPath),
            inLanguage: 'en',
            isAccessibleForFree: true,
            learningResourceType: 'Lesson preview',
            ...(levelLabel(course.difficulty) ? { educationalLevel: levelLabel(course.difficulty) } : {}),
            isPartOf: { '@type': 'Course', '@id': `${canonicalUrl(coursePath)}#course`, name: course.title, url: canonicalUrl(coursePath) },
          },
          breadcrumbLd([['Home', '/'], ['Courses', '/courses'], [course.title, coursePath], ['Free preview', previewPath]]),
        ]}
      />
      <Header />
      <main className="mx-auto w-full max-w-[44rem] flex-1 px-4 pb-20 pt-6 sm:px-6 sm:pt-8 lg:max-w-7xl lg:px-8 lg:pt-10" data-testid="course-preview">
        <nav aria-label="Breadcrumb" className="mb-5 flex min-w-0 items-center gap-1 text-xs text-ink-subtle sm:mb-7 sm:text-sm">
          <Link href="/courses" className="shrink-0 hover:text-ink">Courses</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <Link href={coursePath} className="min-w-0 truncate text-ink-muted hover:text-ink">{course.title}</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="shrink-0 text-ink">Free preview</span>
        </nav>

        <article>
          {/* Header: what this is, where it comes from, how long it is. */}
          <header className="mb-8 border-b border-line pb-7 sm:mb-10 sm:pb-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-center lg:gap-12">
            <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="chip chip-brand !px-3 !py-1 text-xs font-semibold uppercase tracking-[0.12em]" data-testid="free-preview-label">Free preview</span>
              {category && <span className="chip !px-3 !py-1 text-xs">{category}</span>}
              {level && <span className="chip !px-3 !py-1 text-xs">{level}</span>}
            </div>
            <p className="mb-1 text-sm text-ink-muted">From the course <span className="font-semibold text-ink">{course.title}</span></p>
            <LessonHeader title={lesson.title} tagline={lesson.tagline} titleSize={lesson.titleSize} position={lesson.position} total={lesson.total} moduleTitle={lesson.moduleTitle || null} />
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
              <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-ink-subtle" aria-hidden />{minutes}-minute lesson</span>
              <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4 text-ink-subtle" aria-hidden />{lesson.total} {lesson.total === 1 ? 'lesson' : 'lessons'} in the course</span>
            </div>
            </div>
            {/* Desktop: the course cover beside the lesson details. */}
            <Link href={coursePath} className="hidden overflow-hidden rounded-2xl border border-line shadow-[var(--fo-shadow-lift)] lg:block" aria-label={`About the course ${course.title}`} tabIndex={-1}>
              <CourseCover course={{ _id: course.id, title: course.title, thumbnail: course.thumbnail }} priority />
            </Link>
          </header>

          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start lg:gap-12 xl:gap-16">

          {/* The lesson's opening. */}
          <div data-testid="preview-content">
            {legacyOnly ? (
              mounted ? <LessonBlocks lesson={{ _id: lesson.id, content: preview.legacyHtml }} blocks={[{ id: 'legacycontent', type: 'legacy', field: 'content' } as never]} mode="student" /> : <p className="text-ink-muted">Loading the preview…</p>
            ) : (
              <LessonBlocks lesson={{ _id: lesson.id }} blocks={preview.blocks} mode="student" />
            )}
          </div>

          {/* The one continuation card: after the text on phones, beside it (sticky) on desktop. */}
          <section className="mt-10 lg:sticky lg:top-24 lg:mt-0" aria-labelledby="continue-heading" data-testid="preview-gate">
            <div className="mb-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink-subtle lg:hidden">
              <span className="h-px flex-1 bg-line" aria-hidden />
              The lesson continues
              <span className="h-px flex-1 bg-line" aria-hidden />
            </div>

            <div className="overflow-hidden rounded-2xl border border-line bg-surface-1 px-5 py-6 shadow-[var(--fo-shadow-lift)] sm:px-8 sm:py-8" data-testid="preview-cta">
              <p className="lx-kicker">Keep going</p>
              <h2 id="continue-heading" className="mt-3 font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[1.75rem]">Continue learning</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
                You now know what this lesson will teach you. Here is how the rest of it takes you there{remainingWords > 0 ? `, in about ${Math.max(1, Math.round(remainingWords / READING_WPM))} minutes of reading` : ''}:
              </p>

              {preview.upcoming.length > 0 && (
                <ol className="mt-5 divide-y divide-line rounded-xl border border-line" data-testid="preview-upcoming">
                  {preview.upcoming.map((h, i) => {
                    const tag = tagFor(h);
                    return (
                      <li key={h} className="flex items-center gap-3 px-3.5 py-2.5 text-sm text-ink-muted">
                        <span className="w-5 shrink-0 text-right text-xs font-semibold text-ink-subtle num">{i + 1}</span>
                        <span className="min-w-0 flex-1">{h}</span>
                        {tag && <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--fo-text)_7%,transparent)] px-2 py-0.5 text-2xs font-semibold text-ink-subtle">{tag}</span>}
                        <Lock className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />
                      </li>
                    );
                  })}
                </ol>
              )}

              {taught.length > 0 && (
                <ul className="mt-5 flex flex-wrap gap-2" aria-label="How it is taught" data-testid="preview-support">
                  {taught.map(({ Icon, text }) => (
                    <li key={text} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-muted">
                      <Icon className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" aria-hidden />{text}
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-5 flex items-start gap-2.5 text-sm leading-relaxed text-ink-muted">
                <LineChart className="mt-0.5 h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />
                <span>
                  Then try it on the practice desk with virtual funds
                  {support.nextLesson ? <>, and move on to <span className="font-medium text-ink">{support.nextLesson}</span></> : ''}
                  {otherLessons > 0 ? `: ${otherLessons} more ${otherLessons === 1 ? 'lesson' : 'lessons'} in ${course.title}.` : '.'}
                </span>
              </p>

              <div className="mt-7 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5 lg:flex-col lg:items-stretch">
                <Link href={ctaHref} className="btn btn-primary btn-lg w-full whitespace-normal rounded-full text-center sm:w-auto sm:whitespace-nowrap lg:w-full lg:whitespace-normal" data-testid="preview-signup">
                  {isAuthenticated ? 'Go to the course' : (
                    <>
                      <span className="sm:hidden lg:inline">Create your free account</span>
                      <span className="hidden sm:inline lg:hidden">Continue learning: create your free account</span>
                    </>
                  )}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
                {!isAuthenticated && (
                  <Link href={loginHref(coursePath)} className="whitespace-nowrap text-center text-sm font-semibold text-ink-muted hover:text-ink sm:text-left lg:text-center">Already have an account? Sign in</Link>
                )}
              </div>
              <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
                The full lesson opens once you are enrolled. If the course is paid, you see the price before you pay. <span data-nosnippet>Education only, not financial advice.</span>
              </p>
            </div>
          </section>
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
