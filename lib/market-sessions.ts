/**
 * Forex trading sessions, computed from the clock (landing page session clock).
 *
 * Each session is defined in its own city's local time, so daylight saving is handled by the
 * time zone database (Intl), not by fixed UTC offsets. These are the conventional session hours
 * taught in the courses; bank holidays and thin pre-holiday trading are not modelled, and the
 * page says so.
 *
 * The forex week: the market opens Sunday 17:00 New York time and closes Friday 17:00 New York
 * time. Outside that window every session shows as closed.
 */

export interface SessionDef {
  id: 'sydney' | 'tokyo' | 'london' | 'newyork';
  name: string;
  zone: string;
  /** Local minutes after midnight. */
  open: number;
  close: number;
}

export const SESSIONS: readonly SessionDef[] = [
  { id: 'sydney', name: 'Sydney', zone: 'Australia/Sydney', open: 7 * 60, close: 16 * 60 },
  { id: 'tokyo', name: 'Tokyo', zone: 'Asia/Tokyo', open: 9 * 60, close: 18 * 60 },
  { id: 'london', name: 'London', zone: 'Europe/London', open: 8 * 60, close: 17 * 60 },
  { id: 'newyork', name: 'New York', zone: 'America/New_York', open: 8 * 60, close: 17 * 60 },
];

const NEW_YORK = 'America/New_York';
const STEP_MS = 15 * 60 * 1000;
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}

/** Weekday (0 = Sunday) and minutes after midnight in a time zone at an instant. */
export function zoneClock(zone: string, at: Date): { weekday: number; minutes: number } {
  const parts = formatter(zone).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(get('hour')) % 24;
  return { weekday: WEEKDAYS[get('weekday')] ?? 0, minutes: hour * 60 + Number(get('minute')) };
}

/** The forex market week: Sunday 17:00 to Friday 17:00, New York time. */
export function marketOpen(at: Date): boolean {
  const { weekday, minutes } = zoneClock(NEW_YORK, at);
  if (weekday === 6) return false;
  if (weekday === 5 && minutes >= 17 * 60) return false;
  if (weekday === 0 && minutes < 17 * 60) return false;
  return true;
}

/** Inside the session's local weekday hours, ignoring the market week. */
export function inSessionHours(def: SessionDef, at: Date): boolean {
  const { weekday, minutes } = zoneClock(def.zone, at);
  return weekday >= 1 && weekday <= 5 && minutes >= def.open && minutes < def.close;
}

export function sessionOpen(def: SessionDef, at: Date): boolean {
  return marketOpen(at) && inSessionHours(def, at);
}

/** The next instant (at most 8 days ahead) where `test` differs from its value now. */
function nextChange(at: Date, test: (d: Date) => boolean): Date | null {
  const now = test(at);
  // Every boundary falls on a quarter hour in UTC, so stepping from the next quarter is exact.
  let t = Math.ceil((at.getTime() + 1) / STEP_MS) * STEP_MS;
  const limit = at.getTime() + 8 * 24 * 60 * 60 * 1000;
  for (; t <= limit; t += STEP_MS) {
    if (test(new Date(t)) !== now) return new Date(t);
  }
  return null;
}

export interface SessionStatus {
  def: SessionDef;
  open: boolean;
  /** When it next opens (if closed) or closes (if open). */
  changesAt: Date | null;
  /** Segments of the current UTC day in which the session's hours fall, as [startMinute, endMinute). */
  segments: Array<[number, number]>;
}

/** Minutes of the UTC day `at` falls in, during which `test` holds, as contiguous segments. */
export function utcDaySegments(at: Date, test: (d: Date) => boolean): Array<[number, number]> {
  const dayStart = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());
  const segments: Array<[number, number]> = [];
  let start: number | null = null;
  for (let m = 0; m <= 24 * 60; m += 15) {
    const on = m < 24 * 60 && test(new Date(dayStart + m * 60000));
    if (on && start === null) start = m;
    if (!on && start !== null) {
      segments.push([start, m]);
      start = null;
    }
  }
  return segments;
}

export interface MarketSnapshot {
  at: Date;
  marketOpen: boolean;
  /** When the market week next opens, while it is closed. */
  reopensAt: Date | null;
  sessions: SessionStatus[];
  /** London and New York both open: usually the most active hours. */
  overlap: boolean;
}

export function marketSnapshot(at: Date): MarketSnapshot {
  const open = marketOpen(at);
  const sessions = SESSIONS.map((def) => {
    const isOpen = sessionOpen(def, at);
    return {
      def,
      open: isOpen,
      changesAt: nextChange(at, (d) => sessionOpen(def, d)),
      // Typical hours on today's UTC strip (weekday hours, without the weekend close), so the strip
      // always shows where each session sits in the day.
      segments: utcDaySegments(at, (d) => {
        const { minutes } = zoneClock(def.zone, d);
        return minutes >= def.open && minutes < def.close;
      }),
    };
  });
  const byId = (id: SessionDef['id']) => sessions.find((s) => s.def.id === id)!;
  return {
    at,
    marketOpen: open,
    reopensAt: open ? null : nextChange(at, marketOpen),
    sessions,
    overlap: byId('london').open && byId('newyork').open,
  };
}

/** One sentence for the current state, shared by the landing clock and the dashboard card. */
export function sessionHeadline(snap: MarketSnapshot): string {
  if (!snap.marketOpen) return 'The forex market is closed for the weekend.';
  if (snap.overlap) return 'London and New York are both open: usually the busiest hours of the day.';
  const open = snap.sessions.filter((s) => s.open).map((s) => s.def.name);
  if (open.length === 0) return 'Between sessions: a quieter hour.';
  if (open.length === 1) return `${open[0]} is open.`;
  return `${open.slice(0, -1).join(', ')} and ${open[open.length - 1]} are open.`;
}

export function utcTime(d: Date): string {
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function utcWeekdayTime(d: Date): string {
  return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]} ${utcTime(d)} UTC`;
}

/** "2h 15m", "45m", "3d 4h". */
export function untilText(from: Date, to: Date): string {
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return mins ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

/** "08:00–17:00" in the session's own city time. */
export function localHours(def: SessionDef): string {
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return `${hhmm(def.open)}–${hhmm(def.close)}`;
}
