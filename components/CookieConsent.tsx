/**
 * Cookie banner and cookie settings dialog (lib/consent.ts; Cookie Policy /cookies).
 *
 * First visit: a banner with three equal choices: Reject non-essential, Customise, Accept all.
 * Nothing optional runs before a choice, and closing or ignoring the banner leaves everything
 * optional off. "Cookie settings" (footers, the Cookie Policy, the video placeholder) reopens the
 * dialog at any time; a change takes effect at once and removes what a withdrawn category stored.
 *
 * Accessibility: the banner is a labelled region that does not block the page; the dialog is
 * modal, traps focus, closes with Escape and returns focus to what opened it. Toggles are switches
 * (role="switch", aria-checked). No box is pre-ticked. The dialog stacks above every other overlay
 * (z 10060, above the install prompt at 10050), since the visitor opened it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Cookie, X } from 'lucide-react';
import { ALL_DENIED, ALL_GRANTED, type ConsentChoices, OPEN_SETTINGS_EVENT, saveConsent } from '@/lib/consent';
import { useConsent } from '@/hooks/useConsent';
import { adsConfigured } from '@/lib/ads-config';
import { COOKIE_CATEGORIES } from '@/lib/cookie-inventory';

const equalButton = 'inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fo-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fo-surface-1)]';
const solid = `${equalButton} bg-[#141517] text-[#F6F1E8] hover:bg-black dark:bg-[#F6F1E8] dark:text-[#141517] dark:hover:bg-white`;
const outline = `${equalButton} border border-line text-ink hover:bg-tint`;

export default function CookieConsent() {
  const { ready, consent } = useConsent();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ConsentChoices>(ALL_DENIED);
  const [showAds, setShowAds] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => { setShowAds(adsConfigured()); }, []);

  const openSettings = useCallback(() => {
    returnFocus.current = (document.activeElement as HTMLElement) || null;
    setDraft(consent ? { functional: consent.functional, media: consent.media, advertising: consent.advertising } : ALL_DENIED);
    setOpen(true);
  }, [consent]);

  useEffect(() => {
    window.addEventListener(OPEN_SETTINGS_EVENT, openSettings);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, openSettings);
  }, [openSettings]);

  const close = useCallback(() => {
    setOpen(false);
    const el = returnFocus.current;
    if (el && typeof el.focus === 'function') setTimeout(() => el.focus(), 0);
  }, []);

  const decide = useCallback((choices: ConsentChoices) => {
    saveConsent(showAds ? choices : { ...choices, advertising: false });
    close();
  }, [close, showAds]);

  // Focus the dialog, trap Tab inside it, close on Escape.
  useEffect(() => {
    if (!open) return;
    const node = dialogRef.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])') || []);
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!ready) return null;
  const categories = COOKIE_CATEGORIES.filter((c) => c.id !== 'advertising' || showAds);

  return (
    <>
      {!consent && !open && (
        <section
          aria-labelledby="cookie-banner-title"
          className="fixed inset-x-0 bottom-0 z-[150] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
          data-testid="cookie-banner"
        >
          <div className="mx-auto max-w-4xl rounded-2xl border border-line bg-surface-1 p-4 shadow-[0_18px_50px_-12px_rgba(15,16,18,0.35)] sm:p-5 lg:flex lg:items-center lg:gap-6">
            <div className="min-w-0 flex-1">
              <h2 id="cookie-banner-title" className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Cookie className="h-4 w-4 text-[var(--fo-brand-strong)]" aria-hidden />
                Cookies on ForexOrbit Academy
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
                We use cookies that are needed for the site to work. With your permission we also use optional ones: to remember invite links and video positions, and to load lesson videos from YouTube or Vimeo. We use no analytics or tracking. <Link href="/cookies" className="font-medium text-[var(--fo-brand-strong)] underline underline-offset-2">Cookie Policy</Link>
              </p>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 lg:mt-0 lg:w-[27rem] lg:shrink-0">
              <button type="button" className={solid} onClick={() => decide(ALL_DENIED)} data-testid="cookie-reject">Reject non-essential</button>
              <button type="button" className={outline} onClick={openSettings} data-testid="cookie-customise">Customise</button>
              <button type="button" className={solid} onClick={() => decide(ALL_GRANTED)} data-testid="cookie-accept">Accept all</button>
            </div>
          </div>
        </section>
      )}

      {open && (
        <div className="fixed inset-0 z-[10060] flex items-end justify-center bg-black/50 p-3 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-settings-title"
            aria-describedby="cookie-settings-desc"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface-1 p-5 shadow-2xl sm:p-6"
            data-testid="cookie-settings"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 id="cookie-settings-title" className="font-display text-lg font-semibold text-ink">Cookie settings</h2>
              <button type="button" onClick={close} className="-m-1 rounded-lg p-1 text-ink-muted hover:bg-tint hover:text-ink" aria-label="Close cookie settings">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <p id="cookie-settings-desc" className="mt-1 text-sm text-ink-muted">
              Choose which optional cookies we may use. You can change this at any time from &ldquo;Cookie settings&rdquo; at the bottom of every page.
            </p>

            <ul className="mt-5 space-y-3">
              {categories.map((c) => {
                const on = c.required ? true : Boolean(draft[c.id as keyof ConsentChoices]);
                const labelId = `cookie-cat-${c.id}`;
                return (
                  <li key={c.id} className="rounded-xl border border-line p-4">
                    <div className="flex items-center justify-between gap-4">
                      <span id={labelId} className="text-sm font-semibold text-ink">{c.label}</span>
                      {c.required ? (
                        <span className="text-xs font-semibold text-ink-subtle">Always on</span>
                      ) : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-labelledby={labelId}
                          data-testid={`cookie-toggle-${c.id}`}
                          onClick={() => setDraft((d) => ({ ...d, [c.id]: !on }))}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fo-brand)] focus-visible:ring-offset-2 ${on ? 'bg-[#F18F10]' : 'bg-[var(--fo-line-strong,#C9C2B6)]'}`}
                        >
                          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[1.375rem]' : 'translate-x-0.5'}`} aria-hidden />
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{c.summary}</p>
                  </li>
                );
              })}
            </ul>
            {!showAds && <p className="mt-3 text-xs text-ink-subtle">We do not use analytics or advertising cookies.</p>}

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button type="button" className={solid} onClick={() => decide(ALL_DENIED)}>Reject all</button>
              <button type="button" className={outline} onClick={() => decide(draft)} data-testid="cookie-save">Save choices</button>
              <button type="button" className={solid} onClick={() => decide(ALL_GRANTED)}>Accept all</button>
            </div>
            <p className="mt-4 text-xs text-ink-subtle">
              Details: <Link href="/cookies" className="underline underline-offset-2 hover:text-ink">Cookie Policy</Link> and <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link>.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
