/**
 * Admin portal: video credits (lib/video-credit.js). Every video every lesson embeds, the creator
 * credited for each YouTube video, and where that credit came from. Admins and the Super Admin can
 * ask YouTube's official oEmbed endpoint about videos without a creator, or enter a credit by hand.
 * Lessons show the same credit under the video (components/course/VideoCredit).
 */

import { Fragment, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowUpRight, Pencil, RefreshCw } from 'lucide-react';
import AdminShell from '@/components/admin/portal/AdminShell';
import { DataTable, Field, FilterBar, txt } from '@/components/admin/portal/Views';
import { ErrorState, Metric, MetricGrid, Section } from '@/components/student/dashboard/Panels';
import { CreditForm } from '@/components/course/VideoCredit';
import { TableSkeleton } from '@/components/loading';
import { usePortalResource } from '@/hooks/usePortalResource';
import { apiClient } from '@/lib/api-client';
import type { InventoryRow, InventoryTotals, VideoCredit } from '@/lib/video-credit';

type Inventory = { rows: InventoryRow[]; totals: InventoryTotals };

const STATUS: Record<string, { label: string; tone: string }> = {
  verified: { label: 'Verified', tone: 'bg-[var(--fo-up)]/15 text-[var(--fo-up)]' },
  needs_review: { label: 'Needs review', tone: 'bg-primary-500/12 text-primary-700 dark:text-primary-400' },
  unavailable: { label: 'Unavailable', tone: 'bg-[var(--fo-down)]/12 text-[var(--fo-down)]' },
  invalid_link: { label: 'Link not readable', tone: 'bg-[var(--fo-down)]/12 text-[var(--fo-down)]' },
};
const SOURCE: Record<string, string> = { youtube_oembed: 'YouTube metadata', manual: 'Manual', existing_metadata: 'Existing data' };
const PROVIDER: Record<string, string> = { vimeo: 'Vimeo', uploaded: 'Uploaded file', other: 'Direct link', none: 'No link' };

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

function Chip({ status }: { status: string }) {
  const s = STATUS[status] || { label: status, tone: 'bg-surface-2 text-ink-muted' };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${s.tone}`}>{s.label}</span>;
}

export default function AdminVideoCreditsPage() {
  const router = useRouter();
  const status = one(router.query.status);
  const { data, error, loading, reload } = usePortalResource<Inventory>('/admin/video-credits');
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const youtube = useMemo(() => (data ? data.rows.filter((r) => r.provider === 'youtube') : []), [data]);
  const others = useMemo(() => (data ? data.rows.filter((r) => r.provider !== 'youtube') : []), [data]);
  const shown = status ? youtube.filter((r) => r.status === status) : youtube;
  const missing = useMemo(() => [...new Set(youtube.filter((r) => r.videoId && r.status === 'needs_review' && !r.credit?.creatorName).map((r) => r.videoId as string))], [youtube]);

  const lookupMissing = async () => {
    if (!missing.length) return;
    setBusy(true);
    setNotice(null);
    try {
      let found = 0, unavailable = 0, failed = 0;
      for (let i = 0; i < missing.length; i += 50) {
        const res = await apiClient.post<{ results: Array<{ lookup: string }> }>('/admin/video-credits/lookup', { videoIds: missing.slice(i, i + 50) });
        for (const r of res.results) { if (r.lookup === 'found') found += 1; else if (r.lookup === 'unavailable') unavailable += 1; else failed += 1; }
      }
      setNotice(`YouTube identified ${found} of ${missing.length} ${missing.length === 1 ? 'video' : 'videos'}.${unavailable ? ` ${unavailable} unavailable (private, removed or not embeddable).` : ''}${failed ? ` ${failed} did not answer; try again later.` : ''}`);
      await reload();
    } catch (err) {
      const ax = err as { response?: { data?: { error?: string } } };
      setNotice(ax?.response?.data?.error || 'The lookup failed. Try again later.');
    } finally {
      setBusy(false);
    }
  };

  const saved = (credit: VideoCredit) => {
    setEditing(null);
    setNotice(credit.creatorName ? `Saved: ${credit.creatorName}.` : 'Saved. This video shows "the original video creator" until a creator is added.');
    void reload();
  };

  const t = data?.totals;
  return (
    <AdminShell
      title="Video credits"
      lede="Every YouTube video in a lesson and who published it. The credit shows under the video on the lesson page."
      actions={
        <button type="button" className="btn btn-primary btn-sm" onClick={lookupMissing} disabled={busy || !missing.length} data-testid="vc-lookup-missing">
          <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden />{busy ? 'Asking YouTube…' : `Look up ${missing.length || 'missing'} on YouTube`}
        </button>
      }
    >
      {notice && <p className="notice notice-brand mb-6 text-sm" role="status">{notice}</p>}
      {loading && !data && <TableSkeleton rows={8} />}
      {error && <ErrorState text={error} onRetry={() => void reload()} />}
      {data && t && (
        <div className="space-y-10" aria-busy={loading}>
          <MetricGrid cols="sm:grid-cols-3 lg:grid-cols-6">
            <Metric label="YouTube videos" value={t.youtubeVideos} hint={`${t.youtubeEmbeds} ${t.youtubeEmbeds === 1 ? 'embed' : 'embeds'} in lessons`} testId="vc-total" />
            <Metric label="Verified" value={t.verified} tone="text-[var(--fo-up)]" testId="vc-verified" />
            <Metric label="From YouTube" value={t.automatic} hint="oEmbed metadata" />
            <Metric label="Entered by staff" value={t.manual} />
            <Metric label="Needs review" value={t.needsReview} tone={t.needsReview ? 'text-primary-700 dark:text-primary-400' : 'text-ink'} testId="vc-review" />
            <Metric label="Unavailable" value={t.unavailable} hint={t.invalidLinks ? `${t.invalidLinks} unreadable ${t.invalidLinks === 1 ? 'link' : 'links'}` : 'private or removed'} />
          </MetricGrid>

          <Section title="YouTube videos" kicker="Credited under the video on the lesson page">
            <FilterBar>
              <Field label="Status">
                <select className="input w-full sm:!w-48" value={status} onChange={(e) => void router.push({ pathname: router.pathname, query: e.target.value ? { status: e.target.value } : {} }, undefined, { shallow: true })}>
                  <option value="">All ({youtube.length})</option>
                  <option value="needs_review">Needs review</option>
                  <option value="verified">Verified</option>
                  <option value="unavailable">Unavailable</option>
                  <option value="invalid_link">Link not readable</option>
                </select>
              </Field>
            </FilterBar>
            <DataTable
              testId="vc-table"
              head={<tr><th>Course · lesson</th><th>Video</th><th>Creator</th><th>Source</th><th>Status</th><th className="text-right"><span className="sr-only">Actions</span></th></tr>}
              empty={shown.length ? undefined : <p className="text-sm text-ink-subtle">{youtube.length ? 'No videos with this status.' : 'No lesson embeds a YouTube video yet.'}</p>}
            >
              {shown.map((r) => {
                const key = `${r.lessonId}:${r.blockId}`;
                const c = r.credit;
                return (
                  <Fragment key={key}>
                    <tr>
                      <td className="max-w-[15rem]">
                        <span className="block truncate text-xs text-ink-subtle">{txt(r.courseTitle)}</span>
                        <Link href={`/courses/${r.courseId}/lessons/${r.lessonId}`} className="line-clamp-2 font-medium text-ink hover:underline">{txt(r.lessonTitle) || 'Untitled lesson'}</Link>
                      </td>
                      <td className="max-w-[15rem]">
                        <span className="line-clamp-2 text-sm">{c?.title ? txt(c.title) : <span className="text-ink-subtle">Title not known</span>}</span>
                        {c ? <a href={c.originalVideoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary-700 hover:underline dark:text-primary-400">{r.videoId}<ArrowUpRight className="h-3 w-3" aria-hidden /></a> : <span className="break-all text-xs text-ink-subtle">{r.url}</span>}
                      </td>
                      <td className="max-w-[12rem]">
                        {c?.creatorName ? (
                          c.creatorChannelUrl ? <a href={c.creatorChannelUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline">{c.creatorName}</a> : <span className="font-medium">{c.creatorName}</span>
                        ) : <span className="text-ink-subtle">Unknown</span>}
                        {c?.creatorName && !c.creatorChannelUrl && <span className="block text-xs text-ink-subtle">No channel link</span>}
                      </td>
                      <td className="whitespace-nowrap text-sm">{c?.attributionSource ? SOURCE[c.attributionSource] : <span className="text-ink-subtle">None</span>}</td>
                      <td><Chip status={r.status} /></td>
                      <td className="text-right">
                        {c && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(editing === key ? null : key)} aria-expanded={editing === key} data-testid="vc-edit">
                            <Pencil className="h-3.5 w-3.5" aria-hidden />Edit
                          </button>
                        )}
                      </td>
                    </tr>
                    {editing === key && c && (
                      <tr>
                        <td colSpan={6} className="bg-surface-2/50">
                          <CreditForm credit={c} onSaved={saved} onCancel={() => setEditing(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </DataTable>
          </Section>

          <Section title="Other lesson videos" kicker="Not YouTube: no credit box is shown">
            <DataTable
              head={<tr><th>Course · lesson</th><th>Kind</th><th>Link</th></tr>}
              empty={others.length ? undefined : <p className="text-sm text-ink-subtle">Every lesson video is on YouTube.</p>}
            >
              {others.map((r) => (
                <tr key={`${r.lessonId}:${r.blockId}`}>
                  <td className="max-w-[16rem]"><span className="block truncate text-xs text-ink-subtle">{txt(r.courseTitle)}</span><span className="line-clamp-2">{txt(r.lessonTitle)}</span></td>
                  <td className="whitespace-nowrap text-sm">{PROVIDER[r.provider] || r.provider}</td>
                  <td className="max-w-[20rem] break-all text-xs text-ink-subtle">{r.url || 'Stored privately'}</td>
                </tr>
              ))}
            </DataTable>
          </Section>
        </div>
      )}
    </AdminShell>
  );
}
