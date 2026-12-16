/**
 * Contact page (/support; /contact redirects here). How to reach ForexOrbit Academy, by kind of
 * enquiry. Only the two verified inboxes are used (lib/contact.ts): Support for anything that needs
 * an answer or a fix, Feedback for ideas. Each enquiry type opens the visitor's email app with a
 * subject line, so messages arrive sorted in the Communication Centre.
 *
 * No address, phone number, company registration or response-time promise is published here: none
 * is verified (docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md).
 */
import Link from 'next/link';
import { ArrowRight, Briefcase, GraduationCap, LifeBuoy, MessageCircleWarning, MessagesSquare, Wrench } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout from '@/components/trust/TrustLayout';
import { FEEDBACK_EMAIL, SUPPORT_EMAIL, feedbackMailto, supportMailto } from '@/lib/contact';
import { breadcrumbLd, canonicalUrl } from '@/lib/seo';

type Enquiry = {
  id: string;
  Icon: typeof LifeBuoy;
  title: string;
  text: string;
  include: string;
  actions: Array<{ label: string; href: string; address: string; primary?: boolean }>;
};

const ENQUIRIES: Enquiry[] = [
  {
    id: 'general',
    Icon: MessagesSquare,
    title: 'General enquiries',
    text: 'Questions about the courses, how the platform works, or whether it is right for you.',
    include: 'Tell us what you would like to know.',
    actions: [{ label: 'Email a question', href: supportMailto('General enquiry'), address: SUPPORT_EMAIL, primary: true }],
  },
  {
    id: 'technical',
    Icon: Wrench,
    title: 'Technical support',
    text: 'Something not loading, a sign-in problem, or a page that does not work as it should.',
    include: 'Include the page, your device and browser, and what you saw.',
    actions: [{ label: 'Report a problem', href: supportMailto('Technical problem'), address: SUPPORT_EMAIL, primary: true }],
  },
  {
    id: 'students',
    Icon: GraduationCap,
    title: 'Student assistance',
    text: 'Help with a course, a lesson, your progress, a payment or a refund request.',
    include: 'Write from the email you signed up with. For payments, include the Paystack reference.',
    actions: [{ label: 'Ask for help', href: supportMailto('Student help'), address: SUPPORT_EMAIL, primary: true }],
  },
  {
    id: 'business',
    Icon: Briefcase,
    title: 'Business enquiries',
    text: 'Partnerships, teaching on the platform, media or other professional requests.',
    include: 'ForexOrbit Academy is operated by an individual, not a registered company, so there are no company registration details to share.',
    actions: [{ label: 'Send a business enquiry', href: supportMailto('Business enquiry'), address: SUPPORT_EMAIL, primary: true }],
  },
  {
    id: 'feedback',
    Icon: MessageCircleWarning,
    title: 'Feedback and complaints',
    text: 'Ideas and suggestions go to Feedback. If something went wrong and you want it put right, make a complaint to Support.',
    include: 'For a complaint, say what happened, when, and what you would like us to do.',
    actions: [
      { label: 'Send feedback', href: feedbackMailto(), address: FEEDBACK_EMAIL },
      { label: 'Make a complaint', href: supportMailto('Complaint'), address: SUPPORT_EMAIL, primary: true },
    ],
  },
];

const SELF_SERVICE: Array<[string, string, string]> = [
  ['/help', 'Help centre', 'Getting started, courses, community and troubleshooting.'],
  ['/pricing', 'Pricing', 'What a course costs, what is free, and how payment works.'],
  ['/refunds', 'Refund policy', 'How refund requests are handled.'],
  ['/forgot-password', 'Reset your password', 'Get a reset link by email if you cannot sign in.'],
];

export default function ContactPage() {
  return (
    <>
      <PageSeo
        path="/support"
        jsonLd={[
          { '@type': 'ContactPage', '@id': `${canonicalUrl('/support')}#page`, url: canonicalUrl('/support'), name: 'Contact ForexOrbit Academy', about: { '@id': `${canonicalUrl('/')}#organization` }, inLanguage: 'en' },
          breadcrumbLd([['Home', '/'], ['Contact', '/support']]),
        ]}
      />
      <TrustLayout
        path="/support"
        kicker="Contact"
        title="Talk to ForexOrbit Academy"
        lede={<p>Write to us by email and a person will reply by email. Pick the kind of enquiry below: it opens your email app with the right address and subject line.</p>}
        hideContact
      >
        <ul className="grid gap-4 sm:grid-cols-2" aria-label="Kinds of enquiry">
          {ENQUIRIES.map(({ id, Icon, title, text, include, actions }) => (
            <li key={id} id={id} className={`scroll-mt-28 flex flex-col rounded-panel border border-line bg-surface-1 p-5 sm:p-6 ${id === 'feedback' ? 'sm:col-span-2' : ''}`} data-testid={`enquiry-${id}`}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><Icon className="h-4 w-4" aria-hidden /></span>
              <h2 className="mt-3 text-lg font-semibold text-ink">{title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{text}</p>
              <p className="mt-3 text-xs leading-relaxed text-ink-subtle">{include}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-5">
                {actions.map((a) => (
                  <span key={a.label} className="flex flex-col gap-1">
                    <a href={a.href} className={`btn btn-sm ${a.primary ? 'btn-primary' : 'btn-secondary'}`}>{a.label}</a>
                    <a href={a.href} className="break-all text-xs text-ink-subtle hover:text-ink">{a.address}</a>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <section aria-labelledby="who-title" className="mt-10 rounded-panel border border-line bg-surface-2 p-5 sm:p-6">
          <h2 id="who-title" className="text-base font-semibold text-ink">Who you are writing to</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            ForexOrbit Academy is an online forex education platform, independently founded and operated by an individual. It is not a registered company, a broker or a financial institution. We cannot give personal trading or investment advice, and we never ask for your card details or passwords by email.
          </p>
          <p className="mt-2 text-sm"><Link href="/about#who" className="font-medium text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">More about who runs ForexOrbit Academy</Link></p>
        </section>

        <section aria-labelledby="self-service" className="mt-10">
          <h2 id="self-service" className="section-title">Before you write</h2>
          <ul className="mt-4 divide-y divide-[var(--fo-line)] rounded-panel border border-line bg-surface-1">
            {SELF_SERVICE.map(([href, label, text]) => (
              <li key={href}>
                <Link href={href} className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-tint">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{label}</span>
                    <span className="block text-sm text-ink-muted">{text}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </TrustLayout>
    </>
  );
}
