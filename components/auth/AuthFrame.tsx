/**
 * Sign-in / sign-up / password pages. A calm two-column layout: on large screens a short, structured
 * account of what ForexOrbit is (three real features and the education-only note) beside the form;
 * on phones and tablets the form alone, centred. No illustration: the form is the focus. Behind
 * everything, the homepage's topographic contours (HeroContours), masked so they read around the
 * edges and soften behind the form (styles/landing.css, .lx-auth-contours); the auth backdrop
 * (body[data-surface='auth']) supplies the glow and a quieter grid.
 */
import Link from 'next/link';
import { useRouter } from 'next/router';
import { PageSeo } from '@/components/Seo';
import type { ReactNode } from 'react';
import { BookOpen, LineChart, MessageSquareText } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import HeroContours from '@/components/landing/HeroContours';

export const authFieldClass =
  'input mt-1.5 !text-base';

export const authLabelClass = 'block text-sm font-medium text-ink-muted';

export const authHelperClass = 'mt-1 text-sm leading-snug text-ink-subtle';

export const authButtonClass =
  'btn btn-primary btn-lg mt-5 w-full rounded-full';

const POINTS = [
  { Icon: BookOpen, title: 'Lessons in order', text: 'Short lessons from your first candlestick, each ending in a quiz.' },
  { Icon: LineChart, title: 'A practice desk', text: 'Trade a simulated market with virtual funds and keep a journal.' },
  { Icon: MessageSquareText, title: 'Instructors who review', text: 'Written feedback on your practice trades and tasks.' },
];

export function AuthFrame({
  title,
  lead,
  children,
  switcher,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  switcher: ReactNode;
}) {
  // Sign-in, sign-up and verification pages: own title, noindex (lib/seo.js NOINDEX_PAGES).
  const { pathname } = useRouter();
  return (
    <div className="relative isolate flex min-h-screen flex-col text-ink">
      <PageSeo path={pathname} noindex />
      {/* The homepage's contour lines, fixed behind the page (decorative). */}
      <div aria-hidden className="lx-auth-contours pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <HeroContours />
      </div>
      <header className="flex items-center justify-between gap-4 px-5 pt-5 sm:px-10 sm:pt-6 lg:px-12">
        <Link href="/" aria-label="ForexOrbit Academy home" className="inline-flex transition-opacity duration-200 hover:opacity-85">
          <BrandLogo priority className="h-8 sm:h-10" />
        </Link>
        <ThemeToggle className="h-10 w-10 rounded-xl text-ink-muted hover:bg-tint hover:text-ink" />
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-5 py-8 sm:px-10 lg:grid-cols-[minmax(0,1fr)_30rem] lg:gap-20 lg:px-12 lg:py-12">
        {/* What ForexOrbit is: large screens only, so phones go straight to the form. */}
        <section aria-label="About ForexOrbit Academy" className="relative hidden lg:block">
          <div className="relative max-w-md">
            <p className="page-kicker">Forex education</p>
            <h2 className="mt-4 font-display text-[2.5rem] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
              Learn the reasoning behind the chart.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-muted">Then practise it on a simulated market before you risk real money.</p>
            <ul className="mt-10 space-y-6">
              {POINTS.map(({ Icon, title: t, text }) => (
                <li key={t} className="flex items-start gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-1 text-primary-600 dark:text-primary-400"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{t}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-muted">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-10 border-t border-line pt-5 text-xs text-ink-subtle" data-nosnippet>Education only, not financial advice. The practice desk uses virtual funds.</p>
          </div>
        </section>

        <div className="mx-auto w-full min-w-0 max-w-[30rem] lg:mx-0">
          <div className="panel-hero glass-panel animate-rise-in p-6 sm:p-8">
            <h1 className="font-display text-[1.75rem] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
            <p className="mt-2 text-sm leading-snug text-ink-muted">{lead}</p>
            <div className="mt-6">{children}</div>
            <div className="divider mt-6" />
            <p className="mt-4 text-sm leading-snug text-ink-muted">{switcher}</p>
          </div>
        </div>
      </main>
    </div>
  );
}
