export const MAX_SLUG: number;
export function isValidSlug(value: unknown): value is string;
export function slugify(title: unknown): string;
export function assignSlugs(courses: Array<{ _id?: unknown; id?: unknown; title?: unknown; slug?: unknown }>): Map<string, string>;
export function coursePathSegment(course: { slug?: unknown; id?: unknown; _id?: unknown } | null | undefined): string;
export function publicSlugMap(db: unknown, options: { publicFilter: Record<string, unknown> }): Promise<Map<string, string>>;
export type CourseRef =
  | { kind: 'public'; id: string; slug: string; canonical: boolean }
  | { kind: 'stored'; id: string }
  | { kind: 'id'; id: string };
export function resolveCourseRef(db: unknown, ref: unknown, options: { publicFilter: Record<string, unknown> }): Promise<CourseRef | null>;
export function slugToStore(db: unknown, course: { _id: unknown; title?: unknown; slug?: unknown }, options: { publicFilter: Record<string, unknown> }): Promise<string>;
