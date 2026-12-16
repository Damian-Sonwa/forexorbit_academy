/**
 * Help Centre (/help). Rewritten December 2026 from an audit of the app
 * (docs/audits/FOREXORBIT_HELP_CENTRE_AUDIT.md): every step names the button or page the app really
 * shows, and tests/help-centre.test.js checks those labels still exist in the code, so this page
 * fails a test instead of silently going out of date when the app changes.
 *
 * Students first (sign-up, onboarding, courses and payment, lessons, the practice desk, community,
 * consultations, the AI assistant, invites, settings), then instructors, then troubleshooting.
 * Certificates are switched off (lib/feature-access.js) and are not mentioned.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BookOpen, CircleHelp, CreditCard, GraduationCap, LifeBuoy, LineChart, MessagesSquare, Settings, Sparkles, Video, Wrench } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { PageSeo } from '@/components/Seo';
import ContactChannels from '@/components/ContactChannels';
import { COURSE_PRICE_LABEL } from '@/lib/course-price';

type Topic = { id: string; title: string; Icon: typeof BookOpen };

const TOPICS: Topic[] = [
  { id: 'getting-started', title: 'Getting started', Icon: Sparkles },
  { id: 'courses', title: 'Courses and payment', Icon: CreditCard },
  { id: 'lessons', title: 'Lessons and progress', Icon: BookOpen },
  { id: 'practice', title: 'The practice desk', Icon: LineChart },
  { id: 'community', title: 'Community', Icon: MessagesSquare },
  { id: 'consultations', title: 'Consultations and AI', Icon: Video },
  { id: 'account', title: 'Account and settings', Icon: Settings },
  { id: 'instructors', title: 'For instructors', Icon: GraduationCap },
  { id: 'troubleshooting', title: 'Troubleshooting', Icon: Wrench },
];

/** A button or page name exactly as the app shows it. */
function UI({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}

function Section({ topic, lede, children }: { topic: Topic; lede?: ReactNode; children: ReactNode }) {
  const { id, title, Icon } = topic;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 rounded-panel border border-line bg-surface-1 p-5 sm:p-7">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><Icon className="h-4 w-4" aria-hidden /></span>
        <h2 id={`${id}-title`} className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      </div>
      {lede && <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-muted">{lede}</p>}
      <div className="mt-5 space-y-6">{children}</div>
    </section>
  );
}

function Block({ title, steps, points, children }: { title: string; steps?: ReactNode[]; points?: ReactNode[]; children?: ReactNode }) {
  return (
    <div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <div className="mt-2 space-y-2 text-[0.9375rem] leading-relaxed text-ink-muted [&_a]:font-medium [&_a]:text-[var(--fo-brand-strong)] [&_a]:underline-offset-4 hover:[&_a]:underline">
        {steps && <ol className="list-decimal space-y-1.5 pl-5">{steps.map((s, i) => <li key={i} className="pl-1">{s}</li>)}</ol>}
        {points && <ul className="list-disc space-y-1.5 pl-5">{points.map((s, i) => <li key={i} className="pl-1">{s}</li>)}</ul>}
        {children}
      </div>
    </div>
  );
}

const [GETTING_STARTED, COURSES, LESSONS, PRACTICE, COMMUNITY, CONSULTATIONS, ACCOUNT, INSTRUCTORS, TROUBLESHOOTING] = TOPICS;

export default function HelpCenter() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageSeo path="/help" />
      <Header />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-10 sm:px-6 lg:px-8 lg:pt-14">
        <div className="max-w-2xl">
          <p className="page-kicker">Help centre</p>
          <h1 className="page-title mt-3">How ForexOrbit Academy works, step by step</h1>
          <p className="page-lede">Each step names the button or page you will see in the app. Can&rsquo;t find your answer? <a href="#contact" className="font-medium text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">Contact us</a>.</p>
        </div>

        <nav aria-label="Help topics" className="mt-8">
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {TOPICS.map(({ id, title, Icon }) => (
              <li key={id}>
                <a href={`#${id}`} className="flex h-full items-center gap-2 rounded-xl border border-line bg-surface-1 px-3 py-2.5 text-sm font-medium text-ink transition-colors hover:border-[var(--fo-brand)] hover:bg-tint">
                  <Icon className="h-4 w-4 shrink-0 text-[var(--fo-brand-strong)]" aria-hidden />{title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-8 space-y-6">
          <Section topic={GETTING_STARTED} lede="Create an account, tell us where you are starting, and your courses open.">
            <Block title="Create your account" steps={[
              <>Choose <UI>Start free</UI> on the home page, or <UI>Sign up</UI> at the top of other pages.</>,
              <>Choose whether you are joining as a <UI>Student</UI> or an <UI>Instructor</UI>. You must choose before you continue.</>,
              <>Sign up with your name, email and a password, or with <UI>Continue with Google</UI>.</>,
              <>If you see <UI>Check your email</UI>, open the link we sent to confirm your address.</>,
            ]}>
              <p>Instructor accounts are checked by our team before they can teach: you will see that your registration is pending approval, and we tell you once it is approved.</p>
            </Block>
            <Block title="Your first steps as a student" steps={[
              <><UI>Personal details</UI>: your name, date of birth and contact number. Adding a photo is optional.</>,
              <><UI>Trading experience</UI>: your level and years of experience. Be honest: it sets your starting level.</>,
              <><UI>Preferences</UI>: choose at least one topic you want to learn.</>,
              <><UI>Confirmation</UI>: check your answers and finish.</>,
            ]}>
              <p>New students complete these four short steps once, before courses open. You can change the answers later in Settings.</p>
            </Block>
            <Block title="Finding your way around" points={[
              <>On a computer, the menu on the left groups everything under Learn, Practice, Community and Account.</>,
              <>On a phone, the bar at the bottom has <UI>Home</UI>, <UI>Learning</UI>, <UI>Assessments</UI> and <UI>Practice</UI>, and <UI>More</UI> holds the rest.</>,
              <>Your <UI>Dashboard</UI> shows what to do next: <UI>Up next</UI>, <UI>Due soon</UI>, <UI>My courses</UI>, your recent learning activity, milestones, quiz results and your practice trading.</>,
            ]} />
          </Section>

          <Section topic={COURSES} lede={<>Enrolling is free. Some courses are free from start to finish, and selected paid courses have free preview lessons. A paid course costs {COURSE_PRICE_LABEL}, paid once.</>}>
            <Block title="Enroll in a course" steps={[
              <>Open <UI>Courses</UI> (<UI>My Courses</UI> in the menu once you are signed in) and choose a course.</>,
              <>Choose <UI>Enroll Now</UI>. The course now appears on your dashboard.</>,
              <>Open a lesson. Free and preview lessons open straight away.</>,
            ]} />
            <Block title="Unlock a paid course" steps={[
              <>On a locked lesson, choose <UI>Unlock full course</UI>. The price and Paystack&rsquo;s service fee are shown before you pay.</>,
              <>Pay on Paystack&rsquo;s secure checkout, in Nigerian naira. We never see your card details.</>,
              <>When the payment is confirmed, the whole course opens. One payment unlocks that course only; there is no subscription.</>,
            ]}>
              <p>Every payment and refund is listed on your <UI>Payments</UI> page, with a status such as <UI>Confirming</UI>, <UI>Refund in progress</UI> or <UI>Refunded</UI>. See the <Link href="/pricing">pricing page</Link> and the <Link href="/refunds">refund policy</Link>.</p>
            </Block>
          </Section>

          <Section topic={LESSONS}>
            <Block title="Inside a lesson" points={[
              <>Lessons are written in short sections and can include charts, videos, files (<UI>Open PDF</UI> or <UI>Download</UI>) and examples.</>,
              <>Videos hosted on YouTube or Vimeo load only with your permission: choose <UI>Load this video</UI>, or allow video embeds in the cookie settings.</>,
              <>After the lesson, <UI>Take quiz</UI> to check yourself, and complete any assignment or practical task shown (<UI>Open task</UI>).</>,
              <>Move on with <UI>Next lesson</UI>, or use the lesson outline to jump around.</>,
            ]} />
            <Block title="Completing lessons and tracking progress" points={[
              <>A lesson counts as complete only when you choose <UI>Mark lesson complete</UI>. Watching a video does not complete it.</>,
              <>Quizzes and graded assignments earn points, which count on the <UI>Leaderboard</UI>.</>,
              <>See every course you are taking, and how far along you are, on the <UI>Progress</UI> page.</>,
            ]} />
            <Block title="Reading offline" steps={[
              <>On a lesson, choose <UI>Save for offline</UI>.</>,
              <>Find it later under <UI>Saved lessons</UI>, even without a connection.</>,
            ]}>
              <p>Saved lessons stay on that device only and are removed when you sign out. Quizzes and progress need a connection, so open the full lesson page for those.</p>
            </Block>
          </Section>

          <Section topic={PRACTICE} lede="Practise on a simulated market with virtual funds. Nothing here is real money, and results are not a guide to real trading.">
            <Block title="Start practising" steps={[
              <>Open <UI>Practice desk</UI> and choose <UI>Open your practice account</UI>. You get USD 10,000 in virtual funds.</>,
              <>Place a <UI>New simulated order</UI>: Buy or Sell, as a <UI>Market</UI>, <UI>Limit</UI> or <UI>Stop</UI> order. Every order needs a stop-loss.</>,
              <>Follow your open positions and pending orders, and close them when you choose.</>,
            ]}>
              <p>The desk teaches risk limits: leverage is 1:30 with a minimum of 1,000 units; one trade may risk at most 2% of your equity, and all open trades together 5%. Orders pause while the market is closed. If your margin level falls to 50%, a stop-out closes your largest losing position. <UI>Reset account</UI> starts again with fresh virtual funds, once every 30 days.</p>
            </Block>
            <Block title="Learn from your trades" points={[
              <><UI>Journal</UI>: review each closed trade (what you planned, what happened, what you will do next time) and choose <UI>Save review</UI>.</>,
              <><UI>Results</UI> shows your simulated performance; <UI>Planner</UI> holds your reminders and to-dos; the Guide explains the desk.</>,
              <>Practical tasks from your lessons are traded here too, and your instructor replies with written feedback.</>,
            ]} />
          </Section>

          <Section topic={COMMUNITY} lede="A question-and-answer space where learners and instructors help each other.">
            <Block title="Ask and answer" steps={[
              <>Open <UI>Community</UI> and choose <UI>Ask a question</UI>.</>,
              <>Give it a clear <UI>Title</UI>, pick a <UI>Category</UI>, add the <UI>Details</UI>, and choose <UI>Post question</UI>.</>,
              <>Others answer with <UI>Post reply</UI> and vote for the most helpful replies.</>,
              <>When a reply solves it, the person who asked chooses <UI>Accept answer</UI>.</>,
            ]}>
              <p>Use <UI>Search questions</UI> and the filters (such as <UI>Unanswered</UI>, <UI>Popular</UI> or <UI>My activity</UI>) to find discussions. You can edit or delete your own posts. Keep it respectful and educational: no signals, schemes or requests for money (see the <Link href="/terms#community">terms</Link>).</p>
            </Block>
          </Section>

          <Section topic={CONSULTATIONS} lede="Book a one-to-one session with an instructor, or ask the AI assistant. Consultations are free.">
            <Block title="Book a consultation" steps={[
              <>Open <UI>Expert Consultation</UI> and choose an expert who is <UI>Taking consultations</UI>.</>,
              <>Choose <UI>Book a time</UI>, pick one of the available times, add your <UI>Topic</UI>, and choose <UI>Request consultation</UI>.</>,
              <>It is confirmed only when the expert accepts it; you will see it under <UI>Your consultations</UI>.</>,
              <>At the time, choose <UI>Join consultation</UI>. It opens the Google Meet or Zoom link for the session.</>,
            ]}>
              <p>Need to change it? Use <UI>Request new time</UI> or <UI>Cancel</UI>.</p>
            </Block>
            <Block title="AI learning assistant" points={[
              <>Open <UI>AI Assistant</UI> and ask about a forex concept, a lesson or a practice question.</>,
              <>AI answers can be wrong and are for education only, so check important points against your lessons.</>,
            ]} />
          </Section>

          <Section topic={ACCOUNT}>
            <Block title="Settings" points={[
              <><UI>Profile</UI>: your name, photo and details. <UI>Learning</UI>: your experience and topics.</>,
              <><UI>Security</UI>: change your password, or connect or disconnect Google sign-in.</>,
              <><UI>Notifications</UI>: choose what we send you. <UI>Appearance</UI>: light or dark theme, and your cookie settings.</>,
            ]} />
            <Block title="Invite a friend" points={[
              <>Copy your invite link from <UI>Invite a friend</UI> on your dashboard, or share it on WhatsApp.</>,
              <>When a friend joins through your link and completes their first lesson, you earn points; your first credited friend also earns you the Ambassador badge.</>,
            ]} />
            <Block title="Signing in" points={[
              <>Forgot your password? Choose <UI>Forgot password?</UI> on the sign-in page and we email you a reset link.</>,
              <>For your security you are signed out after 30 minutes without activity, and after 12 hours in any case.</>,
              <>To close your account, <Link href="/support#students">contact us</Link> from the email address on the account.</>,
            ]} />
          </Section>

          <Section topic={INSTRUCTORS}>
            <Block title="Teaching on ForexOrbit Academy" points={[
              <>Your account is approved by our team before you can teach. Complete your <UI>Teaching profile</UI> meanwhile.</>,
              <>Build courses in <UI>Course Management</UI> (the course builder): modules, lessons, quizzes and files. Choose <UI>Submit for review</UI> when a course is ready; it is published after review.</>,
              <>Mark work in <UI>Grading</UI>, set and review <UI>Practical tasks</UI>, and follow your learners in <UI>Students</UI> and <UI>Teaching activity</UI>.</>,
              <>Publish the hours you take consultations in <UI>Consultation availability</UI>.</>,
            ]} />
          </Section>

          <Section topic={TROUBLESHOOTING}>
            <Block title="I paid but the course is still locked" steps={[
              <>Open the locked lesson and choose <UI>Check payment status</UI>.</>,
              <>Still locked? <Link href="/support#students">Email support</Link> with the payment reference from your Paystack receipt.</>,
            ]} />
            <Block title="My courses will not open" points={[
              <>New students finish the four onboarding steps first; you are taken there automatically.</>,
              <>Make sure you are signed in to the right account.</>,
              <>Instructors: your account may still be awaiting approval.</>,
            ]} />
            <Block title="A video will not play" points={[
              <>A YouTube or Vimeo video shows a message first: choose <UI>Load this video</UI>.</>,
              <>If you see <UI>The video could not be played.</UI>, check your connection and choose <UI>Try again</UI>.</>,
              <>Ad or privacy blockers can stop YouTube or Vimeo; try allowing them for this site.</>,
            ]} />
            <Block title="My profile photo will not upload" points={[
              <>Use a JPEG, PNG, GIF or WebP image of 5 MB or less. We crop it to a square for you.</>,
              <>iPhone photos in HEIC format cannot be used: export the photo as JPEG first.</>,
            ]} />
            <Block title="My saved lessons disappeared" points={[
              <>Saved lessons are removed when you sign out, and stay on the device where you saved them. Save them again after signing in.</>,
            ]} />
          </Section>
        </div>

        <section id="contact" aria-labelledby="still-need-help" className="mt-10 scroll-mt-20">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><LifeBuoy className="h-4 w-4" aria-hidden /></span>
            <h2 id="still-need-help" className="font-display text-xl font-semibold text-ink">Still need help?</h2>
          </div>
          <p className="mb-6 mt-2 text-ink-muted">Email us and a person will reply. See the <Link href="/#questions" className="font-medium text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">common questions</Link> or the <Link href="/support" className="font-medium text-[var(--fo-brand-strong)] underline-offset-4 hover:underline">contact page</Link> too.</p>
          <ContactChannels compact />
          <p className="mt-6 flex items-center gap-2 text-xs text-ink-subtle" data-nosnippet><CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden />ForexOrbit Academy is education only. We cannot give personal trading or investment advice.</p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
