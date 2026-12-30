/** Inbox rules shared by the Overview, Inbox, My Work and Review pages. Pure functions. */
import type { SubmissionSummary } from '../../shared/domain';
import { isDecided, isOpen } from '../../shared/workflow';
import { dueState } from './time';

export type InboxView = 'open' | 'new' | 'processing' | 'incomplete' | 'conflicting' | 'ready' | 'referred' | 'overdue' | 'soon' | 'decided' | 'all';

export const INBOX_VIEWS: Array<{ id: InboxView; label: string; match: (s: SubmissionSummary, now: Date) => boolean }> = [
  { id: 'open', label: 'All open', match: (s) => isOpen(s.status) },
  { id: 'new', label: 'New', match: (s) => s.status === 'received' },
  { id: 'processing', label: 'Processing', match: (s) => s.status === 'processing' },
  { id: 'incomplete', label: 'Incomplete', match: (s) => s.status === 'needs_info' || s.status === 'awaiting_broker' || s.status === 'returned' || s.status === 'failed' },
  { id: 'conflicting', label: 'Conflicting', match: (s) => isOpen(s.status) && s.issues.conflict > 0 },
  { id: 'ready', label: 'Ready', match: (s) => s.status === 'ready' },
  { id: 'referred', label: 'Referred', match: (s) => s.status === 'referred' },
  { id: 'overdue', label: 'Overdue', match: (s, now) => dueState(s, now) === 'overdue' },
  { id: 'soon', label: 'Due soon', match: (s, now) => dueState(s, now) === 'soon' },
  { id: 'decided', label: 'Decided', match: (s) => isDecided(s.status) },
];

export interface InboxFilter { view: InboxView; q: string; broker: string; owner: string; issue: string; ids: string[] | null }

export function filterSubmissions(all: SubmissionSummary[], f: InboxFilter, now: Date): SubmissionSummary[] {
  const match = INBOX_VIEWS.find((v) => v.id === f.view)?.match ?? (() => true);
  const terms = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((s) => {
    if (f.ids && !f.ids.includes(s.id)) return false;
    if (!f.ids && !match(s, now)) return false;
    if (f.broker && s.broker.company !== f.broker) return false;
    if (f.owner && s.assistantId !== f.owner && s.underwriterId !== f.owner) return false;
    if (f.issue && !s.issueCodes.includes(f.issue)) return false;
    if (terms.length === 0) return true;
    const haystack = `${s.id} ${s.insured} ${s.industry ?? ''} ${s.headquarters ?? ''} ${s.states.join(' ')} ${s.broker.company} ${s.broker.contact} ${s.subject} ${s.preview}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

export type SortKey = 'priority' | 'insured' | 'received' | 'due' | 'status' | 'issues' | 'tiv' | 'effective';

const STATUS_ORDER = ['received', 'processing', 'failed', 'needs_info', 'returned', 'awaiting_broker', 'ready', 'referred', 'quoted', 'declined'];

export function sortSubmissions(rows: SubmissionSummary[], key: SortKey, dir: 'asc' | 'desc', now: Date): SubmissionSummary[] {
  const sign = dir === 'asc' ? 1 : -1;
  const value = (s: SubmissionSummary): string | number | null => {
    switch (key) {
      case 'priority': return -urgency(s, now);
      case 'insured': return s.insured.toLowerCase();
      case 'received': return s.receivedAt;
      case 'due': return s.dueAt;
      case 'status': return STATUS_ORDER.indexOf(s.status);
      case 'issues': return s.issues.blocking * 100 + s.issues.open;
      case 'tiv': return s.tiv;
      case 'effective': return s.effectiveDate;
    }
  };
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    // Unknown values stay at the end in both directions.
    if (x === null || y === null) return x === y ? a.id.localeCompare(b.id) : x === null ? 1 : -1;
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return order === 0 ? b.receivedAt.localeCompare(a.receivedAt) : order * sign;
  });
}

/** Higher means a person should look sooner. Decided submissions come after everything that is still open. */
export function urgency(s: SubmissionSummary, now: Date): number {
  if (isDecided(s.status)) return -100;
  const due = dueState(s, now);
  let score = due === 'overdue' ? 60 : due === 'soon' ? 30 : 0;
  if (s.status === 'referred') score += 26;
  if (s.status === 'failed') score += 28;
  if (s.status === 'returned') score += 22;
  if (s.status === 'ready') score += 20;
  if (s.duplicateIds.length > 0) score += 18;
  if (s.issues.conflict > 0) score += 14;
  if (s.status === 'received') score += 10;
  if (s.status === 'awaiting_broker') score -= 12;
  return score + Math.min(6, (s.tiv ?? 0) / 10_000_000);
}

/** One plain sentence on why the row needs a person. The deadline is shown next to it. */
export function attentionReason(s: SubmissionSummary): string {
  switch (s.status) {
    case 'received': return 'Not prepared yet';
    case 'processing': return 'Agents are preparing it now';
    case 'failed': return 'Preparation failed. Review by hand or run again';
    case 'referred': return 'Waiting for a senior underwriter';
    case 'returned': return 'Returned by the underwriter for more work';
    case 'awaiting_broker': return 'Waiting for the broker to reply';
    case 'ready': return 'Ready for a decision';
    case 'needs_info':
      if (s.duplicateIds.length > 0) return `May duplicate ${s.duplicateIds[0]}`;
      if (s.issues.conflict > 0) return 'Documents disagree';
      return s.issues.missing > 0 ? 'Information is missing' : 'Open items to settle';
    default: return '';
  }
}

export function inboxLink(params: Partial<{ view: InboxView; q: string; broker: string; owner: string; issue: string; ids: string[]; label: string }>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v && v.length) p.set(k, Array.isArray(v) ? v.join(',') : v);
  const query = p.toString();
  return query ? `/inbox?${query}` : '/inbox';
}
