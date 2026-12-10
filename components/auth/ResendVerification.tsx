/**
 * "Send a new verification email". The server answers the same way whether or not the address is
 * registered (no enumeration); the button waits a minute between requests, matching the server's
 * per-account limit.
 */
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { authFieldClass, authLabelClass } from '@/components/auth/AuthFrame';

export default function ResendVerification({ email: initialEmail = '', askEmail = false }: { email?: string; askEmail?: boolean }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send() {
    const value = email.trim().toLowerCase();
    if (!value || busy || wait) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiClient.post<{ message: string }>('/auth/verify-email/resend', { email: value });
      setMessage({ tone: 'ok', text: res.message });
      setWait(60);
    } catch (err) {
      const status = (err as { response?: { status?: number; data?: { error?: string } } })?.response?.status;
      setMessage({ tone: 'error', text: status === 429 ? 'Too many requests. Please wait a few minutes and try again.' : (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'The email could not be requested. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3" data-testid="resend-verification">
      {askEmail && (
        <div>
          <label className={authLabelClass} htmlFor="resend-email">Email</label>
          <input id="resend-email" type="email" autoComplete="email" className={authFieldClass} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      )}
      <button type="button" className="btn btn-secondary w-full" disabled={busy || wait > 0 || !email.trim()} onClick={() => void send()}>
        {busy ? 'Sending…' : wait ? `Send again in ${wait}s` : 'Send a new verification email'}
      </button>
      {message && <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${message.tone === 'error' ? 'text-down' : 'text-ink-muted'}`}>{message.text}</p>}
    </div>
  );
}
