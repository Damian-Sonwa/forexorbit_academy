/**
 * "Save for offline" on a lesson the student can open (lib/offline-lessons.ts): keeps the lesson's
 * text and images on this device for reading without a connection on the Saved lessons page.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Check, CloudDownload, Loader2 } from 'lucide-react';
import type { Block } from '@/lib/course-content';
import type { VideoCredits } from '@/lib/video-credit';
import { getSavedLesson, removeSavedLesson, saveLessonOffline } from '@/lib/offline-lessons';

type LessonLike = { _id?: string; id?: string; title?: string; tagline?: string; titleSize?: string; blocks?: Block[] | null; content?: string | null; description?: string | null; videoCredits?: VideoCredits | null };

export default function SaveOfflineButton({ userId, lesson, courseId, courseTitle }: { userId: string; lesson: LessonLike; courseId: string; courseTitle: string }) {
  const router = useRouter();
  const lessonId = String(lesson._id || lesson.id || '');
  const [state, setState] = useState<'unknown' | 'saved' | 'not_saved' | 'busy' | 'unavailable'>('unknown');
  useEffect(() => {
    let live = true;
    getSavedLesson(userId, lessonId)
      .then((row) => { if (live) setState(row ? 'saved' : 'not_saved'); })
      .catch(() => { if (live) setState('unavailable'); });
    return () => { live = false; };
  }, [userId, lessonId]);
  if (state === 'unknown' || state === 'unavailable' || !lessonId) return null;

  const save = async () => {
    setState('busy');
    try {
      await saveLessonOffline({
        userId, lessonId, courseId, courseTitle,
        title: String(lesson.title || 'Lesson'),
        tagline: lesson.tagline || undefined,
        titleSize: lesson.titleSize || undefined,
        blocks: Array.isArray(lesson.blocks) ? lesson.blocks : undefined,
        content: typeof lesson.content === 'string' ? lesson.content : undefined,
        description: typeof lesson.description === 'string' ? lesson.description : undefined,
        videoCredits: lesson.videoCredits && typeof lesson.videoCredits === 'object' ? lesson.videoCredits : undefined,
      });
      // The Saved lessons page's code, so it opens without a connection later.
      void router.prefetch('/saved');
      setState('saved');
    } catch {
      setState('not_saved');
    }
  };
  const remove = async () => {
    setState('busy');
    try { await removeSavedLesson(userId, lessonId); setState('not_saved'); } catch { setState('saved'); }
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="save-offline">
      {state === 'saved' ? (
        <>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300"><Check className="h-4 w-4" aria-hidden />Saved for offline reading</span>
          <Link href="/saved" className="font-semibold text-primary-700 hover:underline dark:text-primary-300">Saved lessons</Link>
          <button type="button" onClick={() => void remove()} className="text-ink-subtle hover:text-ink hover:underline">Remove</button>
        </>
      ) : (
        <button type="button" onClick={() => void save()} disabled={state === 'busy'} className="btn btn-secondary !py-1.5 text-sm" data-testid="save-offline-button">
          {state === 'busy' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />}
          Save for offline
        </button>
      )}
    </div>
  );
}
