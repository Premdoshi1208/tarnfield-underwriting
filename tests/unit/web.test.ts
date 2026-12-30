/** The parts of the interface that calculate something. */
import { describe, expect, it } from 'vitest';
import type { IssueCounts, SubmissionSummary } from '../../src/shared/domain';
import { filterSubmissions, inboxLink, type InboxFilter, sortSubmissions } from '../../src/web/lib/inbox';
import { dueLabel, dueState } from '../../src/web/lib/time';
import { readParam, showParam } from '../../src/web/pages/guide/params';
import { DEFAULT_INPUTS, estimateImpact } from '../../src/web/pages/performance/impact';

/** A Wednesday. */
const NOW = new Date('2027-01-06T15:00:00Z');

const NO_ISSUES: IssueCounts = { missing: 0, conflict: 0, uncertain: 0, attention: 0, blocking: 0, open: 0 };

const submission = (id: string, changes: Partial<SubmissionSummary> = {}): SubmissionSummary => ({
  id, insured: `Insured ${id}`, industry: 'Printing', headquarters: 'Columbus, OH',
  broker: { company: 'Harbor Street Brokers', contact: 'Ana Ruiz', email: 'ana@harborstreet.example' },
  subject: 'New submission', preview: '', receivedAt: '2027-01-05T15:00:00Z', dueAt: '2027-01-11T15:00:00Z', firstResponseAt: null, decidedAt: null,
  status: 'ready', coverageLines: ['Property'], effectiveDate: '2027-03-01', tiv: 10_000_000, locationCount: 2, states: ['OH'],
  assistantId: 'priya-raman', underwriterId: null, attachmentCount: 3,
  issues: NO_ISSUES, issueCodes: [], suggestion: 'quote_review', requiredAuthority: 'underwriter',
  decision: null, overridden: false, duplicateIds: [], origin: 'seed', touched: false, analysisVersion: 1, guideVersion: '2026.2', version: 1,
  updatedAt: '2027-01-05T15:00:00Z', featured: null, ...changes,
});

const ALL: InboxFilter = { view: 'all', q: '', broker: '', owner: '', issue: '', ids: null };
const ids = (rows: SubmissionSummary[]) => rows.map((row) => row.id);

describe('inbox', () => {
  const rows = [
    submission('A', { dueAt: '2027-01-05T10:00:00Z', issues: { ...NO_ISSUES, open: 1, blocking: 1, conflict: 1 }, status: 'needs_info', tiv: null }),
    submission('B', { insured: 'Delmar Print Works, Inc.', tiv: 18_400_000 }),
    submission('C', { status: 'quoted', firstResponseAt: '2027-01-05T18:00:00Z', tiv: 41_600_000 }),
    submission('D', { status: 'awaiting_broker', firstResponseAt: '2027-01-05T18:00:00Z', assistantId: null, issueCodes: ['LH-01'] }),
  ];

  it('filters by view, text, owner and issue', () => {
    const show = (filter: Partial<InboxFilter>) => ids(filterSubmissions(rows, { ...ALL, ...filter }, NOW));
    expect(show({ view: 'open' })).toEqual(['A', 'B', 'D']);
    expect(show({ view: 'overdue' })).toEqual(['A']);
    expect(show({ view: 'conflicting' })).toEqual(['A']);
    expect(show({ view: 'decided' })).toEqual(['C']);
    expect(show({ q: 'print delmar' })).toEqual(['B']);
    expect(show({ owner: 'priya-raman', view: 'open' })).toEqual(['A', 'B']);
    expect(show({ issue: 'LH-01' })).toEqual(['D']);
  });

  it('opens the exact submissions behind a figure, whatever their status', () => {
    expect(ids(filterSubmissions(rows, { ...ALL, view: 'open', ids: ['C', 'D'] }, NOW))).toEqual(['C', 'D']);
    expect(inboxLink({ view: 'all', ids: ['C', 'D'], label: 'Decided this week' })).toBe('/inbox?view=all&ids=C%2CD&label=Decided+this+week');
  });

  it('keeps unknown values at the end in both directions', () => {
    expect(ids(sortSubmissions(rows, 'tiv', 'asc', NOW))).toEqual(['D', 'B', 'C', 'A']);
    expect(ids(sortSubmissions(rows, 'tiv', 'desc', NOW))).toEqual(['C', 'B', 'D', 'A']);
  });

  it('puts what cannot wait first and what is finished last', () => {
    expect(ids(sortSubmissions(rows, 'priority', 'asc', NOW))).toEqual(['A', 'B', 'D', 'C']);
  });
});

describe('response clock', () => {
  it('runs in business days until the first response', () => {
    expect(dueState(submission('A'), NOW)).toBe('on_track');
    expect(dueLabel(submission('A'), NOW)).toBe('Due in 3d');
    expect(dueState(submission('A', { dueAt: '2027-01-07T12:00:00Z' }), NOW)).toBe('soon');
    expect(dueLabel(submission('A', { dueAt: '2027-01-04T15:00:00Z' }), NOW)).toBe('2d overdue');
    expect(dueState(submission('A', { dueAt: '2027-01-04T15:00:00Z', firstResponseAt: '2027-01-04T12:00:00Z' }), NOW)).toBe('met');
    expect(dueState(submission('A', { status: 'declined' }), NOW)).toBe('none');
  });
});

describe('impact estimate', () => {
  it('is plain arithmetic on its inputs', () => {
    const result = estimateImpact(DEFAULT_INPUTS);
    expect(result.hoursNow).toBe(1100);
    expect(result.hoursReleased).toBeCloseTo(490);
    expect(result.monthlyValue).toBeCloseTo(20_580);
    expect(result.loadNow).toBeCloseTo(1100 / 1260);
  });

  it('claims nothing when nobody uses it or it saves no time', () => {
    expect(estimateImpact({ ...DEFAULT_INPUTS, adoption: 0 }).hoursReleased).toBeCloseTo(0);
    expect(estimateImpact({ ...DEFAULT_INPUTS, assistedMinutes: 55 }).monthlyValue).toBeCloseTo(0);
    expect(estimateImpact({ ...DEFAULT_INPUTS, assistants: 0 }).loadNow).toBeLessThan(Infinity);
  });
});

describe('numbers in the guide editor', () => {
  const read = (name: string, ...typed: string[]) => typed.map((text) => readParam(name, text));

  it('are read the way people type them', () => {
    expect(read('limit', '25M', '$25,000,000', '25000000', '0.5 million')).toEqual([25_000_000, 25_000_000, 25_000_000, 500_000]);
    expect(read('percent', '30%', '62.5')).toEqual([30, 62.5]);
    expect(read('year', '1965')).toEqual([1965]);
    expect(read('days', '120', '1,250')).toEqual([120, 1_250]);
  });

  it('are refused when the text is something else, or would be published differently from how it is shown', () => {
    expect(read('limit', 'abc', '', '34,50,000', '10.50')).toEqual(Array(4).fill(null));
    expect(read('percent', '130', 'a quarter')).toEqual([null, null]);
    expect(read('year', '19', '1,965')).toEqual([null, null]);
    expect(read('days', '12.5')).toEqual([null]);
  });

  it('are shown in full', () => {
    expect([showParam('limit', 25_000_000), showParam('percent', 25), showParam('year', 1970), showParam('days', 1_200)]).toEqual(['$25,000,000', '25%', '1970', '1,200']);
  });
});
