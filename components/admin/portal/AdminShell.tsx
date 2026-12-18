/**
 * Admin portal frame (Phase 13): app header and sidebar, the operations navigation and the page
 * heading (AdminFrame). Super Admin-only areas are listed only for the Super Admin; every API enforces the role
 * and the account status on the server regardless of what is shown here.
 */

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import Sidebar from '@/components/Sidebar';
import LoadingSpinner from '@/components/LoadingSpinner';
import HeroContours from '@/components/landing/HeroContours';
import { useAuth } from '@/hooks/useAuth';

export type AdminNavItem = { href: string; label: string; superOnly?: boolean; match: (path: string) => boolean };

export const ADMIN_NAV: AdminNavItem[] = [
  { href: '/admin/overview', label: 'Overview', match: (p) => p === '/admin/overview' },
  { href: '/admin/users', label: 'Users', match: (p) => p.startsWith('/admin/users') },
  { href: '/admin/users?role=instructor', label: 'Instructors', match: () => false },
  { href: '/admin/courses', label: 'Courses', match: (p) => p === '/admin/courses' },
  { href: '/admin/enrollments', label: 'Enrollments', match: (p) => p === '/admin/enrollments' },
  { href: '/admin/video-credits', label: 'Video credits', match: (p) => p === '/admin/video-credits' },
  { href: '/admin/payments', label: 'Payments', superOnly: true, match: (p) => p === '/admin/payments' || p === '/admin/purchases' },
  { href: '/admin/refunds', label: 'Refunds', superOnly: true, match: (p) => p === '/admin/refunds' },
  { href: '/admin/reconciliation', label: 'Reconciliation', superOnly: true, match: (p) => p === '/admin/reconciliation' },
  { href: '/admin/inbox', label: 'Communication Centre', match: (p) => p === '/admin/inbox' },
  { href: '/admin/reports', label: 'Reports', match: (p) => p === '/admin/reports' },
  { href: '/admin/audit', label: 'Audit log', superOnly: true, match: (p) => p === '/admin/audit' },
  { href: '/admin/settings', label: 'Settings', match: (p) => p === '/admin/settings' },
];

const ADMIN_ROLES = new Set(['admin', 'superadmin']);

export function AdminNav({ pathname, role }: { pathname: string; role: string }) {
  const items = ADMIN_NAV.filter((i) => !i.superOnly || role === 'superadmin');
  return (
    <nav aria-label="Platform operations">
      <ul className="flex flex-wrap gap-1 rounded-2xl border border-line bg-[color-mix(in_srgb,var(--fo-surface-2)_80%,transparent)] p-1 backdrop-blur">
        {items.map((item) => {
          const active = item.match(pathname);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? 'page' : undefined} className={`flex min-h-[38px] items-center rounded-xl px-3.5 text-sm font-medium transition-colors ${active ? 'bg-surface-1 text-ink shadow-[0_1px_2px_rgba(15,16,18,0.06),0_0_0_1px_var(--fo-line)]' : 'text-ink-muted hover:bg-surface-1/60 hover:text-ink'}`}>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function AdminShell({ title, lede, actions, superOnly = false, children }: { title: string; lede?: string; actions?: ReactNode; superOnly?: boolean; children: ReactNode }) {
  const { user, isAuthenticated, loading } = useAuth();
  const router = useRouter();
  const allowed = Boolean(user && ADMIN_ROLES.has(user.role) && (!superOnly || user.role === 'superadmin'));

  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) router.replace('/login');
    else if (user && !ADMIN_ROLES.has(user.role)) router.replace('/dashboard');
    else if (user && superOnly && user.role !== 'superadmin') router.replace('/admin/overview');
  }, [loading, isAuthenticated, user, router, superOnly]);

  if (loading || !isAuthenticated || !allowed || !user) return <LoadingSpinner message="Checking your session" fullScreen />;

  return (
    <AdminFrame role={user.role} pathname={router.pathname} title={title} lede={lede} actions={actions}>
      {children}
    </AdminFrame>
  );
}

/**
 * The frame of every admin portal page: app header and sidebar, then a header band in the same
 * design as the dashboard heroes (styles/landing.css, .lx-stage: light in light mode, charcoal in
 * dark mode) holding the page heading, its actions and, from lg up, the operations navigation.
 */
export function AdminFrame({ role, pathname, title, lede, actions, children }: { role: string; pathname: string; title: string; lede?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col overflow-hidden">
      <Header />
      <div className="flex flex-1 relative overflow-hidden lg:items-start">
        <Sidebar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-12 pt-20 sm:px-6 lg:px-10 lg:pt-10">
          <header className="lx-stage relative mb-8 overflow-hidden" data-testid="admin-frame-header">
            <HeroContours />
            <div aria-hidden className="lx-grid lx-grid-quiet pointer-events-none absolute inset-0" />
            <div className="relative p-5 sm:p-7 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="lx-kicker">{role === 'superadmin' ? 'Super Admin' : 'Admin'} · Platform operations</p>
                  <h1 className="lx-serif mt-2.5 text-[1.75rem] leading-[1.1] text-ink sm:text-[2.25rem]">{title}</h1>
                  {lede && <p className="mt-2 max-w-xl text-[0.9375rem] leading-relaxed text-ink-muted">{lede}</p>}
                </div>
                {actions}
              </div>
              <div className="mt-6 hidden border-t border-line pt-5 lg:block"><AdminNav pathname={pathname} role={role} /></div>
            </div>
          </header>
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}
