/**
 * Contact page (/support). How to reach ForexOrbit: Support for problems and questions, Feedback for
 * ideas (separate inboxes, both read in the Communication Centre), plus self-service links.
 * Replaces an older hub whose links pointed at pages that did not exist.
 */

import Link from 'next/link';
import Header from '@/components/Header';
import { PageSeo } from '@/components/Seo';
import Footer from '@/components/Footer';
import ContactChannels from '@/components/ContactChannels';

const SELF_SERVICE: Array<[string, string, string]> = [
  ['/help', 'Help centre', 'Getting started, courses, community and troubleshooting.'],
  ['/#questions', 'Common questions', 'Pricing, certificates, the practice desk and more.'],
  ['/forgot-password', 'Reset your password', 'Get a reset link by email if you cannot sign in.'],
];

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageSeo path="/support" />
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-12 sm:px-6 lg:px-8 lg:pt-16">
        <div className="max-w-2xl">
          <p className="page-kicker">Contact</p>
          <h1 className="page-title mt-3">Talk to ForexOrbit</h1>
          <p className="page-lede">Email us and a person will reply by email. Choose Support for anything that needs fixing or answering, and Feedback for ideas.</p>
        </div>

        <div className="mt-10">
          <ContactChannels />
        </div>

        <section aria-labelledby="self-service" className="mt-12">
          <h2 id="self-service" className="section-title">Before you write</h2>
          <ul className="mt-4 divide-y divide-[var(--fo-line)] rounded-panel border border-line bg-surface-1">
            {SELF_SERVICE.map(([href, label, text]) => (
              <li key={href}>
                <Link href={href} className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-tint">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{label}</span>
                    <span className="block text-sm text-ink-muted">{text}</span>
                  </span>
                  <span aria-hidden className="text-ink-subtle">→</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-xs text-ink-subtle">ForexOrbit Academy provides education only. We cannot give personal trading or investment advice.</p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
