/**
 * Who operates ForexOrbit Academy, and the list of public trust pages, in one place.
 *
 * VERIFIED FACTS ONLY. ForexOrbit Academy is independently founded and operated by an individual.
 * It is NOT a registered company, broker, bank or regulated investment firm, and nothing here may
 * say otherwise. Public contact addresses live in lib/contact.ts.
 *
 * OWNER INPUT NEEDED (docs/audits/FOREXORBIT_FOUNDER_IDENTITY_AND_TRUST_IMPLEMENTATION.md, section 7):
 * every OPERATOR field is null until the owner supplies the text AND approves publishing it. While
 * founderName is null the About page shows no founder card and no personal details at all.
 */

export type Operator = {
  /** The founder's public name, exactly as they want it shown. */
  founderName: string | null;
  /** A short role line, e.g. "Founder". */
  founderRole: string | null;
  /** A short first-person or third-person story, written or approved by the founder. */
  founderStory: string | null;
  /** Path of an approved photo under /public, e.g. "/images/founder.jpg". */
  founderPhoto: string | null;
};

export const OPERATOR: Operator = Object.freeze({
  founderName: null,
  founderRole: null,
  founderStory: null,
  founderPhoto: null,
});

/** ISO date of the last substantive revision of each policy (shown as "Last updated"). */
export const POLICY_UPDATED = Object.freeze({
  terms: '2026-12-16',
  privacy: '2026-12-16',
  refunds: '2026-12-16',
  risk: '2026-12-16',
  disclaimer: '2026-12-16',
});

/** A policy date for display, e.g. "16 December 2026". Fixed time zone so server and client agree. */
export function formatPolicyDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** The trust pages, in reading order: the index beside every trust page and the /legal hub. */
export const TRUST_PAGES = Object.freeze([
  { href: '/about', label: 'About & founder', blurb: 'What ForexOrbit Academy is, why it exists and who runs it.' },
  { href: '/support', label: 'Contact', blurb: 'General, technical, student and business enquiries, feedback and complaints.' },
  { href: '/terms', label: 'Terms of service', blurb: 'The rules for using the platform, its courses and its practice desk.' },
  { href: '/privacy', label: 'Privacy policy', blurb: 'What we collect, why, who processes it and your choices.' },
  { href: '/refunds', label: 'Refund policy', blurb: 'How course payments work and how refund requests are reviewed.' },
  { href: '/risk-disclosure', label: 'Risk disclosure', blurb: 'The real risks of trading forex, and why practice results are simulated.' },
  { href: '/disclaimer', label: 'Educational disclaimer', blurb: 'Why lessons and feedback are general education, not personal advice.' },
  { href: '/legal', label: 'All policies', blurb: 'Every policy and trust page in one place.' },
] as const);
