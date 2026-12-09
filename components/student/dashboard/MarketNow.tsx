/**
 * "Market now" on the student dashboard: the compact form of the landing page's session clock.
 * Which sessions are open, from the visitor's clock (lib/market-sessions.ts); no prices, no
 * network request. Renders the session names on the server; the live state after mount.
 */

import { useEffect, useState } from 'react';
import { SESSIONS, marketSnapshot, sessionHeadline, untilText, utcTime, type MarketSnapshot } from '@/lib/market-sessions';

export default function MarketNow() {
  const [snap, setSnap] = useState<MarketSnapshot | null>(null);

  useEffect(() => {
    const tick = () => setSnap(marketSnapshot(new Date()));
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const minute = snap ? snap.at.getUTCHours() * 60 + snap.at.getUTCMinutes() : null;

  return (
    <section className="lx-card p-5" aria-labelledby="market-now-title" data-testid="market-now">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="market-now-title" className="lx-kicker">Market now</h2>
        <p className="lx-num text-sm text-ink-subtle">
          <span className="lx-serif text-2xl leading-none text-ink">{snap ? utcTime(snap.at) : '--:--'}</span> UTC
        </p>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted" aria-live="polite">{snap ? sessionHeadline(snap) : 'Reading your clock…'}</p>
      <ul className="mt-4 space-y-2.5">
        {SESSIONS.map((def) => {
          const s = snap?.sessions.find((x) => x.def.id === def.id);
          return (
            <li key={def.id}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2 font-medium text-ink">
                  <span aria-hidden className={`h-2 w-2 rounded-full ${s?.open ? 'bg-[var(--fo-up)]' : 'bg-[var(--fo-line-strong)]'}`} />
                  {def.name}
                </span>
                <span className={`lx-num text-xs ${s?.open ? 'font-semibold text-up' : 'text-ink-subtle'}`}>
                  {!snap || !s ? '' : s.open ? (s.changesAt ? `Open · ${untilText(snap.at, s.changesAt)} left` : 'Open') : s.changesAt ? `opens in ${untilText(snap.at, s.changesAt)}` : 'Closed'}
                </span>
              </div>
              <div className="relative mt-1.5 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                {(s?.segments ?? []).map(([a, b]) => (
                  <span key={a} className="absolute inset-y-0 rounded-full" style={{ left: `${(a / 1440) * 100}%`, width: `${((b - a) / 1440) * 100}%`, background: s?.open ? 'var(--fo-brand)' : 'color-mix(in srgb, var(--fo-brand) 25%, transparent)' }} />
                ))}
                {minute !== null && <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${(minute / 1440) * 100}%` }} />}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-ink-subtle">Typical session hours in UTC, with daylight saving. Practise when the pair you study is active.</p>
    </section>
  );
}
