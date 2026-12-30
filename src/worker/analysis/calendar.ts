/** Calendar arithmetic on ISO dates. A date here is a calendar day, never an instant, so nothing shifts with the time zone. */
import { formatDate, MONTH_NAMES, parseDate } from '../../shared/format';

/** The calendar day in a date or timestamp. Null when it does not contain a real day. */
export const toDay = (value: string | null | undefined): string | null => parseDate(value);

/** "March 1, 2027". Text that names no real day is returned as written. */
export function printDay(value: string): string {
  const day = toDay(value);
  return day === null ? value.trim() : formatDate(day);
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** The same month and day in another year. February 29 becomes February 28 in ordinary years. */
export function addYears(day: string, count: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const target = year + count;
  const lastOfMonth = new Date(Date.UTC(target, month, 0)).getUTCDate();
  return `${target}-${String(month).padStart(2, '0')}-${String(Math.min(date, lastOfMonth)).padStart(2, '0')}`;
}

/** ISO days sort as text, so the earlier day is also the smaller string. */
export const earlier = (a: string, b: string): string => (a < b ? a : b);
export const later = (a: string, b: string): string => (a > b ? a : b);

export function latestDay(days: ReadonlyArray<string | null>): string | null {
  return days.reduce<string | null>((latest, day) => (day !== null && (latest === null || day > latest) ? day : latest), null);
}

/** "Apr 2024" */
export function monthLabel(day: string): string {
  return `${MONTH_NAMES[Number(day.slice(5, 7)) - 1]!.slice(0, 3)} ${day.slice(0, 4)}`;
}

const EARLIEST_BUILDING = 1700;

/** The year of a building or roof. Null for a year no building on a schedule can have, such as the 0 of an empty cell. */
export function buildingYear(year: number | null, receivedAt: string): number | null {
  return year !== null && year >= EARLIEST_BUILDING && year <= Number(receivedAt.slice(0, 4)) + 1 ? year : null;
}

/**
 * Whether something known only by its year happened before a given day.
 * "unclear" when the day falls inside that year, because the month would decide it.
 */
export function yearIsBefore(year: number, day: string): 'yes' | 'no' | 'unclear' {
  if (`${year}-12-31` < day) return 'yes';
  if (`${year}-01-01` >= day) return 'no';
  return 'unclear';
}
