/**
 * Video credit: a small attribution box under every embedded YouTube video (lib/video-credit.js).
 *
 *   Video credit
 *   Educational content by <creator>            (links to the channel when a valid link is known)
 *   Originally published on YouTube · View original video ↗
 *
 * The box always shows: an unknown creator reads "the original video creator", and "View original
 * video" falls back to the embedded video's own YouTube page, so there is never a broken link or a
 * made-up name. Credits arrive with the lesson (GET /api/lessons/:id, GET /api/courses/:id/builder)
 * through VideoCreditsProvider. Admins and the Super Admin see the credit's status and can edit it
 * in place (PUT /api/admin/video-credits/:id) or ask YouTube's oEmbed endpoint
 * (POST /api/admin/video-credits/lookup); students and instructors never see those controls.
 */

import { createContext, useCallback, useContext, useId, useMemo, useState } from 'react';
import { ArrowUpRight, Pencil, RefreshCw, UserRound } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import type { VideoCredit, VideoCredits } from '@/lib/video-credit';

type Ctx = { credits: VideoCredits; canEdit: boolean; update: (credit: VideoCredit) => void };
const VideoCreditsContext = createContext<Ctx>({ credits: {}, canEdit: false, update: () => {} });

export function VideoCreditsProvider({ credits, canEdit = false, children }: { credits?: VideoCredits | null; canEdit?: boolean; children: React.ReactNode }) {
  // Local edits show at once in every block of the lesson that embeds the same video.
  const [edited, setEdited] = useState<VideoCredits>({});
  const update = useCallback((credit: VideoCredit) => setEdited((prev) => ({ ...prev, [credit.videoId]: credit })), []);
  const value = useMemo(() => ({ credits: { ...(credits || {}), ...edited }, canEdit, update }), [credits, edited, canEdit, update]);
  return <VideoCreditsContext.Provider value={value}>{children}</VideoCreditsContext.Provider>;
}

export function useVideoCredits() {
  return useContext(VideoCreditsContext);
}

const STATUS_LABEL: Record<VideoCredit['status'], string> = {
  verified: 'Verified',
  needs_review: 'Needs review',
  unavailable: 'Unavailable on YouTube',
};
const SOURCE_LABEL: Record<string, string> = {
  youtube_oembed: 'from YouTube',
  manual: 'entered by staff',
  existing_metadata: 'from existing data',
};

function placeholder(videoId: string): VideoCredit {
  return {
    videoId, title: null, creatorName: null, creatorChannelUrl: null,
    originalVideoUrl: `https://www.youtube.com/watch?v=${videoId}`,
    attributionSource: null, attributionVerified: false, status: 'needs_review',
  };
}

const errorOf = (err: unknown, fallback: string) => {
  const ax = err as { response?: { data?: { error?: string; field?: string } } };
  return { text: ax?.response?.data?.error || fallback, field: ax?.response?.data?.field };
};

export default function VideoCreditBox({ videoId }: { videoId: string }) {
  const { credits, canEdit, update } = useVideoCredits();
  const credit = credits[videoId] || placeholder(videoId);
  const [editing, setEditing] = useState(false);

  const name = credit.creatorName;
  return (
    <aside
      className="mt-3 rounded-xl border border-line bg-surface-1 px-3.5 py-3 text-left sm:px-4"
      aria-label="Video credit"
      data-testid="video-credit"
      data-credit-status={credit.status}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-500/10 text-primary-600 dark:text-primary-400" aria-hidden>
          <UserRound className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-ink-subtle">Video credit</p>
          <p className="mt-0.5 text-sm leading-snug text-ink" data-testid="video-credit-creator">
            Educational content by{' '}
            {name ? (
              credit.creatorChannelUrl ? (
                <a href={credit.creatorChannelUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline decoration-primary-500/50 underline-offset-2 hover:decoration-primary-500" data-testid="video-credit-channel">
                  {name}
                </a>
              ) : (
                <strong className="font-semibold">{name}</strong>
              )
            ) : (
              <span className="text-ink-muted">the original video creator</span>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-muted">
            <span>Originally published on YouTube</span>
            <span aria-hidden>·</span>
            <a href={credit.originalVideoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-primary-700 underline-offset-2 hover:underline dark:text-primary-400" data-testid="video-credit-original">
              View original video<ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              <span className="sr-only"> (opens YouTube in a new tab)</span>
            </a>
          </p>
          {canEdit && (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-[0.6875rem] text-ink-subtle" data-testid="video-credit-staff">
              <span className={`rounded-full px-2 py-0.5 font-semibold ${credit.status === 'verified' ? 'bg-[var(--fo-up)]/15 text-[var(--fo-up)]' : 'bg-primary-500/10 text-primary-700 dark:text-primary-400'}`}>{STATUS_LABEL[credit.status]}</span>
              {credit.attributionSource && <span>{SOURCE_LABEL[credit.attributionSource]}</span>}
              <span>Staff only</span>
            </p>
          )}
        </div>
        {canEdit && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:border-primary-500 hover:text-ink" data-testid="video-credit-edit">
            <Pencil className="h-3.5 w-3.5" aria-hidden />Edit credit
          </button>
        )}
      </div>
      {canEdit && editing && <CreditForm credit={credit} onSaved={(c) => { update(c); setEditing(false); }} onCancel={() => setEditing(false)} />}
    </aside>
  );
}

/** Admin editor (also used on /admin/video-credits). */
export function CreditForm({ credit, onSaved, onCancel }: { credit: VideoCredit; onSaved: (credit: VideoCredit) => void; onCancel: () => void }) {
  const ids = useId();
  const [creatorName, setCreatorName] = useState(credit.creatorName || '');
  const [creatorChannelUrl, setChannel] = useState(credit.creatorChannelUrl || '');
  const [originalVideoUrl, setOriginal] = useState(credit.originalVideoUrl || '');
  const [busy, setBusy] = useState<null | 'save' | 'lookup'>(null);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('save'); setError(null); setNote(null);
    try {
      const res = await apiClient.put<{ credit: VideoCredit }>(`/admin/video-credits/${credit.videoId}`, { creatorName, creatorChannelUrl, originalVideoUrl });
      onSaved(res.credit);
    } catch (err) {
      setError(errorOf(err, 'The credit was not saved. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const lookup = async () => {
    setBusy('lookup'); setError(null); setNote(null);
    try {
      const res = await apiClient.post<{ results: Array<{ lookup: string; credit: VideoCredit }> }>('/admin/video-credits/lookup', { videoIds: [credit.videoId] });
      const r = res.results[0];
      if (!r) throw new Error('none');
      if (r.lookup === 'found' && r.credit.creatorName) {
        setCreatorName(r.credit.creatorName);
        setChannel(r.credit.creatorChannelUrl || '');
        if (r.credit.attributionSource === 'youtube_oembed') onSaved(r.credit);
        else setNote(`YouTube lists ${r.credit.creatorName}. The credit entered by staff was kept; save to replace it.`);
      } else if (r.lookup === 'unavailable') {
        setNote('YouTube does not share details for this video (private, removed or not embeddable). Enter the credit by hand.');
      } else {
        setNote('YouTube did not answer. Try again later or enter the credit by hand.');
      }
    } catch (err) {
      setError(errorOf(err, 'The lookup failed. Try again later.'));
    } finally {
      setBusy(null);
    }
  };

  const field = (id: string) => (error && error.field === id ? `${ids}-err` : undefined);
  return (
    <form onSubmit={save} className="mt-3 grid gap-3 border-t border-line pt-3" data-testid="video-credit-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs font-semibold text-ink-muted" htmlFor={`${ids}-name`}>
          Creator name
          <input id={`${ids}-name`} className="input w-full text-sm font-normal" maxLength={120} value={creatorName} onChange={(e) => setCreatorName(e.target.value)} placeholder="Leave empty if unknown" aria-invalid={error?.field === 'creatorName'} aria-describedby={field('creatorName')} />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-ink-muted" htmlFor={`${ids}-channel`}>
          YouTube channel link
          <input id={`${ids}-channel`} className="input w-full text-sm font-normal" inputMode="url" value={creatorChannelUrl} onChange={(e) => setChannel(e.target.value)} placeholder="https://www.youtube.com/@channel" aria-invalid={error?.field === 'creatorChannelUrl'} aria-describedby={field('creatorChannelUrl')} />
        </label>
      </div>
      <label className="grid gap-1 text-xs font-semibold text-ink-muted" htmlFor={`${ids}-original`}>
        Original video link
        <input id={`${ids}-original`} className="input w-full text-sm font-normal" inputMode="url" value={originalVideoUrl} onChange={(e) => setOriginal(e.target.value)} aria-invalid={error?.field === 'originalVideoUrl'} aria-describedby={field('originalVideoUrl')} />
      </label>
      {error && <p id={`${ids}-err`} className="text-xs font-medium text-[var(--fo-down,#B42318)]" role="alert">{error.text}</p>}
      {note && <p className="text-xs text-ink-muted" role="status">{note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary !min-h-0 !px-3.5 !py-1.5 text-xs" disabled={busy !== null} data-testid="video-credit-save">{busy === 'save' ? 'Saving…' : 'Save credit'}</button>
        <button type="button" className="btn btn-secondary !min-h-0 !px-3.5 !py-1.5 text-xs" onClick={lookup} disabled={busy !== null} data-testid="video-credit-lookup">
          <RefreshCw className={`h-3.5 w-3.5 ${busy === 'lookup' ? 'animate-spin' : ''}`} aria-hidden />Look up on YouTube
        </button>
        <button type="button" className="text-xs font-semibold text-ink-muted hover:text-ink" onClick={onCancel} disabled={busy !== null}>Cancel</button>
      </div>
      <p className="text-[0.6875rem] leading-relaxed text-ink-subtle">Only credit a channel you have confirmed published this video. Never use the title, the thumbnail or the person on screen.</p>
    </form>
  );
}
