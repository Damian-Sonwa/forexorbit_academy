/**
 * About & founder (/about): what ForexOrbit Academy is, why it exists, who runs it, what learners
 * can expect, and the line between education and trading services.
 *
 * Verified facts only (lib/site-identity.ts). The platform is independently founded and operated by
 * an individual and is not a registered company, broker or financial institution. The founder card
 * shows only the details the owner approved in OPERATOR (name, a short descriptor and story), with an
 * abstract emblem instead of a photo; the page states the operating model either way.
 */
import Link from 'next/link';
import { ArrowRight, BookOpen, Check, GraduationCap, LineChart, MessageSquareText, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import FounderEmblem from '@/components/trust/FounderEmblem';
import { OPERATOR } from '@/lib/site-identity';
import { breadcrumbLd, canonicalUrl } from '@/lib/seo';

const OFFER = [
  { Icon: BookOpen, title: 'Structured courses', text: 'Beginner, intermediate and advanced courses, lesson by lesson, with quizzes to check what you learned.' },
  { Icon: LineChart, title: 'A practice desk', text: 'Trade a simulated market with virtual funds and keep a journal. It never places a real order.' },
  { Icon: MessageSquareText, title: 'Instructor feedback', text: 'Instructors review your practice trades and tasks and reply in writing.' },
  { Icon: Sparkles, title: 'Free ways to start', text: 'A free course on spotting forex scams, and free previews of lessons from paid courses.' },
];

const WE_DO = [
  'Teach how the currency market works, from first principles',
  'Give you a simulated market with virtual funds to practise on',
  'Review your practice work and explain what to improve',
  'Show the price of a paid course before you pay for it',
];
const WE_DO_NOT = [
  'Act as a broker or execute trades for you',
  'Hold, manage or invest your money',
  'Give personal financial or investment advice',
  'Sell trading signals or promise profits',
];

export default function About() {
  const hasFounder = Boolean(OPERATOR.founderName);
  return (
    <>
      <PageSeo
        path="/about"
        jsonLd={[
          {
            '@type': 'AboutPage',
            '@id': `${canonicalUrl('/about')}#page`,
            url: canonicalUrl('/about'),
            name: 'About ForexOrbit Academy',
            about: { '@id': `${canonicalUrl('/')}#organization` },
            ...(hasFounder ? { mainEntity: { '@id': `${canonicalUrl('/about')}#founder` } } : {}),
            inLanguage: 'en',
          },
          // Only the approved, visible facts: name and role. No image, address, contact or credentials.
          hasFounder && {
            '@type': 'Person',
            '@id': `${canonicalUrl('/about')}#founder`,
            name: OPERATOR.founderPlainName || OPERATOR.founderName,
            ...(OPERATOR.founderHonorific ? { honorificPrefix: OPERATOR.founderHonorific } : {}),
            ...(OPERATOR.founderRole ? { jobTitle: OPERATOR.founderRole } : {}),
            ...(OPERATOR.founderDescriptor ? { description: OPERATOR.founderDescriptor } : {}),
            worksFor: { '@id': `${canonicalUrl('/')}#organization` },
          },
          breadcrumbLd([['Home', '/'], ['About', '/about']]),
        ]}
      />
      <TrustLayout
        path="/about"
        kicker="About & founder"
        title="Forex education, learned before it is traded."
        lede={<p>ForexOrbit Academy is an online forex trading education and practice platform, independently founded and operated. It teaches how the currency market works and lets you practise on a simulated market with virtual funds before you risk real money.</p>}
      >
        <TrustSection id="what" title="What ForexOrbit Academy is">
          <p>An education platform for people who want to understand forex properly: what moves currency prices, how to read a chart, how to size a position and how to manage risk. You learn in short lessons, check yourself with quizzes and practical tasks, and practise on a simulated market.</p>
        </TrustSection>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="What the platform offers">
          {OFFER.map(({ Icon, title, text }) => (
            <li key={title} className="rounded-panel border border-line bg-surface-1 p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><Icon className="h-4 w-4" aria-hidden /></span>
              <p className="mt-3 font-semibold text-ink">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{text}</p>
            </li>
          ))}
        </ul>

        <div className="mt-10">
          <TrustSection id="why" title="Why it exists">
            <p>Many people learn forex backwards: they open a trading account first and study after the losses. ForexOrbit Academy puts things in the order they should come: understanding first, then practice with virtual funds, then feedback on that practice, and only then any decision about real money.</p>
          </TrustSection>
        </div>

        <div className="mt-10">
          <TrustSection id="who" title="Who runs ForexOrbit Academy">
            <p>ForexOrbit Academy is <strong>independently founded and operated by an individual</strong>{hasFounder ? <>, {OPERATOR.founderName}</> : null}. It is not a registered company, a bank, a broker or a regulated investment firm, and it does not claim to be. Lessons are written and reviewed by instructors on the platform, whose accounts are approved before they can teach.</p>
            {hasFounder && (
              <figure id="founder" className="!mt-6 flex scroll-mt-28 flex-col gap-5 overflow-hidden rounded-panel border border-line bg-surface-1 p-5 sm:flex-row sm:items-center sm:gap-6 sm:p-6" data-testid="founder-card">
                {OPERATOR.founderPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={OPERATOR.founderPhoto} alt={OPERATOR.founderName || ''} width={128} height={128} className="h-28 w-28 shrink-0 rounded-[1.75rem] object-cover sm:h-32 sm:w-32" />
                ) : (
                  <FounderEmblem className="h-28 w-28 shrink-0 drop-shadow-[0_10px_24px_rgba(241,143,16,0.18)] sm:h-32 sm:w-32" />
                )}
                <figcaption className="min-w-0">
                  {OPERATOR.founderDescriptor && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--fo-brand-strong)]">{OPERATOR.founderDescriptor}</p>}
                  <p className="mt-1.5 font-display text-xl font-semibold tracking-[-0.01em] text-ink">{OPERATOR.founderName}</p>
                  {OPERATOR.founderRole && <p className="text-sm text-ink-subtle">{OPERATOR.founderRole}, ForexOrbit Academy</p>}
                  {OPERATOR.founderStory && <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-muted">{OPERATOR.founderStory}</p>}
                </figcaption>
              </figure>
            )}
            <p>Questions about who we are, or a business enquiry? <Link href="/support#business">Contact us</Link>.</p>
          </TrustSection>
        </div>

        <div className="mt-10">
          <TrustSection id="expect" title="What you can expect">
            <ul>
              <li>Lessons in a set order, with quizzes, and practical tasks where a course includes them.</li>
              <li>A free course and free lesson previews, so you can judge the teaching before you pay.</li>
              <li>One payment per paid course, shown on the <Link href="/pricing">pricing page</Link>, with no subscription.</li>
              <li>A practice desk with virtual funds, and written feedback from instructors.</li>
              <li>Replies from a person when you write to us by email.</li>
            </ul>
          </TrustSection>
        </div>

        <div className="mt-10">
          <TrustSection id="education-not-trading" title="Education, not a trading service">
            <p>ForexOrbit Academy teaches; it does not trade. Here is where the line sits:</p>
          </TrustSection>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-panel border border-line bg-surface-1 p-5">
              <p className="flex items-center gap-2 font-semibold text-ink"><GraduationCap className="h-4 w-4 text-[var(--fo-brand-strong)]" aria-hidden />We do</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                {WE_DO.map((t) => <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />{t}</li>)}
              </ul>
            </div>
            <div className="rounded-panel border border-line bg-surface-1 p-5">
              <p className="flex items-center gap-2 font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-[var(--fo-brand-strong)]" aria-hidden />We do not</p>
              <ul className="mt-3 space-y-2 text-sm text-ink-muted">
                {WE_DO_NOT.map((t) => <li key={t} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden />{t}</li>)}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10">
          <TrustSection id="responsible" title="Our approach to responsible education">
            <ul>
              <li><strong>Risk is part of the syllabus.</strong> Risk management, position sizing, stop-losses and the cost of leverage are core course topics, not an afterthought.</li>
              <li><strong>Practice is simulated.</strong> Results on the practice desk use virtual funds and do not show what would happen with real money. See the <Link href="/risk-disclosure">risk disclosure</Link>.</li>
              <li><strong>No hype.</strong> We do not publish profit claims, income promises or invented success figures.</li>
              <li><strong>Scam awareness.</strong> Our free course teaches how to recognise forex scams and check a broker before you trust it.</li>
              <li><strong>Adults only.</strong> The platform is meant for people aged 18 or over.</li>
            </ul>
            <p>Read the <Link href="/disclaimer">educational disclaimer</Link> for what our lessons are, and are not.</p>
          </TrustSection>
        </div>

        <div className="mt-12 flex flex-col gap-3 rounded-panel bg-[#141517] p-6 text-[#F6F1E8] sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <p className="font-display text-xl font-semibold">Start with the basics, free.</p>
            <p className="mt-1 text-sm text-[#C9C2B6]">Browse the courses, read a free lesson, then decide.</p>
          </div>
          <Link href="/courses" className="btn btn-primary shrink-0">Browse the courses <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
      </TrustLayout>
    </>
  );
}
