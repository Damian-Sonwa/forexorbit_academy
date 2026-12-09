/**
 * Two cards that carry the landing page's warmth into the dashboard:
 *   TermOfDay      one entry from the landing glossary, a different one each day (from the
 *                  dashboard's own generatedAt, so server and browser agree)
 *   CommunityCard  the landing page's community picture (docs/assets/landing-photo-credits.md)
 *                  and a way into the level rooms. Illustration only; nobody is named.
 */

import Link from 'next/link';
import { ArrowUpRight, BookA } from 'lucide-react';
import { GLOSSARY } from '@/components/landing/glossary';
import { termIndexFor } from '@/lib/learning-path';

export function TermOfDay({ generatedAt }: { generatedAt: string }) {
  const [term, meaning] = GLOSSARY[termIndexFor(generatedAt, GLOSSARY.length)];
  return (
    <section className="lx-card flex h-full flex-col p-6" aria-labelledby="term-of-day" data-testid="term-of-day">
      <p className="flex items-center gap-2 lx-kicker">
        <BookA className="h-4 w-4" aria-hidden /> Term of the day
      </p>
      <h2 id="term-of-day" className="lx-serif mt-4 text-3xl leading-tight">{term}</h2>
      <p className="mt-2 text-base leading-relaxed text-ink-muted">{meaning.charAt(0).toUpperCase() + meaning.slice(1)}.</p>
      <p className="mt-auto pt-5 text-xs text-ink-subtle">A new term each day, from the glossary the lessons use.</p>
    </section>
  );
}

export function CommunityCard() {
  return (
    <section className="lx-card group grid h-full overflow-hidden sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" aria-labelledby="community-card">
      <div className="overflow-hidden">
        <img
          src="/images/landing/community.webp"
          alt="Learners studying price charts on their laptops around a bright shared study room, one taking notes"
          width={960}
          height={960}
          loading="lazy"
          decoding="async"
          className="h-full min-h-[11rem] w-full object-cover transition-transform duration-700 motion-safe:group-hover:scale-[1.04]"
        />
      </div>
      <div className="flex flex-col p-6">
        <p className="lx-kicker">Learning together</p>
        <h2 id="community-card" className="lx-serif mt-2 text-xl leading-snug">Stuck on a chart? Ask your room.</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">Learners at your level and instructors answer questions about lessons and charts.</p>
        <Link href="/community" className="lx-btn lx-btn-ghost lx-btn-sm mt-auto self-start">
          Open the community <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
