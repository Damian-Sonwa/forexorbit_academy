export type PublicCourseLink = { id: string; slug: string; title: string; category: string; difficulty: string; thumbnail: string };

export type PublicCourse = {
  id: string;
  /** Readable URL segment (lib/course-slug.js). */
  slug: string;
  title: string;
  category: string;
  difficulty: string;
  thumbnail: string;
  summaryText: string;
  descriptionParagraphs: string[];
  descriptionText: string;
  objectives: string[];
  prerequisites: string;
  estimatedHours: number | null;
  modules: Array<{ title: string; lessons: Array<{ title: string; preview: boolean }> }>;
  lessonCount: number;
  free: boolean;
  previewLessonTitle: string | null;
  updatedAt: string | null;
  related: PublicCourseLink[];
};

export const RELATED_LIMIT: number;
export function paragraphs(value: unknown): string[];
export function relatedCourses<T extends { id: string; category: string; difficulty: string }>(course: { id: string; category: string; difficulty: string }, others: T[], limit?: number): T[];
export function loadPublicCourse(db: unknown, courseId: string, options: { publicFilter: Record<string, unknown> }): Promise<PublicCourse | null>;
