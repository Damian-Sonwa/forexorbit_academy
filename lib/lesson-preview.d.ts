import type { Block } from './course-content';

export const LESSON_OUTLINE_PROJECTION: Readonly<Record<string, 1>>;
export const LESSON_SUPPORT_PROJECTION: Readonly<Record<string, 1>>;
export const LESSON_BLOCK_PROJECTION: Readonly<Record<string, 1>>;
export const LESSON_LEGACY_PROJECTION: Readonly<Record<string, 1>>;
export function readLessonBodies(db: unknown, ids: unknown[]): Promise<Array<Record<string, any>>>;
export const LESSON_PREVIEW_PROJECTION: Readonly<Record<string, 1>>;
export const MAX_SHARE: number;
export const MIN_LESSON_WORDS: number;
export const MIN_PREVIEW_WORDS: number;
export const TARGET_SHARE: number;

export type LessonPreviewResult =
  | { ok: true; blocks: Block[]; legacyHtml: string; previewWords: number; totalWords: number; endsAfter: string; upcoming: string[] }
  | { ok: false; code: string; reason: string; totalWords: number };

export type PreviewCheck = { lessonId: string; title: string; ok: boolean; code: string | null; reason: string | null; totalWords: number };

export type CoursePreviewBody = {
  course: { id: string; title: string; category: string; difficulty: string; thumbnail: string };
  outline: Array<{ title: string; lessons: Array<{ title: string; preview: boolean }> }>;
  lesson: { id: string; title: string; tagline: string; titleSize: 'standard' | 'large' | 'display'; moduleTitle: string; position: number; total: number };
  preview: { blocks: Block[]; legacyHtml: string; previewWords: number; totalWords: number; upcoming: string[] };
  support: { videos: number; images: number; practice: boolean; quiz: boolean; nextLesson: string | null };
};

export function blockWords(block: Block): number;
export function buildLessonPreview(lesson: Record<string, unknown>): LessonPreviewResult;
export function choosePreview(course: Record<string, any>, lessons: Array<Record<string, any>>):
  | { ok: true; lesson: Record<string, any>; preview: Extract<LessonPreviewResult, { ok: true }>; position: number; total: number; moduleTitle: string; modules: unknown[] }
  | { ok: false; code: string; reason: string; checked: PreviewCheck[] };
export function findPreviewSources(db: unknown, courses: Array<Record<string, any>>): Promise<Map<string, { lessonId: string; lessonTitle: string }>>;
export function previewCandidateIds(course: Record<string, any>, outlineLessons: Array<Record<string, any>>): unknown[];
export function listPublicPreviews(db: unknown, options: { publicFilter: Record<string, unknown>; limit?: number }): Promise<Array<{ courseId: string; lessonTitle: string }>>;
export function loadCoursePreview(db: unknown, courseId: string, options: { publicFilter: Record<string, unknown> }): Promise<{ status: 200; body: CoursePreviewBody } | { status: 404; code?: string }>;
export function presentCoursePreview(course: Record<string, any>, chosen: unknown): CoursePreviewBody;
export function previewCanonicalUrl(courseId: string, env?: Record<string, string | undefined>): string | null;
export function previewDescription(body: CoursePreviewBody): string;
export type PreviewStatus =
  | { setting: { enabled: boolean; lessonId: string | null }; ok: true; lessonId: string; lessonTitle: string; position: number; previewWords: number; totalWords: number; endsAfter: string; upcoming: string[] }
  | { setting: { enabled: boolean; lessonId: string | null }; ok: false; code: string; reason: string; checked: PreviewCheck[] };
export function previewStatus(course: Record<string, any>, lessons: Array<Record<string, any>>): PreviewStatus;
export function previewSetting(course: Record<string, any>): { enabled: boolean; lessonId: string | null };
export function sliceOpsLines(ops: unknown[], keep: number): unknown[];
