'use strict';

/**
 * Required student onboarding (signup-onboarding audit, December 2026).
 *
 * Policy (product owner decision): onboarding is mandatory for students who sign up from now on,
 * and only for them. Signup stores `onboardingRequired: true` on a new student account. Accounts
 * created earlier have no such field and are never held at onboarding, whether or not they ever
 * finished it, so no existing customer is forced through it and no stored record has to change.
 *
 * While a required account has not finished (`onboardingCompleted` is not true), the server
 * refuses every authenticated API request except the few the onboarding page needs (routes opt in
 * with `withAuth(handler, roles, { duringOnboarding: true })`), and refuses the socket handshake.
 * The decision is read from the account record on every request, never from the client.
 *
 * Completion is accepted only when the saved onboarding answers are themselves complete, so a
 * request to the completion endpoint cannot skip the questions.
 */

const { checkOnboardingInput } = require('./onboarding-input');

const ONBOARDING_REQUIRED_CODE = 'onboarding_required';
const ONBOARDING_INCOMPLETE_CODE = 'onboarding_incomplete';
const ONBOARDING_REQUIRED_ERROR = 'Finish setting up your account to continue.';

/** True when this account must finish onboarding before using the rest of the app. */
function onboardingPending(record) {
  return Boolean(
    record &&
      record.role === 'student' &&
      record.onboardingRequired === true &&
      record.onboardingCompleted !== true
  );
}

/** Whether a request may go on. `duringOnboarding` marks the routes the onboarding page needs. */
function decideOnboardingGate({ pending, duringOnboarding = false }) {
  if (!pending || duringOnboarding) return { ok: true };
  return { ok: false, status: 403, error: ONBOARDING_REQUIRED_ERROR, code: ONBOARDING_REQUIRED_CODE };
}

/** True when the stored answers pass the same checks a new submission must pass. */
function storedOnboardingComplete(details) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return false;
  return checkOnboardingInput(details).ok === true;
}

module.exports = {
  ONBOARDING_INCOMPLETE_CODE,
  ONBOARDING_REQUIRED_CODE,
  ONBOARDING_REQUIRED_ERROR,
  decideOnboardingGate,
  onboardingPending,
  storedOnboardingComplete,
};
