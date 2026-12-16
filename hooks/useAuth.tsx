/**
 * useAuth Hook
 * Manages authentication state and user session.
 *
 * The session is an HttpOnly cookie (lib/session-core.js): no script, including this one, can read
 * it, and nothing about it is stored in localStorage, sessionStorage or IndexedDB. The profile
 * shown in the UI lives in React state only and is re-read from GET /api/auth/me after a reload.
 * Open tabs share the cookie; sign-in and sign-out are announced to the other tabs on a
 * BroadcastChannel that carries the event name only.
 */

import { useState, useEffect, useCallback, useRef, createContext, useContext, ReactNode } from 'react';
import { apiClient, isUnauthorizedError, lastServerContact } from '@/lib/api-client';
import { KEEPALIVE_CHECK_MS, shouldKeepAlive } from '@/lib/session-keepalive';
import { sessionChangeSettled } from '@/lib/session-change';
import { clearEarly } from '@/lib/early-requests';
import { clearOfflineLessons } from '@/lib/offline-lessons';
import { pendingReferralCode } from '@/lib/referral-capture';

interface User {
  id: string;
  email: string;
  name: string;
  role: 'superadmin' | 'admin' | 'instructor' | 'student';
  status?: 'pending' | 'approved' | 'rejected';
  studentDetails?: any; // Student onboarding data
  onboardingCompleted?: boolean; // Onboarding completion status
  /** Onboarding is required for this account (new students; lib/onboarding-gate.js). */
  onboardingRequired?: boolean;
  learningLevel?: 'beginner' | 'intermediate' | 'advanced'; // Learning level for community access
  profilePhoto?: string | null;
}

/** Re-read the profile when the tab regains focus, at most this often. */
const PROFILE_REFRESH_MIN_MS = 60_000;

/** Cross-tab announcements. Messages carry an event name only, never a credential or profile. */
const AUTH_CHANNEL = 'forexorbit-auth';
type AuthEvent = 'signed-in' | 'signed-out';

/** A failed session check that is not a 401 (network, server) is retried before giving up. */
const SESSION_CHECK_RETRY_MS = [500, 1500];

/**
 * TEMPORARY (Phase 4.5 rollout only; remove with pages/api/auth/session/upgrade.ts).
 * Browsers signed in before Phase 4.5 hold a token under these localStorage keys. It is removed
 * first, then exchanged once for a cookie session while the server's legacy window is open.
 * Nothing is ever written to these keys again.
 */
const LEGACY_STORAGE_KEYS = ['token', 'user'];
async function migrateLegacyStorage(): Promise<void> {
  let legacyToken: string | null = null;
  try {
    legacyToken = window.localStorage.getItem('token');
    for (const key of LEGACY_STORAGE_KEYS) window.localStorage.removeItem(key);
  } catch {
    return;
  }
  if (!legacyToken || !legacyToken.trim()) return;
  try {
    await apiClient.post('/auth/session/upgrade', undefined, {
      headers: { Authorization: `Bearer ${legacyToken.trim()}` },
    });
  } catch {
    // Window closed or token no longer valid: the person signs in again.
  }
}

/** Key-order-independent JSON, used to tell whether a fresh profile actually differs. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>).sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Merges fresh /auth/me data into the current user. When nothing changed, the existing object is
 * returned unchanged: about 35 page effects depend on `user`, and a new object with identical
 * contents made every page load its data twice.
 */
function mergeUser(current: User | null, fresh: User): User {
  if (!current || current.id !== fresh.id) return fresh;
  const merged: User = { ...current, ...fresh };
  return stableJson(merged) === stableJson(current) ? current : merged;
}

/**
 * signedIn false: the account waits for the Super Admin's approval and has no session. The user
 * in this tab stays signed out; the signup page shows `message`.
 */
export interface SignupResult {
  signedIn: boolean;
  /** Email/password sign-ups must verify their address before they can sign in. */
  verificationRequired?: boolean;
  user: User | null;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** Resolves to the signed-in profile (including its onboarding state). */
  login: (email: string, password: string) => Promise<User>;
  signup: (email: string, password: string, name: string, role: string, next?: string | null) => Promise<SignupResult>;
  /** Ends this browser's session on the server and in every open tab. */
  logout: () => Promise<void>;
  /** Re-reads /auth/me into the shared user (after a profile or photo change). */
  refreshUser: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const lastProfileReadAt = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);

  const announce = useCallback((event: AuthEvent) => {
    try {
      channel.current?.postMessage(event);
    } catch {
      // Other tabs then learn it at their next request.
    }
  }, []);

  /**
   * Reads the current session's profile. 401 means signed out. Any other failure is retried, then
   * treated as signed out for display only (the cookie, if valid, still works on the next try).
   */
  const loadSession = useCallback(async (): Promise<User | null> => {
    lastProfileReadAt.current = Date.now();
    for (let attempt = 0; ; attempt += 1) {
      try {
        const fresh = await apiClient.get<User>('/auth/me');
        let next: User | null = null;
        setUser((current) => {
          next = mergeUser(current, fresh);
          return next;
        });
        return next;
      } catch (err: unknown) {
        if (isUnauthorizedError(err) || attempt >= SESSION_CHECK_RETRY_MS.length) {
          setUser(null);
          return null;
        }
        await new Promise((resolve) => setTimeout(resolve, SESSION_CHECK_RETRY_MS[attempt]));
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await migrateLegacyStorage();
      if (!cancelled) await loadSession();
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSession]);

  const logout = useCallback(async () => {
    setUser(null);
    clearEarly();
    // Lessons saved for offline reading leave the device with the account (lib/offline-lessons.ts).
    void clearOfflineLessons();
    try {
      await apiClient.post('/auth/logout');
    } catch {
      // The cookie is cleared by the server; if the request failed, the session still ends at
      // its idle timeout. The UI is signed out either way.
    }
    announce('signed-out');
  }, [announce]);

  const refreshUser = useCallback(async () => {
    // While this tab replaces its own session, wait for the new cookie (lib/session-change.ts).
    await sessionChangeSettled();
    lastProfileReadAt.current = Date.now();
    try {
      const userData = await apiClient.get<User>('/auth/me');
      setUser((current) => (current ? mergeUser(current, userData) : current));
    } catch (err: unknown) {
      // An ended session signs this tab out; other failures keep the current profile.
      if (isUnauthorizedError(err)) setUser(null);
    }
  }, []);

  // An active person is not idle: while signed in, clicks, keys, scrolling and touches keep the
  // session open on pages that make no requests (lib/session-keepalive.ts). Nothing is stored.
  useEffect(() => {
    if (!user?.id) return;
    let lastInteractionAt = Date.now();
    const mark = () => { lastInteractionAt = Date.now(); };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'];
    for (const name of events) window.addEventListener(name, mark, { passive: true });
    const timer = window.setInterval(() => {
      if (shouldKeepAlive({ visible: document.visibilityState === 'visible', lastInteractionAt, lastServerContactAt: lastServerContact(), now: Date.now() })) {
        void apiClient.get('/auth/me').catch(() => undefined);
      }
    }, KEEPALIVE_CHECK_MS);
    return () => {
      for (const name of events) window.removeEventListener(name, mark);
      window.clearInterval(timer);
    };
  }, [user?.id]);

  // One shared profile for every component. It is refreshed when the tab becomes visible again
  // (throttled), which also notices a session that ended while the tab was in the background.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastProfileReadAt.current < PROFILE_REFRESH_MIN_MS) return;
      void refreshUser();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [refreshUser]);

  // Keeps every open tab in step: signing out (or in) in one tab updates the others.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(AUTH_CHANNEL);
    channel.current = bc;
    bc.onmessage = (event: MessageEvent) => {
      if (event.data === 'signed-out') setUser(null);
      else if (event.data === 'signed-in') void loadSession();
    };
    return () => {
      channel.current = null;
      bc.close();
    };
  }, [loadSession]);

  const login = async (email: string, password: string) => {
    // Normalize email (trim + lowercase)
    const normalizedEmail = email.trim().toLowerCase();

    try {
      // The server sets the session cookie; the body carries the profile only.
      const response = await apiClient.post<{ user: User }>('/auth/login', {
        email: normalizedEmail,
        password,
      });
      // The sign-in answer carries the full /auth/me profile (lib/account-profile.ts), so no second
      // round trip; an answer without it (an older server) is completed from /auth/me as before.
      const complete = typeof (response.user as { onboardingPending?: unknown } | undefined)?.onboardingPending === 'boolean';
      const signedIn: User = complete ? response.user : { ...response.user, ...(await apiClient.get<User>('/auth/me')) };
      setUser(signedIn);
      lastProfileReadAt.current = Date.now();
      announce('signed-in');
      return signedIn;
    } catch (error: unknown) {
      // Extract error message from API response
      let errorMessage = 'Login failed. Please check your credentials.';
      if (error && typeof error === 'object' && 'response' in error) {
        const apiError = error as { response?: { data?: { message?: string; error?: string; code?: string } }; message?: string };
        errorMessage = apiError.response?.data?.error || apiError.response?.data?.message || apiError.message || errorMessage;
        // Keeps the server's refusal code (for example email_verification_required) for the page.
        const failure = new Error(errorMessage) as Error & { code?: string };
        failure.code = apiError.response?.data?.code;
        throw failure;
      } else if (error instanceof Error) {
        errorMessage = error.message || errorMessage;
      }
      throw new Error(errorMessage);
    }
  };

  // The role is the person's explicit choice: there is no default (the server refuses a missing one).
  const signup = async (email: string, password: string, name: string, role: string, next?: string | null) => {
    // Normalize email (trim + lowercase)
    const normalizedEmail = email.trim().toLowerCase();

    const response = await apiClient.post<{ signedIn: boolean; verificationRequired?: boolean; user: User; message?: string }>('/auth/signup', {
      email: normalizedEmail,
      password,
      name,
      role,
      ...(next ? { next } : {}),
      // An invite code from this visit (lib/referral-capture.ts); works without the fo_ref cookie.
      ...(pendingReferralCode() ? { ref: pendingReferralCode() } : {}),
    });

    // Students are approved and signed in at once (the server set the cookie). Instructors wait for
    // the Super Admin's approval and have no session, so this tab stays signed out: showing them
    // as signed in let pages treat a session that does not exist as real.
    if (!response.signedIn) {
      return { signedIn: false, verificationRequired: Boolean(response.verificationRequired), user: null, message: response.message };
    }
    let signedIn: User = response.user;
    try {
      signedIn = { ...response.user, ...(await apiClient.get<User>('/auth/me')) };
    } catch {
      // The server's signup answer already carries the onboarding state.
    }
    setUser(signedIn);
    lastProfileReadAt.current = Date.now();
    announce('signed-in');
    return { signedIn: true, user: signedIn, message: response.message };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        logout,
        refreshUser,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
