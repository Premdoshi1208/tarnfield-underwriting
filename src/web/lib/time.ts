import type { SubmissionSummary } from '../../shared/domain';
import { businessDaysBetween } from '../../shared/format';
import { isOpen } from '../../shared/workflow';

const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateTimeFull = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const timeOnly = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const dayMonth = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const dayMonthYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
export const formatDateTimeFull = (iso: string): string => dateTimeFull.format(new Date(iso));
export const formatTime = (iso: string): string => timeOnly.format(new Date(iso));
/** The day of a moment on the reader's clock, "Dec 30, 2026". A calendar date such as an effective date has no clock and uses formatDate. */
export const formatDay = (iso: string): string => dayMonthYear.format(new Date(iso));

/** The first and last moment of a day picked in a date field, on the reader's clock. Null when the text is not a day. */
export function dayBounds(day: string): { from: string; to: string } | null {
  const start = new Date(`${day}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { from: start.toISOString(), to: new Date(next.getTime() - 1).toISOString() };
}

/** Inbox style: time for today, "Dec 28" otherwise. */
export function formatInboxTime(iso: string, now: Date): string {
  const d = new Date(iso);
  return d.toDateString() === now.toDateString() ? timeOnly.format(d) : dayMonth.format(d);
}

export function relativeTime(iso: string, now: Date): string {
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export type DueState = 'met' | 'overdue' | 'soon' | 'on_track' | 'none';

/** The response clock runs until the first meaningful response to the broker. */
export function dueState(s: Pick<SubmissionSummary, 'status' | 'dueAt' | 'firstResponseAt'>, now: Date): DueState {
  if (s.firstResponseAt) return 'met';
  if (!isOpen(s.status)) return 'none';
  const due = new Date(s.dueAt);
  if (due <= now) return 'overdue';
  return businessDaysBetween(now, due) <= 1 ? 'soon' : 'on_track';
}

export function dueLabel(s: Pick<SubmissionSummary, 'status' | 'dueAt' | 'firstResponseAt'>, now: Date): string {
  switch (dueState(s, now)) {
    case 'met': return 'Responded';
    case 'none': return 'Closed';
    case 'overdue': {
      const days = businessDaysBetween(new Date(s.dueAt), now);
      return days >= 1 ? `${Math.floor(days)}d overdue` : `${Math.max(1, Math.round(days * 24))}h overdue`;
    }
    default: {
      const days = businessDaysBetween(now, new Date(s.dueAt));
      return days >= 1 ? `Due in ${Math.floor(days)}d` : `Due in ${Math.max(1, Math.round(days * 24))}h`;
    }
  }
}
