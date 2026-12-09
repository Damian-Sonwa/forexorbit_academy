/**
 * The landing page lab (components/landing/Lab.tsx): position sizing and candle reading.
 * Pure functions, so the numbers the page shows are tested (tests/landing-redesign.test.js).
 */

/** Pip value of one standard lot (100,000 units) of a USD-quoted pair, for a USD account. */
export const PIP_VALUE_PER_LOT_USD = 10;
export const UNITS_PER_LOT = 100_000;

export interface PositionInput {
  balance: number;
  riskPercent: number;
  stopPips: number;
}

export interface PositionResult {
  /** What the visitor is willing to lose, before rounding the size. */
  riskBudget: number;
  /** Lots, rounded down to 0.01 so the risk never exceeds the budget. */
  lots: number;
  units: number;
  /** The loss if the stop is hit, at the rounded size. */
  riskAtStop: number;
  /** Profit at a target twice the stop distance (2 : 1). */
  rewardAt2R: number;
  /** Below the smallest common size (0.01 lots): the stop is too wide for this budget. */
  tooSmall: boolean;
}

const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback);

export function positionSize({ balance, riskPercent, stopPips }: PositionInput): PositionResult {
  const b = Math.max(0, finite(balance, 0));
  const r = Math.min(100, Math.max(0, finite(riskPercent, 0)));
  const s = Math.max(0.1, finite(stopPips, 0.1));
  const riskBudget = (b * r) / 100;
  const exact = riskBudget / (s * PIP_VALUE_PER_LOT_USD);
  // Rounded down (with a tolerance for floating point), never up.
  const lots = Math.floor(exact * 100 + 1e-9) / 100;
  const riskAtStop = lots * s * PIP_VALUE_PER_LOT_USD;
  return {
    riskBudget,
    lots,
    units: Math.round(lots * UNITS_PER_LOT),
    riskAtStop,
    rewardAt2R: riskAtStop * 2,
    tooSmall: lots < 0.01,
  };
}

export interface Ohlc {
  open: number;
  high: number;
  low: number;
  close: number;
}

/** High and low always contain the open and the close. */
export function normaliseCandle(c: Ohlc): Ohlc {
  return { ...c, high: Math.max(c.high, c.open, c.close), low: Math.min(c.low, c.open, c.close) };
}

export interface CandleReading {
  name: string;
  text: string;
  bullish: boolean;
}

/** What the candle says, in the words the first course uses. */
export function readCandle(input: Ohlc): CandleReading {
  const { open, high, low, close } = normaliseCandle(input);
  const range = Math.max(high - low, 1e-9);
  const body = Math.abs(close - open);
  const upper = high - Math.max(open, close);
  const lower = Math.min(open, close) - low;
  const bullish = close >= open;
  const bodyShare = body / range;

  if (bodyShare < 0.1) {
    return { bullish, name: 'Indecision', text: 'Open and close are almost equal. Buyers and sellers both pushed, and neither won. The next candle usually decides; on its own this is not a signal.' };
  }
  if (lower >= 2 * body && upper <= body) {
    return { bullish, name: 'Rejection of lower prices', text: 'Sellers drove price well down, then buyers took it back. The long lower wick is that rejection. It means most at a support level, after a fall.' };
  }
  if (upper >= 2 * body && lower <= body) {
    return { bullish, name: 'Rejection of higher prices', text: 'Buyers pushed price up, then sellers forced it back. The long upper wick is that rejection. It means most at resistance, after a rise.' };
  }
  if (bodyShare >= 0.7) {
    return bullish
      ? { bullish, name: 'Buyers in control', text: 'It opened near the low and closed near the high, with little wick. Buyers pushed for the whole period and met little resistance.' }
      : { bullish, name: 'Sellers in control', text: 'It opened near the high and closed near the low, with little wick. Sellers pushed for the whole period and met little resistance.' };
  }
  return bullish
    ? { bullish, name: 'Buyers ahead, with pushback', text: 'It closed above the open, but the wicks show sellers fought back. Read it together with where it formed, not on its own.' }
    : { bullish, name: 'Sellers ahead, with pushback', text: 'It closed below the open, but the wicks show buyers fought back. Read it together with where it formed, not on its own.' };
}

export const CANDLE_PRESETS: ReadonlyArray<{ id: string; label: string; candle: Ohlc }> = [
  { id: 'buyers', label: 'Strong buyers', candle: { open: 28, high: 82, low: 22, close: 78 } },
  { id: 'rejection', label: 'Rejection', candle: { open: 58, high: 71, low: 14, close: 68 } },
  { id: 'doji', label: 'Indecision', candle: { open: 50, high: 78, low: 24, close: 51 } },
  { id: 'sellers', label: 'Strong sellers', candle: { open: 76, high: 80, low: 20, close: 25 } },
];
