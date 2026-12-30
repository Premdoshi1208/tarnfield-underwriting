/**
 * Moves seeded history so that it looks current on the day a workspace is created.
 *
 * Every full timestamp keeps its UTC time of day and its distance from "now"
 * in business days. Date-only strings such as an effective date or a date of
 * loss are facts printed on documents, so they never move.
 */
import { addBusinessDays } from '../../shared/format';

export type TimeShift = (timestamp: string) => string;

const FULL_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const DAY = 86_400_000;

/**
 * @param anchor the "now" that the seed was written against
 * @param createdAt when the workspace was created
 * @param lastActivity the latest thing that happened before the anchor. If that time of day has not come
 *   round yet when the workspace is created, everything moves back one more business day, because
 *   nothing that already happened may lie in the future.
 */
export function createTimeShift(anchor: string, createdAt: Date, lastActivity: string = anchor): TimeShift {
  const anchorDay = dayNumber(new Date(anchor));
  const today = latestBusinessDayPast(new Date(lastActivity), createdAt);
  const done = new Map<string, string>();
  return (timestamp) => {
    const known = done.get(timestamp);
    if (known) return known;
    const original = new Date(timestamp);
    const moved = addBusinessDays(today, businessDaysFromAnchor(dayNumber(original), anchorDay));
    moved.setUTCHours(original.getUTCHours(), original.getUTCMinutes(), original.getUTCSeconds(), original.getUTCMilliseconds());
    const result = moved.toISOString();
    done.set(timestamp, result);
    return result;
  };
}

/** Applies a shift to every full timestamp inside a JSON value and returns a new value. */
export function shiftTimestamps<T>(value: T, shift: TimeShift): T {
  if (typeof value === 'string') return (FULL_TIMESTAMP.test(value) ? shift(value) : value) as T;
  if (Array.isArray(value)) return value.map((item) => shiftTimestamps(item, shift)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, shiftTimestamps(v, shift)])) as T;
}

function latestBusinessDayPast(timeOfDay: Date, createdAt: Date): Date {
  const day = new Date(createdAt);
  day.setUTCHours(timeOfDay.getUTCHours(), timeOfDay.getUTCMinutes(), timeOfDay.getUTCSeconds(), timeOfDay.getUTCMilliseconds());
  return day <= createdAt && !isWeekend(day) ? day : addBusinessDays(day, -1);
}

/** Negative before the anchor's day, positive after it, zero on it. */
function businessDaysFromAnchor(day: number, anchorDay: number): number {
  return day <= anchorDay ? businessDaysBefore(day) - businessDaysBefore(anchorDay) : businessDaysBefore(day + 1) - businessDaysBefore(anchorDay + 1);
}

/** Business days from Monday 29 December 1969 up to, but not including, the given day. */
function businessDaysBefore(day: number): number {
  const sinceMonday = day + 3;
  return Math.floor(sinceMonday / 7) * 5 + Math.min(sinceMonday - Math.floor(sinceMonday / 7) * 7, 5);
}

const dayNumber = (date: Date) => Math.floor(date.getTime() / DAY);
const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;
