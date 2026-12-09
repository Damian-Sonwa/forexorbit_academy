/**
 * "Your path" on the student dashboard: the landing page's four steps (Understand, Practise, Get
 * reviewed, Track), filled in from the student's own dashboard data. No thresholds are invented:
 * a step is reached once there is real activity in it, and "you are here" is the first step not
 * yet reached (or the last one, once all are).
 */

import type { StudentDashboard } from '@/lib/student-analytics';

export interface PathStep {
  id: 'understand' | 'practise' | 'reviewed' | 'track';
  n: string;
  title: string;
  /** The student's real figure for this step. */
  figure: string;
  reached: boolean;
  href: string;
  action: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function learningPath(data: Pick<StudentDashboard, 'overview' | 'continue' | 'trading' | 'milestones'>): { steps: PathStep[]; current: number } {
  const o = data.overview;
  const p = data.trading.performance;
  const r = data.trading.reviews;
  const achieved = data.milestones.filter((m) => m.achieved).length;

  const steps: PathStep[] = [
    {
      id: 'understand',
      n: '01',
      title: 'Understand',
      figure: o.totalLessons ? `${o.completedLessons} of ${plural(o.totalLessons, 'lesson')}` : 'No course yet',
      reached: o.completedLessons > 0,
      href: data.continue?.href || '/courses',
      action: data.continue ? 'Next lesson' : 'Choose a course',
    },
    {
      id: 'practise',
      n: '02',
      title: 'Practise',
      figure: p.closedTrades ? `${plural(p.closedTrades, 'practice trade')} closed` : 'No practice trade yet',
      reached: p.closedTrades > 0,
      href: '/student-dashboard',
      action: 'Open the desk',
    },
    {
      id: 'reviewed',
      n: '03',
      title: 'Get reviewed',
      figure: r.reviewed || r.pending ? `${r.reviewed} reviewed${r.pending ? `, ${r.pending} waiting` : ''}` : 'No review yet',
      reached: r.reviewed > 0,
      href: '/student-dashboard',
      action: 'See reviews',
    },
    {
      id: 'track',
      n: '04',
      title: 'Track',
      figure: data.milestones.length ? `${achieved} of ${plural(data.milestones.length, 'milestone')}` : 'No milestones yet',
      reached: achieved > 0,
      href: '/dashboard?tab=learning',
      action: 'Milestones',
    },
  ];
  const first = steps.findIndex((s) => !s.reached);
  return { steps, current: first === -1 ? steps.length - 1 : first };
}

/** The glossary term for a given day: the same every time that day, a different one the next. */
export function termIndexFor(isoDate: string, count: number): number {
  const day = Math.floor(Date.parse(isoDate) / 86_400_000);
  if (!Number.isFinite(day) || count <= 0) return 0;
  return ((day % count) + count) % count;
}
