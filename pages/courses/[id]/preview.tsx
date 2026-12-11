/**
 * Free text lesson preview (public): /courses/[id]/preview
 *
 * The opening of one real lesson from a published course, cut on the server (lib/lesson-preview.js)
 * and rendered with the same lesson renderer students use. Server-rendered, so visitors and search
 * engines get the preview without signing in; the props hold only the preview, never the rest of
 * the lesson.
 *
 * Layout (conversion-focused, calm):
 *   header     FREE PREVIEW label, course context, the lesson heading, length, and a bar showing
 *              how much of the lesson the preview covers (the rest is locked)
 *   reading    the lesson's opening in a comfortable column
 *   gate       one panel where the preview stops: what is still to come in the lesson (section
 *              titles only), how much more there is, and the sign-up
 *   aside      desktop: a sticky course card (what is included, sign-up, outline)
 *   phones     the outline folds away; a slim sign-up bar sticks to the bottom once reading starts,
 *              and steps aside when the gate's own sign-up is on screen
 */

import { useEffect, useRef, useState } from 'react';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import Link from 'next/link';
import { ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, Clock, Layers, Lock } from 'lucide-react';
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
const INCLUDED = ['The full lesson and its quiz', 'Lessons in order, each ending in a quiz', 'A practice desk with virtual funds', 'Written feedback from instructors'];
/** Tags for the closing sections of a lesson, so the reader sees what kind of material follows. */
const tagFor = (heading: string) => (/^summary|^recap|takeaways/i.test(heading) ? 'Recap' : /^practi[cs]e|^exercise/i.test(heading) ? 'Exercises' : /quiz/i.test(heading) ? 'Quiz' : null);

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
  const share = preview.totalWords ? Math.min(100, Math.max(1, Math.round((preview.previewWords / preview.totalWords) * 100))) : 0;
  const remainingWords = Math.max(0, preview.totalWords - preview.previewWords);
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

  // Phones: the sticky sign-up bar shows once the reader is into the lesson, and hides while the
  // gate's own sign-up is visible (no two identical buttons on screen).
  const gateRef = useRef<HTMLElement | null>(null);
  const [showBar, setShowBar] = useState(false);
  useEffect(() => {
    let gateVisible = false;
    const update = () => setShowBar(window.scrollY > 520 && !gateVisible);
    const observer = typeof IntersectionObserver !== 'undefined' && gateRef.current
      ? new IntersectionObserver(([entry]) => { gateVisible = entry.isIntersecting; update(); }, { rootMargin: '0px 0px -20% 0px' })
      : null;
    if (observer && gateRef.current) observer.observe(gateRef.current);
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => { window.removeEventListener('scroll', update); observer?.disconnect(); };
  }, []);

  const outlineList = (
    <ol className="space-y-4" data-testid="preview-outline">
      {outline.map((m, mi) => (
        <li key={mi}>
          {m.title && <p className="mb-1.5 text-2xs font-semibold uppercase tracking-[0.14em] text-ink-subtle">{m.title}</p>}
          <ol className="space-y-0.5">
            {m.lessons.map((l, li) => (
              <li key={li} className={`flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${l.preview ? 'bg-tint font-semibold text-ink' : 'text-ink-muted'}`} aria-current={l.preview ? 'page' : undefined}>
                {l.preview ? <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden /> : <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />}
                <span className="min-w-0 flex-1">{l.title || 'Lesson'}</span>
                {l.preview && <span className="shrink-0 rounded-full bg-primary-500/15 px-2 py-0.5 text-2xs font-semibold uppercase tracking-[0.08em] text-primary-700 dark:text-primary-300">Free</span>}
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );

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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-20 lg:pt-10" data-testid="course-preview">
        <nav aria-label="Breadcrumb" className="mb-5 flex min-w-0 items-center gap-1 text-xs text-ink-subtle sm:mb-7 sm:text-sm">
          <Link href="/courses" className="shrink-0 hover:text-ink">Courses</Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate text-ink-muted">{course.title}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="shrink-0 text-ink">Free preview</span>
        </nav>

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12 xl:gap-16">
          <article className="min-w-0">
            {/* Header: what this is, where it comes from, how much of it is free. */}
            <header className="mb-8 border-b border-line pb-7 sm:mb-10 sm:pb-8">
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
              <div className="mt-5 max-w-md" data-testid="preview-share">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-primary-700 dark:text-primary-300">Free: the first {share}% of this lesson</span>
                  <span className="inline-flex items-center gap-1 text-ink-subtle"><Lock className="h-3 w-3" aria-hidden />Rest with an account</span>
                </div>
                <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--fo-text)_10%,transparent)]" role="img" aria-label={`This preview covers about ${share}% of the lesson`}>
                  <span className="h-full rounded-full bg-primary-500" style={{ width: `${share}%` }} />
                </div>
              </div>
            </header>

            {/* The lesson's opening. */}
            <div className="relative mx-auto max-w-[42rem] lg:mx-0" data-testid="preview-content">
              {legacyOnly ? (
                mounted ? <LessonBlocks lesson={{ _id: lesson.id, content: preview.legacyHtml }} blocks={[{ id: 'legacycontent', type: 'legacy', field: 'content' } as never]} mode="student" /> : <p className="text-ink-muted">Loading the preview…</p>
              ) : (
                <LessonBlocks lesson={{ _id: lesson.id }} blocks={preview.blocks} mode="student" />
              )}
              {/* A light fade where the preview stops: the last line stays readable (it is part of the preview). */}
              <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-b from-transparent to-[color-mix(in_srgb,var(--fo-bg)_55%,transparent)]" />
            </div>

            {/* The gate: one panel with what follows and the way to continue. */}
            <section ref={gateRef} className="mx-auto mt-10 max-w-[42rem] lg:mx-0" aria-labelledby="continue-heading" data-testid="preview-gate">
              <div className="mb-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-ink-subtle">
                <span className="h-px flex-1 bg-line" aria-hidden />
                The lesson continues
                <span className="h-px flex-1 bg-line" aria-hidden />
              </div>

              <div className="overflow-hidden rounded-2xl border border-line bg-surface-1 shadow-[var(--fo-shadow-lift)]">
                {preview.upcoming.length > 0 && (
                  <div className="border-b border-line px-5 py-5 sm:px-7 sm:py-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">Still to come in this lesson</p>
                      {remainingWords > 0 && <p className="text-xs text-ink-subtle">About {remainingWords.toLocaleString('en')} more words</p>}
                    </div>
                    <ol className="mt-4 space-y-1" data-testid="preview-upcoming">
                      {preview.upcoming.map((h, i) => {
                        const tag = tagFor(h);
                        return (
                          <li key={h} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-ink-muted">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line text-2xs font-semibold text-ink-subtle num">{i + 1}</span>
                            <span className="min-w-0 flex-1">{h}</span>
                            {tag && <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--fo-text)_7%,transparent)] px-2 py-0.5 text-2xs font-semibold text-ink-subtle">{tag}</span>}
                            <Lock className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden />
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
                <div className="bg-[linear-gradient(180deg,var(--fo-brand-tint),transparent_75%)] px-5 py-6 sm:px-7 sm:py-7" data-testid="preview-cta">
                  <p className="lx-kicker">Keep going</p>
                  <h2 id="continue-heading" className="mt-3 font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[1.75rem]">Continue learning</h2>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
                    You have read the opening of this lesson. {isAuthenticated ? 'Open the course to see your access.' : 'Create a free account to continue.'} The full lesson, its quiz and the rest of <span className="font-medium text-ink">{course.title}</span> open once you are enrolled. If the course is paid, you see the price before you pay.
                  </p>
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
              </div>
              <p className="mt-4 text-xs leading-relaxed text-ink-subtle">Education only, not financial advice. Trading involves risk; practise with virtual funds first.</p>

              {/* Phones and tablets: the course outline folds away. */}
              <details className="group mt-8 rounded-2xl border border-line bg-surface-1 lg:hidden" data-testid="preview-outline-mobile">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block text-sm font-semibold text-ink">Course outline</span>
                    <span className="block text-xs text-ink-subtle">{course.title} · {lesson.total} {lesson.total === 1 ? 'lesson' : 'lessons'}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="border-t border-line px-3 py-4">{outlineList}</div>
              </details>
            </section>
          </article>

          {/* Desktop: a sticky course card. */}
          <aside className="hidden lg:block" aria-label="About this course">
            <div className="sticky top-24 space-y-4">
              <div className="rounded-2xl border border-line bg-surface-1 p-5 shadow-[var(--fo-shadow-lift)]">
                <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ink-subtle">The course</p>
                <p className="mt-1.5 font-display text-lg font-semibold leading-snug text-ink">{course.title}</p>
                <p className="mt-1 text-xs text-ink-subtle">{lesson.total} {lesson.total === 1 ? 'lesson' : 'lessons'}{level ? ` · ${level}` : ''}{category ? ` · ${category}` : ''}</p>
                <ul className="mt-4 space-y-2 text-sm text-ink-muted">
                  {INCLUDED.map((t) => (
                    <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden />{t}</li>
                  ))}
                </ul>
                <Link href={cta.href} className="btn btn-primary mt-5 w-full rounded-full">{isAuthenticated ? 'Go to the course' : 'Create your free account'}</Link>
                {!isAuthenticated && <Link href={loginHref(coursePath)} className="mt-3 block text-center text-xs font-semibold text-ink-muted hover:text-ink">Already have an account? Sign in</Link>}
              </div>
              <div className="rounded-2xl border border-line bg-surface-1 p-4">
                <p className="mb-3 px-1 text-sm font-semibold text-ink">Course outline</p>
                <div className="max-h-[42vh] overflow-y-auto pr-1">{outlineList}</div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Phones and tablets: a slim sign-up bar while reading. */}
      <div
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-[color-mix(in_srgb,var(--fo-surface-1)_94%,transparent)] px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl transition-transform duration-300 lg:hidden ${showBar ? 'translate-y-0' : 'translate-y-full'}`}
        aria-hidden={!showBar}
        data-testid="preview-sticky-cta"
      >
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">Enjoying the lesson?</p>
            <p className="truncate text-xs text-ink-subtle">Continue with a free account</p>
          </div>
          <Link href={cta.href} tabIndex={showBar ? 0 : -1} className="btn btn-primary shrink-0 rounded-full !px-4">{isAuthenticated ? 'Go to course' : 'Continue'}</Link>
        </div>
      </div>
      <Footer />
    </div>
  );
}
