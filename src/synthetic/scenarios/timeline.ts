/** Turns the relative times in a scenario's history into instants. */
import { addBusinessDays, officeDay } from '../../shared/format';
import type { ScenarioHistory } from '../types';

const HOUR = 3_600_000;

/** Times of day in a history are Tarnfield office time, US Eastern. Received dates fall in winter, so the offset is fixed. */
const OFFICE_OFFSET = '-05:00';
const OFFICE_OFFSET_MS = -5 * HOUR;

export function receivedAt({ received }: ScenarioHistory, now: Date): Date {
  const day = officeDay(addBusinessDays(now, -received.daysAgo).toISOString());
  return new Date(`${day}T${received.time}:00${OFFICE_OFFSET}`);
}

/** Adds hours that only pass on weekdays. 24 of them are one business day, so `businessDaysBetween` measures them back exactly. */
export function addBusinessHours(from: Date, hours: number): Date {
  // The office clock, written into the UTC fields.
  const cursor = new Date(from.getTime() + OFFICE_OFFSET_MS);
  let left = hours * HOUR;
  for (;;) {
    const midnight = Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 1);
    const isWeekend = cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6;
    const available = isWeekend ? 0 : midnight - cursor.getTime();
    if (left < available) return new Date(cursor.getTime() + left - OFFICE_OFFSET_MS);
    left -= available;
    cursor.setTime(midnight);
  }
}
