/**
 * Step 1 of sign-up: choose the account type (Student or Instructor; the public sign-up roles in
 * lib/account-approval.js). Native radio inputs inside labelled cards, so keyboard (arrow keys),
 * screen readers and form semantics work as standard. Nothing is selected until the person picks:
 * the registration buttons stay disabled until then, and the server refuses a missing role.
 */

import { Check, GraduationCap, Presentation } from 'lucide-react';

export type SignupRole = 'student' | 'instructor';

const ROLES: Array<{ id: SignupRole; title: string; text: string; next: string; Icon: typeof GraduationCap }> = [
  { id: 'student', title: 'Student', text: 'Learn forex: courses in order, a practice desk with virtual funds, and the community.', next: 'Verify your email, then set up your profile.', Icon: GraduationCap },
  { id: 'instructor', title: 'Instructor', text: 'Teach on ForexOrbit: build courses, grade work and review students’ trades.', next: 'Verify your email, then wait for Super Admin approval.', Icon: Presentation },
];

export default function RoleChoice({ value, onChange, disabled = false }: { value: SignupRole | ''; onChange: (role: SignupRole) => void; disabled?: boolean }) {
  return (
    <fieldset className="mb-6" data-testid="role-choice" disabled={disabled}>
      <legend className="text-sm font-semibold text-ink">
        <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-600 text-[11px] font-bold text-white">1</span>
        Choose your account type
      </legend>
      <div className="mt-3 grid gap-3">
        {ROLES.map(({ id, title, text, next, Icon }) => {
          const selected = value === id;
          return (
            <label
              key={id}
              className={`relative flex cursor-pointer items-start gap-3 rounded-panel border p-4 transition-colors focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 focus-within:ring-offset-canvas ${selected ? 'border-primary-500 bg-tint shadow-panel' : 'border-line bg-surface-1 hover:border-line-strong'}`}
              data-testid={`role-${id}`}
            >
              <input type="radio" name="signup-role" value={id} checked={selected} onChange={() => onChange(id)} className="sr-only" />
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${selected ? 'bg-primary-600 text-white' : 'bg-surface-2 text-ink-muted'}`}><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-ink">{title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{text}</span>
                <span className="mt-1.5 block text-xs text-ink-subtle">{next}</span>
              </span>
              <span aria-hidden className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-primary-600 bg-primary-600 text-white' : 'border-line-strong'}`}>
                {selected && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
