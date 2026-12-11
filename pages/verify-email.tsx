/**
 * Email verification page. The link in the verification email carries the token in the URL
 * fragment (#token=...), which browsers never send to a server; this page posts it to
 * /api/auth/verify-email and shows the result. Verification does not sign anyone in: the person
 * signs in next (students then complete onboarding; instructors wait for the Super Admin).
 * Without a token, the page offers a new link.
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { safeNextPath } from '@/lib/login-redirect';
import { AuthFrame, authButtonClass } from '@/components/auth/AuthFrame';
import ResendVerification from '@/components/auth/ResendVerification';
import { apiClient } from '@/lib/api-client';

type State = 'checking' | 'verified' | 'pending_approval' | 'already_verified' | 'expired' | 'invalid' | 'no_token' | 'error';

const COPY: Record<State, { title: string; lead: string }> = {
  checking: { title: 'Verifying your email', lead: 'One moment…' },
  verified: { title: 'Email verified', lead: 'Your address is confirmed. Sign in to continue: new students set up their profile next.' },
  pending_approval: { title: 'Email verified', lead: 'Your address is confirmed. Your instructor account now waits for Super Admin approval; you can sign in once it is approved.' },
  already_verified: { title: 'Already verified', lead: 'This link has been used, or your address was already verified. You can sign in.' },
  expired: { title: 'Link expired', lead: 'This verification link has expired. Request a new one below.' },
  invalid: { title: 'Link not valid', lead: 'This link is not valid. It may have been replaced by a newer email. Request a new one below.' },
  no_token: { title: 'Verify your email', lead: 'Open the link in the verification email we sent you, or request a new one.' },
  error: { title: 'Something went wrong', lead: 'Your email could not be verified right now. Please try the link again in a moment.' },
};

export default function VerifyEmail() {
  const [state, setState] = useState<State>('checking');
  const [next, setNext] = useState<string | null>(null);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const token = fragment.get('token');
    // Where the new student was heading (a course they previewed): passed on to sign-in.
    setNext(safeNextPath(fragment.get('next')));
    // Remove the token from the address bar and history right away.
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    if (!token) {
      setState('no_token');
      return;
    }
    apiClient.post<{ outcome: string; pendingApproval?: boolean }>('/auth/verify-email', { token })
      .then((r) => setState(r.outcome === 'verified' ? (r.pendingApproval ? 'pending_approval' : 'verified') : r.outcome === 'already_verified' ? 'already_verified' : 'invalid'))
      .catch((err) => {
        const outcome = (err as { response?: { data?: { outcome?: string } } })?.response?.data?.outcome;
        setState(outcome === 'expired' ? 'expired' : outcome === 'invalid' ? 'invalid' : 'error');
      });
  }, []);

  const copy = COPY[state];
  const canSignIn = state === 'verified' || state === 'already_verified';
  return (
    <AuthFrame title={copy.title} lead={copy.lead} switcher={<Link href="/login" className="font-medium text-primary-700 hover:underline">Back to sign in</Link>}>
      <div data-testid={`verify-${state}`}>
        {canSignIn && <Link href={next ? `/login?verified=1&next=${encodeURIComponent(next)}` : '/login?verified=1'} className={`${authButtonClass} inline-flex items-center justify-center`}>Sign in</Link>}
        {(state === 'expired' || state === 'invalid' || state === 'no_token') && <ResendVerification askEmail />}
      </div>
    </AuthFrame>
  );
}
