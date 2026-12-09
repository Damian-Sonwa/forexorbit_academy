/**
 * Landing page. The design borrows the trader's own visual language instead of a web template:
 *
 *   Hero         condensed exchange-board headline with one word flagged like a price label, and
 *                the coded lesson-replay chart (components/landing/HeroVisual)
 *   Glossary     a ticker of definitions where a trading site would run prices (GlossaryTicker)
 *   L.01 Method  the four steps as an uptrend of higher highs (MethodPath)
 *   L.02 Lab     position sizing and candle reading, no account needed (Lab)
 *   L.03 Desk    the simulated desk and an instructor's written review (DeskPreview)
 *   L.04 Courses the real published catalogue, pre-rendered (getStaticProps), with search and filters
 *   L.05 Start   a phone, and what starting costs written as a statement (DeviceMock, Receipt)
 *   L.06 FAQ     plain answers
 *   Close        an order ticket: buy your first lesson, cost 0.00 (OrderTicket); risk notice
 *
 * Section headers are chart levels (Level): a dashed price line with a price-tag flag.
 * No invented figures: the only numbers are the catalogue's own counts and what the visitor types
 * into the lab. Styles: styles/landing.css (scoped under .lx).
 */

import { useEffect, useMemo, useState } from 'react';
import { messageFromUnknown } from '@/lib/public-error';
import type { GetStaticProps } from 'next';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import HeroVisual from '@/components/landing/HeroVisual';
import GlossaryTicker from '@/components/landing/GlossaryTicker';
import Level from '@/components/landing/Level';
import MethodPath, { type MethodStep } from '@/components/landing/MethodPath';
import Lab from '@/components/landing/Lab';
import DeskPreview from '@/components/landing/DeskPreview';
import DeviceMock from '@/components/landing/DeviceMock';
import Receipt from '@/components/landing/Receipt';
import OrderTicket from '@/components/landing/OrderTicket';
import { ArrowRight, ArrowUpRight, BookOpen, Menu, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCourses, type Course } from '@/hooks/useCourses';
import { apiClient } from '@/lib/api-client';
import { loginHref } from '@/lib/login-redirect';
import { previewText } from '@/lib/plain-text';
import CourseCover from '@/components/CourseCover';

const subjectLabels: Record<string, string> = {
  basics: 'Market structure',
  technical: 'The chart',
  fundamental: 'The calendar',
  trading: 'The trade',
};

function catalogSubject(category: string) {
  return subjectLabels[category] || category;
}

function levelLabel(difficulty: string) {
  if (!difficulty) return 'Course';
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

function CatalogEntry({
  course,
  isAuthenticated,
  onEnroll,
}: {
  course: Course;
  isAuthenticated: boolean;
  onEnroll: (courseId: string) => void | Promise<void>;
}) {
  const courseId = course._id || course.id || '';
  const [enrolling, setEnrolling] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const enroll = async () => {
    if (enrolling) return;
    setEnrolling(true);
    setEnrollError(null);
    try {
      await onEnroll(courseId);
    } catch (error) {
      setEnrollError(messageFromUnknown(error));
    } finally {
      setEnrolling(false);
    }
  };
  const courseHref = isAuthenticated ? `/courses/${courseId}` : loginHref(`/courses/${courseId}`);
  const description = previewText(course.description);
  const lessonCount = course.lessons?.length;
  const meta = [levelLabel(course.difficulty), lessonCount ? `${lessonCount} ${lessonCount === 1 ? 'lesson' : 'lessons'}` : catalogSubject(course.category)]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[var(--fo-line)] bg-[var(--fo-surface-1)] transition-[box-shadow,transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--fo-brand)_45%,transparent)] hover:shadow-[var(--fo-shadow-lift)]">
      <Link href={courseHref} className="block overflow-hidden" aria-label={course.title} tabIndex={-1}>
        <CourseCover course={course} className="transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
      </Link>
      <div className="flex flex-1 flex-col px-6 pb-6 pt-5">
        <p className="lx-mono text-[0.6875rem] uppercase tracking-[0.12em] text-[var(--fo-text-subtle)]">{meta}</p>
        <h3 className="lx-serif mt-2 text-[1.75rem] leading-[1.02]">
          <Link href={courseHref} className="hover:text-[var(--fo-brand-strong)]">{course.title}</Link>
        </h3>
        {description ? <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--fo-text-muted)]">{description}</p> : null}
        <div className="mt-auto pt-6">
          {isAuthenticated && !course.enrolled ? (
            <button type="button" onClick={() => void enroll()} disabled={enrolling} className="lx-btn lx-btn-primary !min-h-[2.75rem]">
              {enrolling ? 'Enrolling…' : 'Enroll'}
            </button>
          ) : (
            <Link href={courseHref} className={`lx-btn !min-h-[2.75rem] ${course.enrolled ? 'lx-btn-primary' : 'lx-btn-ghost'}`}>
              {course.enrolled ? 'Continue' : 'Open course'}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {enrollError ? <p role="alert" className="mt-2 text-sm text-[var(--fo-down)]">{enrollError}</p> : null}
        </div>
      </div>
    </article>
  );
}

const METHOD: MethodStep[] = [
  { n: '01', title: 'Understand', text: 'Short lessons in order, from what a pip is to reading market structure. Each ends with a quiz that checks the idea, not your memory.' },
  { n: '02', title: 'Practise', text: 'A desk with virtual funds on a simulated market. Size, place and close trades, and keep a journal, without paying to learn.' },
  { n: '03', title: 'Get reviewed', text: 'Practical tasks and written trade reviews from instructors: what was sound, what to change, and why.' },
  { n: '04', title: 'Track', text: 'Results, journal and progress stay on your account. Your level rises as you complete courses, and new rooms open with it.' },
];

const FAQ = [
  {
    q: 'I have never traded. Is this for me?',
    a: 'Yes. The beginner path starts with what a currency pair is. When you sign up, a short setup asks about your experience and sets your starting level; you move up as you complete courses.',
  },
  {
    q: 'Is the practice desk real money?',
    a: 'No. The desk uses virtual funds on a simulated market and never places an order with a broker. It is there so mistakes cost nothing while you learn.',
  },
  {
    q: 'What does it cost?',
    a: 'The account, enrolling, free preview lessons, the practice desk and the community cost nothing. To open a whole course, you pay once for that course. The pricing page shows the exact amount and how checkout works.',
  },
  {
    q: 'Who reviews my work?',
    a: 'Instructors approved by the academy. They set practical tasks, grade assignments and write reviews of your practice trades.',
  },
  {
    q: 'Can I study on my phone?',
    a: 'Yes. Lessons, the desk and the community work in the browser on a phone or a laptop, and you can install ForexOrbit to your home screen like an app. Progress follows your account.',
  },
  {
    q: 'Do you give signals or financial advice?',
    a: 'No. ForexOrbit is an education platform. We teach how to read the market and manage risk; we do not tell you what to trade or manage money for you.',
  },
];

/** How often the pre-rendered catalog is refreshed in the background (seconds). */
const CATALOG_REVALIDATE_SECONDS = 60;

export const getStaticProps: GetStaticProps<{ initialCourses: Course[] }> = async () => {
  // No database at build time: the first request after a deploy fills the catalog.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return { props: { initialCourses: [] }, revalidate: 1 };
  }
  // Errors propagate on purpose: Next.js then keeps serving the last good page.
  // require() for the database: this compilation resolves @/lib/mongodb to the CommonJS
  // lib/mongodb.js, and import() of that file emits __webpack_require__.t.bind. The pages
  // server runtime never defines .t, so the import throws
  // "Cannot read properties of undefined (reading 'bind')" before the module runs.
  // public-catalog stays an import(): webpack treats it as async, so require() yields a
  // Promise and loadPublicCatalog is not on it yet. Both stay below the build-time return.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getDb } = require('@/lib/mongodb') as typeof import('@/lib/mongodb');
  const { loadPublicCatalog } = await import('@/lib/public-catalog');
  const initialCourses = (await loadPublicCatalog(await getDb())) as Course[];
  return { props: { initialCourses }, revalidate: CATALOG_REVALIDATE_SECONDS };
};

const NAV: Array<[string, string]> = [
  ['#method', 'Method'],
  ['#lab', 'Lab'],
  ['#courses', 'Courses'],
  ['/pricing', 'Pricing'],
  ['/community', 'Community'],
];

const H2 = 'lx-serif mt-6 text-[3rem] uppercase leading-[0.9] sm:text-[4.25rem] lg:text-[5rem]';

export default function Home({ initialCourses = [] }: { initialCourses?: Course[] }) {
  const { isAuthenticated } = useAuth();
  const [filters, setFilters] = useState({ category: '', difficulty: '', search: '' });
  const { courses, loading, enroll } = useCourses(filters, { initialCourses });
  const [menuOpen, setMenuOpen] = useState(false);
  const [instructors, setInstructors] = useState<Array<{ _id?: string; id?: string; name?: string; title?: string; description?: string; imageUrl?: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<typeof instructors>('/instructors')
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setInstructors(data);
      })
      .catch(() => {
        if (!cancelled) setInstructors([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Real counts from the published catalogue (the unfiltered pre-rendered list).
  const levels = useMemo(() => {
    const count = (d: string) => initialCourses.filter((c) => c.difficulty === d).length;
    return [['Beginner', count('beginner')], ['Intermediate', count('intermediate')], ['Advanced', count('advanced')]] as Array<[string, number]>;
  }, [initialCourses]);

  const accountHref = isAuthenticated ? '/dashboard' : '/signup';
  const accountLabel = isAuthenticated ? 'Open your dashboard' : 'Create a free account';
  const linkFor = (href: string, label: string, className: string, onClick?: () => void) =>
    href.startsWith('#') ? (
      <a key={href} href={href} className={className} onClick={onClick}>{label}</a>
    ) : (
      <Link key={href} href={href} className={className} onClick={onClick}>{label}</Link>
    );

  return (
    <div className="lx min-h-screen">
      <header className="glass-bar sticky top-0 z-40">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" aria-label="FX Orbit Academy home" className="flex shrink-0 items-center rounded-md transition-opacity hover:opacity-85">
            <BrandLogo priority className="h-8 sm:h-9" />
          </Link>
          <nav aria-label="Main" className="lx-mono ml-8 hidden items-center gap-1 text-[0.8125rem] uppercase tracking-[0.08em] lg:flex">
            {NAV.map(([href, label]) => linkFor(href, label, 'rounded-md px-3 py-2 text-[var(--fo-text-muted)] transition-colors hover:bg-[var(--fo-brand-tint)] hover:text-[var(--fo-text)]'))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <ThemeToggle className="text-ink-muted hover:bg-surface-2 hover:text-ink" />
            {!isAuthenticated && <Link href="/login" className="hidden rounded-md px-4 py-2 text-sm font-semibold hover:bg-[var(--fo-brand-tint)] sm:inline-flex">Sign in</Link>}
            <Link href={accountHref} className="lx-btn lx-btn-primary !min-h-[2.5rem] whitespace-nowrap !px-4 !text-sm sm:!px-5">
              {isAuthenticated ? 'Dashboard' : 'Start free'}
            </Link>
            <button
              type="button"
              className="rounded-md border border-[var(--fo-line-strong)] p-2.5 lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="lx-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div id="lx-menu" className="border-t border-[var(--fo-line)] px-4 pb-5 pt-2 lg:hidden">
            <nav aria-label="Main" className="lx-mono flex flex-col uppercase tracking-[0.08em]">
              {NAV.map(([href, label]) => linkFor(href, label, 'border-b border-[var(--fo-line)] py-3.5 text-sm', () => setMenuOpen(false)))}
            </nav>
            <div className="mt-4 flex gap-3">
              {!isAuthenticated && <Link href="/login" className="lx-btn lx-btn-ghost flex-1">Sign in</Link>}
              <Link href={accountHref} className="lx-btn lx-btn-primary flex-1">{isAuthenticated ? 'Dashboard' : 'Start free'}</Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* ---------------------------------------------------------------- Hero */}
        <section className="lx-hero-bg relative overflow-hidden">
          <div aria-hidden className="lx-grid pointer-events-none absolute inset-0" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12 lg:pb-20 lg:pt-20">
            <div>
              <p className="lx-kicker lx-enter">ForexOrbit Academy — forex education</p>
              <h1 className="lx-serif lx-enter mt-6 text-[3.6rem] uppercase leading-[0.86] sm:text-[5.25rem] xl:text-[6.75rem]" style={{ ['--d' as string]: '0.08s' }}>
                Learn the market <span className="lx-tag-word">before</span> you trade&nbsp;it.
              </h1>
              <p className="lx-enter mt-8 max-w-xl text-lg leading-relaxed text-[var(--fo-text-muted)]" style={{ ['--d' as string]: '0.16s' }}>
                A structured forex academy. Lessons that explain why price moves, a practice desk with virtual funds, and instructors who review your trades. Build the judgement first; risk real money later, or never.
              </p>
              <div className="lx-enter mt-9 flex flex-col gap-3 sm:flex-row" style={{ ['--d' as string]: '0.24s' }}>
                <Link href={accountHref} className="lx-btn lx-btn-primary !min-h-[3.25rem] !px-7">
                  {accountLabel} <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a href="#lab" className="lx-btn lx-btn-ghost !min-h-[3.25rem] !px-7">Try the lab first</a>
              </div>
              <ul className="lx-mono lx-enter mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs uppercase tracking-[0.08em] text-[var(--fo-text-subtle)]" style={{ ['--d' as string]: '0.32s' }}>
                {['No card needed', 'Virtual-funds desk', 'Reviewed by instructors'].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span aria-hidden className="h-1.5 w-1.5 rotate-45 bg-[var(--fo-brand)]" /> {item}
                  </li>
                ))}
              </ul>
            </div>
            <HeroVisual />
          </div>
        </section>

        <GlossaryTicker />

        {/* ---------------------------------------------------------------- L.01 Method */}
        <section id="method" className="scroll-mt-20 py-24 lg:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="01" label="The method" />
            <div className="lx-reveal grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end">
              <h2 className={H2}>Four steps, each a higher high.</h2>
              <p className="max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)] lg:justify-self-end">
                Most people learn forex backwards: they trade first and study after the losses. ForexOrbit puts the understanding, the practice and the feedback before the risk, with room for the pullbacks in between.
              </p>
            </div>
            <div className="lx-reveal mt-14">
              <MethodPath steps={METHOD} />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- L.02 Lab */}
        <section id="lab" className="scroll-mt-20 border-y border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="02" label="The lab" />
            <div className="lx-reveal mb-12 max-w-3xl">
              <h2 className={H2}>Two minutes of the thinking we teach.</h2>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--fo-text-muted)]">
                Size a trade from its stop, then read what a single candle is telling you. Both come from the first courses.
              </p>
            </div>
            <div className="lx-reveal">
              <Lab ctaHref={isAuthenticated ? '/courses' : '/signup?next=%2Fcourses'} />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- L.03 Practice and review */}
        <section id="practice" className="scroll-mt-20 py-24 lg:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="03" label="The desk" />
            <div className="mt-2 grid items-center gap-16 lg:grid-cols-2">
              <div className="lx-reveal">
                <h2 className={H2}>Make the mistakes here, where they cost nothing.</h2>
                <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
                  The practice desk runs on virtual funds and a simulated market. Every order needs a size, a stop and a reason. Then an instructor reads it and tells you, in writing, what to keep and what to change.
                </p>
                <ul className="lx-mono mt-8 space-y-3 text-sm">
                  {[
                    'Orders, positions and a trade journal on one desk',
                    'Practical tasks set by instructors, with written grades',
                    'Results and progress that stay on your account',
                  ].map((t, i) => (
                    <li key={t} className="flex items-start gap-3">
                      <span className="text-[var(--fo-brand-strong)]">{String(i + 1).padStart(2, '0')}</span>
                      <span className="text-[var(--fo-text-muted)]">{t}</span>
                    </li>
                  ))}
                </ul>
                <Link href={isAuthenticated ? '/student-dashboard' : '/signup'} className="lx-btn lx-btn-ghost mt-10">
                  Open the practice desk <ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
              <div className="lx-reveal">
                <DeskPreview />
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- L.04 Courses */}
        <section id="courses" className="scroll-mt-20 border-t border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="04" label="The courses" />
            <div className="lx-reveal flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <h2 className={H2}>Start where you are.</h2>
                <p className="mt-5 text-lg leading-relaxed text-[var(--fo-text-muted)]">
                  Enrol for free and open the preview lessons. Unlock a whole course when you are ready for all of it; the{' '}
                  <Link href="/pricing" className="font-semibold text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">pricing page</Link> shows what that costs.
                </p>
              </div>
              {initialCourses.length > 0 && (
                <dl className="flex gap-8" aria-label="Published courses by level">
                  {levels.map(([label, n]) => (
                    <div key={label} className="flex flex-col-reverse">
                      <dt className="lx-mono mt-2 text-[0.6875rem] uppercase tracking-[0.12em] text-[var(--fo-text-subtle)]">{label}</dt>
                      <dd className="lx-serif lx-num text-6xl leading-none">{n}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            <div className="mt-12 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <input
                type="search"
                value={filters.search}
                onChange={(event) => setFilters({ ...filters, search: event.target.value })}
                placeholder="Find a course"
                aria-label="Find a course"
                className="lx-field"
              />
              <select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })} aria-label="Subject" className="lx-field">
                <option value="">Every subject</option>
                <option value="basics">Market structure</option>
                <option value="technical">The chart</option>
                <option value="fundamental">The calendar</option>
                <option value="trading">The trade</option>
              </select>
              <select value={filters.difficulty} onChange={(event) => setFilters({ ...filters, difficulty: event.target.value })} aria-label="Level" className="lx-field">
                <option value="">Every level</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
            {loading && courses.length === 0 ? (
              <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-96 animate-pulse rounded-xl bg-[var(--fo-surface-1)]" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <div className="lx-card mt-8 px-6 py-16 text-center">
                <BookOpen className="mx-auto mb-3 h-8 w-8 text-[var(--fo-text-subtle)]" aria-hidden />
                {filters.search || filters.category || filters.difficulty ? (
                  <>
                    <p className="text-lg font-semibold">No course matches that search.</p>
                    <button type="button" className="mt-4 text-sm font-semibold text-[var(--fo-brand-strong)]" onClick={() => setFilters({ category: '', difficulty: '', search: '' })}>Show every course</button>
                  </>
                ) : (
                  <>
                    <p className="text-lg font-semibold">New courses are being prepared.</p>
                    <p className="mt-2 text-sm text-[var(--fo-text-muted)]">Create a free account and they will be waiting on your dashboard when they open.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {courses.map((course) => (
                  <CatalogEntry key={course._id || course.id} course={course} isAuthenticated={isAuthenticated} onEnroll={enroll} />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ---------------------------------------------------------------- Instructors (real, when listed) */}
        {instructors.length > 0 && (
          <section className="py-24">
            <div className="mx-auto max-w-7xl px-4 sm:px-6">
              <Level label="Instructors" />
              <h2 className={H2}>People who teach the chart.</h2>
              <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {instructors.map((instructor) => (
                  <article key={instructor._id || instructor.id || instructor.name} className="lx-card lx-reveal flex gap-5 p-6">
                    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--fo-brand-tint)] text-xl font-semibold text-[var(--fo-brand-strong)]">
                      <span aria-hidden>{(instructor.name || 'F').charAt(0)}</span>
                      {instructor.imageUrl ? (
                        <img
                          src={instructor.imageUrl}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold">{instructor.name}</h3>
                      {instructor.title ? <p className="lx-mono text-xs uppercase tracking-[0.08em] text-[var(--fo-brand-strong)]">{instructor.title}</p> : null}
                      {instructor.description ? <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-[var(--fo-text-muted)]">{instructor.description}</p> : null}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ---------------------------------------------------------------- L.05 Start */}
        <section className="border-t border-[var(--fo-line)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="05" label="Starting" />
            <div className="mt-10 grid items-start gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
              <div className="lx-reveal">
                <h2 className={H2.replace('mt-6 ', '')}>The lesson, the desk and the room, on every screen.</h2>
                <p className="mt-5 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
                  Phone, laptop or the hour between other work. Install it to your home screen; your next lesson is always the one you have not finished.
                </p>
                <div className="lx-card mt-10 overflow-hidden pt-8">
                  <DeviceMock />
                </div>
              </div>
              <div className="lx-reveal lg:pt-4">
                <Receipt accountHref={accountHref} accountLabel={accountLabel} />
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- L.06 Questions */}
        <section id="questions" className="scroll-mt-20 border-t border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Level n="06" label="Questions" />
            <div className="mt-2 grid gap-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div className="lx-reveal">
                <h2 className={H2}>Before you start.</h2>
                <p className="mt-5 max-w-sm text-[var(--fo-text-muted)]">
                  Anything else? The <Link href="/help" className="font-semibold text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">help centre</Link> answers account, lesson and payment questions.
                </p>
              </div>
              <div className="lx-reveal border-t border-[var(--fo-line)] lg:mt-6">
                {FAQ.map((item, i) => (
                  <details key={item.q} className="lx-faq group border-b border-[var(--fo-line)]">
                    <summary className="flex items-baseline gap-5 py-6 text-lg font-semibold">
                      <span className="lx-mono shrink-0 text-xs font-medium text-[var(--fo-brand-strong)]">Q.{String(i + 1).padStart(2, '0')}</span>
                      <span className="flex-1">{item.q}</span>
                      <span aria-hidden className="lx-mono lx-faq-icon shrink-0 text-xl font-normal text-[var(--fo-text-subtle)]">+</span>
                    </summary>
                    <p className="-mt-1 max-w-2xl pb-6 pl-[3.1rem] pr-8 leading-relaxed text-[var(--fo-text-muted)]">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Close: the order ticket */}
        <section className="py-24 lg:py-32">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="lx-reveal">
              <h2 className="lx-serif text-[3.4rem] uppercase leading-[0.88] sm:text-[5rem] lg:text-[6rem]">
                Be early to the next lesson, <span className="text-[var(--fo-brand-strong)]">not the next rumour.</span>
              </h2>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
                Create a free account, tell us where you are starting, and open your first lesson today.
              </p>
            </div>
            <div className="lx-reveal">
              <OrderTicket href={accountHref} signedIn={isAuthenticated} />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--fo-line)] bg-[var(--fo-shell)]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          <div>
            <Link href="/" aria-label="FX Orbit Academy home" className="inline-flex transition-opacity hover:opacity-85">
              <BrandLogo className="h-10" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[var(--fo-text-muted)]">
              A forex academy: courses in order, a practice desk with virtual funds, and instructors who review the work.
            </p>
          </div>
          {[
            ['Learn', [['/courses', 'Courses'], ['/demo-trading', 'Practice desk'], ['/community', 'Community'], ['/consultations', 'Consultations']]],
            ['Information', [['/about', 'About'], ['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/help', 'Help'], ['/privacy', 'Privacy'], ['/terms', 'Terms']]],
            ['Account', [['/login', 'Sign in'], ['/signup', 'Create an account'], ['/dashboard', 'Dashboard']]],
          ].map(([title, links]) => (
            <div key={title as string}>
              <p className="lx-mono text-xs uppercase tracking-[0.12em] text-[var(--fo-text-subtle)]">{title as string}</p>
              <ul className="mt-4 space-y-2.5 text-sm text-[var(--fo-text-muted)]">
                {(links as Array<[string, string]>).map(([href, label]) => (
                  <li key={href}><Link href={href} className="hover:text-[var(--fo-text)]">{label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-[var(--fo-line)]">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-xs leading-relaxed text-[var(--fo-text-subtle)] sm:px-6 md:flex-row md:items-start md:justify-between md:gap-12">
            <p className="max-w-3xl" data-testid="risk-notice">
              <strong className="font-semibold text-[var(--fo-text-muted)]">Risk notice.</strong> Trading foreign exchange on margin carries a high level of risk and may not be suitable for everyone; you can lose more than you expect. ForexOrbit Academy provides education only and nothing on this site is financial advice. The practice desk uses virtual funds on a simulated market.
            </p>
            <p className="lx-mono shrink-0">© {new Date().getFullYear()} ForexOrbit Academy</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
