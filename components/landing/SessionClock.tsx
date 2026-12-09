/**
 * "The market, right now": the four forex sessions on today's UTC strip, which are open, when
 * each opens or closes, and the London–New York overlap. Computed from the visitor's clock with
 * the time zone database (lib/market-sessions.ts); no network request, no prices.
 * The server renders the hours only; the live state appears after mount and updates every 30 s.
 */

import { useEffect, useState } from 'react';
import { SESSIONS, localHours, marketSnapshot, untilText, utcTime, utcWeekdayTime, type MarketSnapshot } from '@/lib/market-sessions';

const AXIS = ['00', '06', '12', '18', '24'];

function headline(snap: MarketSnapshot): string {
  if (!snap.marketOpen) return 'The forex market is closed for the weekend.';
  if (snap.overlap) return 'London and New York are both open: usually the busiest hours of the day.';
  const open = snap.sessions.filter((s) => s.open).map((s) => s.def.name);
  if (open.length === 0) return 'Between sessions: a quieter hour.';
  if (open.length === 1) return `${open[0]} is open.`;
  return `${open.slice(0, -1).join(', ')} and ${open[open.length - 1]} are open.`;
}

export default function SessionClock() {
  const [snap, setSnap] = useState<MarketSnapshot | null>(null);

  useEffect(() => {
    const tick = () => setSnap(marketSnapshot(new Date()));
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const nowMinute = snap ? snap.at.getUTCHours() * 60 + snap.at.getUTCMinutes() : null;
  const local = snap ? snap.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <div className="lx-card overflow-hidden">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12 lg:p-10">
        <div>
          <p className="lx-kicker">Live · session clock</p>
          <h2 className="lx-serif mt-4 text-[2.5rem] leading-[1.02] sm:text-5xl">The market, right now.</h2>
          <p className="lx-num mt-6 flex items-baseline gap-3" aria-live="polite">
            <span className="lx-serif text-6xl leading-none text-[var(--fo-text)] sm:text-7xl">{snap ? utcTime(snap.at) : '--:--'}</span>
            <span className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--fo-text-muted)]">UTC</span>
          </p>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-[var(--fo-text-muted)]" data-testid="session-headline">
            {snap ? headline(snap) : 'Reading your clock…'}
            {snap && !snap.marketOpen && snap.reopensAt ? ` It reopens ${utcWeekdayTime(snap.reopensAt)}, in ${untilText(snap.at, snap.reopensAt)}.` : ''}
          </p>
          <p className="mt-6 max-w-sm text-sm leading-relaxed text-[var(--fo-text-subtle)]">
            Liquidity follows the sun: price behaves differently in each session. The first course explains why, and when not to trade.
          </p>
        </div>

        <div>
          <ul className="space-y-4">
            {SESSIONS.map((def) => {
              const s = snap?.sessions.find((x) => x.def.id === def.id);
              const open = Boolean(s?.open);
              return (
                <li key={def.id}>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="font-semibold">
                      {def.name}
                      <span className="lx-num ml-2 text-sm font-normal text-[var(--fo-text-subtle)]">{localHours(def)} local</span>
                    </p>
                    <p className="lx-num text-sm">
                      {!snap ? (
                        <span className="text-[var(--fo-text-subtle)]">—</span>
                      ) : open ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--fo-up)]">
                          <span className="relative flex h-2 w-2" aria-hidden>
                            <span className="lx-pulse absolute inset-0 rounded-full bg-[var(--fo-up)]" />
                            <span className="relative h-2 w-2 rounded-full bg-[var(--fo-up)]" />
                          </span>
                          Open{s?.changesAt ? ` · closes in ${untilText(snap.at, s.changesAt)}` : ''}
                        </span>
                      ) : (
                        <span className="text-[var(--fo-text-muted)]">Closed{s?.changesAt ? ` · opens in ${untilText(snap.at, s.changesAt)}` : ''}</span>
                      )}
                    </p>
                  </div>
                  <div className="lx-track" aria-hidden>
                    {(s?.segments ?? []).map(([a, b]) => (
                      <span
                        key={a}
                        className="lx-track-bar"
                        style={{
                          left: `${(a / 1440) * 100}%`,
                          width: `${((b - a) / 1440) * 100}%`,
                          background: open ? 'var(--fo-brand)' : 'color-mix(in srgb, var(--fo-brand) 22%, var(--fo-surface-3))',
                        }}
                      />
                    ))}
                    {nowMinute !== null && <span className="lx-now" style={{ left: `${(nowMinute / 1440) * 100}%` }} />}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="lx-num mt-2 flex justify-between text-xs text-[var(--fo-text-subtle)]" aria-hidden>
            {AXIS.map((h) => <span key={h}>{h}</span>)}
          </div>
          <p className="mt-5 text-xs leading-relaxed text-[var(--fo-text-subtle)]">
            Bars show today&rsquo;s session hours in UTC, adjusted for daylight saving. Typical hours only: bank holidays are not shown.
            {local ? ` Your clock: ${local}.` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}
