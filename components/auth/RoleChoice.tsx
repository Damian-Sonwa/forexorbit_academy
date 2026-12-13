/**
 * Step 1 of sign-up: choose the account type (Student or Instructor; the public sign-up roles in
 * lib/account-approval.js). Two compact tiles side by side, built from native radio inputs inside
 * labels, so keyboard (arrow keys), screen readers and form semantics work as standard. Under the
 * tiles, one line says what happens next for the chosen type. Nothing is selected until the person
 * picks: the registration buttons stay disabled until then, and the server refuses a missing role.
 */

import { Check, GraduationCap, Presentation } from 'lucide-react';

export type SignupRole = 'student' | 'instructor';

const ROLES: Array<{ id: SignupRole; title: string; text: string; Icon: typeof GraduationCap }> = [
  { id: 'student', title: 'Student', text: 'Take courses and practise with virtual funds', Icon: GraduationCap },
  { id: 'instructor', title: 'Instructor', text: 'Teach courses; needs Super Admin approval', Icon: Presentation },
];

const NEXT: Record<SignupRole | '', string> = {
  '': 'Pick the one that fits you. Only the Super Admin can change it later.',
  student: 'Next: verify your email, then set up your learning profile.',
  instructor: 'Next: verify your email, then the Super Admin reviews your account.',
};

export default function RoleChoice({ value, onChange, disabled = false }: { value: SignupRole | ''; onChange: (role: SignupRole) => void; disabled?: boolean }) {
  return (
    <fieldset className="mb-6" data-testid="role-choice" disabled={disabled}>
      <legend className="text-sm font-semibold text-ink">I want to join as</legend>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        {ROLES.map(({ id, title, text, Icon }) => {
          const selected = value === id;
          return (
            <label
              key={id}
              className={`relative flex cursor-pointer flex-col rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 focus-within:ring-offset-canvas sm:p-3.5 ${selected ? 'border-primary-500 bg-tint' : 'border-line bg-surface-1 hover:border-line-strong'}`}
              data-testid={`role-${id}`}
            >
              <input type="radio" name="signup-role" value={id} checked={selected} onChange={() => onChange(id)} className="sr-only" />
              <span className="flex items-center justify-between gap-2">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${selected ? 'bg-primary-500 text-neutral-950' : 'bg-surface-2 text-ink-muted'}`}><Icon className="h-4 w-4" aria-hidden /></span>
                <span aria-hidden className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border ${selected ? 'border-primary-500 bg-primary-500 text-neutral-950' : 'border-line-strong'}`}>
                  {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
              </span>
              <span className="mt-2 text-sm font-semibold text-ink">{title}</span>
              <span className="mt-0.5 text-xs leading-snug text-ink-muted">{text}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-2.5 text-xs text-ink-subtle" aria-live="polite" data-testid="role-next">{NEXT[value]}</p>
    </fieldset>
  );
}
