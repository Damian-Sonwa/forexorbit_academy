/**
 * Mobile navigation (below `lg`): a fixed bottom bar with the role's four primary destinations and
 * "More", which opens a sheet with the rest (lib/mobile-nav.ts). Rendered by the Sidebar, so every
 * signed-in page that has the sidebar has it; the sidebar itself is desktop-only.
 *
 * The bar reserves its own height: <html> gets `has-bottom-nav`, which sets --fo-bottom-nav and pads
 * the page (styles/globals.css), so content and footers never sit under it. Safe-area aware.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Activity, BarChart3, BookOpen, Bot, CalendarClock, ChevronRight, ClipboardCheck, CloudDownload, CreditCard, FileBarChart,
  FileCheck2, Gift, GraduationCap, Home, Inbox, LayoutDashboard, LayoutGrid, LineChart, ListChecks, LogOut, Megaphone,
  MessagesSquare, ScrollText, Settings, ShieldCheck, Trophy, UserCircle2, Users, Award, Video, Wallet, X, Gauge,
} from 'lucide-react';
import { isNavHrefDisabled } from '@/lib/config/features';
import { isReadingRoute, mobileNavFor, moreItemActive, type NavIcon, type NavRoute } from '@/lib/mobile-nav';

const ICONS: Record<NavIcon, LucideIcon> = {
  home: Home, learning: BookOpen, assessments: ClipboardCheck, practice: LineChart, overview: Gauge, courses: GraduationCap,
  students: Users, grading: FileCheck2, users: Users, inbox: Inbox, approvals: ShieldCheck, progress: BarChart3,
  saved: CloudDownload, ai: Bot, invite: Gift, community: MessagesSquare, leaderboard: Trophy, certificates: Award,
  announcements: Megaphone, consultation: Video, payments: CreditCard, tasks: ListChecks, activity: Activity,
  profile: UserCircle2, moderation: ShieldCheck, analytics: BarChart3, calendar: CalendarClock, reports: FileBarChart,
  settings: Settings, finance: Wallet, audit: ScrollText, dashboard: LayoutDashboard,
};

type Props = {
  role: string;
  /** Counts shown on primary items, keyed by the item's badgeKey (e.g. Grading, Assessments). */
  badges?: Record<string, number>;
  name: string;
  email: string;
  photo?: string | null;
  level?: string | null;
  onSignOut: () => void;
};

export default function MobileNav({ role, badges = {}, name, email, photo, level, onSignOut }: Props) {
  const router = useRouter();
  const route: NavRoute = { pathname: router.pathname, query: router.query };
  const nav = mobileNavFor(role);
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement | null>(null);
  const closeButton = useRef<HTMLButtonElement | null>(null);

  // Reserve the bar's height on every page that shows it.
  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);

  const close = useCallback((returnFocus = true) => {
    setOpen(false);
    if (returnFocus) moreButton.current?.focus();
  }, []);

  // The sheet closes on navigation and on Escape; the page behind it does not scroll.
  useEffect(() => { setOpen(false); }, [router.asPath]);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [open, close]);

  // Reading mode (lesson pages): the bar slides away while the reader scrolls down through the
  // lesson and comes back when they scroll up, reach the end of the lesson, or tab to it.
  const reading = isReadingRoute(router.pathname);
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    setTucked(false);
    if (!reading) return;
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const atEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 48;
      if (y < 80 || atEnd) setTucked(false);
      else if (y > last + 8) setTucked(true);
      else if (y < last - 8) setTucked(false);
      if (Math.abs(y - last) > 8) last = y;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (frame) cancelAnimationFrame(frame); };
  }, [reading, router.asPath]);
  const hidden = reading && tucked && !open;

  const primaryActive = nav.primary.find((item) => item.match(route))?.key;
  const moreActive = !primaryActive;

  return (
    <>
      <nav
        aria-label="Main"
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[color-mix(in_srgb,var(--fo-shell)_92%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-300 ease-out motion-reduce:transition-none lg:hidden ${hidden ? 'translate-y-full' : 'translate-y-0'}`}
        onFocus={() => setTucked(false)}
        data-testid="mobile-nav"
        data-reading={reading ? (hidden ? 'hidden' : 'shown') : undefined}
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
          {nav.primary.map((item) => {
            const Icon = ICONS[item.icon];
            const active = item.key === primaryActive;
            const badge = item.badgeKey ? badges[item.badgeKey] : undefined;
            return (
              <li key={item.key} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`group flex h-full flex-col items-center justify-center gap-1 px-0.5 text-[10.5px] font-medium leading-none tracking-[-0.01em] transition-colors ${active ? 'text-primary-600 dark:text-primary-400' : 'text-ink-muted hover:text-ink'}`}
                  data-testid={`mobile-nav-${item.key}`}
                >
                  <span className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${active ? 'bg-tint' : ''}`}>
                    <Icon className="h-[1.2rem] w-[1.2rem]" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
                    {typeof badge === 'number' && badge > 0 && (
                      <span className="absolute -right-0.5 -top-1 min-w-[1.1rem] rounded-full bg-[var(--fo-brand)] px-1 text-center text-[10px] font-semibold leading-[1.1rem] text-action-on num" aria-label={`${badge} new`}>
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </span>
                  {item.short ? (
                    <>
                      <span className="hidden max-w-full truncate min-[360px]:inline">{item.label}</span>
                      <span className="max-w-full truncate min-[360px]:hidden">{item.short}</span>
                    </>
                  ) : <span className="max-w-full truncate">{item.label}</span>}
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button
              ref={moreButton}
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls="mobile-more-sheet"
              className={`flex h-full w-full flex-col items-center justify-center gap-1 px-0.5 text-[10.5px] font-medium leading-none tracking-[-0.01em] transition-colors ${moreActive || open ? 'text-primary-600 dark:text-primary-400' : 'text-ink-muted hover:text-ink'}`}
              data-testid="mobile-nav-more"
            >
              <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${moreActive || open ? 'bg-tint' : ''}`}>
                <LayoutGrid className="h-[1.2rem] w-[1.2rem]" strokeWidth={moreActive || open ? 2.2 : 1.8} aria-hidden />
              </span>
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" data-testid="mobile-more">
          <div className="absolute inset-0 animate-fade-in-fast glass-scrim" onClick={() => close()} aria-hidden />
          <div
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More destinations"
            className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-[1.5rem] border-t border-line bg-[var(--fo-shell)] shadow-lift motion-safe:animate-[foSheetUp_0.26s_cubic-bezier(0.22,1,0.36,1)_both]"
          >
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong" aria-hidden />
            {/* Who is signed in, with the profile one tap away. */}
            <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 pb-4 pt-3">
              <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl" onClick={() => close(false)}>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-500 text-base font-semibold text-neutral-950">
                  {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : (name.charAt(0) || 'U').toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">{name}</span>
                  <span className="block truncate text-xs text-ink-subtle">{level ? `${level} · ` : ''}{email}</span>
                </span>
              </Link>
              <button ref={closeButton} type="button" onClick={() => close()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-2 hover:text-ink" aria-label="Close">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2">
              {nav.more.map((group) => (
                <section key={group.title} className="pt-3" aria-labelledby={`more-${group.title}`}>
                  <h2 id={`more-${group.title}`} className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-ink-subtle">{group.title}</h2>
                  <ul className="overflow-hidden rounded-2xl border border-line bg-surface-1">
                    {group.items.map((item, i) => {
                      const Icon = ICONS[item.icon];
                      const disabled = isNavHrefDisabled(item.href);
                      const active = moreItemActive(item.href, route);
                      const row = 'flex min-h-[3rem] items-center gap-3 px-3.5 text-sm';
                      return (
                        <li key={item.href} className={i > 0 ? 'border-t border-line' : ''}>
                          {disabled ? (
                            <span className={`${row} cursor-not-allowed text-ink-subtle opacity-60`} aria-disabled>
                              <Icon className="h-[1.1rem] w-[1.1rem] shrink-0" aria-hidden />
                              <span className="flex-1 font-medium">{item.label}</span>
                              <span className="rounded-full border border-line px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wider">Soon</span>
                            </span>
                          ) : (
                            <Link
                              href={item.href}
                              aria-current={active ? 'page' : undefined}
                              onClick={() => close(false)}
                              className={`${row} transition-colors ${active ? 'bg-tint font-semibold text-ink' : 'text-ink hover:bg-surface-2'}`}
                            >
                              <Icon className={`h-[1.1rem] w-[1.1rem] shrink-0 ${active ? 'text-primary-600 dark:text-primary-400' : 'text-ink-subtle'}`} aria-hidden />
                              <span className="flex-1 font-medium">{item.label}</span>
                              <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              <button
                type="button"
                onClick={() => { close(false); onSignOut(); }}
                className="mt-4 flex min-h-[3rem] w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 px-3.5 text-sm font-medium text-ink-muted hover:text-ink"
              >
                <LogOut className="h-[1.1rem] w-[1.1rem]" aria-hidden />
                Sign out
              </button>
            </div>
            <div className="shrink-0 pb-[env(safe-area-inset-bottom)]" />
          </div>
        </div>
      )}
    </>
  );
}
