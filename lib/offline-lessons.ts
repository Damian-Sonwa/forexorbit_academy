/**
 * Save for offline reading. A lesson the student can open is stored on this device (IndexedDB),
 * with its images in the Cache API, so it reads without a connection on the Saved lessons page
 * (/saved). Only what the student was already shown is stored; nothing is sent anywhere.
 *
 * Saved lessons belong to the account that saved them (keyed by user id) and are removed from the
 * device when that account signs out (hooks/useAuth.tsx). Video and file blocks need a connection.
 */
import type { Block } from '@/lib/course-content';
import type { VideoCredits } from '@/lib/video-credit';

export type SavedLesson = {
  key: string;
  userId: string;
  lessonId: string;
  courseId: string;
  courseTitle: string;
  title: string;
  tagline?: string;
  titleSize?: string;
  blocks?: Block[];
  content?: string;
  description?: string;
  /** Credits shown under YouTube videos (lib/video-credit.js), as they were when saved. */
  videoCredits?: VideoCredits;
  savedAt: string;
};

const DB_NAME = 'forexorbit-offline';
const STORE = 'lessons';
const MEDIA_CACHE = 'forexorbit-offline-media';
const LAST_USER_KEY = 'forexorbit-offline-user';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Offline storage is not available in this browser.')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'key' });
      store.createIndex('userId', 'userId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  }));
}

const keyOf = (userId: string, lessonId: string) => `${userId}:${lessonId}`;

/** Image URLs a lesson shows (image blocks), to keep for offline reading. */
function imageUrls(blocks: Block[] | undefined): string[] {
  return (blocks || []).flatMap((b) => (b.type === 'image' && typeof (b as { url?: string }).url === 'string' && (b as { url: string }).url ? [(b as { url: string }).url] : []));
}

export async function saveLessonOffline(input: Omit<SavedLesson, 'key' | 'savedAt'>): Promise<void> {
  const record: SavedLesson = { ...input, key: keyOf(input.userId, input.lessonId), savedAt: new Date().toISOString() };
  await run('readwrite', (s) => s.put(record));
  try { localStorage.setItem(LAST_USER_KEY, input.userId); } catch { /* private mode */ }
  // Images and the Saved lessons page itself, so both open without a connection.
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MEDIA_CACHE);
      await Promise.all(imageUrls(input.blocks).map(async (url) => {
        const sameOrigin = url.startsWith('/') || url.startsWith(window.location.origin);
        const res = await fetch(url, sameOrigin ? { credentials: 'same-origin' } : { mode: 'no-cors' });
        if (res.ok || res.type === 'opaque') await cache.put(url, res);
      }));
      await cache.add('/saved').catch(() => undefined);
    } catch { /* the text is saved; images may need a connection */ }
  }
}

export function listSavedLessons(userId: string): Promise<SavedLesson[]> {
  return openDb().then((db) => new Promise<SavedLesson[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).index('userId').getAll(userId);
    req.onsuccess = () => resolve((req.result as SavedLesson[]).sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  }));
}

export function getSavedLesson(userId: string, lessonId: string): Promise<SavedLesson | undefined> {
  return run('readonly', (s) => s.get(keyOf(userId, lessonId)) as IDBRequest<SavedLesson | undefined>);
}

export function removeSavedLesson(userId: string, lessonId: string): Promise<undefined> {
  return run('readwrite', (s) => s.delete(keyOf(userId, lessonId)) as IDBRequest<undefined>);
}

/** The account that last saved lessons on this device (to show them while offline). */
export function lastOfflineUser(): string | null {
  try { return localStorage.getItem(LAST_USER_KEY); } catch { return null; }
}

/** Sign-out: every saved lesson and image leaves the device. */
export async function clearOfflineLessons(): Promise<void> {
  try { localStorage.removeItem(LAST_USER_KEY); } catch { /* ignore */ }
  try { await run('readwrite', (s) => s.clear()); } catch { /* no store yet */ }
  try { if (typeof caches !== 'undefined') await caches.delete(MEDIA_CACHE); } catch { /* ignore */ }
}
