/**
 * Legal & trust hub (/legal): every public policy and trust page, in one place (lib/site-identity.ts).
 */
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout from '@/components/trust/TrustLayout';
import { POLICY_UPDATED, TRUST_PAGES, formatPolicyDate } from '@/lib/site-identity';
import { breadcrumbLd } from '@/lib/seo';

const UPDATED: Record<string, string> = {
  '/terms': POLICY_UPDATED.terms,
  '/privacy': POLICY_UPDATED.privacy,
  '/refunds': POLICY_UPDATED.refunds,
  '/risk-disclosure': POLICY_UPDATED.risk,
  '/disclaimer': POLICY_UPDATED.disclaimer,
  '/cookies': POLICY_UPDATED.cookies,
};

export default function Legal() {
  return (
    <>
      <PageSeo path="/legal" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal']])]} />
      <TrustLayout
        path="/legal"
        kicker="Legal & trust"
        title="Policies and how we operate"
        lede={<p>Who runs ForexOrbit Academy, the rules for using it, how we handle your data and payments, and the risks of trading forex.</p>}
      >
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Policies">
          {TRUST_PAGES.map((p) => (
            <li key={p.href}>
              <Link href={p.href} className="group flex h-full flex-col rounded-panel border border-line bg-surface-1 p-5 transition-colors hover:border-[var(--fo-brand)]">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-ink">{p.label}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="mt-1 text-sm text-ink-muted">{p.blurb}</span>
                {UPDATED[p.href] && <span className="mt-3 text-xs text-ink-subtle">Updated {formatPolicyDate(UPDATED[p.href])}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </TrustLayout>
    </>
  );
}
