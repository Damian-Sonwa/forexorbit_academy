/**
 * Signup Page
 * Step 1: choose the account type (Student or Instructor). Nothing is preselected, except
 * Instructor when the person arrived from "Apply to teach" (?role=instructor). Until a type is
 * chosen, neither "Sign up with Google" nor "Create account" can start, and the server refuses a
 * missing role on both paths. Step 2: Google, or name, email and password.
 */

import { useEffect, useState } from 'react';
import { useHydrated } from '@/hooks/useHydrated';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { AuthFrame, authButtonClass, authFieldClass, authHelperClass, authLabelClass } from '@/components/auth/AuthFrame';
import { PasswordField } from '@/components/auth/PasswordField';
import { ButtonLoadingState } from '@/components/loading';
import { useAuth } from '@/hooks/useAuth';
import { loginHref, safeNextPath } from '@/lib/login-redirect';
import { mustFinishOnboarding, onboardingHref } from '@/lib/onboarding-route';
import { PASSWORD_MIN_CHARS, checkNewPassword } from '@/lib/password-policy';
import GoogleButton, { AuthDivider, useGoogleEnabled } from '@/components/auth/GoogleButton';
import { googleOutcome, GoogleOutcomeClass } from '@/lib/google-outcome';
import ResendVerification from '@/components/auth/ResendVerification';
import RoleChoice, { type SignupRole } from '@/components/auth/RoleChoice';

// Helper function to normalize email (trim + lowercase)
const normalizeEmail = (email: string): string => {
  return email.trim().toLowerCase();
};

// Helper function to validate email format
const isValidEmail = (email: string): boolean => {
  if (!email || !email.includes('@')) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export default function Signup() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<SignupRole | ''>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  /** Set after an instructor signs up: the account waits for Super Admin approval. */
  const [pending, setPending] = useState('');
  /** Set after an email/password sign-up: the address must be verified before signing in. */
  const [verifyEmail, setVerifyEmail] = useState('');
  const googleEnabled = useGoogleEnabled();
  // Field-dependent disabled state only after hydration (hooks/useHydrated.ts).
  const hydrated = useHydrated();
  const { signup } = useAuth();
  const router = useRouter();
  const googleNotice = googleOutcome(router.query.google);
  const nextPath = safeNextPath(router.query.next);

  // "Apply to teach" on the landing page opens the form with Instructor chosen (?role=instructor).
  // Only that value is honoured; the server decides what each role may do.
  useEffect(() => {
    if (router.isReady && router.query.role === 'instructor') setRole('instructor');
  }, [router.isReady, router.query.role]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!role) {
      setError('Choose Student or Instructor first.');
      return;
    }
    
    // Client-side validation
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      setError('Please enter your email address');
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setError('Please enter a valid email address');
      return;
    }

    // Same rule the server applies (lib/password-policy.js).
    const policy = checkNewPassword(password);
    if (!policy.ok) {
      setError(policy.error);
      return;
    }

    if (!name.trim()) {
      setError('Please enter your full name');
      return;
    }

    setLoading(true);

    try {
      const result = await signup(normalizedEmail, password, name, role);

      if (result.verificationRequired) {
        setVerifyEmail(normalizedEmail);
        return;
      }
      if (!result.signedIn) {
        // Waiting for the Super Admin: no session, so nothing to open yet.
        setPending(result.message || 'Your registration is pending approval. You will be notified once approved.');
        return;
      }
      // A new student sets up their account first (required; lib/onboarding-gate.js). A course
      // they came from opens when they finish.
      if (mustFinishOnboarding(result.user)) {
        router.push(onboardingHref(nextPath));
      } else {
        router.push(nextPath ?? '/dashboard');
      }
    } catch (err: unknown) {
      let errorMessage = 'Signup failed. Please try again.';
      const ax = err as {
        message?: string;
        response?: { status?: number; data?: { message?: string; error?: string } };
        code?: string;
      };
      if (ax.response?.data?.message || ax.response?.data?.error) {
        errorMessage =
          ax.response.data.message || ax.response.data.error || errorMessage;
      } else if (err instanceof Error && ax.message) {
        errorMessage = ax.message;
      } else if (ax.response?.status && ax.response.status >= 500) {
        errorMessage = 'Service temporarily unavailable. Please try again later.';
      } else if (ax.response?.status === 408 || ax.code === 'ECONNABORTED') {
        errorMessage = 'Request took too long. Please try again.';
      } else if (ax.message?.includes('timeout') || ax.message?.includes('network')) {
        errorMessage = 'Network issue. Please check your connection and try again.';
      }
      
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  if (verifyEmail) {
    return (
      <AuthFrame
        title="Check your email"
        lead="One more step before you can sign in."
        switcher={<Link href="/login" className="font-medium text-primary-700 hover:underline">Go to sign in</Link>}
      >
        <div className="notice" role="status" data-testid="signup-verify">
          <p>We sent a verification link to <strong>{verifyEmail}</strong>. Open it to confirm your address. The link expires in 24 hours.</p>
          <p className="mt-2">{role === 'instructor' ? 'After you verify, your instructor account waits for Super Admin approval.' : 'After you verify, sign in to set up your student profile.'}</p>
        </div>
        <p className="mt-4 text-sm text-ink-muted">Nothing arrived? Check your spam folder, or send a new link.</p>
        <ResendVerification email={verifyEmail} />
      </AuthFrame>
    );
  }

  if (pending) {
    return (
      <AuthFrame
        title="Registration received"
        lead="Instructor accounts are activated by the Super Admin."
        switcher={
          <Link href="/" className="font-medium text-primary-700 hover:underline">Back to the home page</Link>
        }
      >
        <div className="notice" role="status" data-testid="signup-pending">
          <p>{pending}</p>
          <p className="mt-2">You cannot sign in until your account is approved. Once it is, sign in with the email and password you just chose.</p>
        </div>
        <Link href="/login" className={`${authButtonClass} mt-5 inline-flex items-center justify-center`}>Go to sign in</Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      title="Create your account"
      lead="Choose how you will use ForexOrbit, then sign up with Google or your email."
      switcher={
        <>
          Already have an account?{' '}
          <Link href={loginHref(nextPath ?? undefined)} className="font-medium text-primary-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {error ? (
        <p className="notice mb-5 !border-[color-mix(in_srgb,var(--fo-down)_40%,transparent)] !text-down" role="alert">{error}</p>
      ) : null}
      {googleNotice && !error ? (
        <p className={GoogleOutcomeClass(googleNotice.tone)} role={googleNotice.tone === 'error' ? 'alert' : 'status'} data-testid="google-outcome">{googleNotice.text}</p>
      ) : null}
      <RoleChoice value={role} onChange={(r) => { setRole(r); setError(''); }} disabled={loading} />

      <div className={role ? '' : 'opacity-60'}>
        <p className="mb-3 text-sm font-semibold text-ink">
          <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-600 text-[11px] font-bold text-white">2</span>
          {role ? `Create your ${role === 'instructor' ? 'instructor' : 'student'} account` : 'Create your account'}
        </p>
        {!role && <p className={`${authHelperClass} mb-3`} data-testid="role-required-hint">Choose Student or Instructor above to continue.</p>}
        {googleEnabled ? (
          <>
            <GoogleButton mode="signup" role={role || undefined} next={nextPath} label="Sign up with Google" onError={setError} disabled={!role} />
            <AuthDivider />
          </>
        ) : null}
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className={authLabelClass} htmlFor="signup-name">Name</label>
          <input
            id="signup-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            className={authFieldClass}
          />
        </div>
        <div>
          <label className={authLabelClass} htmlFor="signup-email">Email</label>
          <input
            id="signup-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={authFieldClass}
          />
        </div>
        <div>
          <label className={authLabelClass} htmlFor="signup-password">Password</label>
          <PasswordField
            id="signup-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={PASSWORD_MIN_CHARS}
            autoComplete="new-password"
            wrapperClassName="mt-1.5"
            className="input !text-base"
          />
          <p className={authHelperClass}>At least {PASSWORD_MIN_CHARS} characters.</p>
        </div>
        <button
          type="submit"
          disabled={loading || !role || (hydrated && (!email.trim() || !password.trim() || !name.trim()))}
          className={authButtonClass}
        >
          {loading ? <ButtonLoadingState loading loadingLabel="Creating account" /> : 'Create account'}
        </button>
      </form>
      </div>
    </AuthFrame>
  );
}
