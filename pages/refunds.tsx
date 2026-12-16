/**
 * Refund policy (/refunds). States how refunds actually work in the code (lib/payment-refunds.js,
 * pages/pricing.tsx): no automatic refunds and no fixed refund window; each request is reviewed and
 * a Super Admin decides a full, partial or no refund; approved refunds go back through Paystack; a
 * full refund may end access to the course; every refund is listed on the Payments page.
 *
 * NEEDS OWNER AND PROFESSIONAL REVIEW: whether a refund window or eligibility rules should be set,
 * whether Paystack's fee is returned, and consumer-law rights where learners live (a fully
 * discretionary policy cannot override statutory rights). See the implementation report, section 8.
 */
import Link from 'next/link';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

const STEPS: Array<[string, string]> = [
  ['Ask', 'Email support from the address on your account. Say which course, what went wrong, and include the payment reference from your Paystack receipt.'],
  ['We review', 'A person looks at your request and decides whether to refund all of the payment, part of it, or none of it. We tell you the outcome either way.'],
  ['If approved', 'The money goes back through Paystack to the way you paid, and the refund appears on your Payments page. Paystack and your bank usually complete it within a few working days.'],
];

export default function Refunds() {
  return (
    <>
      <PageSeo path="/refunds" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Refund policy', '/refunds']])]} />
      <TrustLayout
        path="/refunds"
        kicker="Refund policy"
        title="Refund policy"
        lede={<p>How paying for a course works, and what happens if you ask for your money back.</p>}
        updated={POLICY_UPDATED.refunds}
      >
        <TrustSection id="payments" title="1. How course payments work">
          <ul>
            <li>Some courses are free, and selected paid courses offer free preview lessons, so you can judge the teaching before you pay.</li>
            <li>A paid course is bought once, for the price shown on the <Link href="/pricing">pricing page</Link> before you pay. It unlocks that course only. There is no subscription and nothing renews.</li>
            <li>Payments are processed by Paystack in Nigerian naira. Paystack&rsquo;s service fee is added at checkout, and the total Paystack shows is what you pay.</li>
            <li>Every payment and refund is listed on your Payments page.</li>
          </ul>
        </TrustSection>

        <TrustSection id="requests" title="2. Asking for a refund">
          <p>Refunds are not automatic. Each request is reviewed individually, and whether to refund, and how much, is decided case by case. Nothing in this policy affects any rights you have under the consumer law of the country where you live.</p>
          <ol className="!mt-5 !list-none !space-y-3 !pl-0">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3 rounded-panel border border-line bg-surface-1 p-4 !pl-4">
                <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tint text-xs font-semibold text-[var(--fo-brand-strong)]">{i + 1}</span>
                <span><strong>{title}.</strong> {text}</span>
              </li>
            ))}
          </ol>
        </TrustSection>

        <TrustSection id="access" title="3. What a refund means for your access">
          <p>A full refund may end your access to the course it paid for. A partial refund does not. Your learning history up to that point is kept.</p>
        </TrustSection>

        <TrustSection id="problems" title="4. Payment problems that are not refunds">
          <ul>
            <li><strong>Paid, but the course is still locked:</strong> open the locked lesson and choose &ldquo;Check payment status&rdquo;. If it still does not unlock, <a href={supportMailto('Payment not unlocking')}>email support</a> with your Paystack reference.</li>
            <li><strong>Charged twice, or charged for a failed payment:</strong> <a href={supportMailto('Duplicate or failed payment')}>email support</a> with both references and we will look into it.</li>
          </ul>
          <p>We never ask for your card details, PIN or password by email. Payments are only ever taken on Paystack&rsquo;s checkout.</p>
        </TrustSection>

        <TrustSection id="contact" title="5. Contact">
          <p>Refund requests and payment questions: <a href={supportMailto('Refund request')}>{SUPPORT_EMAIL}</a>. See also the <Link href="/terms#payments">payment terms</Link>.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
