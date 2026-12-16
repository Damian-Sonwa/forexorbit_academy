/**
 * Educational disclaimer (/disclaimer). What the lessons, instructor feedback, AI features and the
 * practice desk are, and are not. NEEDS PROFESSIONAL REVIEW (implementation report, section 8).
 */
import Link from 'next/link';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { breadcrumbLd } from '@/lib/seo';

export default function Disclaimer() {
  return (
    <>
      <PageSeo path="/disclaimer" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Educational disclaimer', '/disclaimer']])]} />
      <TrustLayout
        path="/disclaimer"
        kicker="Educational disclaimer"
        title="Education, not advice"
        lede={<p>What you can rely on ForexOrbit Academy for, and what you should not.</p>}
        updated={POLICY_UPDATED.disclaimer}
      >
        <TrustSection id="general" title="1. General education only">
          <p>Everything on ForexOrbit Academy (courses, lessons, quizzes, practical tasks, examples, charts, community discussions, consultations and instructor feedback) is general education about how the forex market works. It is not financial, investment, tax or legal advice, and it is not a recommendation to buy or sell any currency or product.</p>
        </TrustSection>

        <TrustSection id="who" title="2. Who provides it">
          <p>ForexOrbit Academy is an education platform, <Link href="/about#who">independently founded and operated by an individual</Link>. It is not a broker, bank, investment adviser or regulated financial firm, holds no financial licence, and does not execute trades or manage money for anyone.</p>
        </TrustSection>

        <TrustSection id="feedback" title="3. Instructor feedback and consultations">
          <p>Instructors review practice work to help you learn. Their feedback is about technique and reasoning on simulated trades. It is not a personal recommendation about real trades or your finances, and instructors do not manage accounts or trade for students.</p>
        </TrustSection>

        <TrustSection id="ai" title="4. AI features">
          <p>Where AI features are available, their answers are generated automatically, can be wrong or out of date, and are not reviewed before you see them. Check anything important against the course material.</p>
        </TrustSection>

        <TrustSection id="examples" title="5. Examples and practice results">
          <p>Examples, chart scenarios and practice-desk results are for teaching. They are simulated or chosen to illustrate a point and do not show, or predict, real trading performance. No course, strategy or technique taught here guarantees a profit.</p>
        </TrustSection>

        <TrustSection id="accuracy" title="6. Accuracy">
          <p>We work to keep lessons accurate, but markets, platforms and rules change, and mistakes can happen. If you spot an error, <Link href="/support#feedback">tell us</Link> so we can fix it.</p>
        </TrustSection>

        <TrustSection id="your-decisions" title="7. Your decisions">
          <p>If you choose to trade real money, the decision and its outcome are yours. Read the <Link href="/risk-disclosure">risk disclosure</Link> first, and consider independent advice from a properly authorised professional.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
