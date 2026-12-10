/**
 * The dashboard header's menus (components/Header.tsx): a shared popover shell, the Support panel
 * and the Settings panel. Every entry goes somewhere real: mail links to the Support and Feedback
 * inboxes (which arrive in the Communication Centre), the Help centre and Contact pages, and the
 * role's own settings pages (lib/dashboard-nav.ts).
 */

import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { FEEDBACK_EMAIL, SUPPORT_EMAIL, feedbackMailto, supportMailto } from '@/lib/contact';
import { settingsLinks, type Role } from '@/lib/dashboard-nav';

/** Popover panel anchored under its button from sm up; full width under the header on phones. */
export const panelClass = 'fixed inset-x-2 top-16 z-50 mt-1 origin-top animate-fade-in-fast overflow-hidden rounded-panel border border-line bg-surface-1 shadow-[var(--fo-shadow-lift)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:origin-top-right';

/** Closes on an outside click or Escape. */
export function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', click);
      document.removeEventListener('keydown', key);
    };
  }, [open, onClose]);
  return ref;
}

export function HeaderIconButton({ label, open, onClick, children, testId }: { label: string; open: boolean; onClick: () => void; children: ReactNode; testId?: string }) {
  return (
    <button type="button" onClick={onClick} className={`icon-btn relative ${open ? 'bg-tint text-ink' : ''}`} aria-label={label} title={label} aria-expanded={open} aria-haspopup="true" data-testid={testId}>
      {children}
    </button>
  );
}

const itemClass = 'flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-tint focus-visible:bg-tint focus-visible:outline-none';

export function SupportIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="9" strokeWidth={1.8} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9.6 9.3a2.5 2.5 0 014.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17h.01" />
    </svg>
  );
}

export function SettingsIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.3 4.3c.4-1.7 2.9-1.7 3.4 0a1.7 1.7 0 002.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 001 2.5c1.8.5 1.8 3 0 3.4a1.7 1.7 0 00-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 00-2.6 1c-.5 1.8-3 1.8-3.4 0a1.7 1.7 0 00-2.6-1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 00-1-2.6c-1.8-.4-1.8-2.9 0-3.4a1.7 1.7 0 001-2.5c-.9-1.6.9-3.3 2.4-2.4a1.7 1.7 0 002.6-1.1z" />
      <circle cx="12" cy="12" r="3" strokeWidth={1.8} />
    </svg>
  );
}

/** Support: email Support or Feedback (separate inboxes), or open the Help centre / Contact page. */
export function SupportPanel({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="w-auto sm:w-80" data-testid="support-panel">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">Help and support</h3>
        <p className="text-2xs text-ink-subtle">We answer every message by email.</p>
      </div>
      <div className="space-y-0.5 p-1.5">
        <a href={supportMailto()} className={itemClass} onClick={onNavigate}>
          <span className="mt-0.5 text-primary-600 dark:text-primary-400"><SupportIcon className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Contact support</span>
            <span className="block text-xs text-ink-muted">Account, payments, courses or something not working</span>
            <span className="mt-0.5 block truncate text-2xs text-ink-subtle">{SUPPORT_EMAIL}</span>
          </span>
        </a>
        <a href={feedbackMailto()} className={itemClass} onClick={onNavigate}>
          <span className="mt-0.5 text-ink-muted">
            <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 10h8M8 14h5m-9 6l3.5-3H19a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v14z" /></svg>
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">Send feedback</span>
            <span className="block text-xs text-ink-muted">Ideas and suggestions for ForexOrbit</span>
            <span className="mt-0.5 block truncate text-2xs text-ink-subtle">{FEEDBACK_EMAIL}</span>
          </span>
        </a>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs font-semibold">
        <Link href="/help" className="text-primary-600 hover:underline dark:text-primary-400" onClick={onNavigate}>Help centre</Link>
        <Link href="/support" className="text-ink-muted hover:text-ink" onClick={onNavigate}>Contact page</Link>
      </div>
    </div>
  );
}

/** Settings: the role's settings destinations (personal hub sections; platform settings for admins). */
export function SettingsPanel({ role, onNavigate }: { role: Role | undefined; onNavigate?: () => void }) {
  const links = settingsLinks(role);
  return (
    <div className="w-auto sm:w-72" data-testid="settings-panel">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">Settings</h3>
      </div>
      <nav className="space-y-0.5 p-1.5" aria-label="Settings">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className={`${itemClass} ${link.href === '/admin/settings' ? 'mt-1 border-t border-line pt-3' : ''}`} onClick={onNavigate}>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{link.label}</span>
              <span className="block text-xs text-ink-muted">{link.hint}</span>
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
