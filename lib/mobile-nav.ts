/**
 * Mobile navigation (phones and tablets, below the `lg` breakpoint): a fixed bottom bar with four
 * primary destinations per role plus "More", which opens a sheet with every other destination the
 * role already has (components/MobileNav.tsx). Desktop keeps the sidebar (components/Sidebar.tsx)
 * and the in-page area navigation.
 *
 * Only existing routes are listed. Between them, the bar and the sheet reach every destination of
 * the role's desktop sidebar and of its portal navigation (instructor PortalNav, admin AdminNav),
 * which are hidden on small screens; tests/mobile-nav.test.js checks that nothing was dropped and
 * that no role sees another role's destinations. Pages still enforce access on the server.
 */

export type NavRoute = { pathname: string; query: Record<string, string | string[] | undefined> };
export type NavIcon =
  | 'home' | 'learning' | 'assessments' | 'practice' | 'overview' | 'courses' | 'students' | 'grading'
  | 'users' | 'inbox' | 'approvals' | 'progress' | 'saved' | 'ai' | 'invite' | 'community' | 'leaderboard'
  | 'certificates' | 'announcements' | 'consultation' | 'payments' | 'tasks' | 'activity' | 'profile'
  | 'moderation' | 'analytics' | 'calendar' | 'reports' | 'settings' | 'finance' | 'audit' | 'dashboard';

export type PrimaryItem = { key: string; label: string; href: string; icon: NavIcon; match: (r: NavRoute) => boolean; badgeKey?: string; /** Shown on phones narrower than 360px. */ short?: string };
export type MoreItem = { label: string; href: string; icon: NavIcon };
export type MoreGroup = { title: string; items: MoreItem[] };
export type RoleNav = { primary: PrimaryItem[]; more: MoreGroup[] };

const q = (r: NavRoute, key: string) => (Array.isArray(r.query[key]) ? (r.query[key] as string[])[0] : (r.query[key] as string | undefined));
const on = (r: NavRoute, path: string) => r.pathname === path;
const under = (r: NavRoute, path: string) => r.pathname === path || r.pathname.startsWith(`${path}/`);
const dashTab = (r: NavRoute) => (on(r, '/dashboard') ? q(r, 'tab') || 'overview' : null);
const adminTab = (r: NavRoute) => (on(r, '/admin') ? q(r, 'tab') || null : undefined);

// ----------------------------------------------------------------------------------- Student
// The four primary destinations are the student dashboard's own areas, so on a phone the bar *is*
// the dashboard's tab bar (the horizontal tab strip is hidden there).
const STUDENT: RoleNav = {
  primary: [
    { key: 'home', label: 'Home', href: '/dashboard', icon: 'home', match: (r) => dashTab(r) === 'overview' },
    { key: 'learning', label: 'Learning', href: '/dashboard?tab=learning', icon: 'learning', match: (r) => dashTab(r) === 'learning' || under(r, '/courses') || on(r, '/progress') || on(r, '/saved') },
    { key: 'assessments', label: 'Assessments', short: 'Tests', href: '/dashboard?tab=assessments', icon: 'assessments', badgeKey: 'Assessments', match: (r) => dashTab(r) === 'assessments' },
    { key: 'practice', label: 'Practice', href: '/dashboard?tab=practice', icon: 'practice', match: (r) => dashTab(r) === 'practice' || under(r, '/student-dashboard') || on(r, '/demo-trading') },
  ],
  more: [
    { title: 'Learn', items: [
      { label: 'My Courses', href: '/courses', icon: 'courses' },
      { label: 'Progress', href: '/progress', icon: 'progress' },
      { label: 'Saved lessons', href: '/saved', icon: 'saved' },
    ] },
    { title: 'Practice', items: [
      { label: 'Practice desk', href: '/student-dashboard', icon: 'practice' },
      { label: 'AI Assistant', href: '/ai-assistant', icon: 'ai' },
    ] },
    { title: 'Community', items: [
      { label: 'Invite friends', href: '/dashboard?tab=community', icon: 'invite' },
      { label: 'Community', href: '/community', icon: 'community' },
      { label: 'Leaderboard', href: '/leaderboard', icon: 'leaderboard' },
      { label: 'Certificates', href: '/certificates', icon: 'certificates' },
      { label: 'Announcements', href: '/announcements', icon: 'announcements' },
      { label: 'Expert Consultation', href: '/consultations', icon: 'consultation' },
    ] },
    { title: 'Account', items: [
      { label: 'Payments', href: '/payments', icon: 'payments' },
    ] },
  ],
};

// -------------------------------------------------------------------------------- Instructor
const INSTRUCTOR: RoleNav = {
  primary: [
    { key: 'overview', label: 'Overview', href: '/instructor/overview', icon: 'overview', match: (r) => on(r, '/instructor/overview') },
    { key: 'courses', label: 'Courses', href: '/instructor/dashboard?section=courses', icon: 'courses', match: (r) => on(r, '/instructor/dashboard') || under(r, '/instructor/courses') || on(r, '/instructor/lessons') || on(r, '/instructor/quizzes') },
    { key: 'students', label: 'Students', href: '/instructor/students', icon: 'students', match: (r) => under(r, '/instructor/students') },
    { key: 'grading', label: 'Grading', href: '/instructor/grading', icon: 'grading', badgeKey: 'Grading', match: (r) => on(r, '/instructor/grading') || under(r, '/instructor/assignments') },
  ],
  more: [
    { title: 'Teach', items: [
      { label: 'Dashboard', href: '/instructor/dashboard', icon: 'dashboard' },
      { label: 'Practical tasks', href: '/instructor/practical-tasks', icon: 'tasks' },
      { label: 'Demo Tasks', href: '/instructor/demo-tasks', icon: 'tasks' },
    ] },
    { title: 'Insights', items: [
      { label: 'Teaching activity', href: '/instructor/activity', icon: 'activity' },
      { label: 'Progress', href: '/progress', icon: 'progress' },
      { label: 'Certificates', href: '/certificates', icon: 'certificates' },
    ] },
    { title: 'Community', items: [
      { label: 'Announcements', href: '/announcements', icon: 'announcements' },
      { label: 'Community', href: '/community', icon: 'community' },
      { label: 'Moderation', href: '/community/moderation', icon: 'moderation' },
      { label: 'Consultation availability', href: '/consultations/expert', icon: 'consultation' },
    ] },
    { title: 'Account', items: [
      { label: 'Teaching profile', href: '/instructor/profile', icon: 'profile' },
    ] },
  ],
};

// ------------------------------------------------------------------------------------ Admins
const adminUsers = (r: NavRoute) => under(r, '/admin/users') || adminTab(r) === 'users';
const adminCourses = (r: NavRoute) => on(r, '/admin/courses') || adminTab(r) === 'courses';

const ADMIN_OPERATIONS: MoreItem[] = [
  { label: 'Dashboard', href: '/admin', icon: 'dashboard' },
  { label: 'Instructors', href: '/admin/users?role=instructor', icon: 'students' },
  { label: 'Instructor management', href: '/admin?tab=instructors', icon: 'students' },
  { label: 'User management', href: '/admin?tab=users', icon: 'users' },
  { label: 'Course management', href: '/admin?tab=courses', icon: 'courses' },
  { label: 'Enrollments', href: '/admin/enrollments', icon: 'learning' },
  { label: 'Video credits', href: '/admin/video-credits', icon: 'courses' },
  { label: 'Certificates', href: '/admin?tab=certificates', icon: 'certificates' },
  { label: 'Analytics', href: '/admin?tab=analytics', icon: 'analytics' },
  { label: 'Upcoming classes', href: '/admin?tab=classes', icon: 'calendar' },
  { label: 'Reports', href: '/admin/reports', icon: 'reports' },
  { label: 'Settings', href: '/admin/settings', icon: 'settings' },
];
const ADMIN_COMMUNICATION: MoreItem[] = [
  { label: 'Announcements', href: '/announcements', icon: 'announcements' },
  { label: 'Community', href: '/community', icon: 'community' },
  { label: 'Moderation', href: '/community/moderation', icon: 'moderation' },
  { label: 'Communication ops', href: '/admin/communication', icon: 'analytics' },
];
const ADMIN_CONSULTATIONS: MoreItem[] = [
  { label: 'Consultation requests', href: '/admin?tab=consultations', icon: 'consultation' },
  { label: 'Consultation availability', href: '/consultations/expert', icon: 'consultation' },
];

const ADMIN: RoleNav = {
  primary: [
    { key: 'overview', label: 'Overview', href: '/admin/overview', icon: 'overview', match: (r) => on(r, '/admin/overview') || (on(r, '/admin') && !q(r, 'tab')) },
    { key: 'users', label: 'Users', href: '/admin/users', icon: 'users', match: adminUsers },
    { key: 'courses', label: 'Courses', href: '/admin/courses', icon: 'courses', match: adminCourses },
    { key: 'inbox', label: 'Inbox', href: '/admin/inbox', icon: 'inbox', match: (r) => on(r, '/admin/inbox') },
  ],
  more: [
    { title: 'Operations', items: ADMIN_OPERATIONS },
    { title: 'Communication', items: ADMIN_COMMUNICATION },
    { title: 'Consultations', items: ADMIN_CONSULTATIONS },
  ],
};

// Super Admin: approvals are the daily decision, so they take a primary place; courses move to More.
const SUPERADMIN: RoleNav = {
  primary: [
    ADMIN.primary[0],
    { key: 'approvals', label: 'Approvals', href: '/admin?tab=approvals', icon: 'approvals', match: (r) => adminTab(r) === 'approvals' },
    ADMIN.primary[1],
    ADMIN.primary[3],
  ],
  more: [
    { title: 'Operations', items: [{ label: 'Courses', href: '/admin/courses', icon: 'courses' }, ...ADMIN_OPERATIONS] },
    { title: 'Finance', items: [
      { label: 'Payments', href: '/admin/payments', icon: 'payments' },
      { label: 'Course Purchases', href: '/admin/purchases', icon: 'finance' },
      { label: 'Course Access', href: '/admin/course-access', icon: 'users' },
      { label: 'Refunds', href: '/admin/refunds', icon: 'payments' },
      { label: 'Reconciliation', href: '/admin/reconciliation', icon: 'reports' },
      { label: 'Audit log', href: '/admin/audit', icon: 'audit' },
    ] },
    { title: 'Communication', items: ADMIN_COMMUNICATION },
    { title: 'Consultations', items: [...ADMIN_CONSULTATIONS, { label: 'Consultation Admin', href: '/consultations/admin', icon: 'consultation' }] },
  ],
};

export function mobileNavFor(role: string | undefined | null): RoleNav {
  if (role === 'superadmin') return SUPERADMIN;
  if (role === 'admin') return ADMIN;
  if (role === 'instructor') return INSTRUCTOR;
  return STUDENT;
}

/** Whether a "More" link is the page being shown (path, plus the query it names, if any). */
export function moreItemActive(href: string, r: NavRoute): boolean {
  const [path, search = ''] = href.split('?');
  if (r.pathname !== path) return false;
  const want = new URLSearchParams(search);
  if (![...want.keys()].length) {
    // A bare /admin or /dashboard link is active only on that page's default view.
    return (path === '/admin' || path === '/dashboard') ? !q(r, 'tab') : true;
  }
  return [...want.entries()].every(([k, v]) => q(r, k) === v);
}

/** Pages where the bar steps aside while reading (it returns on scroll up and at the end). */
export function isReadingRoute(pathname: string): boolean {
  return pathname === '/courses/[id]/lessons/[lessonId]';
}
