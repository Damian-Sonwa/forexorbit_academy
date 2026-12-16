import { openCookieSettings } from '@/lib/consent';

/** Reopens the cookie settings dialog (components/CookieConsent.tsx) from anywhere. */
export default function CookieSettingsButton({ className = '' }: { className?: string }) {
  return (
    <button type="button" onClick={openCookieSettings} className={className} data-testid="cookie-settings-link">
      Cookie settings
    </button>
  );
}
