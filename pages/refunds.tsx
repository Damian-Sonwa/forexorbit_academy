/**
 * Refund policy (/refunds). Owner decision, 16 December 2026: every request is reviewed case by case,
 * with no blanket refund window, and the policy says when refunds are normally approved or declined.
 *
 * Matches the code (lib/payment-refunds.js, lib/course-payment.js): a payment records the full amount
 * the customer was charged (course price plus the Paystack fee they paid at checkout), and a refund
 * defaults to that full amount; partial refunds are possible; a full refund may remove access.
 * Paystack fees: Paystack does not return its transaction charge to the merchant on a refund
 * (support.paystack.com/en/articles/2127106); that cost stays with ForexOrbit Academy and is never
 * deducted from a full refund.
 *
 * NEEDS PROFESSIONAL REVIEW: consumer cancellation rights by market (e.g. the 14-day right for UK/EU
 * consumers, which checkout does not ask anyone to waive) and Nigerian consumer-protection rules.
 */
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

const APPROVED: Array<[string, string]> = [
  ['Duplicate payments', 'You were charged more than once for the same course. We refund every extra payment in full.'],
  ['Charged for a failed payment', 'Money left your account but the payment failed, or the course never unlocked and we cannot fix it. We refund the payment in full (or unlock the course, if you prefer). Sometimes a bank reverses an unsuccessful charge by itself; we check with Paystack so you are never refunded twice or not at all.'],
  ['Technical problems we cannot fix', 'A fault on our side stops you using a course you paid for, and we cannot put it right within a reasonable time. We refund in full or in part, depending on how much of the course was affected and for how long.'],
  ['Not as described', 'The course is materially different from what its page described when you bought it. We fix it or refund you.'],
];

const DECLINED: Array<[string, string]> = [
  ['Trading results', 'Losses or results from real trading. Our courses are education and never promise profits (see the risk disclosure).'],
  ['A course largely used with no fault', 'A request made after most of a course has been completed, where the course works and matches its description. We still read every such request.'],
  ['Breaking the terms', 'Accounts suspended for fraud, account sharing or other serious breaches of the terms of service.'],
  ['Already settled', 'Payments already refunded, or reversed through a chargeback with your bank.'],
  ['Not paid to us', 'Money paid to anyone other than ForexOrbit Academy’s Paystack checkout, for example to someone impersonating us.'],
];

export default function Refunds() {
  return (
    <>
      <PageSeo path="/refunds" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Refund policy', '/refunds']])]} />
      <TrustLayout
        path="/refunds"
        kicker="Refund policy"
        title="Refund policy"
        lede={<p>How paying for a course works, how we review refund requests, and how fees are handled.</p>}
        updated={POLICY_UPDATED.refunds}
      >
        <TrustSection id="payments" title="1. How course payments work">
          <ul>
            <li>Some courses are free, and selected paid courses offer free preview lessons, so you can judge the teaching before you pay.</li>
            <li>A paid course is bought once, for the price shown on the <Link href="/pricing">pricing page</Link> before you pay. It unlocks that course only. There is no subscription and nothing renews.</li>
            <li>Payments are taken by Paystack in Nigerian naira. Paystack adds its processing fee at checkout, and the total Paystack shows is what you pay.</li>
            <li>Every payment and refund is listed on your Payments page.</li>
          </ul>
        </TrustSection>

        <TrustSection id="review" title="2. Every request is reviewed individually">
          <p>We do not use a fixed refund window, and no request is refused just because of when it was made. A person reads each request, looks at the payment and the course, and decides fairly on the facts: a full refund, a partial refund, or no refund. We always tell you the outcome and the reason, by email.</p>
        </TrustSection>

        <TrustSection id="approved" title="3. When we normally refund">
          <ul className="!list-none !space-y-3 !pl-0">
            {APPROVED.map(([title, text]) => (
              <li key={title} className="flex gap-3 !pl-0"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden /><span><strong>{title}.</strong> {text}</span></li>
            ))}
          </ul>
        </TrustSection>

        <TrustSection id="dissatisfied" title="4. If you are not satisfied with a course">
          <p>Tell us what is wrong. We consider what the problem is, whether we can fix it, how much of the course you have used, and how long ago you bought it. Depending on those, we may fix the problem, refund in full, refund in part, or explain why we cannot refund. Telling us early helps: a request made before much of the course has been used is more likely to be refunded in full.</p>
        </TrustSection>

        <TrustSection id="declined" title="5. When a request may be declined">
          <ul className="!list-none !space-y-3 !pl-0">
            {DECLINED.map(([title, text]) => (
              <li key={title} className="flex gap-3 !pl-0"><X className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden /><span><strong>{title}.</strong> {text}</span></li>
            ))}
          </ul>
          <p>These are the usual reasons, not automatic rules: we still look at the facts of each case.</p>
        </TrustSection>

        <TrustSection id="fees" title="6. Paystack fees">
          <ul>
            <li>Paystack does not return its processing fee to us when a payment is refunded. <strong>We do not pass that cost on to you.</strong></li>
            <li>A <strong>full refund</strong> returns the full amount you paid, including the processing fee you paid at checkout. Nothing is deducted.</li>
            <li>A <strong>partial refund</strong> returns the amount we agree with you; we tell you the amount and how we worked it out.</li>
            <li>Charges made by your own bank or card provider, such as currency conversion fees, are not paid to us or to Paystack, so we cannot refund them. Your bank can tell you whether it reverses them.</li>
          </ul>
        </TrustSection>

        <TrustSection id="how" title="7. How to ask for a refund">
          <ol>
            <li>Email <a href={supportMailto('Refund request')}>{SUPPORT_EMAIL}</a> from the address on your account.</li>
            <li>Say which course, what happened, and what you would like us to do. Include the payment reference from your Paystack receipt (also shown on your Payments page).</li>
            <li>We may ask a question or two, then tell you our decision and the reason.</li>
          </ol>
          <p>We never ask for your card details, PIN, one-time password or account password. Payments are only taken on Paystack&rsquo;s checkout.</p>
        </TrustSection>

        <TrustSection id="paid-back" title="8. How refunds are paid">
          <p>Approved refunds go back through Paystack to the card or account you paid with, and appear on your Payments page. Paystack and your bank usually complete them within a few working days; some banks take longer.</p>
        </TrustSection>

        <TrustSection id="access" title="9. Your access after a refund">
          <p>A full refund may end your access to the course it paid for. A partial refund does not. Your learning history up to that point is kept.</p>
        </TrustSection>

        <TrustSection id="rights" title="10. Your legal rights">
          <p>This policy adds to your rights; it never reduces them. It does not limit your rights under Nigeria&rsquo;s Federal Competition and Consumer Protection Act 2018, and you can complain to the Federal Competition and Consumer Protection Commission if you think we have not treated you fairly. Where consumer law where you live gives you a right to cancel a purchase or to a refund (for example, the 14-day cancellation right for consumers in the United Kingdom and the European Union), we honour that right whatever this policy says. You can also use your bank&rsquo;s dispute process, though writing to us first is usually quicker.</p>
        </TrustSection>

        <TrustSection id="contact" title="11. Contact">
          <p>Refund requests and payment questions: <a href={supportMailto('Refund request')}>{SUPPORT_EMAIL}</a>. See also the <Link href="/terms#payments">payment terms</Link> and the <Link href="/support#students">contact page</Link>.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
