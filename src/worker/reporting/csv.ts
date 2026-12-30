/**
 * CSV exports.
 *
 * Quoting follows RFC 4180. Text that a spreadsheet would run as a formula gets
 * a leading apostrophe, because insured names, reasons and email text come from
 * outside.
 */
import type { AuditEvent, Decision, SubmissionSummary } from '../../shared/domain';
import { personName, ROLE_LABEL } from '../../shared/people';
import { ACTION_LABEL, DECISION_LABEL, STATUS_LABEL } from '../../shared/workflow';

type Field = string | number | boolean | null | string[];
type Column<T> = [header: string, field: (row: T) => Field];

const STARTS_A_FORMULA = /^\s*[=+\-@]|^[\t\r\n]/;
const PLAIN_NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
/** Semicolons and tabs separate columns in some spreadsheet locales, so they are quoted as well. */
const NEEDS_QUOTES = /[",;\t\r\n]|^\s|\s$/;

function toText(field: Field): string {
  if (field === null) return '';
  if (typeof field === 'boolean') return field ? 'Yes' : 'No';
  if (typeof field === 'number') return String(field);
  const text = typeof field === 'string' ? field : field.join('; ');
  return STARTS_A_FORMULA.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
}

function toCsv<T>(rows: T[], columns: Array<Column<T>>): string {
  const lines = [columns.map(([header]) => header), ...rows.map((row) => columns.map(([, field]) => toText(field(row))))];
  const csv = lines.map((line) => `${line.map((text) => (NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text)).join(',')}\r\n`).join('');
  // Excel reads a file as UTF-8 only when it starts with a byte order mark. Plain ASCII files do not need one.
  return /[\u0080-\uFFFF]/.test(csv) ? `\uFEFF${csv}` : csv;
}

/** Holds everything that goes into an event's hash, so the chain can be recomputed from this file. */
export function eventsToCsv(events: AuditEvent[]): string {
  return toCsv(events, [
    ['Entry', (e) => e.seq],
    ['Time (UTC)', (e) => e.at],
    ['Category', (e) => e.category],
    ['Event', (e) => e.type],
    ['Submission', (e) => e.submissionId],
    ['Insured', (e) => e.insured],
    ['Actor', (e) => e.actor.name],
    ['Actor type', (e) => e.actor.kind],
    ['Actor id', (e) => e.actor.id],
    ['Role', (e) => e.actor.role],
    ['Summary', (e) => e.summary],
    ['Data (JSON)', (e) => JSON.stringify(e.data)],
    ['Origin', (e) => e.origin],
    ['Event id', (e) => e.id],
    ['Previous hash', (e) => e.prevHash],
    ['Hash', (e) => e.hash],
  ]);
}

export function submissionsToCsv(submissions: SubmissionSummary[]): string {
  return toCsv(submissions, [
    ['Submission', (s) => s.id],
    ['Insured', (s) => s.insured],
    ['Class of business', (s) => s.industry],
    ['Headquarters', (s) => s.headquarters],
    ['Status', (s) => STATUS_LABEL[s.status]],
    ['Broker', (s) => s.broker.company],
    ['Broker contact', (s) => s.broker.contact],
    ['Broker email', (s) => s.broker.email],
    ['Coverage', (s) => s.coverageLines],
    ['Effective date', (s) => s.effectiveDate],
    ['Total insured value', (s) => s.tiv],
    ['Locations', (s) => s.locationCount],
    ['States', (s) => s.states],
    ['Received (UTC)', (s) => s.receivedAt],
    ['Response due (UTC)', (s) => s.dueAt],
    ['First response (UTC)', (s) => s.firstResponseAt],
    ['Decided (UTC)', (s) => s.decidedAt],
    ['Assistant', (s) => (s.assistantId ? personName(s.assistantId, s.assistantId) : null)],
    ['Underwriter', (s) => (s.underwriterId ? personName(s.underwriterId, s.underwriterId) : null)],
    ['Open issues', (s) => s.issues.open],
    ['Blocking issues', (s) => s.issues.blocking],
    ['Issue codes', (s) => s.issueCodes],
    ['AI suggestion', (s) => (s.suggestion ? ACTION_LABEL[s.suggestion] : null)],
    ['Authority needed', (s) => (s.requiredAuthority ? ROLE_LABEL[s.requiredAuthority] : null)],
    ['Decision', (s) => (s.decision ? DECISION_LABEL[s.decision] : null)],
    ['Departs from suggestion', (s) => (s.decision ? s.overridden : null)],
    ['Possible duplicates', (s) => s.duplicateIds],
    ['Analysis version', (s) => s.analysisVersion || null],
    ['Guide version', (s) => s.guideVersion],
    ['Origin', (s) => s.origin],
    ['Updated (UTC)', (s) => s.updatedAt],
  ]);
}

/** `submissions` supplies the insured names, which a decision does not hold. */
export function decisionsToCsv(decisions: Decision[], submissions: SubmissionSummary[] = []): string {
  const insured = new Map(submissions.map((submission) => [submission.id, submission.insured]));
  return toCsv(decisions, [
    ['Decision id', (d) => d.id],
    ['Submission', (d) => d.submissionId],
    ['Insured', (d) => insured.get(d.submissionId) ?? null],
    ['Decided (UTC)', (d) => d.at],
    ['Decision', (d) => DECISION_LABEL[d.type]],
    ['Final', (d) => d.final],
    ['Decided by', (d) => d.decidedByName],
    ['Role', (d) => ROLE_LABEL[d.decidedByRole]],
    ['Authority limit', (d) => d.authorityLimit],
    ['Total insured value', (d) => d.tivAtDecision],
    ['AI suggestion', (d) => (d.suggestionAtDecision ? ACTION_LABEL[d.suggestionAtDecision] : null)],
    ['Departs from suggestion', (d) => d.disagreedWithSuggestion],
    ['Reason', (d) => d.reason],
    ['Override reason', (d) => d.overrideReason],
    ['Conditions', (d) => d.conditions],
    ['Rules cited', (d) => d.ruleIdsCited],
    ['Open issues', (d) => d.snapshot.openIssues.map((issue) => issue.title)],
    ['Acknowledged issues', (d) => d.acknowledgedIssueIds],
    ['Analysis version', (d) => d.snapshot.analysisVersion],
    ['Guide version', (d) => d.snapshot.guideVersion],
    ['Guide hash', (d) => d.snapshot.guideHash],
    ['Snapshot hash', (d) => d.snapshot.hash],
  ]);
}
