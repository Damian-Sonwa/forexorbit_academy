/**
 * Landing page ("Orbit" redesign, December 2026).
 *
 *   Hero         a learner thinking through a chart at his desk, and two app cards (components/landing/HeroScene)
 *   Glossary     a ticker of definitions under the hero, never prices (components/landing/GlossaryTicker)
 *   Who          one card for students, one for instructors (components/landing/TwoWaysIn)
 *   Method       understand → practise → get reviewed → track, as an uptrend (components/landing/MethodPath)
 *   Chart        the annotated lesson replay: what you will learn to read (components/landing/HeroVisual)
 *   Lab          position sizing and candle reading, no account needed (components/landing/Lab)
 *   Practice     the simulated desk and instructor reviews (components/landing/DeskPreview)
 *   Community    level rooms, questions, consultations (components/landing/Community)
 *   Courses      the real published catalogue, pre-rendered (getStaticProps), with search and filters
 *   Free / paid, questions, closing call and a risk notice.
 *
 * Photos are supplied by the product owner (public/images/landing, docs/assets/landing-photo-credits.md):
 * illustrations, never named or quoted as students. No invented figures: the only numbers are the
 * catalogue's own counts and what the visitor types into the lab. Styles: styles/landing.css (.lx).
 */

import { useEffect, useMemo, useState } from 'react';
import { messageFromUnknown } from '@/lib/public-error';
import type { GetStaticProps } from 'next';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';
import { FEEDBACK_EMAIL, SUPPORT_EMAIL, feedbackMailto, supportMailto } from '@/lib/contact';
import ThemeToggle from '@/components/ThemeToggle';
import HeroVisual from '@/components/landing/HeroVisual';
import GlossaryTicker from '@/components/landing/GlossaryTicker';
import HeroScene from '@/components/landing/HeroScene';
import TwoWaysIn from '@/components/landing/TwoWaysIn';
import Community from '@/components/landing/Community';
import MethodPath from '@/components/landing/MethodPath';
import Lab from '@/components/landing/Lab';
import DeskPreview from '@/components/landing/DeskPreview';
import DeviceMock from '@/components/landing/DeviceMock';
import { ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, Check, ChevronDown, CreditCard, Menu, Plus, Wallet, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCourses, type Course } from '@/hooks/useCourses';
import { apiClient } from '@/lib/api-client';
import { loginHref, signupHref } from '@/lib/login-redirect';
import { freeFirst } from '@/lib/free-courses';
import { previewText } from '@/lib/plain-text';
import CourseCover from '@/components/CourseCover';
import HeroContours from '@/components/landing/HeroContours';
import { coverCarriesTitle } from '@/lib/course-cover-title';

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
  previewLesson = null,
}: {
  course: Course;
  isAuthenticated: boolean;
  onEnroll: (courseId: string) => void | Promise<void>;
  /** Title of the lesson in the course's free text preview (lib/lesson-preview.js), if it has one. */
  previewLesson?: string | null;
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
  // A free course (every lesson a free preview): no preview step, visitors go straight to sign-up.
  const free = course.free === true;
  const courseHref = isAuthenticated ? `/courses/${courseId}` : free ? `${signupHref(`/courses/${courseId}`)}&role=student` : loginHref(`/courses/${courseId}`);
  const previewHref = `/courses/${courseId}/preview`;
  const [titleOnCover, setTitleOnCover] = useState(() => coverCarriesTitle(course));
  const description = previewText(course.description);
  const lessonCount = course.lessons?.length;
  const meta = [levelLabel(course.difficulty), lessonCount ? `${lessonCount} ${lessonCount === 1 ? 'lesson' : 'lessons'}` : catalogSubject(course.category)]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[1.5rem] border border-[var(--fo-line)] bg-[var(--fo-surface-1)] transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-[var(--fo-shadow-lift)]">
      <Link href={courseHref} className="block overflow-hidden" aria-label={course.title} tabIndex={-1}>
        <CourseCover course={course} onStockPhoto={(stock) => setTitleOnCover(!stock)} className="transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
      </Link>
      {free && (
        <span className="pointer-events-none absolute right-4 top-4 rounded-full bg-[var(--fo-brand)] px-3 py-1 text-xs font-bold uppercase tracking-[0.1em] text-[#140a02] shadow-sm" data-testid="landing-free-badge">Free course</span>
      )}
      <div className="flex flex-1 flex-col px-6 pb-6 pt-5">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-[var(--fo-text-subtle)]">{free ? <span className="text-[var(--fo-brand-strong)]">Free · </span> : null}{meta}</p>
        {/* The course's own cover already shows its name; the title is shown only over a stock photo. */}
        <h3 className={titleOnCover ? 'sr-only' : 'lx-serif mt-2 text-xl leading-snug'}>
          <Link href={courseHref} tabIndex={titleOnCover ? -1 : undefined} className="hover:text-[var(--fo-brand-strong)]">{course.title}</Link>
        </h3>
        {description ? <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[var(--fo-text-muted)]">{description}</p> : null}
        <div className="mt-auto pt-6">
          {/* Visitors: a course with a free preview leads with it (no account needed to read). */}
          {free && !course.enrolled ? (
            <Link href={courseHref} className="lx-btn lx-btn-primary !min-h-[2.75rem]" data-testid="landing-free-open">
              Open course
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : !isAuthenticated && previewLesson && !course.enrolled ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href={previewHref} className="lx-btn lx-btn-primary !min-h-[2.75rem]" data-testid="landing-preview-link">
                Read a free lesson
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link href={courseHref} className="text-sm font-semibold text-[var(--fo-text-muted)] underline-offset-4 hover:text-[var(--fo-text)] hover:underline">Open course</Link>
            </div>
          ) : isAuthenticated && !course.enrolled ? (
            <button type="button" onClick={() => void enroll()} disabled={enrolling} className="lx-btn lx-btn-primary !min-h-[2.75rem]">
              {enrolling ? 'Enrolling…' : 'Enroll'}
            </button>
          ) : (
            <Link href={courseHref} className={`lx-btn !min-h-[2.75rem] ${course.enrolled ? 'lx-btn-primary' : 'lx-btn-ghost'}`}>
              {course.enrolled ? 'Continue' : 'Open course'}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
          {free && !course.enrolled ? (
            <p className="mt-3 text-xs text-[var(--fo-text-subtle)]">Every lesson free with an account. No payment, ever.</p>
          ) : null}
          {enrollError ? <p role="alert" className="mt-2 text-sm text-[var(--fo-down)]">{enrollError}</p> : null}
        </div>
      </div>
    </article>
  );
}

/**
 * Where card `i` of `n` starts, so a short last row is centred (the grid has half-card columns:
 * 4 on tablets, 6 on wide screens; every card spans two). Tablets, 2 a row: an odd last card starts
 * at column 2. Wide screens, 3 a row: one card left over starts at column 3; two start at column 2.
 */
function galleryPlacement(i: number, n: number): string {
  const classes: string[] = [];
  const centredOnTablet = n % 2 === 1 && i === n - 1;
  if (centredOnTablet) classes.push('md:col-start-2');
  const left = n % 3;
  if (left === 1 && i === n - 1) classes.push('xl:col-start-3');
  else if (left === 2 && i === n - 2) classes.push('xl:col-start-2');
  else if (centredOnTablet) classes.push('xl:col-start-auto');
  return classes.join(' ');
}

const METHOD = [
  {
    n: '01',
    title: 'Understand',
    text: 'Short lessons in order, from what forex is to reading market structure. Each one ends with a quiz that checks the idea, not your memory.',
  },
  {
    n: '02',
    title: 'Practise',
    text: 'A desk with virtual funds on a simulated market. Size, place and close trades, and keep a journal, without paying to learn.',
  },
  {
    n: '03',
    title: 'Get reviewed',
    text: 'Practical tasks and written trade reviews from instructors: what was sound, what to change, and why.',
  },
  {
    n: '04',
    title: 'Track and repeat',
    text: 'Results, journal and progress stay on your account. Your level rises as you complete courses, and new rooms open with it.',
  },
];

const FREE = [
  'Your account, with no card',
  'Enrolling in any course',
  'A whole free course: How to Spot Forex Scams',
  'Free preview lessons on selected courses',
  'Saving lessons to read offline',
  'The practice desk, with virtual funds',
  'Community rooms for your level',
  'Booking a consultation',
  'Inviting friends: points and an Ambassador badge',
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
    q: 'Is there a course I can take for free?',
    a: 'Yes. How to Spot Forex Scams is free from start to finish: five short lessons on guaranteed-profit promises, fake gurus, investment schemes, unregulated brokers and a scam check to use before you pay anyone. Create a free account and open it.',
  },
  {
    q: 'Who reviews my work?',
    a: 'Instructors approved by the academy. They set practical tasks, grade assignments and write reviews of your practice trades.',
  },
  {
    q: 'Can I study on my phone?',
    a: 'Yes. Lessons, the desk and the community work in the browser on a phone or a laptop, and you can install ForexOrbit to your home screen like an app. Save any lesson you can open to read it later without a connection. Progress follows your account.',
  },
  {
    q: 'Do you give signals or financial advice?',
    a: 'No. ForexOrbit is an education platform. We teach how to read the market and manage risk; we do not tell you what to trade or manage money for you.',
  },
];

/** How often the pre-rendered catalog is refreshed in the background (seconds). */
const CATALOG_REVALIDATE_SECONDS = 60;

type Previews = Record<string, string>;

export const getStaticProps: GetStaticProps<{ initialCourses: Course[]; previews: Previews }> = async () => {
  // No database at build time: the first request after a deploy fills the catalog.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return { props: { initialCourses: [], previews: {} }, revalidate: 1 };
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
  const db = await getDb();
  const initialCourses = (await loadPublicCatalog(db)) as Course[];
  // Free text previews (titles only): CommonJS like lib/mongodb, so require() for the same reason.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { listPublicPreviews } = require('@/lib/lesson-preview') as typeof import('@/lib/lesson-preview');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { publicCourseFilter } = require('@/lib/course-lifecycle') as typeof import('@/lib/course-lifecycle');
  const previews: Previews = Object.fromEntries((await listPublicPreviews(db, { publicFilter: publicCourseFilter() })).map((p) => [p.courseId, p.lessonTitle]));
  return { props: { initialCourses, previews }, revalidate: CATALOG_REVALIDATE_SECONDS };
};

const NAV: Array<[string, string]> = [
  ['#who', 'Instructors'],
  ['#method', 'Method'],
  ['#lab', 'Lab'],
  ['#courses', 'Courses'],
  ['/pricing', 'Pricing'],
  ['/community', 'Community'],
];

export default function Home({ initialCourses = [], previews: initialPreviews = {} }: { initialCourses?: Course[]; previews?: Previews }) {
  // Pre-rendered with the page; read once in the browser if the page was built without them.
  const [previews, setPreviews] = useState<Previews>(initialPreviews);
  useEffect(() => {
    if (Object.keys(initialPreviews).length) return;
    apiClient.get<{ previews: Array<{ courseId: string; lessonTitle: string }> }>('/courses/previews')
      .then((r) => setPreviews(Object.fromEntries((r.previews || []).map((x) => [x.courseId, x.lessonTitle]))))
      .catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { isAuthenticated } = useAuth();
  const [filters, setFilters] = useState({ category: '', difficulty: '', search: '' });
  const { courses, loading, enroll } = useCourses(filters, { initialCourses });
  const [menuOpen, setMenuOpen] = useState(false);
  // The gallery opens on full rows only (3 a row on wide screens, 2 on tablets; phones, one a row,
  // show every course). Courses that would sit on a short last row wait behind "View more", which
  // opens them right here. Opened, that last row is centred under the row above: the grid uses
  // half-card columns (4 on tablets, 6 on wide screens), each card spans two (galleryPlacement).
  // While searching or filtering, every match is shown.
  const gallery = freeFirst(courses);
  const [showAll, setShowAll] = useState(false);
  const filtering = Boolean(filters.search || filters.category || filters.difficulty);
  const expanded = showAll || filtering;
  const fullRows = (perRow: number) => (gallery.length < perRow ? gallery.length : gallery.length - (gallery.length % perRow));
  const moreOnTablet = gallery.length - fullRows(2);
  const moreOnWide = gallery.length - fullRows(3);

  // Real counts from the published catalogue (the unfiltered pre-rendered list).
  const levels = useMemo(() => {
    const count = (d: string) => initialCourses.filter((c) => c.difficulty === d).length;
    return [['Beginner', count('beginner')], ['Intermediate', count('intermediate')], ['Advanced', count('advanced')]] as Array<[string, number]>;
  }, [initialCourses]);

  const firstFree = initialCourses.find((c) => c.free) || null;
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
          <nav aria-label="Main" className="ml-8 hidden items-center gap-1 text-sm lg:flex">
            {NAV.map(([href, label]) => linkFor(href, label, 'rounded-full px-3.5 py-2 text-[var(--fo-text-muted)] transition-colors hover:bg-[var(--fo-brand-tint)] hover:text-[var(--fo-text)]'))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {/* Phones: the theme switch lives in the menu, so the bar holds the logo, one action and the menu. */}
            <span className="hidden sm:inline-flex"><ThemeToggle className="text-ink-muted hover:bg-surface-2 hover:text-ink" /></span>
            {!isAuthenticated && <Link href="/login" className="hidden rounded-full px-4 py-2 text-sm font-semibold hover:bg-[var(--fo-brand-tint)] sm:inline-flex">Sign in</Link>}
            <Link href={accountHref} className="lx-btn lx-btn-primary !min-h-[2.5rem] whitespace-nowrap !px-4 !text-sm sm:!px-5">
              {isAuthenticated ? 'Dashboard' : 'Start free'}
            </Link>
            <button
              type="button"
              className="rounded-full border border-[var(--fo-line-strong)] p-2.5 lg:hidden"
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
            <nav aria-label="Main" className="flex flex-col">
              {NAV.map(([href, label]) => linkFor(href, label, 'border-b border-[var(--fo-line)] py-3.5 text-base font-medium', () => setMenuOpen(false)))}
            </nav>
            <div className="flex items-center justify-between border-b border-[var(--fo-line)] py-2.5 text-base font-medium sm:hidden">
              <span>Theme</span>
              <ThemeToggle className="text-ink-muted hover:bg-surface-2 hover:text-ink" />
            </div>
            <div className="mt-4 flex gap-3">
              {!isAuthenticated && <Link href="/login" className="lx-btn lx-btn-ghost flex-1">Sign in</Link>}
              <Link href={accountHref} className="lx-btn lx-btn-primary flex-1">{isAuthenticated ? 'Dashboard' : 'Start free'}</Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* ---------------------------------------------------------------- Hero */}
        <section className="lx-hero-bg lx-home-hero relative overflow-hidden">
          <HeroContours />
          <div aria-hidden className="lx-grid lx-grid-quiet pointer-events-none absolute inset-0" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-5 pb-12 pt-9 sm:gap-12 sm:px-6 sm:pb-16 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:pb-24 lg:pt-20">
            <div>
              <p className="lx-kicker lx-enter">A forex academy for self-learners</p>
              <h1 className="lx-serif lx-enter mt-4 text-[2.6rem] leading-[1.04] tracking-[-0.02em] sm:mt-6 sm:text-5xl sm:leading-[1.08] xl:text-[3.75rem]" style={{ ['--d' as string]: '0.08s' }}>
                Learn the market <em className="text-[var(--fo-brand-strong)]">before</em> you trade it.
              </h1>
              <p className="lx-enter mt-5 max-w-xl text-[1.0625rem] leading-relaxed text-[var(--fo-text-muted)] sm:mt-7 sm:text-lg" style={{ ['--d' as string]: '0.16s' }}>
                {/* Phones get the short version; the full sentence from sm up. */}
                <span className="sm:hidden">Short lessons, a practice desk with virtual funds, and instructors who review your work.</span>
                <span className="hidden sm:inline">Short lessons that teach you to read a chart and why price moves, a practice desk with virtual funds, and instructors who review your work. Learn at your own pace, and build the judgement before you risk real money.</span>
              </p>
              <div className="lx-enter mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row" style={{ ['--d' as string]: '0.24s' }}>
                <Link href={accountHref} className="lx-btn lx-btn-primary !min-h-[3.25rem] !px-7">
                  {accountLabel} <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a href="#lab" className="lx-btn lx-btn-ghost !min-h-[3.25rem] !px-7 max-sm:!hidden">Try the lab first</a>
                <a href="#lab" className="mx-auto inline-flex items-center gap-1.5 py-1 text-sm font-semibold text-[var(--fo-text-muted)] underline-offset-4 hover:text-[var(--fo-text)] hover:underline sm:hidden">
                  Or try the chart lab first <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </a>
              </div>
              {/* Phones: three black cards (the same in both themes), each with a hairline border, a
                  soft lift, a faint orange edge and an icon. From sm up: a quiet inline row. */}
              <ul className="lx-enter mt-7 grid grid-cols-3 gap-2.5 sm:mt-8 sm:flex sm:flex-wrap sm:gap-x-6 sm:gap-y-2" style={{ ['--d' as string]: '0.32s' }} data-testid="hero-benefits">
                {([['No card needed', 'No card', CreditCard], ['Virtual-funds practice desk', 'Virtual funds', Wallet], ['Reviewed by instructors', 'Instructor reviews', BadgeCheck]] as const).map(([item, short, Icon]) => (
                  <li
                    key={item}
                    className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-[linear-gradient(160deg,#1f1a16_0%,#0d0b09_72%)] px-2 pb-3.5 pt-4 text-center text-[0.75rem] font-semibold leading-tight text-[#f3efe9] shadow-[0_14px_28px_-16px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.06)] sm:flex-row sm:gap-2 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-none sm:p-0 sm:text-left sm:text-sm sm:font-normal sm:text-[var(--fo-text-muted)] sm:shadow-none"
                  >
                    <span aria-hidden className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-[#ff7012]/70 to-transparent sm:hidden" />
                    <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-[#ff7012]/[0.14] text-[#ff8a3d] ring-1 ring-[#ff7012]/30 sm:hidden">
                      <Icon className="h-4 w-4" strokeWidth={2} />
                    </span>
                    <span aria-hidden className="hidden h-1.5 w-1.5 rotate-45 bg-[var(--fo-brand)] sm:block" />
                    <span className="sm:hidden">{short}</span>
                    <span className="hidden sm:inline">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <HeroScene />
          </div>
        </section>

        <GlossaryTicker />

        {/* ---------------------------------------------------------------- Students and instructors */}
        <section id="who" className="scroll-mt-20 pt-24 lg:pt-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="lx-reveal mb-12 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
              <div>
                <p className="lx-kicker">For students and instructors</p>
                <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">
                  Learn forex, <em className="text-[var(--fo-brand-strong)]">or teach it.</em>
                </h2>
              </div>
              <p className="max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)] lg:justify-self-end">
                Students learn at their own pace. Instructors build the courses, set the work and review the trades. One academy, both sides of the lesson.
              </p>
            </div>
            <TwoWaysIn signedIn={isAuthenticated} />
          </div>
        </section>

        {/* ---------------------------------------------------------------- Method */}
        <section id="method" className="scroll-mt-20 py-24 lg:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="lx-reveal grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
              <div>
                <p className="lx-kicker">The method</p>
                <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">
                  Four steps, <em className="text-[var(--fo-brand-strong)]">each a higher high.</em>
                </h2>
              </div>
              <p className="max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)] lg:justify-self-end">
                Most people learn forex backwards: they trade first and study after the losses. ForexOrbit puts the understanding, the practice and the feedback before the risk, with room for the pullbacks in between.
              </p>
            </div>
            <div className="lx-reveal mt-14">
              <MethodPath steps={METHOD} />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Read the chart */}
        <section id="chart" className="scroll-mt-20 border-t border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <div className="lx-reveal">
              <p className="lx-kicker">What you will learn to read</p>
              <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">
                A chart that looks like noise today <em className="text-[var(--fo-brand-strong)]">will make sense.</em>
              </h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
                This is a lesson replay from the first courses. Every mark on it is something you learn to see for yourself:
              </p>
              <ul className="mt-6 space-y-3 text-[0.9375rem]">
                {[
                  ['A level', 'where price turned before, and why it may turn again'],
                  ['An entry', 'chosen at the retest, not in the excitement of the break'],
                  ['A stop and a target', 'decided before the trade, with the risk sized to match'],
                ].map(([term, meaning]) => (
                  <li key={term} className="flex items-start gap-3">
                    <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rotate-45 bg-[var(--fo-brand)]" />
                    <span className="text-[var(--fo-text-muted)]"><strong className="font-semibold text-[var(--fo-text)]">{term}</strong> {meaning}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lx-reveal">
              <HeroVisual />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Lab */}
        <section id="lab" className="scroll-mt-20 border-y border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="lx-reveal mb-12 max-w-3xl">
              <p className="lx-kicker">The lab</p>
              <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">Two minutes of the thinking we teach.</h2>
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--fo-text-muted)]">
                Size a trade from its stop, then read what a single candle is telling you. Both come from the first courses.
              </p>
            </div>
            <div className="lx-reveal">
              <Lab ctaHref={isAuthenticated ? '/courses' : '/signup?next=%2Fcourses'} />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Practice and review */}
        <section id="practice" className="scroll-mt-20 py-24 lg:py-32">
          <div className="mx-auto grid max-w-7xl items-center gap-16 px-4 sm:px-6 lg:grid-cols-2">
            <div className="lx-reveal">
              <p className="lx-kicker">Practice, then feedback</p>
              <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">
                Make the mistakes <em className="text-[var(--fo-brand-strong)]">here,</em> where they cost nothing.
              </h2>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
                The practice desk runs on virtual funds and a simulated market. Every order needs a size, a stop and a reason. Then an instructor reads it and tells you, in writing, what to keep and what to change.
              </p>
              <ul className="mt-8 space-y-3.5">
                {[
                  'Orders, positions and a trade journal on one desk',
                  'Practical tasks set by instructors, with written grades',
                  'Results and progress that stay on your account',
                ].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[0.9375rem]">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--fo-brand-tint)]">
                      <Check className="h-3.5 w-3.5 text-[var(--fo-brand-strong)]" aria-hidden />
                    </span>
                    {t}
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
        </section>

        {/* ---------------------------------------------------------------- Community */}
        <section id="community" className="scroll-mt-20 border-t border-[var(--fo-line)] py-24 lg:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <Community signedIn={isAuthenticated} />
          </div>
        </section>

        {/* ---------------------------------------------------------------- Courses */}
        <section id="courses" className="scroll-mt-20 border-t border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="lx-reveal flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className="lx-kicker">The courses</p>
                <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">Start where you are.</h2>
                <p className="mt-5 text-lg leading-relaxed text-[var(--fo-text-muted)]">
                  {firstFree ? <>Begin with <strong className="font-semibold text-[var(--fo-text)]">{firstFree.title}</strong>, free from the first lesson to the last. </> : null}
                  Enrol for free and open the preview lessons. Unlock a whole course when you are ready for all of it.
                </p>
              </div>
              {initialCourses.length > 0 && (
                <dl className="lx-num flex gap-8" aria-label="Published courses by level">
                  {levels.map(([label, n]) => (
                    <div key={label} className="flex flex-col-reverse">
                      <dt className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">{label}</dt>
                      <dd className="lx-serif text-4xl leading-none">{n}</dd>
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
                  <div key={item} className="h-96 animate-pulse rounded-[1.5rem] bg-[var(--fo-surface-1)]" />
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
              <>
                <div id="landing-course-grid" className="mt-8 grid gap-6 md:grid-cols-4 xl:grid-cols-6" data-testid="landing-course-grid">
                  {gallery.map((course, i) => {
                    // Until "View more": hidden only where it would sit on a short last row.
                    const waiting = expanded ? '' : [
                      i >= gallery.length - moreOnTablet ? 'md:hidden' : '',
                      i >= gallery.length - moreOnWide ? 'xl:hidden' : i >= gallery.length - moreOnTablet ? 'xl:block' : '',
                    ].filter(Boolean).join(' ');
                    return (
                      <div key={course._id || course.id} className={`h-full md:col-span-2 ${galleryPlacement(i, gallery.length)} ${waiting} ${expanded && i >= gallery.length - Math.max(moreOnTablet, moreOnWide) ? 'animate-fade-in-fast' : ''}`}>
                        <CatalogEntry course={course} isAuthenticated={isAuthenticated} onEnroll={enroll} previewLesson={previews[String(course._id || course.id)] || null} />
                      </div>
                    );
                  })}
                </div>
                {/* "View more": centred on a hairline under the grid, only at widths where a course waits. */}
                {!filtering && (moreOnTablet > 0 || moreOnWide > 0) && (
                  <div className={`mt-10 hidden items-center gap-4 ${moreOnTablet > 0 ? 'md:flex' : ''} ${moreOnWide > 0 ? 'xl:flex' : 'xl:hidden'}`} data-testid="landing-view-more">
                    <span aria-hidden className="h-px flex-1 bg-[var(--fo-line)]" />
                    <button
                      type="button"
                      onClick={() => setShowAll((open) => !open)}
                      aria-expanded={showAll}
                      aria-controls="landing-course-grid"
                      className="lx-btn lx-btn-ghost !min-h-[2.75rem] shrink-0 !px-6"
                    >
                      {showAll ? 'Show fewer' : (
                        <span>
                          View more
                          {moreOnTablet > 0 && <span className="xl:hidden"> ({moreOnTablet} {moreOnTablet === 1 ? 'course' : 'courses'})</span>}
                          {moreOnWide > 0 && <span className="hidden xl:inline"> ({moreOnWide} {moreOnWide === 1 ? 'course' : 'courses'})</span>}
                        </span>
                      )}
                      <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${showAll ? 'rotate-180' : ''}`} aria-hidden />
                    </button>
                    <span aria-hidden className="h-px flex-1 bg-[var(--fo-line)]" />
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* ---------------------------------------------------------------- Anywhere + free */}
        <section className="border-t border-[var(--fo-line)] py-24 lg:py-28">
          <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="lx-card lx-reveal overflow-hidden">
              <div className="p-7 sm:p-10">
                <p className="lx-kicker">Study anywhere</p>
                <h2 className="lx-serif mt-4 text-[1.75rem] leading-[1.2] sm:text-[2.25rem]">The lesson, the desk and the room, on every screen.</h2>
                <p className="mt-4 max-w-lg text-[var(--fo-text-muted)]">
                  Phone, laptop or the hour between other work. Install it to your home screen, and save lessons to read on the bus or wherever the signal drops. Your next lesson is always the one you have not finished.
                </p>
              </div>
              <DeviceMock />
            </div>

            <div className="lx-panel lx-reveal flex flex-col p-7 sm:p-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffb27a]">Start free</p>
              <h2 className="lx-serif mt-4 text-[1.75rem] leading-[1.2] sm:text-[2.25rem]">Pay per course, once. Everything else is free.</h2>
              <ul className="mt-8 space-y-3.5 text-[0.9375rem]">
                {FREE.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7fe0b6]" aria-hidden /> {item}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-col gap-3 pt-10 sm:flex-row">
                <Link href={accountHref} className="lx-btn lx-btn-primary">{accountLabel}</Link>
                <Link href="/pricing" className="lx-btn border border-white/15 text-[var(--lx-panel-text)] hover:bg-white/5">See pricing</Link>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Questions */}
        <section id="questions" className="scroll-mt-20 border-t border-[var(--fo-line)] bg-[var(--fo-shell)] py-24 lg:py-28">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div className="lx-reveal">
              <p className="lx-kicker">Questions</p>
              <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">Before you start.</h2>
              <p className="mt-5 max-w-sm text-[var(--fo-text-muted)]">
                Anything else? The <Link href="/help" className="font-semibold text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">help centre</Link> answers account, lesson and payment questions, or email <a href={supportMailto()} className="font-semibold text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">{SUPPORT_EMAIL}</a>.
              </p>
            </div>
            <div className="lx-reveal border-t border-[var(--fo-line)]">
              {FAQ.map((item) => (
                <details key={item.q} className="lx-faq group border-b border-[var(--fo-line)]">
                  <summary className="flex items-center justify-between gap-6 py-6 text-lg font-semibold">
                    {item.q}
                    <span className="lx-faq-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--fo-line-strong)]">
                      <Plus className="h-4 w-4" aria-hidden />
                    </span>
                  </summary>
                  <p className="-mt-1 max-w-2xl pb-6 pr-12 leading-relaxed text-[var(--fo-text-muted)]">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Closing */}
        <section className="relative overflow-hidden px-4 py-24 sm:px-6 lg:py-32">
          <div className="lx-panel lx-reveal relative mx-auto max-w-6xl overflow-hidden px-6 py-16 text-center sm:px-12 sm:py-24">
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_22rem_at_50%_0%,rgba(255,112,18,0.28),transparent_70%)]" />
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[46rem] w-[46rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.05]" />
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[32rem] w-[32rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.06]" />
            <div className="relative">
              <h2 className="lx-serif mx-auto max-w-3xl text-[2.25rem] leading-[1.12] sm:text-5xl">
                Be early to the next lesson, <em className="text-[#ffb27a]">not the next rumour.</em>
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed lx-panel-muted">
                Create a free account, tell us where you are starting, and open your first lesson today.
              </p>
              <Link href={accountHref} className="lx-btn lx-btn-primary mt-10 !min-h-[3.5rem] !px-8 !text-base">
                {accountLabel} <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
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
            <dl className="mt-6 space-y-3 text-sm" data-testid="footer-contact">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">Support</dt>
                <dd><a href={supportMailto()} className="break-all text-[var(--fo-text-muted)] hover:text-[var(--fo-text)]">{SUPPORT_EMAIL}</a></dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">Feedback</dt>
                <dd><a href={feedbackMailto()} className="break-all text-[var(--fo-text-muted)] hover:text-[var(--fo-text)]">{FEEDBACK_EMAIL}</a></dd>
              </div>
            </dl>
          </div>
          {[
            ['Learn', [['/courses', 'Courses'], ['/demo-trading', 'Practice desk'], ['/community', 'Community'], ['/consultations', 'Consultations']]],
            ['Information', [['/about', 'About'], ['/how-it-works', 'How it works'], ['/pricing', 'Pricing'], ['/help', 'Help'], ['/support', 'Contact'], ['/privacy', 'Privacy'], ['/terms', 'Terms']]],
            ['Account', [['/login', 'Sign in'], ['/signup', 'Create an account'], ['/dashboard', 'Dashboard']]],
          ].map(([title, links]) => (
            <div key={title as string}>
              <p className="text-sm font-semibold">{title as string}</p>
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
            <p className="shrink-0">© {new Date().getFullYear()} ForexOrbit Academy</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
