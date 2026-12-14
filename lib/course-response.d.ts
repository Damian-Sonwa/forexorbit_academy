export const COURSE_RESPONSE_FIELDS: readonly string[];

export function canReadCourseLessons(
  role: string | undefined,
  userId: unknown,
  instructorId: unknown
): boolean;

export function presentCourse(
  course: { [key: string]: any } | null,
  options?: {
    progress?: number;
    enrolled?: boolean;
    completedAt?: Date | string | null;
    owned?: boolean;
    completed?: boolean;
    lessons?: unknown[];
    /** Readable URL segment to report (lib/course-slug.js); else a stored valid slug is used. */
    slug?: string;
  }
): { [key: string]: any };
