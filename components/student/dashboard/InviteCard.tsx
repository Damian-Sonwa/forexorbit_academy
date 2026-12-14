/**
 * Invite a friend (lib/referrals.js): the student's own invite link with copy, WhatsApp and share,
 * and what it has earned. A friend who joins with the link and completes their first lesson earns
 * the inviter points (the leaderboard's points) and, from the first friend, the Ambassador badge.
 */
import { useEffect, useState } from 'react';
import { Award, Check, Copy, Gift, Share2 } from 'lucide-react';
import { apiClient } from '@/lib/api-client';

type Summary = { code: string; invitePath: string; credited: number; pending: number; pointsEarned: number; pointsPerFriend: number; ambassador: boolean };

export default function InviteCard() {
  const [data, setData] = useState<Summary | null>(null);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    let live = true;
    apiClient.get<Summary>('/referrals/me').then((r) => { if (live) setData(r); }).catch(() => undefined);
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    return () => { live = false; };
  }, []);
  if (!data) return null;

  const link = `${typeof window === 'undefined' ? '' : window.location.origin}${data.invitePath}`;
  const message = `I'm learning forex the careful way on ForexOrbit Academy: short lessons, quizzes and a practice desk with virtual funds. Join me: ${link}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the field can still be selected */ }
  };
  const share = async () => {
    try { await navigator.share({ title: 'ForexOrbit Academy', text: message, url: link }); } catch { /* cancelled */ }
  };

  return (
    <section className="lx-card p-5" aria-labelledby="invite-title" data-testid="invite-card">
      <div className="flex items-center justify-between gap-3">
        <h2 id="invite-title" className="lx-serif text-xl leading-none text-ink">Invite a friend</h2>
        <Gift className="h-5 w-5 text-primary-500" aria-hidden />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">
        When a friend joins with your link and finishes their first lesson, you earn <span className="font-semibold text-ink">{data.pointsPerFriend} points</span>.
      </p>
      {data.ambassador ? (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary-500/15 px-3 py-1 text-xs font-semibold text-primary-700 dark:text-primary-300" data-testid="ambassador-badge"><Award className="h-3.5 w-3.5" aria-hidden />Ambassador</p>
      ) : (
        <p className="mt-3 text-xs text-ink-subtle">Your first friend earns you the Ambassador badge.</p>
      )}
      <div className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-1.5 pl-3">
        <input readOnly value={link} aria-label="Your invite link" className="min-w-0 flex-1 bg-transparent text-xs text-ink-muted outline-none" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" onClick={() => void copy()} className="btn btn-secondary shrink-0 !px-3 !py-1.5 text-xs" data-testid="invite-copy">
          {copied ? <><Check className="h-3.5 w-3.5" aria-hidden />Copied</> : <><Copy className="h-3.5 w-3.5" aria-hidden />Copy</>}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="btn btn-primary flex-1 !py-2 text-sm" data-testid="invite-whatsapp">Share on WhatsApp</a>
        {canShare && <button type="button" onClick={() => void share()} className="btn btn-secondary !py-2 text-sm"><Share2 className="h-4 w-4" aria-hidden />Share</button>}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-center">
        <div><dt className="text-2xs uppercase tracking-[0.12em] text-ink-subtle">Joined</dt><dd className="mt-0.5 font-display text-lg font-semibold text-ink num">{data.credited}</dd></div>
        <div><dt className="text-2xs uppercase tracking-[0.12em] text-ink-subtle">Pending</dt><dd className="mt-0.5 font-display text-lg font-semibold text-ink num">{data.pending}</dd></div>
        <div><dt className="text-2xs uppercase tracking-[0.12em] text-ink-subtle">Points</dt><dd className="mt-0.5 font-display text-lg font-semibold text-ink num">{data.pointsEarned}</dd></div>
      </dl>
    </section>
  );
}
