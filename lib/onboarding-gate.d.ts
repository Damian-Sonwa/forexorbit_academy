export const ONBOARDING_INCOMPLETE_CODE: 'onboarding_incomplete';
export const ONBOARDING_REQUIRED_CODE: 'onboarding_required';
export const ONBOARDING_REQUIRED_ERROR: string;
export function onboardingPending(record: unknown): boolean;
export function decideOnboardingGate(input: { pending: boolean; duringOnboarding?: boolean }):
  | { ok: true }
  | { ok: false; status: 403; error: string; code: 'onboarding_required' };
export function storedOnboardingComplete(details: unknown): boolean;
