/**
 * Privacy policy (/privacy). Rewritten December 2026 to describe what ForexOrbit Academy actually
 * collects and which services process it (from the codebase), with the legal basis for each use and
 * the rights people have under the GDPR / UK GDPR and Nigeria's NDPA where they apply. Cookies are
 * detailed in the Cookie Policy (/cookies, lib/cookie-inventory.ts). Integrations the owner has not
 * confirmed as live (file storage, AI) are marked "where enabled".
 *
 * NEEDS PROFESSIONAL REVIEW: the legal basis for processing, international transfers and retention
 * periods depend on the operator's country and its data-protection law (for example Nigeria's NDPA
 * or the GDPR for European users). See docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md.
 */
import Link from 'next/link';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import CookieSettingsButton from '@/components/CookieSettingsButton';
import { OPERATOR, POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

/** Each use of personal data and its legal basis (NDPA 2023 s. 25; GDPR and UK GDPR art. 6 where they apply). */
const BASES: Array<[string, string]> = [
  ['Running your account, courses, practice desk, feedback, community and consultations', 'Contract (providing the service you signed up for)'],
  ['Taking payments and handling refunds', 'Contract; legal obligation (accounting and tax records)'],
  ['Account emails: verification, password resets, receipts', 'Contract'],
  ['Notifications you choose to receive', 'Consent (you can turn them off in settings)'],
  ['Keeping the platform secure, limiting abuse, preventing fraud', 'Legitimate interests (a safe service for everyone)'],
  ['Answering your messages and complaints', 'Legitimate interests; contract where it concerns your account'],
  ['Optional cookies and video embeds', 'Consent (cookie settings; withdraw at any time)'],
  ['Responding to lawful requests from authorities', 'Legal obligation'],
];

const PROCESSORS: Array<[string, string, string]> = [
  ['Render', 'Hosting', 'Runs the website and its servers (United States).'],
  ['MongoDB Atlas', 'Database', 'Stores account, learning and platform data (Europe).'],
  ['Paystack', 'Payments', 'Takes card and bank payments for courses and processes refunds.'],
  ['Resend', 'Email', 'Sends account emails and receives messages sent to our addresses.'],
  ['Google', 'Sign-in', 'Only if you choose “Continue with Google”: confirms your identity and shares your name and email address with us.'],
  ['Cloudinary / Cloudflare R2', 'File storage, where enabled', 'Stores uploaded images and files.'],
  ['Zoom or Google Meet', 'Consultation meetings', 'Scheduled consultations take place on Zoom or Google Meet, through the meeting link shared for your session. Those services process the call under their own privacy policies.'],
  ['AI provider', 'AI features, where enabled', 'Receives the text you send to an AI feature, to produce an answer or a draft.'],
  ['YouTube (Google) / Vimeo', 'Lesson videos, only if you allow', 'When you allow video embeds or load a video hosted there, their player receives your IP address and browser details and may set its own cookies (see the Cookie Policy).'],
];

export default function Privacy() {
  return (
    <>
      <PageSeo path="/privacy" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Privacy policy', '/privacy']])]} />
      <TrustLayout
        path="/privacy"
        kicker="Privacy policy"
        title="Privacy policy"
        lede={<p>What ForexOrbit Academy collects about you, why, who helps us process it, and the choices you have.</p>}
        updated={POLICY_UPDATED.privacy}
      >
        <TrustSection id="who" title="1. Who is responsible for your data">
          <p>ForexOrbit Academy is independently founded and operated by an individual{OPERATOR.founderName ? <>, {OPERATOR.founderName},</> : null} who is responsible for the personal data described here (the &ldquo;controller&rdquo;). It is not a registered company. You can reach us about privacy at <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a>.</p>
        </TrustSection>

        <TrustSection id="laws" title="2. Which laws apply">
          <ul>
            <li>ForexOrbit Academy is operated from Nigeria, so the <strong>Nigeria Data Protection Act 2023</strong> applies to the personal data we process. Its regulator is the Nigeria Data Protection Commission.</li>
            <li>If you are in the European Union or the United Kingdom and we offer our courses to you, the <strong>GDPR</strong> or the <strong>UK GDPR</strong> also applies to your data, and you have the rights those laws give.</li>
            <li>Where the law of the country you live in gives you more protection, we respect it.</li>
          </ul>
        </TrustSection>

        <TrustSection id="collect" title="3. What we collect">
          <ul>
            <li><strong>Account:</strong> your name, email address, password (stored only as a secure hash, never in plain text) and role. If you sign in with Google, we receive your name, email address and Google account identifier.</li>
            <li><strong>Profile and onboarding:</strong> what you choose to add, such as date of birth, gender, contact number, education, trading experience, preferred topics, a profile photo and notification preferences.</li>
            <li><strong>Learning:</strong> enrolments, lesson progress, quiz and task results, points and badges.</li>
            <li><strong>Practice desk:</strong> your simulated trades, balances and journal entries (virtual funds only).</li>
            <li><strong>Communication:</strong> community messages and files you upload, consultation requests and sessions, and emails you send us.</li>
            <li><strong>Payments:</strong> the course, amount, date, status and Paystack reference of each payment and refund. Card details go straight to Paystack; we never see or store them.</li>
            <li><strong>Technical:</strong> your sign-in session, and your IP address and basic request details, used to keep the platform secure and to limit abuse.</li>
          </ul>
        </TrustSection>

        <TrustSection id="use" title="4. How we use it, and our legal basis">
          <p>Data-protection laws such as the GDPR, the UK GDPR and Nigeria&rsquo;s Data Protection Act require a lawful reason (a &ldquo;legal basis&rdquo;) for each use. Ours are:</p>
          <div className="!mt-4 overflow-hidden rounded-panel border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-[0.12em] text-ink-subtle">
                <tr><th scope="col" className="px-4 py-3 font-semibold">What we do</th><th scope="col" className="px-4 py-3 font-semibold">Legal basis</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--fo-line)]">
                {BASES.map(([what, basis]) => (
                  <tr key={what} className="align-top"><td className="px-4 py-3">{what}</td><td className="px-4 py-3 text-ink">{basis}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Progress and submitted work are also shown to your instructors, for teaching. We do not sell your personal data, we do not use analytics or tracking tools to profile you, and we make no decisions about you by automated means that have legal or similarly significant effects.</p>
        </TrustSection>

        <TrustSection id="processors" title="5. Services that process data for us">
          <p>We use these providers to run ForexOrbit Academy. Each receives only what it needs for its job.</p>
          <div className="!mt-4 overflow-hidden rounded-panel border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs uppercase tracking-[0.12em] text-ink-subtle">
                <tr><th scope="col" className="px-4 py-3 font-semibold">Provider</th><th scope="col" className="px-4 py-3 font-semibold">Purpose</th><th scope="col" className="hidden px-4 py-3 font-semibold sm:table-cell">What it does</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--fo-line)]">
                {PROCESSORS.map(([name, purpose, what]) => (
                  <tr key={name} className="align-top">
                    <td className="px-4 py-3 font-medium text-ink">{name}</td>
                    <td className="px-4 py-3">{purpose}<span className="mt-1 block text-ink-subtle sm:hidden">{what}</span></td>
                    <td className="hidden px-4 py-3 sm:table-cell">{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Because these services run in other countries (for example the United States and the European Union), your data may be stored or processed outside the country where you live. We use established providers and share only what each one needs.</p>
        </TrustSection>

        <TrustSection id="sharing" title="6. Who else can see your data">
          <ul>
            <li><strong>Other learners:</strong> your name and profile photo in community rooms and consultations.</li>
            <li><strong>Instructors and administrators:</strong> your learning progress and submitted work, for teaching and support.</li>
            <li><strong>When the law requires it</strong>, or to protect the safety of users or the platform.</li>
          </ul>
        </TrustSection>

        <TrustSection id="security" title="7. How we protect it">
          <p>Connections use HTTPS, passwords are stored as secure hashes, sign-in sessions use secure cookies, and access to personal data is limited to the people who run the platform. No system is perfectly secure; if you notice something wrong with your account, tell us at once.</p>
        </TrustSection>

        <TrustSection id="retention" title="8. How long we keep it">
          <p>We keep your account and learning data while your account is open. When you ask us to close your account we delete or anonymise your personal data, except records we must keep: payment and refund records are kept for as long as accounting and tax law requires, and to resolve disputes. Messages you send us are kept while we need them to help you. Your cookie choice is kept on your device for 6 months.</p>
        </TrustSection>

        <TrustSection id="rights" title="9. Your rights and choices">
          <p>Depending on where you live, you have the right to:</p>
          <ul>
            <li><strong>access</strong> your data and get a copy of it;</li>
            <li><strong>correct</strong> it (most of your profile can be edited in your account settings);</li>
            <li><strong>delete</strong> it, or <strong>restrict</strong> how we use it;</li>
            <li><strong>object</strong> to uses based on our legitimate interests;</li>
            <li><strong>receive</strong> the data you gave us in a portable format;</li>
            <li><strong>withdraw consent</strong> at any time, for example for optional cookies in the cookie settings, without affecting what was done before;</li>
            <li>choose which notifications you receive.</li>
          </ul>
          <p>To make a request, email <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a> from the address on your account. We may need to confirm it is you. We aim to reply within one month, as data-protection law generally requires. You can also complain to a data-protection authority, such as the Nigeria Data Protection Commission, the UK Information Commissioner&rsquo;s Office, or the authority in your EU country.</p>
        </TrustSection>

        <TrustSection id="cookies" title="10. Cookies and storage on your device">
          <p>We use strictly necessary cookies (for example to keep you signed in) and, only with your permission, optional ones: functional cookies (invite links, video positions) and video embeds from YouTube or Vimeo. We use no analytics, tracking or advertising cookies, and our fonts are served from our own site. Every cookie and storage item is listed in the <Link href="/cookies">Cookie Policy</Link>.</p>
          <p><CookieSettingsButton className="font-medium text-[var(--fo-brand-strong)] underline underline-offset-4" /> lets you change your choice at any time.</p>
        </TrustSection>

        <TrustSection id="children" title="11. Children">
          <p>ForexOrbit Academy is for people aged 18 or over (or older where local law requires). We do not knowingly collect data from anyone younger. If you think a child has an account, <a href={supportMailto('Under-18 account')}>tell us</a> and we will remove it.</p>
        </TrustSection>

        <TrustSection id="changes" title="12. Changes to this policy">
          <p>We will update this policy when what we collect or how we use it changes. The date at the top shows the latest version; significant changes will be announced to signed-in users.</p>
        </TrustSection>

        <TrustSection id="contact" title="13. Contact">
          <p>Privacy questions and requests: <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a>. See also the <Link href="/support">contact page</Link>.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
