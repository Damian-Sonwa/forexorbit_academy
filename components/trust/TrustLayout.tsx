/**
 * The shared layout of ForexOrbit Academy's trust pages: About, Contact, Terms, Privacy, Refunds,
 * Risk disclosure, Educational disclaimer and the legal hub (lib/site-identity.ts TRUST_PAGES).
 *
 * One reading column with a sticky "Trust & policies" index beside it (a scrollable row of links on
 * phones), a brand hero, readable typography from the design tokens, and a closing contact card.
 * Server-rendered and static: no data, no client state.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import HeroContours from '@/components/landing/HeroContours';
import { TRUST_PAGES, formatPolicyDate } from '@/lib/site-identity';

type Props = {
  /** The page's own path, to mark it in the index. */
  path: string;
  kicker: string;
  title: string;
  lede: ReactNode;
  /** ISO date of the last revision (policies only). */
  updated?: string;
  children: ReactNode;
  /** Hide the closing contact card (the Contact page itself). */
  hideContact?: boolean;
};

export default function TrustLayout({ path, kicker, title, lede, updated, children, hideContact = false }: Props) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <header className="relative isolate overflow-hidden border-b border-line bg-surface-1">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-60">
          <HeroContours />
        </div>
        <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-12 sm:px-6 sm:pb-12 sm:pt-16 lg:px-8">
          <p className="page-kicker">{kicker}</p>
          <h1 className="page-title mt-3 max-w-3xl">{title}</h1>
          <div className="page-lede mt-3 max-w-2xl">{lede}</div>
          {updated && (
            <p className="mt-5 text-xs font-medium uppercase tracking-[0.14em] text-ink-subtle">
              Last updated <time dateTime={updated}>{formatPolicyDate(updated)}</time>
            </p>
          )}
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-12 lg:px-8 lg:pt-12">
        <nav aria-label="Trust and policies" className="lg:sticky lg:top-24 lg:self-start">
          <p className="hidden text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-subtle lg:block">Trust & policies</p>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:mt-3 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
            {TRUST_PAGES.map((p) => {
              const current = p.href === path;
              return (
                <li key={p.href} className="shrink-0">
                  <Link
                    href={p.href}
                    aria-current={current ? 'page' : undefined}
                    className={`block whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors lg:rounded-lg lg:border-0 lg:px-3 lg:py-2 ${current ? 'border-[var(--fo-brand)] bg-tint font-semibold text-ink lg:shadow-[inset_3px_0_0_var(--fo-brand)]' : 'border-line text-ink-muted hover:bg-tint hover:text-ink'}`}
                  >
                    {p.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="min-w-0">
          <div className="trust-prose max-w-3xl">{children}</div>
          {!hideContact && (
            <aside className="mt-12 max-w-3xl rounded-panel border border-line bg-surface-1 p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><Mail className="h-4 w-4" aria-hidden /></span>
                <div>
                  <p className="font-semibold text-ink">Questions about this page?</p>
                  <p className="mt-0.5 text-sm text-ink-muted">Write to us and a person will reply by email.</p>
                </div>
              </div>
              <Link href="/support" className="btn btn-secondary btn-sm mt-4 shrink-0 sm:mt-0">
                Contact us <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </aside>
          )}
        </main>
      </div>
      <Footer />
    </div>
  );
}

/** A titled section with an anchor, for the policy pages. */
export function TrustSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-28 border-t border-line pt-8 first:border-t-0 first:pt-0 [&+&]:mt-8">
      <h2 id={`${id}-title`} className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink-muted [&_a]:font-medium [&_a]:text-[var(--fo-brand-strong)] [&_a]:underline-offset-4 hover:[&_a]:underline [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-5">
        {children}
      </div>
    </section>
  );
}
