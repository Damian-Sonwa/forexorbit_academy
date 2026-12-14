/**
 * Header: the top bar of the application shell, shared by every role (student, instructor, admin,
 * Super Admin) and by public pages.
 *
 * Signed in, the right side holds four functional controls, in this order:
 *   Support        email Support or Feedback, Help centre, Contact page (components/header/HeaderMenus)
 *   Notifications  the real notification list: unread count, mark read, mark all read, view all
 *                  (GET /api/notifications is the record; socket events only trigger a refresh)
 *   Settings       the role's settings: personal hub sections, plus Platform settings for admins
 *   Account        name, email and role, Dashboard, theme, Sign out
 * Beside the logo, the workspace label says which workspace this is (lib/dashboard-nav.ts).
 * Signed out, it shows the theme toggle with Sign in / Sign up.
 * Menus only navigate; every page and API checks the role on the server.
 */

import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '@/hooks/useAuth';
import { useCallback, useState, useEffect, useRef } from 'react';
import { apiClient } from '@/lib/api-client';
import { useSocket } from '@/hooks/useSocket';
import { notificationDestination } from '@/lib/class-notifications';
import { InlineLoader } from '@/components/loading';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import { surfaceFor } from '@/lib/design-surface';
import { workspaceLabel } from '@/lib/dashboard-nav';
import { HeaderIconButton, SettingsIcon, SettingsPanel, SupportIcon, SupportPanel, panelClass, useDismiss } from '@/components/header/HeaderMenus';

interface Notification {
  _id: string;
  type: string;
  title: string;
  message: string;
  roleTarget?: string;
  userId?: string;
  roomId?: string;
  taskId?: string;
  read: boolean;
  createdAt: Date | string;
  metadata?: Record<string, any>;
}

const ROLE_CHIP: Record<string, string> = { student: 'Student', instructor: 'Instructor', admin: 'Admin', superadmin: 'Super Admin' };

function timeAgo(value: Date | string) {
  const ms = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(ms)) return '';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 7 ? `${d} d ago` : new Date(value).toLocaleDateString();
}

type Menu = 'support' | 'notifications' | 'settings' | 'account' | null;

export default function Header() {
  const { user, logout, isAuthenticated } = useAuth();
  const { socket, connected } = useSocket();
  const router = useRouter();
  const [open, setOpen] = useState<Menu>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const hasSetupSocketListener = useRef(false);
  const close = useCallback(() => setOpen(null), []);
  const toggle = (menu: Menu) => setOpen((current) => (current === menu ? null : menu));
  const supportRef = useDismiss(open === 'support', close);
  const notificationsRef = useDismiss(open === 'notifications', close);
  const settingsRef = useDismiss(open === 'settings', close);
  const accountRef = useDismiss(open === 'account', close);
  const workspace = isAuthenticated ? workspaceLabel(user?.role, surfaceFor(router.pathname)) : null;

  const handleLogout = async () => {
    setOpen(null);
    await logout();
    router.push('/login');
  };

  // Fetch notifications on mount and when user changes
  useEffect(() => {
    if (isAuthenticated && user) {
      fetchNotifications();
    }
  }, [isAuthenticated, user]);

  // Setup Socket.io listener for real-time notifications (only once)
  useEffect(() => {
    if (!socket || !connected || hasSetupSocketListener.current) return;

    // Phase 14: a socket event is only a hint. The list and the unread count always come from
    // GET /api/notifications (the database is the record), so a duplicate or missed event can
    // neither double-count nor lose anything. A reconnect refetches to catch up on missed events.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void fetchNotifications(); }, 300);
    };

    socket.on('notification', refresh);
    socket.on('notification:new', refresh);
    socket.on('connect', refresh);
    hasSetupSocketListener.current = true;

    return () => {
      if (timer) clearTimeout(timer);
      socket.off('notification', refresh);
      socket.off('notification:new', refresh);
      socket.off('connect', refresh);
      hasSetupSocketListener.current = false;
    };
  }, [socket, connected]);

  const fetchNotifications = async () => {
    if (!isAuthenticated || !user) return;
    try {
      setLoadingNotifications(true);
      const response = await apiClient.get<{
        notifications: Notification[];
        unreadCount: number;
        total: number;
      }>('/notifications?limit=20');
      setNotifications(response.notifications || []);
      setUnreadCount(response.unreadCount || 0);
    } catch (error) {
      console.error('Failed to fetch notifications:');
    } finally {
      setLoadingNotifications(false);
    }
  };

  const handleMarkAsRead = async (notificationId: string) => {
    try {
      await apiClient.put('/notifications', { notificationId });
      setNotifications((prev) => prev.map((n) => (n._id === notificationId ? { ...n, read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Failed to mark notification as read:');
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await apiClient.post('/notifications/mark-all-read');
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Failed to mark all as read:');
    }
  };

  // z-[60]: above the mobile sidebar toggle (z-50), so open header menus are never covered by it.
  return (
    <header className="glass-bar sticky top-0 z-[60] text-ink">
      {/* The brand light along the bottom hairline, under the logo. */}
      <span aria-hidden className="pointer-events-none absolute -bottom-px left-0 h-px w-72 bg-[linear-gradient(90deg,transparent,rgba(241,143,16,0.85)_45%,transparent)]" />
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href="/"
            aria-label="ForexOrbit Academy home"
            className="flex shrink-0 items-center rounded-md transition-opacity duration-200 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <BrandLogo priority className="h-8 lg:h-9" />
          </Link>
          {workspace && (
            <span className="hidden items-center gap-2 border-l border-line pl-4 text-xs font-medium text-ink-subtle md:inline-flex" data-testid="workspace-label">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary-500 shadow-[0_0_8px_rgba(241,143,16,0.8)]" />
              {workspace}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1">
          {isAuthenticated ? (
            <>
              {/* Support */}
              <div className="relative" ref={supportRef}>
                <HeaderIconButton label="Help and support" open={open === 'support'} onClick={() => toggle('support')} testId="header-support">
                  <SupportIcon />
                </HeaderIconButton>
                {open === 'support' && <div className={panelClass}><SupportPanel onNavigate={close} /></div>}
              </div>

              {/* Notifications */}
              <div className="relative" ref={notificationsRef}>
                <button
                  onClick={() => toggle('notifications')}
                  className={`icon-btn relative ${open === 'notifications' ? 'bg-tint text-ink' : ''}`}
                  aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                  title="Notifications"
                  aria-expanded={open === 'notifications'}
                  aria-haspopup="true"
                  data-testid="header-notifications"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-500 px-1 text-[10px] font-bold leading-none text-neutral-950 ring-2 ring-[var(--fo-shell)]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {open === 'notifications' && (
                  <div className={`${panelClass} flex max-h-[calc(100dvh-5rem)] flex-col sm:w-96 sm:max-h-[calc(100vh-6rem)]`}>
                    <div className="flex flex-shrink-0 items-center justify-between border-b border-line px-4 py-3">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">Notifications</h3>
                        <p className="text-2xs text-ink-subtle">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
                      </div>
                      {unreadCount > 0 && (
                        <button onClick={handleMarkAllAsRead} className="btn btn-ghost btn-sm text-primary-600 dark:text-primary-400">
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto">
                      {loadingNotifications ? (
                        <div className="space-y-3 px-4 py-4">
                          <InlineLoader label="Loading notifications" />
                          <div className="orbit-skeleton h-10 rounded-lg" />
                          <div className="orbit-skeleton h-10 rounded-lg" />
                          <div className="orbit-skeleton h-10 rounded-lg" />
                        </div>
                      ) : notifications.length > 0 ? (
                        <ul className="divide-y divide-[var(--fo-line)]">
                          {notifications.map((notification) => (
                            <li key={notification._id}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!notification.read) handleMarkAsRead(notification._id);
                                  const destination = notificationDestination(notification);
                                  if (destination) {
                                    setOpen(null);
                                    router.push(destination);
                                  }
                                }}
                                className={`group flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-tint ${!notification.read ? 'bg-[color-mix(in_srgb,var(--fo-brand)_6%,transparent)]' : ''}`}
                              >
                                <span
                                  aria-hidden
                                  className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${!notification.read ? 'bg-primary-500 shadow-[0_0_8px_rgba(241,143,16,0.7)]' : 'bg-[var(--fo-line-strong)]'}`}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block break-words text-sm font-medium text-ink">{notification.title}</span>
                                  <span className="mt-0.5 line-clamp-2 block break-words text-xs text-ink-muted">{notification.message}</span>
                                  <span className="mt-1 block text-2xs text-ink-subtle">{timeAgo(notification.createdAt)}</span>
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="px-6 py-10 text-center">
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-subtle">
                            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                            </svg>
                          </div>
                          <p className="text-sm font-medium text-ink">No notifications yet</p>
                          <p className="mt-1 text-xs text-ink-subtle">Class updates and replies will appear here.</p>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--fo-line)] px-4 py-2.5 text-xs font-semibold">
                      <Link href="/notifications" className="text-primary-600 hover:underline dark:text-primary-400" onClick={close}>All notifications</Link>
                      <Link href="/settings/communication" className="text-ink-muted hover:text-ink" onClick={close}>Notification settings</Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Settings */}
              <div className="relative" ref={settingsRef}>
                <HeaderIconButton label="Settings" open={open === 'settings'} onClick={() => toggle('settings')} testId="header-settings">
                  <SettingsIcon />
                </HeaderIconButton>
                {open === 'settings' && <div className={panelClass}><SettingsPanel role={user?.role} onNavigate={close} /></div>}
              </div>

              {/* Account */}
              <div className="relative ml-1" ref={accountRef}>
                <button
                  onClick={() => toggle('account')}
                  className={`flex items-center gap-2 rounded-xl py-1 pl-1 pr-1 transition-colors hover:bg-tint sm:pr-2 ${open === 'account' ? 'bg-tint' : ''}`}
                  aria-label="Account menu"
                  aria-expanded={open === 'account'}
                  aria-haspopup="true"
                  data-testid="header-account"
                >
                  <span className="rounded-full bg-[conic-gradient(from_200deg,#F18F10,#D8C3A5,#BC3F0B,#F18F10)] p-[1.5px]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-500 text-sm font-bold text-neutral-950 ring-2 ring-[var(--fo-shell)]">
                      {user?.profilePhoto ? <img src={user.profilePhoto} alt="" className="h-full w-full rounded-full object-cover" /> : user?.name?.charAt(0).toUpperCase()}
                    </span>
                  </span>
                  <span className="hidden max-w-[10rem] truncate text-sm font-medium text-ink xl:block">{user?.name}</span>
                  <svg className={`hidden h-4 w-4 text-ink-subtle transition-transform sm:block ${open === 'account' ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {open === 'account' && (
                  <div className="absolute right-0 z-50 mt-2 w-64 origin-top-right animate-fade-in-fast overflow-hidden rounded-panel border border-line bg-surface-1 py-1.5 shadow-[var(--fo-shadow-lift)]" data-testid="account-panel">
                    <div className="border-b border-line px-4 pb-3 pt-2">
                      <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
                      <p className="mt-0.5 truncate text-xs text-ink-subtle">{user?.email}</p>
                      {user?.role && <span className="chip chip-brand mt-2">{ROLE_CHIP[user.role] || user.role}</span>}
                    </div>
                    <Link
                      href="/dashboard"
                      className="mx-1.5 mt-1.5 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink-muted transition-colors hover:bg-tint hover:text-ink"
                      onClick={close}
                    >
                      <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                      </svg>
                      Dashboard
                    </Link>
                    <div className="mx-1.5 flex items-center justify-between rounded-lg px-3 py-1.5 text-sm text-ink-muted">
                      <span>Theme</span>
                      <ThemeToggle className="h-8 w-8 rounded-lg text-ink-muted hover:bg-tint hover:text-ink" />
                    </div>
                    <div className="mx-3 my-1 border-t border-line" />
                    <button
                      onClick={handleLogout}
                      className="mx-1.5 mb-0.5 flex w-[calc(100%-0.75rem)] items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-300"
                    >
                      <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <ThemeToggle className="h-10 w-10 rounded-xl text-ink-muted hover:bg-tint hover:text-ink" />
              <Link href="/login" className="btn btn-ghost">
                Sign in
              </Link>
              <Link href="/signup" className="btn btn-primary">
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
