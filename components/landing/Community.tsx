/**
 * "You don't learn alone": the community features that exist today (level rooms, questions and
 * answers, consultations with instructors), next to the product owner's picture of learners in a
 * shared study room (docs/assets/landing-photo-credits.md). Illustration only; no names or quotes.
 */

import Link from 'next/link';
import { ArrowUpRight, CalendarCheck, MessagesSquare, Users } from 'lucide-react';

const FEATURES = [
  { icon: Users, title: 'A room for your level', text: 'Beginner, intermediate and advanced rooms, so the questions around you match where you are.' },
  { icon: MessagesSquare, title: 'Ask, answer, learn twice', text: 'Post a question about a lesson or a chart; explaining an answer to someone else is learning too.' },
  { icon: CalendarCheck, title: 'Time with an instructor', text: 'Book a consultation when a chart needs a second pair of eyes.' },
];

export default function Community({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-16">
      <div className="lx-reveal relative">
        <img
          src="/images/landing/community.webp"
          alt="Learners studying price charts on their laptops around a bright shared study room, one taking notes"
          width={960}
          height={960}
          loading="lazy"
          decoding="async"
          className="aspect-[4/3] h-auto w-full rounded-[1.75rem] object-cover object-[50%_60%] shadow-[0_40px_80px_-40px_rgba(20,10,0,0.55)] ring-1 ring-[var(--fo-line)] lg:aspect-square"
        />
        <div className="absolute -bottom-5 left-5 right-5 flex items-center gap-3 rounded-2xl border border-[var(--fo-line)] bg-[var(--fo-surface-1)] p-3.5 shadow-[var(--fo-shadow-lift)] sm:left-auto sm:right-6 sm:w-[19rem]" aria-hidden>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--fo-brand-tint)] text-[var(--fo-brand-strong)]"><MessagesSquare className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[var(--fo-text-subtle)]">Beginner room</p>
            <p className="truncate text-sm font-semibold text-[var(--fo-text)]">&ldquo;Why did price stop at this level?&rdquo;</p>
          </div>
        </div>
      </div>

      <div className="lx-reveal">
        <p className="lx-kicker">Learning together</p>
        <h2 className="lx-serif mt-4 text-[2rem] leading-[1.15] sm:text-[2.75rem]">
          Self-paced, <em className="text-[var(--fo-brand-strong)]">never alone.</em>
        </h2>
        <p className="mt-5 max-w-lg text-lg leading-relaxed text-[var(--fo-text-muted)]">
          You study on your own schedule, but questions do not have to wait. Other learners and instructors are a message away.
        </p>
        <ul className="mt-8 space-y-5">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--fo-line)] bg-[var(--fo-surface-1)] text-[var(--fo-brand-strong)]"><Icon className="h-5 w-5" aria-hidden /></span>
              <div>
                <h3 className="font-semibold text-[var(--fo-text)]">{title}</h3>
                <p className="mt-1 text-[0.9375rem] leading-relaxed text-[var(--fo-text-muted)]">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <Link href={signedIn ? '/community' : '/signup?next=%2Fcommunity'} className="lx-btn lx-btn-ghost mt-9">
          Visit the community <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
