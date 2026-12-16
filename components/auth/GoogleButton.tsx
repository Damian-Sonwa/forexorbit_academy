/**
 * "Continue with Google" (Sign in with Google branding guidelines: the standard four-colour G on
 * white, light theme #FFFFFF fill with a 1px #747775 stroke and #1F1F1F text; dark theme #131314,
 * #8E918F and #E3E3E3). Shown only when the server says Google sign-in is configured.
 *
 * A click asks the server to start the flow (POST /api/auth/google/start, Origin and CSRF
 * checked), then navigates to Google. Nothing secret is in the browser: no client secret, no
 * tokens, no state. Repeated clicks are ignored while a start is in flight.
 */

import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { pendingReferralCode } from '@/lib/referral-capture';

let enabledCache: boolean | null = null;

export function useGoogleEnabled() {
  const [enabled, setEnabled] = useState<boolean | null>(enabledCache);
  useEffect(() => {
    if (enabledCache !== null) return;
    let alive = true;
    apiClient.get<{ enabled: boolean }>('/auth/google/config')
      .then((r) => { enabledCache = Boolean(r && r.enabled); if (alive) setEnabled(enabledCache); })
      .catch(() => { if (alive) setEnabled(false); });
    return () => { alive = false; };
  }, []);
  return enabled;
}

export function GoogleMark({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

type Props = {
  mode: 'login' | 'signup' | 'link';
  role?: string;
  next?: string | null;
  label?: string;
  onError?: (message: string) => void;
  className?: string;
  /** Not startable yet (for example, sign-up before an account type is chosen). */
  disabled?: boolean;
};

export default function GoogleButton({ mode, role, next, label = 'Continue with Google', onError, className = '', disabled = false }: Props) {
  const [busy, setBusy] = useState(false);

  async function start() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const ref = mode === 'signup' ? pendingReferralCode() : null;
      const { url } = await apiClient.post<{ url: string }>('/auth/google/start', { mode, ...(role ? { role } : {}), ...(next ? { next } : {}), ...(ref ? { ref } : {}) });
      if (typeof url !== 'string' || !url.startsWith('https://accounts.google.com/')) throw new Error('bad_url');
      window.location.assign(url);
      // Stay busy: the page is navigating away.
    } catch (err) {
      setBusy(false);
      const status = (err as { response?: { status?: number } })?.response?.status;
      onError?.(status === 429 ? 'Too many attempts. Please wait a few minutes and try again.' : status === 503 ? 'Google sign-in is not available right now.' : 'Google sign-in could not start. Please try again.');
    }
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={busy || disabled}
      aria-busy={busy}
      data-testid={`google-${mode}`}
      className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-[#747775] bg-white px-3 text-sm font-medium text-[#1F1F1F] transition-colors hover:bg-[#F8F9FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70 dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1f1f20] ${className}`}
      style={{ fontFamily: '"Google Sans", Roboto, Inter, Arial, sans-serif' }}
    >
      <span className="grid h-5 w-5 place-items-center rounded-full bg-white"><GoogleMark /></span>
      <span>{busy ? 'Opening Google…' : label}</span>
    </button>
  );
}

/** A divider between Google and the email form. */
export function AuthDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wide text-ink-subtle" aria-hidden="true">
      <span className="h-px flex-1 bg-[var(--fo-line)]" />or<span className="h-px flex-1 bg-[var(--fo-line)]" />
    </div>
  );
}
