/** Formatting and parsing shared by the server, the interface and the tests. */
import type { FactValue, FactValueType } from './domain';

// ---- Money ----------------------------------------------------------------

export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not provided';
  return `${value < 0 ? '-' : ''}$${Math.abs(Math.round(value)).toLocaleString('en-US')}`;
}

/** $18.4M, $950K, $0. One decimal for millions, none for thousands. */
export function formatCompactMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'n/a';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 999_500) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`;
  return `${sign}$${Math.round(abs)}`;
}

const AMOUNT = /(\()?\s*(-)?\s*(?:US\s?\$|USD|\$)?\s*(-)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(billion|bn|b|million|mil|mm|m|thousand|k)?(?![A-Za-z])/i;
const SCALE: Record<string, number> = { b: 1e9, bn: 1e9, billion: 1e9, m: 1e6, mm: 1e6, mil: 1e6, million: 1e6, k: 1e3, thousand: 1e3 };

/** Text as it is matched. A run of spaces means no more than one, and would make the optional parts of a pattern slow. */
const tidy = (input: string): string => input.replace(/\s+/g, ' ').trim();

/**
 * Reads the first amount in a string. Handles "$18,400,000", "18.4 million",
 * "$1.2M", "USD 950k" and accounting negatives. Returns null when there is none.
 */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  const m = AMOUNT.exec(tidy(input ?? ''));
  return m && amountOf(m);
}

function amountOf([, bracket, minus, innerMinus, digits, unit]: RegExpExecArray): number | null {
  // Rounded to cents, because 34.1 times a million is not a whole number in binary.
  const n = Math.round(Number(digits!.replace(/,/g, '')) * (SCALE[unit?.toLowerCase() ?? ''] ?? 1) * 100) / 100;
  return Number.isFinite(n) ? (bracket || minus || innerMinus ? -n : n) : null;
}

// ---- Dates ----------------------------------------------------------------

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += y < 50 ? 2000 : 1900;
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** US date formats to ISO. "03/01/2027", "3-1-27", "March 1, 2027", "1 Mar 2027", "2027-03-01". */
export function parseDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1]!, +m[2]!, +m[3]!);
  m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s);
  if (m) return iso(+m[3]!, +m[1]!, +m[2]!);
  m = /([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s);
  if (m) {
    const month = MONTHS.findIndex((x) => x.startsWith(m![1]!.toLowerCase().slice(0, 3)));
    if (month >= 0) return iso(+m[3]!, month + 1, +m[2]!);
  }
  m = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/.exec(s);
  if (m) {
    const month = MONTHS.findIndex((x) => x.startsWith(m![2]!.toLowerCase().slice(0, 3)));
    if (month >= 0) return iso(+m[3]!, month + 1, +m[1]!);
  }
  return null;
}

/** "March 1, 2027" from an ISO date or timestamp. Calendar dates never shift with the time zone. */
export function formatDate(value: string | null | undefined, style: 'long' | 'short' | 'numeric' = 'long'): string {
  if (!value) return 'Not provided';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const [, y, mo, d] = m;
  const name = MONTH_NAMES[Number(mo) - 1]!;
  if (style === 'numeric') return `${mo}/${d}/${y}`;
  return style === 'long' ? `${name} ${Number(d)}, ${y}` : `${name.slice(0, 3)} ${Number(d)}, ${y}`;
}

const DAY = 86_400_000;

/** Business days, due dates and the date of a decision follow the clock at the Tarnfield office, wherever the reader is. */
export const OFFICE_TIME_ZONE = 'America/New_York';

const officeClock = new Intl.DateTimeFormat('en-US', {
  timeZone: OFFICE_TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});

/** What the office clock shows, written into the UTC fields of a date. Counting days then needs no time zone. */
function officeTime(at: Date): Date {
  const part = Object.fromEntries(officeClock.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return new Date(Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!, at.getUTCMilliseconds()));
}

/** The calendar day at the office, for example "2027-01-14". */
export const officeDay = (timestamp: string): string => officeTime(new Date(timestamp)).toISOString().slice(0, 10);

export function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / DAY);
}

const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;

/** Moves by whole business days, keeping the time of day. Negative counts go back. */
export function addBusinessDays(from: Date, count: number): Date {
  const start = officeTime(from);
  const day = new Date(start);
  const step = count < 0 ? -1 : 1;
  let left = Math.abs(count);
  while (left > 0) {
    day.setUTCDate(day.getUTCDate() + step);
    if (!isWeekend(day)) left -= 1;
  }
  const moved = new Date(from.getTime() + day.getTime() - start.getTime());
  // Across a clock change the office shows another hour, which is taken back here.
  return new Date(moved.getTime() + day.getTime() - officeTime(moved).getTime());
}

/** Business days between two instants, with fractions. Weekends do not count. */
export function businessDaysBetween(from: Date, to: Date): number {
  if (to <= from) return 0;
  let total = 0;
  const cursor = officeTime(from);
  const end = officeTime(to);
  while (cursor < end) {
    const endOfDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1));
    const stop = endOfDay < end ? endOfDay : end;
    if (!isWeekend(cursor)) total += (stop.getTime() - cursor.getTime()) / DAY;
    cursor.setTime(stop.getTime());
  }
  return total;
}

// ---- Other values ----------------------------------------------------------

export function parseCount(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input) : null;
  if (!input) return null;
  const m = /-?\d{1,3}(?:,\d{3})+|-?\d+/.exec(input);
  return m ? Number(m[0].replace(/,/g, '')) : null;
}

export function parsePercent(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (!input) return null;
  const m = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)/i.exec(input) ?? /^\s*(\d+(?:\.\d+)?)\s*$/.exec(input);
  return m ? Number(m[1]) : null;
}

export function parseYesNo(input: string | boolean | null | undefined): boolean | null {
  if (typeof input === 'boolean') return input;
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (/^(yes|y|true|x|☒|✓)\b/.test(s) || s === 'x') return true;
  if (/^(no|n|none|false|nil)\b/.test(s)) return false;
  return null;
}

export function parseFactValue(type: FactValueType, input: string): FactValue {
  switch (type) {
    case 'money': return parseMoney(input);
    case 'date': return parseDate(input);
    case 'count': return parseCount(input);
    case 'percent': return parsePercent(input);
    case 'boolean': return parseYesNo(input);
    case 'text': return input.trim() || null;
  }
}

const TYPED_DATE = /^(?:\d{4}-\d{1,2}-\d{1,2}|(?:\d{1,2}[/.-]){2}(?:\d{4}|\d{2})|[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2}(?:st|nd|rd|th)? [A-Za-z]{3,9}\.?,? \d{4})$/;

/**
 * Reads a value that a person typed. The parsers above look for a value inside a longer text.
 * Here the whole text has to be the value, so that "34,50,000" is refused instead of read as 34.
 */
export function readTypedValue(type: FactValueType, input: string): FactValue {
  const typed = tidy(input);
  switch (type) {
    case 'money': {
      const m = AMOUNT.exec(typed);
      const amount = m?.[0].trim() === typed ? amountOf(m) : null;
      return amount !== null && amount >= 0 ? amount : null;
    }
    case 'date': return TYPED_DATE.test(typed) ? parseDate(typed) : null;
    case 'count': return /^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(typed) ? parseCount(typed) : null;
    case 'percent': {
      const share = /^\d+(?:\.\d+)? ?(?:%|percent|per cent)?$/i.test(typed) ? parsePercent(typed) : null;
      return share !== null && share <= 100 ? share : null;
    }
    case 'boolean': return /^(?:yes|no|y|n|true|false)$/i.test(typed) ? parseYesNo(typed) : null;
    case 'text': return input.trim() || null;
  }
}

export function formatFactValue(type: FactValueType, value: FactValue): string {
  if (value === null || value === undefined || value === '') return 'Not provided';
  switch (type) {
    case 'money': return formatMoney(Number(value));
    case 'date': return formatDate(String(value));
    case 'count': return Number(value).toLocaleString('en-US');
    case 'percent': return `${Number(value)}%`;
    case 'boolean': return value ? 'Yes' : 'No';
    case 'text': return String(value);
  }
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
