/**
 * Cookie Policy (/cookies). Built from lib/cookie-inventory.ts, the audited list of every cookie and
 * storage item the code uses (tests/cookie-consent.test.js keeps the two in step), and the consent
 * rules in lib/consent.ts. NEEDS PROFESSIONAL REVIEW like the other policies (implementation report).
 */
import Link from 'next/link';
import { SlidersHorizontal } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import CookieSettingsButton from '@/components/CookieSettingsButton';
import { COOKIE_CATEGORIES, FIRST_PARTY, THIRD_PARTY, type CookieCategoryId } from '@/lib/cookie-inventory';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { SUPPORT_EMAIL, supportMailto } from '@/lib/contact';
import { breadcrumbLd } from '@/lib/seo';

function Items({ category }: { category: CookieCategoryId }) {
  const own = FIRST_PARTY.filter((i) => i.category === category);
  const theirs = THIRD_PARTY.filter((t) => t.category === category);
  return (
    <div className="!mt-4 space-y-3">
      {own.map((i) => (
        <div key={i.name} className="rounded-xl border border-line bg-surface-1 p-4" data-testid="cookie-item">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <code className="break-all rounded bg-tint px-1.5 py-0.5 text-[0.8125rem] font-semibold text-ink">{i.name}</code>
            <span className="text-xs text-ink-subtle">{i.type} · {i.provider}</span>
          </p>
          <p className="mt-2 text-sm">{i.purpose}</p>
          <p className="mt-1 text-xs text-ink-subtle">Kept: {i.duration}</p>
        </div>
      ))}
      {theirs.map((t) => (
        <div key={t.provider} className="rounded-xl border border-dashed border-line p-4">
          <p className="text-sm font-semibold text-ink">{t.provider} <span className="font-normal text-ink-subtle">(third party)</span></p>
          <p className="mt-1 text-sm">{t.when}</p>
          <p className="mt-1 text-xs"><a href={t.policy} rel="noopener noreferrer" target="_blank">{t.provider} privacy policy</a></p>
        </div>
      ))}
    </div>
  );
}

export default function CookiePolicy() {
  const cat = (id: CookieCategoryId) => COOKIE_CATEGORIES.find((c) => c.id === id)!;
  return (
    <>
      <PageSeo path="/cookies" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Cookie Policy', '/cookies']])]} />
      <TrustLayout
        path="/cookies"
        kicker="Cookie Policy"
        title="Cookie Policy"
        lede={<p>Which cookies and similar technologies ForexOrbit Academy uses, why, and how you control them.</p>}
        updated={POLICY_UPDATED.cookies}
      >
        <div className="!mb-8 flex flex-col gap-4 rounded-panel border border-line bg-surface-1 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-[var(--fo-brand-strong)]"><SlidersHorizontal className="h-4 w-4" aria-hidden /></span>
            <div>
              <p className="font-semibold text-ink">Your cookie choices</p>
              <p className="mt-0.5 text-sm text-ink-muted">Change them at any time. Optional cookies stay off unless you turn them on.</p>
            </div>
          </div>
          <CookieSettingsButton className="btn btn-primary btn-sm shrink-0" />
        </div>

        <TrustSection id="summary" title="1. In short">
          <ul>
            <li>We use <strong>strictly necessary</strong> cookies and storage to keep you signed in, keep sign-in and payments secure, and make features you choose work. These are always on.</li>
            <li><strong>Optional</strong> cookies (functional cookies and video embeds) are used <strong>only if you allow them</strong>. Until you choose, and if you reject them, they stay off.</li>
            <li>We use <strong>no analytics, tracking, social-media or advertising cookies</strong>, and no ads run on the platform. Our fonts are served from our own site, not from Google.</li>
          </ul>
        </TrustSection>

        <TrustSection id="what" title="2. What cookies and similar technologies are">
          <p>A cookie is a small file a website stores in your browser. Websites can also store data with &ldquo;local storage&rdquo;, &ldquo;session storage&rdquo;, IndexedDB and the cache a service worker uses. This policy covers all of them, and we call them &ldquo;cookies&rdquo; for short. <strong>First-party</strong> cookies are set by ForexOrbit Academy; <strong>third-party</strong> cookies are set by another company whose service a page uses.</p>
        </TrustSection>

        <TrustSection id="choices" title="3. How your choice works">
          <ul>
            <li>On your first visit a banner offers <strong>Reject non-essential</strong>, <strong>Customise</strong> and <strong>Accept all</strong>, equally. Ignoring or closing it leaves optional cookies off.</li>
            <li>You can choose each category separately under Customise. Nothing is pre-selected.</li>
            <li>Change your mind at any time with <strong>Cookie settings</strong> at the bottom of every page, in your account under Settings, Appearance, or with the button above. When you withdraw a category, what it stored on your device is deleted.</li>
            <li>Your choice is kept in the <code>fo_consent</code> cookie for 6 months; after that we ask again. It applies to this browser on this device.</li>
            <li>A single lesson video can also be loaded on its own, by choosing &ldquo;Load this video&rdquo;, without allowing all video embeds.</li>
          </ul>
        </TrustSection>

        <TrustSection id="necessary" title={`4. ${cat('necessary').label}`}>
          <p>{cat('necessary').summary} They need no consent because the site, or a feature you asked for, cannot work without them. Blocking them in your browser will stop sign-in from working.</p>
          <Items category="necessary" />
        </TrustSection>

        <TrustSection id="functional" title={`5. ${cat('functional').label} (optional)`}>
          <p>{cat('functional').summary} Without them, invites still work if you sign up during the same visit, and videos start from the beginning.</p>
          <Items category="functional" />
        </TrustSection>

        <TrustSection id="media" title={`6. ${cat('media').label} (optional)`}>
          <p>Some lesson videos are hosted on YouTube or Vimeo. Their players are third-party services: loading one sends your IP address and browser details to that company, which may set its own cookies. So these players load only if you allow video embeds or choose to load a specific video. Videos stored on our own file storage play directly and need no consent.</p>
          <Items category="media" />
        </TrustSection>

        <TrustSection id="advertising" title="7. Advertising">
          <p>No ads run on ForexOrbit Academy, and we use no advertising cookies. The platform has code for ads in some free lessons, switched off. If we ever switch ads on, we will update this policy first, add an advertising choice to the cookie settings, and load ads only for people who allow them.</p>
        </TrustSection>

        <TrustSection id="not-used" title="8. What we do not use">
          <ul>
            <li>No analytics or statistics tools (such as Google Analytics).</li>
            <li>No social-media pixels or tracking scripts, and no fingerprinting to identify you.</li>
            <li>No Google Fonts requests: our fonts are stored on and served from our own site.</li>
            <li>No sale or sharing of cookie data with advertisers.</li>
          </ul>
        </TrustSection>

        <TrustSection id="browser" title="9. Managing cookies in your browser">
          <p>As well as our cookie settings, you can block or delete cookies and site data in your browser&rsquo;s settings (for example under Privacy or Site settings). Deleting them signs you out, removes lessons saved for offline reading, and resets your choices, so the banner will appear again.</p>
        </TrustSection>

        <TrustSection id="changes" title="10. Changes to this policy">
          <p>We update this policy whenever the cookies we use change. The date at the top shows the latest version. If we add a new optional category, we will ask for your choice again.</p>
        </TrustSection>

        <TrustSection id="contact" title="11. Contact">
          <p>Questions about cookies or your data: <a href={supportMailto('Cookies and privacy')}>{SUPPORT_EMAIL}</a>. See also our <Link href="/privacy">Privacy Policy</Link>.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
