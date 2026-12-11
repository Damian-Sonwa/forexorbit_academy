/**
 * Free text lesson preview (public): /courses/[id]/preview
 *
 * The opening of one real lesson from a published course, cut on the server (lib/lesson-preview.js)
 * and rendered here with the same lesson renderer students use. Server-rendered, so visitors and
 * search engines get the preview without signing in; the props hold only the preview, never the
 * rest of the lesson. After the preview: what the rest of the lesson covers (section titles only)
 * and a sign-up that brings the new student back to this course.
 */

import { useEffect, useState } from 'react';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { ArrowRight, BookOpen, Check, ChevronRight, Clock, Lock } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import LessonHeader from '@/components/course/LessonHeader';
import LessonBlocks from '@/components/course/LessonBlocks';
import { useAuth } from '@/hooks/useAuth';
import { loginHref, signupHref } from '@/lib/login-redirect';
import type { CoursePreviewBody } from '@/lib/lesson-preview';

type Props = { data: CoursePreviewBody; description: string; canonical: string | null };

const READING_WPM = 200;
const titleCase = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const getServerSideProps: GetServerSideProps<Props> = async ({ params }) => {
  const id = typeof params?.id === 'string' ? params.id : '';
  const [{ getDb }, { loadCoursePreview, previewDescription, previewCanonicalUrl }, { publicCourseFilter }] = await Promise.all([
    import('@/lib/mongodb'),
    import('@/lib/lesson-preview'),
    import('@/lib/course-lifecycle'),
  ]);
  const result = await loadCoursePreview(await getDb(), id, { publicFilter: publicCourseFilter() });
  if (result.status !== 200) return { notFound: true };
  return { props: { data: result.body, description: previewDescription(result.body), canonical: previewCanonicalUrl(id) } };
};

export default function CoursePreviewPage({ data, description, canonical }: Props) {
  const { isAuthenticated } = useAuth();
  const { course, lesson, preview, outline } = data;
  const coursePath = `/courses/${course.id}`;
  const signup = `${signupHref(coursePath)}&role=student`;
  const minutes = Math.max(1, Math.round(preview.totalWords / READING_WPM));
  const level = course.difficulty ? titleCase(course.difficulty) : '';
  const category = course.category ? titleCase(course.category) : '';
  // Lessons written before the builder are stored HTML; it is sanitized in the browser, so that
  // part renders after hydration (block lessons render on the server).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const legacyOnly = !preview.blocks.length && Boolean(preview.legacyHtml);
  const pageTitle = `${lesson.title}: free preview from ${course.title} | FX Orbit Academy`;

  const cta = isAuthenticated
    ? { href: coursePath, label: 'Go to the course' }
    : { href: signup, label: 'Continue learning: create your free account' };

  return (
    <div className="flex min-h-screen flex-col">
      <Head>
        <title>{pageTitle}</title>
        {description && <meta name="description" content={description} />}
        {canonical && <link rel="canonical" href={canonical} />}
        <meta property="og:type" content="article" />
        <meta property="og:title" content={`${lesson.title} · ${course.title}`} />
        {description && <meta property="og:description" content={description} />}
        {canonical && <meta property="og:url" content={canonical} />}
      </Head>
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-24 sm:px-6 lg:px-8 lg:pt-12" data-testid="course-preview">
        <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1 text-sm text-ink-subtle">
          <Link href="/courses" className="hover:text-ink">Courses</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <span className="max-w-[16rem] truncate text-ink-muted sm:max-w-none">{course.title}</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <span className="text-ink">Free preview</span>
        </nav>

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:gap-12 xl:gap-16">
          <article className="min-w-0">
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span className="chip chip-brand !px-3 !py-1 text-xs font-semibold uppercase tracking-[0.12em]" data-testid="free-preview-label">Free preview</span>
              {category && <span className="chip !px-3 !py-1 text-xs">{category}</span>}
              {level && <span className="chip !px-3 !py-1 text-xs">{level}</span>}
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle"><Clock className="h-3.5 w-3.5" aria-hidden />{minutes}-minute lesson</span>
            </div>
            <p className="mb-3 text-sm text-ink-muted">From the course <span className="font-semibold text-ink">{course.title}</span></p>
            <LessonHeader title={lesson.title} tagline={lesson.tagline} titleSize={lesson.titleSize} position={lesson.position} total={lesson.total} moduleTitle={lesson.moduleTitle || null} />

            <div className="relative max-w-[44rem]" data-testid="preview-content">
              {legacyOnly ? (
                mounted ? <LessonBlocks lesson={{ _id: lesson.id, content: preview.legacyHtml }} blocks={[{ id: 'legacycontent', type: 'legacy', field: 'content' } as never]} mode="student" /> : <p className="text-ink-muted">Loading the preview…</p>
              ) : (
                <LessonBlocks lesson={{ _id: lesson.id }} blocks={preview.blocks} mode="student" />
              )}
              {/* A light fade where the preview stops: the last line stays readable (it is part of the preview). */}
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-b from-transparent to-[color-mix(in_srgb,var(--fo-bg)_55%,transparent)]" />
            </div>

            <section className="mt-6 max-w-[44rem]" aria-labelledby="continue-heading" data-testid="preview-gate">
              <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                <span className="h-px flex-1 bg-line" aria-hidden />
                The lesson continues
                <span className="h-px flex-1 bg-line" aria-hidden />
              </div>

              {preview.upcoming.length > 0 && (
                <div className="mt-6">
                  <p className="text-sm font-semibold text-ink">Still to come in this lesson</p>
                  <ul className="mt-3 space-y-2" data-testid="preview-upcoming">
                    {preview.upcoming.map((h) => (
                      <li key={h} className="flex items-start gap-3 text-sm text-ink-muted">
                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />
                        {h}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="panel-hero mt-8 rounded-2xl border border-line bg-surface-1 p-6 sm:p-8" data-testid="preview-cta">
                <p className="lx-kicker">Keep going</p>
                <h2 id="continue-heading" className="mt-3 font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[1.75rem]">Continue learning</h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
                  You have read the opening of this lesson. {isAuthenticated ? 'Open the course to see your access.' : 'Create a free account to continue.'} The full lesson, its quiz and the rest of <span className="font-medium text-ink">{course.title}</span> open once you are enrolled. If the course is paid, you see the price before you pay.
                </p>
                <ul className="mt-5 grid gap-2 text-sm text-ink-muted sm:grid-cols-2">
                  {['Lessons in order, each ending in a quiz', 'A practice desk with virtual funds', 'Written feedback from instructors', 'Learn at your own pace'].map((t) => (
                    <li key={t} className="flex items-center gap-2"><Check className="h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />{t}</li>
                  ))}
                </ul>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-5">
                  <Link href={cta.href} className="btn btn-primary btn-lg w-full whitespace-normal rounded-full text-center sm:w-auto sm:whitespace-nowrap" data-testid="preview-signup">
                    {isAuthenticated ? cta.label : (
                      <>
                        <span className="sm:hidden">Create your free account</span>
                        <span className="hidden sm:inline">{cta.label}</span>
                      </>
                    )}
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                  </Link>
                  {!isAuthenticated && (
                    <Link href={loginHref(coursePath)} className="whitespace-nowrap text-center text-sm font-semibold text-ink-muted hover:text-ink sm:text-left">Already have an account? Sign in</Link>
                  )}
                </div>
              </div>
              <p className="mt-4 text-xs text-ink-subtle">Education only, not financial advice. Trading involves risk; practise with virtual funds first.</p>
            </section>
          </article>

          <aside className="mt-12 lg:mt-0" aria-label="Course outline">
            <div className="rounded-2xl border border-line bg-surface-1 p-5 lg:sticky lg:top-24">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary-600 dark:text-primary-400" aria-hidden />
                <p className="text-sm font-semibold text-ink">{course.title}</p>
              </div>
              <p className="mt-1 text-xs text-ink-subtle">{lesson.total} {lesson.total === 1 ? 'lesson' : 'lessons'}{level ? ` · ${level}` : ''}</p>
              <ol className="mt-4 max-h-[50vh] space-y-4 overflow-y-auto pr-1" data-testid="preview-outline">
                {outline.map((m, mi) => (
                  <li key={mi}>
                    {m.title && <p className="mb-1.5 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-subtle">{m.title}</p>}
                    <ol className="space-y-1">
                      {m.lessons.map((l, li) => (
                        <li key={li} className={`flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm ${l.preview ? 'bg-tint font-semibold text-ink' : 'text-ink-muted'}`} aria-current={l.preview ? 'page' : undefined}>
                          {l.preview ? <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden /> : <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />}
                          <span className="min-w-0">{l.title || 'Lesson'}{l.preview && <span className="ml-1.5 text-2xs font-semibold uppercase tracking-[0.1em] text-primary-700 dark:text-primary-300">Free preview</span>}</span>
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
              <Link href={cta.href} className="btn btn-primary mt-5 w-full rounded-full">{isAuthenticated ? 'Go to the course' : 'Create your free account'}</Link>
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
}
