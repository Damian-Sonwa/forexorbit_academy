/**
 * Terms of service (/terms). Rewritten December 2026 to match how ForexOrbit Academy operates: an
 * education platform independently operated by an individual (lib/site-identity.ts); one-time course
 * payments through Paystack; a simulated practice desk; certificates not offered.
 *
 * Governing law (owner decision, 16 December 2026): Nigeria is the country of operation and the
 * laws of the Federal Republic of Nigeria govern these terms; Nigerian courts have jurisdiction,
 * while consumers keep the mandatory protections and courts of the country where they live
 * (section 14). Consumer law: the Federal Competition and Consumer Protection Act 2018.
 *
 * NEEDS PROFESSIONAL REVIEW before relying on it: liability limits, the user-content licence,
 * termination, and the dispute clause.
 * See docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md.
 */
import Link from 'next/link';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

export default function Terms() {
  return (
    <>
      <PageSeo path="/terms" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Terms of service', '/terms']])]} />
      <TrustLayout
        path="/terms"
        kicker="Terms of service"
        title="Terms of service"
        lede={<p>The rules for using ForexOrbit Academy. Please read them before you create an account.</p>}
        updated={POLICY_UPDATED.terms}
      >
        <TrustSection id="about" title="1. About these terms">
          <p>ForexOrbit Academy (&ldquo;ForexOrbit&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is an online forex education platform offering educational materials, courses and simulated trading. It is independently founded and operated by an individual in Nigeria, and is not a registered company. These terms are an agreement between you and the operator of ForexOrbit Academy.</p>
          <p>By creating an account or using the platform you accept these terms and our <Link href="/privacy">privacy policy</Link>. Our <Link href="/cookies">Cookie Policy</Link> explains the cookies we use and your choices about them. If you do not accept these terms, please do not use ForexOrbit Academy.</p>
        </TrustSection>

        <TrustSection id="service" title="2. What ForexOrbit Academy provides">
          <p>ForexOrbit Academy provides forex education: courses, lessons, quizzes, practical tasks, a simulated practice desk with virtual funds, instructor feedback, community rooms and consultations.</p>
          <p><strong>It is education only.</strong> ForexOrbit Academy is not a broker, bank, investment adviser or regulated financial firm. It does not execute trades, hold or manage money, or give personal financial advice. It holds no licence from, and is not regulated by, any financial regulator, including the Securities and Exchange Commission, Nigeria and the Central Bank of Nigeria, and it does not claim to be. See the <Link href="/disclaimer">educational disclaimer</Link> and the <Link href="/risk-disclosure">risk disclosure</Link>.</p>
        </TrustSection>

        <TrustSection id="eligibility" title="3. Who can use it">
          <p>You must be at least 18 years old to create an account, or older if the law where you live sets a higher age for financial services or for agreeing to these terms. Brokers set their own minimum ages for real trading, often higher. You must give accurate information when you register and keep it up to date.</p>
        </TrustSection>

        <TrustSection id="accounts" title="4. Accounts and roles">
          <ul>
            <li><strong>Students</strong> can enroll in courses, take lessons, quizzes and practical tasks, use the practice desk, join community rooms and request consultations.</li>
            <li><strong>Instructors</strong> are approved before they can teach. They create and manage course content, review students&rsquo; work, and take part in the community and consultations. They must keep their content accurate and educational.</li>
            <li><strong>Administrators</strong> run the platform: they approve accounts, manage courses and users, and keep the platform safe.</li>
            <li>One account per person. Keep your password private; you are responsible for activity on your account. Tell us at once if you think someone else has used it.</li>
          </ul>
        </TrustSection>

        <TrustSection id="payments" title="5. Payments and refunds">
          <ul>
            <li>Some courses are free. A paid course is bought once, for the price shown on the <Link href="/pricing">pricing page</Link> before you pay, and unlocks that course only. There is no subscription.</li>
            <li>Payments are processed by Paystack, in Nigerian naira. Paystack&rsquo;s service fee is added at checkout. We never see or store your card details.</li>
            <li>Refund requests are handled as described in the <Link href="/refunds">refund policy</Link>.</li>
          </ul>
        </TrustSection>

        <TrustSection id="practice-desk" title="6. The practice desk">
          <p>The practice desk is a simulation with virtual funds. Its balances have no cash value, cannot be withdrawn or exchanged, and do not represent real trading results.</p>
        </TrustSection>

        <TrustSection id="acceptable-use" title="7. Acceptable use">
          <p>You agree not to:</p>
          <ul>
            <li>share your account or create more than one account;</li>
            <li>use the platform for anything illegal, or to promote investment schemes, signals services or requests for money;</li>
            <li>upload malicious software or harmful content;</li>
            <li>harass, abuse or impersonate anyone, including instructors and administrators;</li>
            <li>post spam or unsolicited advertising;</li>
            <li>try to gain unauthorised access to the platform or other accounts, or interfere with how it works;</li>
            <li>copy course content in bulk, or use bots or scrapers to access the platform.</li>
          </ul>
        </TrustSection>

        <TrustSection id="community" title="8. Community and consultations">
          <ul>
            <li>Be respectful, stay on topic, and use the rooms that match your learning level.</li>
            <li>Do not share copyrighted material without permission, and keep private consultation sessions private.</li>
            <li>Report behaviour that breaks these rules. We may remove content and warn, suspend or close accounts that break them.</li>
          </ul>
        </TrustSection>

        <TrustSection id="content" title="9. Content and intellectual property">
          <p>Course materials, lessons, quizzes, the platform&rsquo;s design and the ForexOrbit Academy name and logo belong to the operator of ForexOrbit Academy or to the instructors who created them. You may use them for your own learning, but you may not copy, distribute or resell them without written permission.</p>
          <p>When you post messages, files or a profile photo, you keep ownership of them and allow us to store and show them inside the platform so the features work.</p>
        </TrustSection>

        <TrustSection id="availability" title="10. Availability and changes to the service">
          <p>We work to keep ForexOrbit Academy running well, but we cannot promise it will always be available or free of errors. We may change, add or remove features and content. If we retire a paid course you have bought, you keep access to it.</p>
        </TrustSection>

        <TrustSection id="liability" title="11. Limits of our responsibility">
          <ul>
            <li>The platform and its content are provided for education &ldquo;as is&rdquo;. We do not guarantee any learning outcome or trading result.</li>
            <li>We are not responsible for trading losses or financial decisions you make, whether or not they are based on anything you learned here.</li>
            <li>To the extent the law allows, we are not liable for indirect or consequential losses. Nothing in these terms limits liability that cannot be limited by law, or takes away your statutory rights (section 13).</li>
          </ul>
        </TrustSection>

        <TrustSection id="termination" title="12. Suspension and closing your account">
          <p>We may suspend or close an account that breaks these terms or is used for fraud. You can ask us to close your account at any time by <a href={supportMailto('Close my account')}>emailing support</a>. What happens to your data is described in the <Link href="/privacy#retention">privacy policy</Link>.</p>
        </TrustSection>

        <TrustSection id="consumer-rights" title="13. Your rights as a consumer">
          <p>Nothing in these terms removes or limits rights you have by law and cannot give up, including:</p>
          <ul>
            <li>your rights under Nigeria&rsquo;s <strong>Federal Competition and Consumer Protection Act 2018</strong>, such as the right to services of the quality described and to fair and honest dealing;</li>
            <li>if you live outside Nigeria, the <strong>mandatory consumer protections of the country where you live</strong> (for example the 14-day right to cancel for consumers in the United Kingdom and the European Union, described in the <Link href="/refunds#rights">refund policy</Link>);</li>
            <li>your data-protection rights under the Nigeria Data Protection Act 2023 and, where it applies to you, the GDPR or UK GDPR (see the <Link href="/privacy">privacy policy</Link>).</li>
          </ul>
        </TrustSection>

        <TrustSection id="law" title="14. Governing law and disputes">
          <ul>
            <li><strong>Governing law.</strong> These terms, and any dispute about them or about ForexOrbit Academy, are governed by the laws of the Federal Republic of Nigeria.</li>
            <li><strong>Talk to us first.</strong> Most problems are solved quickly by email. Write to <a href={supportMailto('Complaint')}>{SUPPORT_EMAIL}</a>, say what happened and what you would like us to do, and we will try in good faith to resolve it with you within 30 days.</li>
            <li><strong>Mediation.</strong> If that does not resolve it, either of us may suggest mediation, for example at a Multi-Door Courthouse in Nigeria. Mediation is voluntary and does not stop either of us from going to court.</li>
            <li><strong>Courts.</strong> The courts of Nigeria have jurisdiction over disputes. If you are a consumer living outside Nigeria, you may also bring a claim in the courts where you live, and the mandatory consumer law of that country still protects you.</li>
            <li><strong>Regulators.</strong> You can also complain to the Federal Competition and Consumer Protection Commission (consumer matters) or the Nigeria Data Protection Commission (personal data), or to the consumer or data-protection authority where you live.</li>
          </ul>
        </TrustSection>

        <TrustSection id="general" title="15. General">
          <ul>
            <li>If a court finds part of these terms invalid, the rest stays in force.</li>
            <li>If we do not enforce a term straight away, we can still enforce it later.</li>
            <li>These terms, the policies they link to, and anything shown to you at checkout are the whole agreement about using ForexOrbit Academy. They are written in English.</li>
          </ul>
        </TrustSection>

        <TrustSection id="changes" title="16. Changes to these terms">
          <p>We may update these terms. The date at the top shows the latest version. If a change is significant we will tell signed-in users. Using the platform after a change means you accept the updated terms.</p>
        </TrustSection>

        <TrustSection id="contact" title="17. Contact">
          <p>Questions about these terms: <a href={supportMailto('Terms of service')}>{SUPPORT_EMAIL}</a>, or see the <Link href="/support">contact page</Link>.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
