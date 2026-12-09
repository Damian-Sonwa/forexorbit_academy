/**
 * Whether a course's cover already shows its name. Instructors design their uploaded covers with
 * the course title on them, so cards do not print the title again over such a cover; the stock
 * catalog photos used when there is no cover (components/CourseCover.tsx) carry no name, so the
 * title is shown over those. Either way the title stays in the page for screen readers.
 */
export function coverCarriesTitle(course: { thumbnail?: string | null }): boolean {
  return typeof course.thumbnail === 'string' && course.thumbnail.trim() !== '';
}
