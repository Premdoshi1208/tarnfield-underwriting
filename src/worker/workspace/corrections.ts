/**
 * People settling what the agents could not: a corrected value or an accepted issue.
 *
 * Neither changes the analysis it refers to. Both are stored on their own, next
 * to the original, and lead to a new version that takes them into account.
 */
import type { CorrectFactRequest } from '../../shared/api';
import type { Analysis, ClaimRow, FactCorrection, FactValue, FactValueType, LocationRow, Person } from '../../shared/domain';
import { formatFactValue, readTypedValue } from '../../shared/format';
import { parseSprinklers, SPRINKLER_LABEL } from '../analysis';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';
import { humanActor } from './events';
import { correctionRecord } from './fingerprints';
import { newId } from './ids';
import { assertChangeable, type SubmissionFile } from './submissions';

interface Reading {
  value: FactValue;
  display: string;
}

interface Correctable extends Reading {
  label: string;
  /** Null when the text is not a value of this kind. */
  read(text: string): Reading | null;
  /** What to type instead. */
  hint: string;
}

const HINT: Record<FactValueType, string> = {
  text: 'Enter the corrected text.',
  money: 'Enter one amount, for example $4,200,000 or 4.2 million.',
  date: 'Enter one date, for example March 1, 2027.',
  count: 'Enter a whole number.',
  percent: 'Enter a percentage, for example 28%.',
  boolean: 'Enter yes or no.',
};

type CellType = Exclude<FactValueType, 'percent' | 'boolean'> | 'year' | 'miles' | 'sprinklers' | 'claimStatus';
interface CellKind {
  label: string;
  type: CellType;
}

const LOCATION_CELLS = {
  building: { label: 'Building value', type: 'money' },
  contents: { label: 'Contents value', type: 'money' },
  businessIncome: { label: 'Business income', type: 'money' },
  construction: { label: 'Construction', type: 'text' },
  yearBuilt: { label: 'Year built', type: 'year' },
  roofYear: { label: 'Roof year', type: 'year' },
  occupancy: { label: 'Occupancy', type: 'text' },
  sprinklers: { label: 'Sprinklers', type: 'sprinklers' },
  alarm: { label: 'Alarm', type: 'text' },
  coastMiles: { label: 'Distance to coast', type: 'miles' },
  floodZone: { label: 'Flood zone', type: 'text' },
} satisfies Partial<Record<keyof LocationRow, CellKind>>;

const CLAIM_CELLS = {
  dateOfLoss: { label: 'Date of loss', type: 'date' },
  status: { label: 'Status', type: 'claimStatus' },
  paid: { label: 'Paid', type: 'money' },
  reserved: { label: 'Reserved', type: 'money' },
  incurred: { label: 'Incurred', type: 'money' },
} satisfies Partial<Record<keyof ClaimRow, CellKind>>;

export async function correctFact(workspace: WorkspaceContext, person: Person, id: string, factId: string, request: CorrectFactRequest): Promise<void> {
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    const analysis = analysisForReview(file, request.analysisVersion);
    const target = correctable(analysis, factId);
    if (!target) throw new ApiError('not_found', 'This value is not part of the current analysis. Reload the page and try again.');
    const next = target.read(request.value);
    if (!next) throw new ApiError('invalid_request', `The new value for ${target.label.toLowerCase()} could not be read. ${target.hint}`, { value: target.hint });
    if (next.display === target.display) throw new ApiError('invalid_request', `${target.label} is already ${target.display}.`, { value: 'Enter a different value.' });
    const correction: FactCorrection = {
      id: newId('cor'),
      factId,
      previousValue: target.value,
      previousDisplay: target.display,
      newValue: next.value,
      newDisplay: next.display,
      reason: request.reason,
      by: person.id,
      byName: person.name,
      at: file.at,
    };
    file.addCorrection(correction);
    file.record({
      type: 'fact.corrected',
      summary: `${target.label} corrected from ${target.display} to ${next.display}. ${request.reason}`,
      data: { correctionId: correction.id, factId, previous: target.display, updated: next.display, reason: request.reason, analysisVersion: analysis.version, hash: correctionRecord(id, correction).hash },
    });
    workspace.runs.enqueue(file, { trigger: 'correction', triggerDetail: `${target.label} corrected by ${person.name}.`, mode: 'auto' });
  });
}

export async function acceptIssue(workspace: WorkspaceContext, person: Person, id: string, issueId: string, request: { note: string; analysisVersion: number }): Promise<void> {
  await workspace.submissions.edit(id, humanActor(person), (file) => {
    const analysis = analysisForReview(file, request.analysisVersion);
    const issue = analysis.issues.find((candidate) => candidate.id === issueId);
    if (!issue) throw new ApiError('not_found', 'This item is not part of the current analysis. Reload the page and try again.');
    if (issue.status !== 'open') throw new ApiError('conflict', `"${issue.title}" is already settled.`);
    file.put('acceptance', issueId, { how: 'accepted', by: person.id, byName: person.name, at: file.at, note: request.note });
    file.record({
      type: 'issue.accepted',
      summary: `${person.name} accepted "${issue.title}". ${request.note}`,
      data: { issueId, severity: issue.severity, note: request.note, analysisVersion: analysis.version },
    });
    workspace.runs.enqueue(file, { trigger: 'issue_accepted', triggerDetail: `"${issue.title}" accepted by ${person.name}.`, mode: 'auto' });
  });
}

/** The newest analysis, provided it is the one the person was looking at. */
function analysisForReview(file: SubmissionFile, seenVersion: number): Analysis {
  assertChangeable(file.summary);
  const analysis = file.latestAnalysis();
  if (!analysis) throw new ApiError('invalid_transition', `${file.summary.id} has not been prepared yet, so there is nothing to change.`);
  if (analysis.version !== seenVersion) {
    throw new ApiError('stale_analysis', `Version ${analysis.version} has replaced version ${seenVersion}, which you were looking at. Reload the page and check it first.`);
  }
  return analysis;
}

function correctable(analysis: Analysis, factId: string): Correctable | null {
  const fact = analysis.facts.find((candidate) => candidate.id === factId);
  if (fact) {
    const { read, hint } = plain(fact.valueType);
    return { label: fact.label, value: fact.value, display: fact.display, read, hint };
  }

  // Cells of the schedule and of the loss runs are addressed as "loc-2.sprinklers" and "claim-1.paid".
  const separator = factId.lastIndexOf('.');
  const [rowId, field] = [factId.slice(0, separator), factId.slice(separator + 1)];
  const location = analysis.locations.find((row) => row.id === rowId);
  if (location && Object.hasOwn(LOCATION_CELLS, field)) {
    const name = field as keyof typeof LOCATION_CELLS;
    return cell(LOCATION_CELLS[name], location[name], location.name ?? `location ${location.number}`);
  }
  const claim = analysis.losses.claims.find((row) => row.id === rowId);
  if (claim && Object.hasOwn(CLAIM_CELLS, field)) {
    const name = field as keyof typeof CLAIM_CELLS;
    return cell(CLAIM_CELLS[name], claim[name], claim.claimNumber ? `claim ${claim.claimNumber}` : 'claim without a number');
  }
  return null;
}

function cell({ label, type }: CellKind, value: FactValue, row: string): Correctable {
  const { read, show, hint } = CELL_VALUES[type];
  return { label: `${label}, ${row}`, value, display: value === null ? 'Not provided' : show(value), read, hint };
}

/** What a kind of value accepts, how it is shown and what to type. */
type ValueFormat = Pick<Correctable, 'read' | 'hint'> & { show(value: FactValue): string };

function plain(type: FactValueType): ValueFormat {
  const show = (value: FactValue) => formatFactValue(type, value);
  const read = (text: string): Reading | null => {
    const value = readTypedValue(type, text);
    return value === null ? null : { value, display: show(value) };
  };
  return { read, show, hint: HINT[type] };
}

/** A fixed set of answers, recognized by `parse` and shown with its label. */
const oneOf = <T extends string>(labels: Record<T, string>, parse: (text: string) => T | null, hint: string): ValueFormat => {
  const show = (value: FactValue) => labels[value as T];
  return { show, hint, read: (text) => { const value = parse(text); return value && { value, display: show(value) }; } };
};

const CLAIM_STATUS = { open: 'Open', closed: 'Closed' };

const CELL_VALUES: Record<CellType, ValueFormat> = {
  text: plain('text'),
  money: plain('money'),
  date: plain('date'),
  count: plain('count'),
  // A year is a number that is never written with a separator.
  year: {
    show: String,
    hint: 'Enter a year, for example 1998.',
    read: (text) => (/^(?:1[6-9]|20)\d\d$/.test(text.trim()) ? { value: Number(text), display: text.trim() } : null),
  },
  miles: {
    show: (value) => `${value} mi`,
    hint: 'Enter a distance in miles, for example 3.5.',
    read: (text) => {
      const miles = /^(\d{1,4}(?:\.\d+)?)(?: ?mi(?:les)?)?$/i.exec(text.trim())?.[1];
      return miles === undefined ? null : { value: Number(miles), display: `${Number(miles)} mi` };
    },
  },
  sprinklers: oneOf(SPRINKLER_LABEL, parseSprinklers, 'Enter fully sprinklered, partly sprinklered or not sprinklered.'),
  claimStatus: oneOf(CLAIM_STATUS, (text) => /^(open|closed)$/i.exec(text.trim())?.[0].toLowerCase() as 'open' | 'closed' | undefined ?? null, 'Enter open or closed.'),
};
