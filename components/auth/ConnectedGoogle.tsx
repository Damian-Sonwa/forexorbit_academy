/**
 * Profile → Security: connect or disconnect Google for the signed-in account. Connecting runs the
 * Google flow in link mode (bound server-side to this session); disconnecting is refused by the
 * server unless the account has a password, so nobody can lock themselves out.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { apiClient } from '@/lib/api-client';
import { googleOutcome, GoogleOutcomeClass } from '@/lib/google-outcome';
import GoogleButton, { GoogleMark, useGoogleEnabled } from '@/components/auth/GoogleButton';

type Status = { linked: boolean; email: string | null; hasPassword: boolean };

export default function ConnectedGoogle() {
  const enabled = useGoogleEnabled();
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'info' | 'success'; text: string } | null>(null);
  const outcome = googleOutcome(router.query.google);

  useEffect(() => {
    let alive = true;
    apiClient.get<Status>('/auth/google/link').then((s) => { if (alive) setStatus(s); }).catch(() => { if (alive) setStatus(null); });
    return () => { alive = false; };
  }, [router.query.google]);

  if (enabled === false && !(status && status.linked)) return null;

  async function disconnect() {
    setBusy(true);
    setMessage(null);
    try {
      await apiClient.delete('/auth/google/link');
      setStatus((s) => (s ? { ...s, linked: false, email: null } : s));
      setMessage({ tone: 'success', text: 'Google is disconnected. Sign in with your email and password.' });
    } catch (err) {
      const text = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Google could not be disconnected.';
      setMessage({ tone: 'error', text });
    } finally {
      setBusy(false);
    }
  }

  const shown = message || outcome;
  return (
    <section aria-labelledby="google-connect-title" className="mt-8 border-t border-line pt-7" data-testid="connected-google">
      <h3 id="google-connect-title" className="text-[0.9375rem] font-semibold">Google sign-in</h3>
      <p className="studio-hint mt-1">Sign in with your Google account as well as your password. Your role and approval do not change.</p>
      {shown && <p role={shown.tone === 'error' ? 'alert' : 'status'} className={`${GoogleOutcomeClass(shown.tone)} mt-4`}>{shown.text}</p>}
      <div className="mt-4 max-w-md">
        {status === null ? (
          <p className="text-sm text-ink-muted">Checking…</p>
        ) : status.linked ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3">
            <span className="flex min-w-0 items-center gap-2.5 text-sm"><GoogleMark /><span className="truncate">Connected{status.email ? ` as ${status.email}` : ''}</span></span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !status.hasPassword} onClick={() => void disconnect()} title={status.hasPassword ? undefined : 'Set a password first'}>
              {busy ? 'Disconnecting…' : 'Disconnect'}
            </button>
            {!status.hasPassword && <p className="w-full text-xs text-ink-subtle">To disconnect Google, first set a password with “Forgot password” on the sign-in page.</p>}
          </div>
        ) : (
          <GoogleButton mode="link" label="Connect Google" onError={(text) => setMessage({ tone: 'error', text })} />
        )}
      </div>
    </section>
  );
}
