/**
 * Saved lessons (/saved): lessons this account saved on this device for offline reading
 * (lib/offline-lessons.ts). Works without a connection: the page and its code are cached when a
 * lesson is saved (components/course/SaveOfflineButton.tsx), and the lessons are read from the
 * device. Signed out, nothing is shown (sign-out removes saved lessons from the device).
 */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowLeft, BookOpen, CloudOff, Trash2, WifiOff } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import LessonHeader from '@/components/course/LessonHeader';
import LessonBlocks from '@/components/course/LessonBlocks';
import { VideoCreditsProvider } from '@/components/course/VideoCredit';
import { useAuth } from '@/hooks/useAuth';
import { lastOfflineUser, listSavedLessons, removeSavedLesson, type SavedLesson } from '@/lib/offline-lessons';

export default function SavedLessonsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const openId = typeof router.query.lesson === 'string' ? router.query.lesson : null;
  const [rows, setRows] = useState<SavedLesson[] | null>(null);
  const [online, setOnline] = useState(true);
  // Offline the session cannot be checked, so the device's last saving account is used.
  const ownerId = user?.id || (!loading ? lastOfflineUser() : null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    if (!ownerId) { if (!loading) setRows([]); return; }
    listSavedLessons(ownerId).then(setRows).catch(() => setRows([]));
  }, [ownerId, loading]);

  const open = useMemo(() => (rows && openId ? rows.find((r) => r.lessonId === openId) || null : null), [rows, openId]);
  const remove = async (lessonId: string) => {
    if (!ownerId) return;
    await removeSavedLesson(ownerId, lessonId).catch(() => undefined);
    setRows((list) => (list || []).filter((r) => r.lessonId !== lessonId));
    if (openId === lessonId) void router.replace('/saved', undefined, { shallow: true });
  };
  const needsConnection = open ? (open.blocks || []).some((b) => b.type === 'video' || b.type === 'file') : false;

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-8 sm:px-6 lg:pt-12" data-testid="saved-lessons">
        {!online && (
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface-1 px-3 py-1.5 text-xs font-medium text-ink-muted" role="status"><WifiOff className="h-3.5 w-3.5" aria-hidden />You are offline. Saved lessons still open.</p>
        )}
        {open ? (
          <article>
            <Link href="/saved" shallow className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden />Saved lessons</Link>
            {open.courseTitle && <p className="mb-2 text-sm text-ink-muted">From the course <span className="font-semibold text-ink">{open.courseTitle}</span></p>}
            <LessonHeader title={open.title} tagline={open.tagline} titleSize={open.titleSize} position={0} total={0} />
            {needsConnection && !online && (
              <p className="mb-5 flex items-center gap-2 rounded-xl border border-line bg-surface-1 px-3.5 py-2.5 text-sm text-ink-muted"><CloudOff className="h-4 w-4 shrink-0" aria-hidden />Videos and files in this lesson need a connection.</p>
            )}
            <VideoCreditsProvider credits={open.videoCredits}>
              <LessonBlocks lesson={{ _id: open.lessonId, blocks: open.blocks || null, content: open.content || null, description: open.description || null }} mode="student" />
            </VideoCreditsProvider>
            {online && <Link href={`/courses/${open.courseId}/lessons/${open.lessonId}`} className="btn btn-secondary mt-8">Open the full lesson page (quiz and progress)</Link>}
          </article>
        ) : (
          <>
            <p className="page-kicker">Offline reading</p>
            <h1 className="page-title mt-3">Saved lessons</h1>
            <p className="page-lede">Lessons you saved on this device. They open without a connection; signing out removes them.</p>
            {rows === null ? (
              <p className="mt-8 text-sm text-ink-muted" role="status">Loading saved lessons…</p>
            ) : rows.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
                <p className="font-display text-lg font-semibold text-ink">No saved lessons yet</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">Open a lesson and choose “Save for offline” to read it later without a connection.</p>
              </div>
            ) : (
              <ul className="mt-8 space-y-3">
                {rows.map((r) => (
                  <li key={r.key} className="flex items-center gap-4 rounded-2xl border border-line bg-surface-1 p-4">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tint text-primary-600 dark:text-primary-400"><BookOpen className="h-5 w-5" aria-hidden /></span>
                    <Link href={`/saved?lesson=${r.lessonId}`} shallow className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">{r.title}</span>
                      <span className="block truncate text-xs text-ink-subtle">{r.courseTitle ? `${r.courseTitle} · ` : ''}saved {new Date(r.savedAt).toLocaleDateString()}</span>
                    </Link>
                    <button type="button" onClick={() => void remove(r.lessonId)} className="rounded-lg p-2 text-ink-subtle hover:bg-surface-2 hover:text-ink" aria-label={`Remove ${r.title} from saved lessons`}><Trash2 className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
