/**
 * Words for the Communication Centre's classification (lib/communication/inbox-classify.js):
 * category labels, the reasons in plain language, and the welfare notice. Display only.
 */

import type { InboxCategory } from '@/lib/communication/inbox';

export const CATEGORY_META: Record<InboxCategory, { label: string; chip: string; help: string }> = {
  support: { label: 'Support request', chip: '', help: 'A question or problem sent to Support.' },
  feedback: { label: 'Product feedback', chip: '', help: 'Comments or ideas sent to Feedback.' },
  genuine: { label: 'Genuine enquiry', chip: 'chip-up', help: 'Checked by an administrator: a real person writing to ForexOrbit.' },
  marketing: { label: 'Marketing', chip: '', help: 'Unsolicited promotion (SEO, listings, web services...).' },
  suspicious: { label: 'Suspicious', chip: 'chip-down', help: 'Signs of phishing, fraud or impersonation. Do not open links or attachments you do not expect.' },
  uncertain: { label: 'Needs a look', chip: 'chip-brand', help: 'Some signals, not enough to decide. Read it and choose a category.' },
};

export const CATEGORY_ORDER: InboxCategory[] = ['support', 'feedback', 'genuine', 'uncertain', 'marketing', 'suspicious'];

const REASONS: Record<string, string> = {
  'marketing:seo': 'SEO or backlink offer',
  'marketing:ranking': 'Promises search rankings',
  'marketing:search_registration': 'Search or domain "registration" offer',
  'marketing:web_services': 'Web design or marketing services pitch',
  'marketing:leads_traffic': 'Traffic, leads or guest-post offer',
  'marketing:pitch': 'Cold sales pitch wording',
  'marketing:bulk': 'Bulk-mail wording (unsubscribe, opt out)',
  'suspicious:credentials': 'Asks about passwords or account access',
  'suspicious:money': 'Money, crypto or inheritance wording',
  'suspicious:payment_pressure': 'Payment pressure or fake invoice',
  'links:many': 'Many different links',
  'links:shortener': 'Uses a link shortener',
  'links:ip_address': 'Link to a bare IP address',
  'auth:dmarc_fail': 'Sender failed DMARC (may be forged)',
  'auth:spf_dkim_fail': 'Sender failed SPF and DKIM',
  'identity:claims_forexorbit': 'Name claims ForexOrbit, address does not',
  'header:auto_submitted': 'Sent automatically',
  'header:list_unsubscribe': 'Mailing-list email',
  'welfare:possible_risk': 'May describe someone at risk',
  'blocked:email': 'Sender address is blocked',
  'blocked:domain': 'Sender domain is blocked',
  'volume:sender_flood': 'Many emails from this sender in an hour',
  'volume:repeated_content': 'Same text sent again',
  manual: 'Marked by an administrator',
};

export const reasonText = (r: string) => REASONS[r] || r.replace(/[_:]/g, ' ');

export const SOURCE_LABEL: Record<string, string> = {
  resend_inbox: 'Email (Resend Inbox)',
  resend_receiving: 'Email (Resend receiving)',
};

/**
 * Shown when an email may describe someone at risk. It speaks to the administrator only; nothing is
 * sent to the sender automatically, and ForexOrbit does not claim to be a crisis service.
 */
export const WELFARE_NOTICE = 'This email may describe someone at risk of harm. Please read it yourself rather than relying on the filters. ForexOrbit is not a crisis service: if you reply, be kind and brief, and suggest the person contacts local emergency services or a crisis line where they live. Mark it as reviewed once a person has read it.';
