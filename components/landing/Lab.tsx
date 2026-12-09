/**
 * The landing lab: two small exercises from the first courses, usable without an account.
 *   Size a position  how many lots for a chosen risk and stop (lib/landing-lab.ts positionSize)
 *   Read a candle    what a candle's body and wicks say (readCandle), with presets and a slider
 * Nothing is sent anywhere; nothing is stored.
 */

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { CANDLE_PRESETS, PIP_VALUE_PER_LOT_USD, normaliseCandle, positionSize, readCandle, type Ohlc } from '@/lib/landing-lab';

type Tab = 'size' | 'candle';

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n < 100 ? 2 : 0 });

export default function Lab({ ctaHref }: { ctaHref: string }) {
  const [tab, setTab] = useState<Tab>('size');
  const base = useId();
  const tabs: Array<[Tab, string]> = [['size', 'Size a position'], ['candle', 'Read a candle']];

  return (
    <div className="lx-card overflow-hidden">
      <div className="flex flex-col gap-4 border-b lx-rule px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div role="tablist" aria-label="Lab exercises" className="lx-seg self-start">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${base}-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`${base}-panel-${id}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-sm text-[var(--fo-text-subtle)]">No account needed. Nothing you enter leaves this page.</p>
      </div>
      <div role="tabpanel" id={`${base}-panel-${tab}`} aria-labelledby={`${base}-tab-${tab}`} className="p-5 sm:p-8">
        {tab === 'size' ? <SizePosition /> : <ReadCandle />}
        <div className="mt-8 flex flex-col gap-3 border-t lx-rule pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-sm leading-relaxed text-[var(--fo-text-muted)]">
            {tab === 'size'
              ? 'Sizing from the stop, not from a feeling, is the habit the risk course builds, then the practice desk tests.'
              : 'A candle is a summary of a fight. The chart course teaches you to read it in context: where it formed, and what came before.'}
          </p>
          <Link href={ctaHref} className="lx-btn lx-btn-ghost shrink-0">
            Continue in a course <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

function SizePosition() {
  const id = useId();
  const [balance, setBalance] = useState(5000);
  const [risk, setRisk] = useState(1);
  const [stop, setStop] = useState(25);
  const result = useMemo(() => positionSize({ balance, riskPercent: risk, stopPips: stop }), [balance, risk, stop]);
  const share = Math.min(100, (result.riskAtStop / Math.max(balance, 1)) * 100);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
      <div className="space-y-6">
        <div>
          <label htmlFor={`${id}-balance`} className="text-sm font-semibold">Account balance (USD)</label>
          <input
            id={`${id}-balance`}
            type="number"
            inputMode="decimal"
            min={100}
            max={10_000_000}
            step={100}
            value={Number.isFinite(balance) ? balance : ''}
            onChange={(e) => setBalance(Math.min(10_000_000, Math.max(0, Number(e.target.value))))}
            className="lx-field lx-num mt-2"
          />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${id}-risk`} className="text-sm font-semibold">Risk per trade</label>
            <span className="lx-num text-sm font-semibold text-[var(--fo-brand-strong)]">{risk.toFixed(2)}%</span>
          </div>
          <input id={`${id}-risk`} type="range" min={0.25} max={3} step={0.25} value={risk} onChange={(e) => setRisk(Number(e.target.value))} className="lx-range mt-1" />
          <p className="text-xs text-[var(--fo-text-subtle)]">Many courses suggest 0.5–2% while you learn.</p>
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${id}-stop`} className="text-sm font-semibold">Stop-loss distance</label>
            <span className="lx-num text-sm font-semibold text-[var(--fo-brand-strong)]">{stop} pips</span>
          </div>
          <input id={`${id}-stop`} type="range" min={5} max={150} step={1} value={stop} onChange={(e) => setStop(Number(e.target.value))} className="lx-range mt-1" />
          <p className="text-xs text-[var(--fo-text-subtle)]">Placed where the idea is proven wrong, then the size follows.</p>
        </div>
      </div>

      <div className="lx-panel p-6 sm:p-7" aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] lx-panel-muted">Position size</p>
        {result.tooSmall ? (
          <p className="mt-3 text-lg leading-relaxed">
            Too small to trade: a {stop}-pip stop on {money(result.riskBudget)} of risk is under the smallest size (0.01 lots). Tighten the stop only if the chart allows it, or skip the trade.
          </p>
        ) : (
          <>
            <p className="lx-num lx-serif mt-2 text-5xl leading-none sm:text-6xl">
              {result.lots.toFixed(2)}
              <span className="ml-2 align-middle font-sans text-base font-semibold lx-panel-muted">lots</span>
            </p>
            <p className="lx-num mt-2 text-sm lx-panel-muted">{result.units.toLocaleString('en-US')} units</p>
            <dl className="lx-num mt-6 grid grid-cols-2 gap-4 border-t lx-panel-line pt-5 text-sm">
              <div>
                <dt className="lx-panel-muted">Loss if the stop is hit</dt>
                <dd className="mt-1 text-lg font-semibold text-[#f8a0a6]">−{money(result.riskAtStop)}</dd>
              </div>
              <div>
                <dt className="lx-panel-muted">Gain at a 2 : 1 target</dt>
                <dd className="mt-1 text-lg font-semibold text-[#7fe0b6]">+{money(result.rewardAt2R)}</dd>
              </div>
            </dl>
            <div className="mt-5" aria-hidden>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-[#f2656f] transition-[width] duration-500" style={{ width: `${Math.max(0.6, share)}%` }} />
              </div>
              <p className="lx-num mt-2 text-xs lx-panel-muted">{share.toFixed(2)}% of the account at risk</p>
            </div>
          </>
        )}
        <p className="mt-6 text-xs leading-relaxed lx-panel-muted">
          For pairs quoted in US dollars (EUR/USD, GBP/USD, AUD/USD), where one standard lot moves about ${PIP_VALUE_PER_LOT_USD} per pip. Rounded down to 0.01 lots, so the loss never exceeds your risk.
        </p>
      </div>
    </div>
  );
}

function ReadCandle() {
  const id = useId();
  const [preset, setPreset] = useState(CANDLE_PRESETS[1].id);
  const [candle, setCandle] = useState<Ohlc>(CANDLE_PRESETS[1].candle);
  const c = normaliseCandle(candle);
  const reading = readCandle(c);
  const color = reading.bullish ? 'var(--lx-up)' : 'var(--lx-down)';
  const top = (v: number) => `${100 - v}%`;
  const bodyTop = Math.max(c.open, c.close);
  const bodyHeight = Math.max(0.8, Math.abs(c.open - c.close));
  // Keep the open and close labels apart when the body is thin.
  const apart = Math.abs(c.open - c.close) < 9;
  const openAt = apart ? (c.open >= c.close ? c.open + 4 : c.open - 4) : c.open;
  const closeAt = apart ? (c.close > c.open ? c.close + 4 : c.close - 4) : c.close;

  const label = (value: number, text: string, side: 'left' | 'right') => (
    <span
      className={`lx-candle-part lx-num flex items-center gap-2 text-xs font-semibold ${side === 'left' ? 'flex-row-reverse' : ''}`}
      style={{ top: top(value), transform: `translate(${side === 'left' ? 'calc(-100% - 3.25rem)' : '3.25rem'}, -50%)`, left: '50%' }}
    >
      <span className="h-px w-5 bg-white/25" aria-hidden />
      <span className="whitespace-nowrap">{text}</span>
    </span>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12">
      <div className="lx-panel flex items-center justify-center px-4 py-8">
        <div className="relative h-72 w-full max-w-[18rem]" role="img" aria-label={`Candle: open ${c.open}, high ${c.high}, low ${c.low}, close ${c.close}. ${reading.name}.`}>
          <span className="lx-candle-part w-[2px] -translate-x-1/2 rounded-full" style={{ top: top(c.high), height: `${c.high - c.low}%`, background: color }} />
          <span className="lx-candle-part w-16 -translate-x-1/2 rounded-md" style={{ top: top(bodyTop), height: `${bodyHeight}%`, background: color, boxShadow: `0 0 40px -6px ${color}` }} />
          {label(c.high, 'High', 'right')}
          {label(c.low, 'Low', 'right')}
          {label(openAt, 'Open', 'left')}
          {label(closeAt, 'Close', 'left')}
        </div>
      </div>

      <div>
        <div className="lx-seg flex-wrap" role="group" aria-label="Example candles">
          {CANDLE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => {
                setPreset(p.id);
                setCandle(p.candle);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <h3 className="lx-serif mt-6 text-2xl leading-snug sm:text-[1.75rem]" aria-live="polite">{reading.name}</h3>
        <p className="mt-3 max-w-lg text-base leading-relaxed text-[var(--fo-text-muted)]">{reading.text}</p>
        <div className="mt-7">
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${id}-close`} className="text-sm font-semibold">Move the close</label>
            <span className="lx-num text-sm text-[var(--fo-text-subtle)]">drag and watch the reading change</span>
          </div>
          <input
            id={`${id}-close`}
            type="range"
            min={10}
            max={90}
            step={1}
            value={candle.close}
            onChange={(e) => {
              setPreset('');
              setCandle((prev) => ({ ...prev, close: Number(e.target.value) }));
            }}
            className="lx-range mt-1"
          />
        </div>
      </div>
    </div>
  );
}
