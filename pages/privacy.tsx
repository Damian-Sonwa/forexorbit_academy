/**
 * Privacy policy (/privacy). Rewritten December 2026 to describe what ForexOrbit Academy actually
 * collects and which services process it (from the codebase). Optional integrations are marked
 * "where enabled": the owner must confirm which are switched on in production.
 *
 * NEEDS PROFESSIONAL REVIEW: the legal basis for processing, international transfers and retention
 * periods depend on the operator's country and its data-protection law (for example Nigeria's NDPA
 * or the GDPR for European users). See docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md.
 */
import Link from 'next/link';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

const PROCESSORS: Array<[string, string, string]> = [
  ['Render', 'Hosting', 'Runs the website and its servers (United States).'],
  ['MongoDB Atlas', 'Database', 'Stores account, learning and platform data (Europe).'],
  ['Paystack', 'Payments', 'Takes card and bank payments for courses and processes refunds.'],
  ['Resend', 'Email', 'Sends account emails and receives messages sent to our addresses.'],
  ['Google', 'Sign-in and fonts', 'Google sign-in, if you choose it; your browser also loads the site fonts from Google Fonts.'],
  ['Cloudinary / Cloudflare R2', 'File storage, where enabled', 'Stores uploaded images and files.'],
  ['Agora', 'Video calls, where enabled', 'Carries the audio and video of live consultation calls.'],
  ['AI provider', 'AI features, where enabled', 'Receives the text you send to an AI feature, to produce an answer or a draft.'],
  ['Advertising network', 'Ads, where enabled', 'Shows ads in some free lessons and may use its own cookies.'],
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
          <p>ForexOrbit Academy is independently founded and operated by an individual, who is responsible for the personal data described here. It is not a registered company. You can reach us about privacy at <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a>.</p>
        </TrustSection>

        <TrustSection id="collect" title="2. What we collect">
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

        <TrustSection id="use" title="3. How we use it">
          <ul>
            <li>to run your account and give you the courses, practice desk, feedback and community you use;</li>
            <li>to track your progress and show it to you, and to your instructors for teaching;</li>
            <li>to process payments and refund requests;</li>
            <li>to send the emails you need (verification, password resets, receipts) and the notifications you choose;</li>
            <li>to answer your messages;</li>
            <li>to keep the platform secure and prevent fraud and misuse;</li>
            <li>to meet legal obligations.</li>
          </ul>
          <p>We do not sell your personal data, and we do not use analytics or tracking tools to profile you.</p>
        </TrustSection>

        <TrustSection id="processors" title="4. Services that process data for us">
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
          <p>Because these services run in other countries, your data may be stored or processed outside the country where you live.</p>
        </TrustSection>

        <TrustSection id="sharing" title="5. Who else can see your data">
          <ul>
            <li><strong>Other learners:</strong> your name and profile photo in community rooms and consultations.</li>
            <li><strong>Instructors and administrators:</strong> your learning progress and submitted work, for teaching and support.</li>
            <li><strong>When the law requires it</strong>, or to protect the safety of users or the platform.</li>
          </ul>
        </TrustSection>

        <TrustSection id="security" title="6. How we protect it">
          <p>Connections use HTTPS, passwords are stored as secure hashes, sign-in sessions use secure cookies, and access to personal data is limited to the people who run the platform. No system is perfectly secure; if you notice something wrong with your account, tell us at once.</p>
        </TrustSection>

        <TrustSection id="retention" title="7. How long we keep it">
          <p>We keep your account and learning data while your account is open. When you ask us to close your account we delete or anonymise your personal data, except records we need to keep, such as payment and refund records, which are retained for accounting and to resolve disputes.</p>
        </TrustSection>

        <TrustSection id="rights" title="8. Your rights and choices">
          <ul>
            <li>See and correct your profile at any time in your account settings.</li>
            <li>Ask for a copy of your data, its deletion, or a correction we cannot make for you in settings.</li>
            <li>Choose which notifications you receive.</li>
          </ul>
          <p>To make a request, email <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a> from the address on your account. You may also have the right to complain to the data-protection authority where you live.</p>
        </TrustSection>

        <TrustSection id="cookies" title="9. Cookies and storage on your device">
          <ul>
            <li><strong>Sign-in session:</strong> a secure cookie that keeps you signed in. Required for the platform to work.</li>
            <li><strong>Invite links:</strong> if you arrive through a friend&rsquo;s invite, a cookie remembers it for 30 days so the invite can be credited.</li>
            <li><strong>Preferences on your device:</strong> your theme and similar settings, kept in your browser&rsquo;s storage.</li>
            <li><strong>Offline lessons:</strong> lessons you choose to save for offline reading are stored on your device, and removed when you sign out.</li>
            <li><strong>Advertising, where enabled:</strong> the ad network that shows ads in some free lessons may set its own cookies.</li>
          </ul>
          <p>You can clear cookies and site storage in your browser; signing in again will be needed.</p>
        </TrustSection>

        <TrustSection id="children" title="10. Children">
          <p>ForexOrbit Academy is for people aged 18 or over. We do not knowingly collect data from anyone younger. If you think a child has an account, <a href={supportMailto('Under-18 account')}>tell us</a> and we will remove it.</p>
        </TrustSection>

        <TrustSection id="changes" title="11. Changes to this policy">
          <p>We will update this policy when what we collect or how we use it changes. The date at the top shows the latest version; significant changes will be announced to signed-in users.</p>
        </TrustSection>

        <TrustSection id="contact" title="12. Contact">
          <p>Privacy questions and requests: <a href={supportMailto('Privacy request')}>{SUPPORT_EMAIL}</a>. See also the <Link href="/support">contact page</Link>.</p>
          <p>Phone: <a href="tel:+2348132446354">+234 813 244 6354</a></p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
