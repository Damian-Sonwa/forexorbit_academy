/**
 * The course page as visitors and search engines see it (pages/courses/[id].tsx, signed out).
 * Server-rendered from lib/public-course.js: the course's own description, objectives and outline
 * (titles only), the price (lib/course-price.js, the one price checkout charges; free for a course
 * whose every lesson is free), with sign-up, the free preview and related courses. Signed-in students get the
 * member view with their lessons, progress and enrolment instead.
 */
import Link from 'next/link';
import { BookOpen, ChevronRight, FileText, Lock } from 'lucide-react';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import CourseHeroCover from '@/components/CourseHeroCover';
import CourseIntro from '@/components/course/CourseIntro';
import { difficultyChip } from '@/lib/difficulty-style';
import { loginHref, signupHref } from '@/lib/login-redirect';
import type { PublicCourse } from '@/lib/public-course';
import { COURSE_PRICE_LABEL, CUSTOMER_PAYS_PAYSTACK_FEES } from '@/lib/course-price';

const titleCase = (s: string) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export default function PublicCourseView({ course }: { course: PublicCourse }) {
  const coursePath = `/courses/${course.slug}`;
  const previewPath = `${coursePath}/preview`;
  const signup = `${signupHref(coursePath)}&role=student`;
  const level = course.difficulty ? titleCase(course.difficulty) : '';
  const category = course.category ? titleCase(course.category) : '';
  const difficultyKey = (['beginner', 'intermediate', 'advanced'].includes(course.difficulty) ? course.difficulty : 'beginner') as 'beginner' | 'intermediate' | 'advanced';
  const multiModule = course.modules.length > 1 || Boolean(course.modules[0]?.title);

  return (
    <div className="flex min-h-screen flex-col" data-testid="public-course">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-20 sm:px-6 lg:px-10 lg:pt-8">
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-ink-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href="/" className="hover:text-ink">Home</Link></li>
            <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>
            <li><Link href="/courses" className="hover:text-ink">Courses</Link></li>
            <li aria-hidden><ChevronRight className="h-3.5 w-3.5" /></li>
            <li aria-current="page" className="min-w-0 truncate text-ink">{course.title}</li>
          </ol>
        </nav>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
          <div className="lg:col-span-2">
            <div className="panel-hero mb-6">
              <CourseHeroCover
                course={{ id: course.id, title: course.title, thumbnail: course.thumbnail }}
                title={course.title}
                priority
                chips={<>
                  {level && <span className={`chip backdrop-blur-md ${difficultyChip(difficultyKey)}`}>{level}</span>}
                  {course.free && <span className="chip chip-brand backdrop-blur-md">Free course</span>}
                  {category && <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">{category}</span>}
                </>}
              />
              <div className="p-5 pt-2 sm:p-7 sm:pt-3">
                <div className="mb-5">
                  <CourseIntro summary={course.summaryText} objectives={course.objectives} prerequisites={course.prerequisites} estimatedHours={course.estimatedHours} lessons={course.lessonCount} />
                </div>
                {course.descriptionParagraphs.length > 0 && (
                  <section aria-labelledby="about-course" className="text-base leading-relaxed text-ink-muted">
                    <h2 id="about-course" className="mb-2 font-display text-base font-semibold text-ink">About this course</h2>
                    {course.descriptionParagraphs.map((p, i) => <p key={i} className="mb-3">{p}</p>)}
                  </section>
                )}
              </div>
            </div>

            {course.modules.length > 0 && (
              <section className="card rounded-2xl p-5 sm:p-7" aria-labelledby="outline-heading">
                <p className="page-kicker">Curriculum</p>
                <h2 id="outline-heading" className="mb-5 mt-2 section-title !text-xl">Course outline</h2>
                <div className="space-y-5">
                  {course.modules.map((m, mi) => (
                    <div key={mi}>
                      {multiModule && m.title && <h3 className="pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-subtle">{m.title}</h3>}
                      <ol className="space-y-2">
                        {m.lessons.map((lesson, li) => {
                          return (
                            <li key={li} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-1 px-4 py-3">
                              <span className="min-w-0 text-sm font-medium text-ink">{lesson.title}</span>
                              {lesson.preview ? (
                                <Link href={previewPath} className="chip chip-brand shrink-0 whitespace-nowrap">Free preview</Link>
                              ) : course.free ? (
                                // A free course: every lesson opens with a free account, nothing is locked.
                                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-ink-subtle">Free</span>
                              ) : (
                                <Lock className="h-4 w-4 shrink-0 text-ink-subtle" aria-label="Unlocked with the full course" />
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside>
            <div className="card panel-instrument sticky top-20 p-5 sm:p-6">
              <div className="mb-5 border-b border-line pb-5" data-testid="public-course-price">
                <p className="readout-label">Price</p>
                {course.free ? (
                  <>
                    <p className="mt-1 font-display text-3xl font-semibold text-ink">Free</p>
                    <p className="mt-1 text-sm text-ink-muted">Every lesson, quizzes included, with a free account.</p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 font-display text-3xl font-semibold text-ink"><span className="num">{COURSE_PRICE_LABEL}</span></p>
                    <p className="mt-1 text-sm text-ink-muted">
                      One payment unlocks every lesson in this course. No subscription.{CUSTOMER_PAYS_PAYSTACK_FEES ? ' Paystack adds its service fee at checkout.' : ''}
                    </p>
                  </>
                )}
              </div>
              <dl className="grid grid-cols-3 gap-3 lg:grid-cols-1 lg:gap-4">
                <div>
                  <dt className="readout-label">Category</dt>
                  <dd className="mt-1 font-semibold text-ink">{category || 'Forex'}</dd>
                </div>
                <div>
                  <dt className="readout-label">Level</dt>
                  <dd className="mt-1 font-semibold text-ink">{level || 'All levels'}</dd>
                </div>
                <div>
                  <dt className="readout-label">Lessons</dt>
                  <dd className="mt-1 font-semibold text-ink">{course.lessonCount} lesson{course.lessonCount === 1 ? '' : 's'}</dd>
                </div>
              </dl>
              <div className="mt-5 space-y-3 border-t border-line pt-5">
                <Link href={signup} className="btn btn-primary w-full py-3 text-base" data-testid="public-course-signup">
                  {course.free ? 'Create a free account to start' : 'Create an account to enroll'}
                </Link>
                <Link href={loginHref(coursePath)} className="block text-center text-sm font-semibold text-ink-muted hover:text-ink">Already have an account? Sign in</Link>
                {course.previewLessonTitle && (
                  <Link href={previewPath} className="mt-2 flex items-start gap-2.5 rounded-xl border border-line bg-surface-2 p-3 text-sm text-ink hover:border-line-strong" data-testid="public-course-preview">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" aria-hidden />
                    <span>Read a free lesson: <strong className="font-semibold">{course.previewLessonTitle}</strong></span>
                  </Link>
                )}
                {!course.free && (
                  <p className="text-xs leading-relaxed text-ink-subtle">
                    Enrolling is free, and free preview lessons stay open. You pay only to unlock the full course. <Link href="/pricing" className="underline underline-offset-2 hover:text-ink">See pricing and refunds</Link>
                  </p>
                )}
              </div>
            </div>
          </aside>
        </div>

        {course.related.length > 0 && (
          <section className="mt-10" aria-labelledby="related-heading">
            <h2 id="related-heading" className="section-title !text-xl">More forex courses</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {course.related.map((r) => (
                <li key={r.id}>
                  <Link href={`/courses/${r.slug}`} className="card flex h-full items-start gap-3 rounded-2xl p-4 transition-colors hover:border-line-strong">
                    <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-primary-500" aria-hidden />
                    <span>
                      <span className="block font-semibold text-ink">{r.title}</span>
                      {r.difficulty && <span className="mt-1 block text-xs text-ink-muted">{titleCase(r.difficulty)}{r.category ? ` · ${titleCase(r.category)}` : ''}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm"><Link href="/courses" className="font-semibold text-primary-600 hover:underline dark:text-primary-400">See every course</Link></p>
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
