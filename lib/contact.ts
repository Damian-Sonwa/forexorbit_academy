/**
 * ForexOrbit's public contact addresses, in one place. Both are Resend inboxes that arrive in the
 * Communication Centre (Admin → Communication Centre: Support and Feedback tabs).
 *   Support   questions and problems: account, sign-in, payments, courses, technical issues
 *   Feedback  ideas, suggestions and comments about the product and courses
 */

export const SUPPORT_EMAIL = 'support@mail.forexorbit-academy.top';
export const FEEDBACK_EMAIL = 'feedback@mail.forexorbit-academy.top';

const mailto = (address: string, subject: string) => `mailto:${address}?subject=${encodeURIComponent(subject)}`;

/** Opens the person's email app addressed to Support, with a subject line. */
export const supportMailto = (subject = 'Support request') => mailto(SUPPORT_EMAIL, subject);
/** Opens the person's email app addressed to Feedback, with a subject line. */
export const feedbackMailto = (subject = 'Product feedback') => mailto(FEEDBACK_EMAIL, subject);
