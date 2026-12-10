/**
 * The two ways to reach ForexOrbit: Support (problems and questions) and Feedback (ideas). Each is a
 * labelled, clickable mail link that opens the person's email app with a subject line. Used on the
 * Contact page (/support) and the Help centre; the footers carry a compact version.
 */

import { FEEDBACK_EMAIL, SUPPORT_EMAIL, feedbackMailto, supportMailto } from '@/lib/contact';

const CHANNELS = [
  {
    id: 'support',
    title: 'Support',
    lede: 'Questions or problems with your account, sign-in, a payment or a course.',
    tip: 'Write from the email you signed up with, and say which course or page it is about.',
    address: SUPPORT_EMAIL,
    href: supportMailto(),
    action: 'Email support',
  },
  {
    id: 'feedback',
    title: 'Feedback',
    lede: 'Ideas, course suggestions, or anything that felt confusing.',
    tip: 'Feedback is read by the team that builds ForexOrbit. For help with a problem, use Support.',
    address: FEEDBACK_EMAIL,
    href: feedbackMailto(),
    action: 'Send feedback',
  },
] as const;

export default function ContactChannels({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`grid gap-4 ${compact ? 'sm:grid-cols-2' : 'md:grid-cols-2'}`} data-testid="contact-channels">
      {CHANNELS.map((c) => (
        <section key={c.id} aria-labelledby={`contact-${c.id}`} className="flex flex-col rounded-panel border border-line bg-surface-1 p-5 sm:p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-subtle">{c.id === 'support' ? 'Get help' : 'Share an idea'}</p>
          <h2 id={`contact-${c.id}`} className="mt-2 text-lg font-semibold text-ink">{c.title}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.lede}</p>
          {!compact && <p className="mt-3 text-xs leading-relaxed text-ink-subtle">{c.tip}</p>}
          <div className="mt-auto pt-5">
            <a href={c.href} className="break-all text-sm font-medium text-primary-700 underline-offset-4 hover:underline dark:text-primary-400">{c.address}</a>
            <div className="mt-3">
              <a href={c.href} className={c.id === 'support' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}>{c.action}</a>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
