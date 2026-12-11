/**
 * Student dashboard (Phase 11): progress, what to do next, assessments, milestones and practice
 * trading, from real records only.
 *
 * Layout: five tabs, one visible at a time (?tab= in the URL, so links and Back work).
 *   Overview     first sight only: welcome and Continue, four key figures, Up next, due soon,
 *                tasks and reminders, then a "More for you" row of shortcuts to everything else.
 *   Learning     your path, all courses, learning activity, recent activity, term of the day,
 *                milestones.
 *   Assessments  everything upcoming, quiz performance, recent results and the score trend.
 *   Practice     today's market and the full practice trading analytics (SIMULATED).
 *   Invite & community  the invite link and rewards, and the community (no sidebar page of their own).
 *
 * Data: one request, GET /api/student/dashboard (lib/student-analytics.js, hooks/useStudentDashboard),
 * shared by every tab. The learning range and the activity feed fetch their own slices;
 * notifications are in the header bell only. Totals count active enrollments
 * only (the Phase 8 summary's rules: data.overview mirrors summary.totals). Staff are redirected as
 * before; the dashboard APIs refuse anyone but students.
 */

import { useEffect, useRef, useState } from 'react';
import PracticalTasksCard from '@/components/practical/TasksCard';
import InviteCard from '@/components/student/dashboard/InviteCard';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { Activity, CloudDownload, Gift, LineChart } from 'lucide-react';
import dynamic from 'next/dynamic';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import Sidebar from '@/components/Sidebar';
import LoadingSpinner from '@/components/LoadingSpinner';
import { ChartSkeleton, LoadingStatus, MetricSkeleton, CourseCardSkeleton } from '@/components/loading';
import RemindersPanel from '@/components/RemindersPanel';
import { useAuth } from '@/hooks/useAuth';
import { useStudentDashboard } from '@/hooks/useStudentDashboard';
import { apiClient } from '@/lib/api-client';
import { startEarly } from '@/lib/early-requests';
import {
  ActivityList,
  AssessmentSummary,
  Disclosure,
  ErrorState,
  KeyFigures,
  Milestones,
  MyCourses,
  RecentScores,
  Recommendations,
  Section,
  UpcomingAssessments,
  WelcomeHero,
} from '@/components/student/dashboard/Panels';
import PracticePanel from '@/components/student/dashboard/PracticePanel';
import MarketNow from '@/components/student/dashboard/MarketNow';
import YourPath from '@/components/student/dashboard/YourPath';
import { CommunityCard, TermOfDay } from '@/components/student/dashboard/LearningExtras';
import { ActivityFeed, LearningActivity } from '@/components/student/dashboard/Live';

// Charts render on the client only (recharts measures the DOM).
const chartLoading = () => <ChartSkeleton />;
const LearningActivityChart = dynamic(() => import('@/components/student/dashboard/Charts').then((m) => m.LearningActivityChart), { ssr: false, loading: chartLoading });
const ScoreTrendChart = dynamic(() => import('@/components/student/dashboard/Charts').then((m) => m.ScoreTrendChart), { ssr: false, loading: chartLoading });
const PerformanceChart = dynamic(() => import('@/components/student/dashboard/Charts').then((m) => m.PerformanceChart), { ssr: false, loading: chartLoading });
const OutcomeChart = dynamic(() => import('@/components/student/dashboard/Charts').then((m) => m.OutcomeChart), { ssr: false, loading: chartLoading });
const InstrumentChart = dynamic(() => import('@/components/student/dashboard/Charts').then((m) => m.InstrumentChart), { ssr: false, loading: chartLoading });

interface UpcomingConsultation {
  _id: string;
  topic: string;
  lifecycle: string;
  startsAt?: string | null;
}

type Tab = 'overview' | 'learning' | 'assessments' | 'practice' | 'community';
const TABS: Array<[Tab, string]> = [['overview', 'Overview'], ['learning', 'Learning'], ['assessments', 'Assessments'], ['practice', 'Practice'], ['community', 'Invite & community']];
const isTab = (value: unknown): value is Tab => typeof value === 'string' && TABS.some(([id]) => id === value);
/** How much of each list the overview shows; the rest is one tab or one disclosure away. */
const OVERVIEW_LIMITS = { recommendations: 3, upcoming: 3, activity: 4 };

export default function Dashboard() {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const router = useRouter();
  const isStudent = Boolean(isAuthenticated && user?.role === 'student');
  const { data, loading, refreshing, error, refetch } = useStudentDashboard(isStudent);
  const [consultations, setConsultations] = useState<UpcomingConsultation[]>([]);
  const tab: Tab = isTab(router.query.tab) ? router.query.tab : 'overview';

  // After switching tabs, bring the new tab's top into view when the reader had scrolled past the
  // tabs (e.g. a "More for you" shortcut at the bottom of the overview): otherwise a shorter tab
  // leaves them looking at the footer. The tab bar itself is sticky and always reports itself on
  // screen, so the scroll target is a plain marker just above it.
  const scrollAfterSwitch = useRef(false);
  const openTab = (next: Tab) => {
    const query = { ...router.query };
    if (next === 'overview') delete query.tab;
    else query.tab = next;
    scrollAfterSwitch.current = true;
    void router.push({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };
  useEffect(() => {
    if (!scrollAfterSwitch.current) return;
    scrollAfterSwitch.current = false;
    const marker = document.getElementById('dashboard-tabs-top');
    if (!marker) return;
    // Below the fixed header (4rem) plus a little air: only scroll when the marker is above that.
    if (marker.getBoundingClientRect().top < 72) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      marker.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
  }, [tab]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
      return;
    }
    if (!authLoading && isAuthenticated && user) {
      if (user.role === 'instructor') {
        if (user.status && user.status !== 'approved') {
          if (user.status === 'pending') {
            alert('Your registration is pending approval. Please wait for Super Admin approval before accessing your dashboard.');
          } else if (user.status === 'rejected') {
            alert('Your registration has been rejected. Please contact support for more information.');
          }
          router.push('/login');
          return;
        }
        router.push('/instructor/dashboard');
        return;
      }
      if (user.role === 'admin' || user.role === 'superadmin') {
        if (user.role === 'admin' && user.status && user.status !== 'approved') {
          if (user.status === 'pending') {
            alert('Your registration is pending approval. Please wait for Super Admin approval before accessing your dashboard.');
          } else if (user.status === 'rejected') {
            alert('Your registration has been rejected. Please contact support for more information.');
          }
          router.push('/login');
          return;
        }
        router.push('/admin');
      }
    }
  }, [isAuthenticated, authLoading, user, router]);

  // The overview's tasks card and reminders render only once the dashboard data is in, so their
  // requests started a full round trip late. Start them now, alongside the dashboard's own load.
  useEffect(() => {
    if (!isStudent || tab !== 'overview') return;
    startEarly('/practical-tasks?group=todo', user?.id);
    startEarly('/reminders?upcoming=true', user?.id);
  }, [isStudent, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isStudent) return;
    apiClient.get<UpcomingConsultation[]>('/consultations/requests')
      .then((rows) => {
        const upcoming = (Array.isArray(rows) ? rows : []).filter((row) => {
          if (!row.startsAt) return false;
          if (!['CONFIRMED', 'PENDING_CONFIRMATION', 'RESCHEDULE_REQUESTED'].includes(row.lifecycle)) return false;
          return new Date(row.startsAt).getTime() > Date.now() - 60 * 60 * 1000;
        });
        setConsultations(upcoming.slice(0, 3));
      })
      .catch(() => setConsultations([]));
  }, [isStudent]);

  if (authLoading || !isAuthenticated || !user || user.role !== 'student') {
    return <LoadingSpinner message="Checking your session" fullScreen />;
  }

  const firstName = user.name?.split(' ')[0] || null;
  const level = user.learningLevel || (user as { studentDetails?: { tradingLevel?: string } }).studentDetails?.tradingLevel;
  const levelChip = level ? (
    <span className="chip chip-brand !px-3 !py-1 text-xs">Level · {level}</span>
  ) : (
    <Link href="/onboarding" className="chip !px-3 !py-1 text-xs hover:border-primary-400 hover:text-ink">Set your level</Link>
  );

  const shell = (content: React.ReactNode) => (
    <div className="min-h-screen flex flex-col overflow-hidden">
      <Header />
      <div className="flex flex-1 relative overflow-hidden lg:items-start">
        <Sidebar navBadges={data ? { Assessments: data.upcoming.total } : undefined} />
        {/* lx-dash: the landing page's "Orbit" design language (styles/landing.css). */}
        <main className="lx-dash mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-20 sm:px-6 lg:px-10 lg:pt-10">{content}</main>
      </div>
      <Footer />
    </div>
  );

  if (loading) {
    return shell(
      <div data-testid="dashboard-loading">
        <p className="lx-kicker mb-3">Learning home</p>
        <h1 className="lx-serif text-[2rem] leading-[1.12] text-ink sm:text-[2.75rem]">{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</h1>
        <div className="mt-8 space-y-8">
          <LoadingStatus label="Loading your dashboard" />
          <MetricSkeleton count={4} />
          <CourseCardSkeleton count={2} />
        </div>
      </div>
    );
  }

  if (!data) {
    return shell(
      <div className="lx-card p-6 sm:p-10" data-testid="dashboard-error">
        <p className="lx-kicker">Learning home</p>
        <h1 className="lx-serif mt-4 text-[1.75rem] leading-[1.2] text-ink sm:text-4xl">Progress could not be loaded</h1>
        <p className="page-lede">{error || 'Your dashboard is unavailable right now.'} Your enrollments and results are unchanged. Try again before treating this as an empty record.</p>
        <button type="button" onClick={() => void refetch()} className="lx-btn lx-btn-primary mt-6">Try again</button>
      </div>
    );
  }

  const t = data.trading;
  const milestonesReached = data.milestones.filter((m) => m.achieved).length;
  const recentEvents = data.activity.events.slice(0, OVERVIEW_LIMITS.activity);
  const extras = consultations.length > 0;
  // The overview's "More for you" row: everything that is not needed at first sight.
  const practiceHint = t.hasAccount && t.overview ? 'Your desk and today’s market' : 'Market now · open the desk';
  const shortcuts: Array<{ key: string; Icon: typeof Gift; label: string; hint: string; onClick?: () => void; href?: string }> = [
    { key: 'invite', Icon: Gift, label: 'Invite friends', hint: 'Earn points and a badge', onClick: () => openTab('community') },
    { key: 'saved', Icon: CloudDownload, label: 'Saved lessons', hint: 'Read without a connection', href: '/saved' },
    { key: 'practice', Icon: LineChart, label: 'Practice & market', hint: practiceHint, onClick: () => openTab('practice') },
    { key: 'learning', Icon: Activity, label: 'Activity & term', hint: `Recent work${milestonesReached ? ` · ${milestonesReached} ${milestonesReached === 1 ? 'milestone' : 'milestones'}` : ''}`, onClick: () => openTab('learning') },
  ];

  return shell(
    <div className="space-y-8">
      {/* Phones and tablets: the bottom bar is the tab bar, so the welcome card belongs to Home and
          the other tabs open on their own heading. Desktop shows the welcome card above every tab. */}
      <div className={tab === 'overview' ? '' : 'hidden lg:block'}>
        <WelcomeHero data={data} fallbackName={firstName} levelChip={levelChip} />
      </div>
      {tab !== 'overview' && (
        <header className="lg:hidden" data-testid="dashboard-mobile-heading">
          <p className="lx-kicker">Learning home</p>
          <h1 className="lx-serif mt-2 text-[1.9rem] leading-[1.12] text-ink">{TABS.find(([id]) => id === tab)?.[1]}</h1>
        </header>
      )}

      {/* Tabs (desktop): sticky below the header. Below lg the bottom navigation bar replaces them. */}
      <div id="dashboard-tabs-top" aria-hidden className="scroll-mt-[4.5rem]" />
      <div id="dashboard-tabs" className="sticky top-16 z-20 !mt-0 hidden scroll-mt-24 py-1 lg:block">
        <div role="tablist" aria-label="Dashboard" className="lx-seg min-w-max bg-[var(--fo-glass-bar)] backdrop-blur-xl">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => openTab(id)}
              className="!min-h-[2.625rem] !px-5"
            >
              {label}
              {id === 'assessments' && data.upcoming.total > 0 && <span className="ml-1.5 rounded-full bg-[var(--fo-brand)] px-1.5 py-px text-2xs font-semibold text-[#140a02] num">{data.upcoming.total}</span>}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorState text={`${error} Showing what was loaded before.`} onRetry={() => void refetch()} />}
      {refreshing && <LoadingStatus label="Updating your dashboard" compact />}

      {tab === 'overview' && (
        <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className="space-y-8 animate-fade-in-fast">
          {/* First sight: where you stand, what to do next, what is due, what is set for you. */}
          <KeyFigures overview={data.overview} weekMinutes={data.learning.recentMinutes} />

          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0 space-y-8">
              <Section title="Up next">
                {/* The hero already offers Continue, so it is not repeated here. */}
                <Recommendations items={data.recommendations} limit={OVERVIEW_LIMITS.recommendations} exclude={data.continue ? ['resume', 'unlock'] : []} />
              </Section>

              <Section title="Due soon" action={data.upcoming.total > 0 ? <button type="button" onClick={() => openTab('assessments')} className="btn btn-ghost btn-sm">All assessments</button> : undefined}>
                <UpcomingAssessments upcoming={data.upcoming} limit={OVERVIEW_LIMITS.upcoming} onViewAll={() => openTab('assessments')} />
              </Section>
            </div>

            <aside className="space-y-4" aria-label="Tasks and reminders">
              <PracticalTasksCard earlyFor={user.id} />
              <Disclosure title={extras ? 'Reminders and consultations' : 'Reminders'} hint={extras ? `${consultations.length} upcoming` : undefined} defaultOpen testId="reminders-disclosure">
                {extras && (
                  <ul className="mb-4 divide-y divide-[var(--fo-line)]">
                    {consultations.map((booking) => (
                      <li key={booking._id} className="flex items-center justify-between gap-4 py-2.5">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">{booking.topic}</span>
                          <span className="block text-xs text-ink-subtle">{booking.startsAt ? new Date(booking.startsAt).toLocaleString() : ''}</span>
                        </span>
                        <Link href="/consultations" className="shrink-0 text-sm font-semibold text-primary-600 dark:text-primary-400">Open</Link>
                      </li>
                    ))}
                  </ul>
                )}
                <RemindersPanel earlyFor={user.id} />
              </Disclosure>
            </aside>
          </div>

          {/* Everything else, one tap away: each shortcut opens the tab or page where it lives. */}
          <nav aria-label="More on your dashboard" data-testid="overview-shortcuts">
            <h2 className="section-title mb-3">More for you</h2>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {shortcuts.map(({ key, Icon, label, hint, onClick, href }) => {
                const inner = (
                  <>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-tint text-primary-600 dark:text-primary-400"><Icon className="h-[1.125rem] w-[1.125rem]" aria-hidden /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-snug text-ink">{label}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-ink-subtle">{hint}</span>
                    </span>
                  </>
                );
                const cls = 'lx-card flex h-full w-full flex-col items-start gap-2.5 p-3.5 text-left transition-colors hover:border-primary-400/60 sm:flex-row sm:items-center sm:gap-3';
                return (
                  <li key={key}>
                    {href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      )}

      {tab === 'learning' && (
        <div role="tabpanel" id="panel-learning" aria-labelledby="tab-learning" className="space-y-8 animate-fade-in-fast">
          {/* The landing page's method, filled in with this student's own progress. */}
          <YourPath data={data} />
          <Section title="My courses" action={<Link href="/courses" className="btn btn-ghost btn-sm">Course library</Link>}>
            <MyCourses courses={data.courses} />
          </Section>
          <Section title="Learning activity">
            <LearningActivity initial={data.learning.series} Chart={LearningActivityChart} />
          </Section>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <section aria-labelledby="learning-activity-feed" className="min-w-0 space-y-3">
              <h2 id="learning-activity-feed" className="section-title">Recent activity</h2>
              <div className="lx-card p-5">
                <ActivityList events={recentEvents} />
              </div>
              {data.activity.events.length > OVERVIEW_LIMITS.activity && (
                <Disclosure title="More activity" testId="more-activity">
                  <ActivityFeed initial={data.activity.events} hasMore={data.activity.hasMore} />
                </Disclosure>
              )}
            </section>
            <TermOfDay generatedAt={data.generatedAt} />
          </div>
          <Disclosure title="Milestones" hint={`${milestonesReached} of ${data.milestones.length} reached`} testId="milestones-disclosure">
            <Milestones items={data.milestones} />
          </Disclosure>
        </div>
      )}

      {tab === 'assessments' && (
        <div role="tabpanel" id="panel-assessments" aria-labelledby="tab-assessments" className="space-y-8 animate-fade-in-fast">
          <Section title="Upcoming quizzes and assignments">
            <UpcomingAssessments upcoming={data.upcoming} />
          </Section>
          <Section title="Quiz performance" action={<Link href="/progress" className="btn btn-ghost btn-sm">Full history</Link>}>
            <AssessmentSummary a={data.assessments} retakes={data.upcoming.retakes} showRecent={false} />
          </Section>
          {data.assessments.attempts > 0 && (
            <div className="space-y-3">
              <Disclosure title="Recent results" hint={`last ${data.assessments.recent.length}`} defaultOpen testId="recent-results-disclosure">
                <RecentScores a={data.assessments} />
              </Disclosure>
              {data.assessments.trend.length > 1 && (
                <Disclosure title="Score trend" hint={`last ${data.assessments.trend.length} attempts`} testId="score-trend-disclosure">
                  <ScoreTrendChart trend={data.assessments.trend} />
                </Disclosure>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'practice' && (
        <div role="tabpanel" id="panel-practice" aria-labelledby="tab-practice" className="space-y-6 animate-fade-in-fast">
          <MarketNow />
          <Section title="Practice trading" action={<Link href="/student-dashboard" className="btn btn-secondary btn-sm">Open practice desk</Link>}>
            <PracticePanel
              trading={t}
              charts={{
                performance: <PerformanceChart series={t.performance.series} />,
                outcome: <OutcomeChart wins={t.performance.wins} losses={t.performance.losses} breakeven={t.performance.breakeven} />,
                instrument: <InstrumentChart rows={t.performance.byInstrument} />,
              }}
            />
          </Section>
        </div>
      )}

      {tab === 'community' && (
        <div role="tabpanel" id="panel-community" aria-labelledby="tab-community" className="space-y-8 animate-fade-in-fast">
          {/* Inviting friends and the community: no page of their own in the sidebar, so they live here. */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <InviteCard />
            <CommunityCard />
          </div>
        </div>
      )}
    </div>
  );
}
