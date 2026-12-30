/** Everything a person can correct, in the one shape that the correction form understands: facts, cells of the schedule and figures of a claim. */
import type { Analysis, ClaimRow, Fact, FactCorrection, FactValue, FactValueType, LocationField, LocationRow, SourceRef, SubmissionDetail } from '../../../shared/domain';
import { formatFactValue, readTypedValue } from '../../../shared/format';
import { formatDateTime } from '../../lib/time';

/** A year is a number without a separator, and a distance can have decimals. */
type ValueKind = FactValueType | 'year' | 'miles';

export interface Correctable extends Pick<Fact, 'id' | 'label' | 'value' | 'display' | 'sources'> {
  valueType: ValueKind;
  /** The answers to choose from, when there are only a few. */
  options?: readonly string[];
}

interface Cell { label: string; kind: ValueKind; options?: Record<string, string> }

export const SPRINKLER_LABEL = { full: 'Fully sprinklered', partial: 'Partly sprinklered', none: 'Not sprinklered' } as const;

const LOCATION_CELLS = {
  building: { label: 'Building value', kind: 'money' },
  contents: { label: 'Contents value', kind: 'money' },
  businessIncome: { label: 'Business income', kind: 'money' },
  construction: { label: 'Construction', kind: 'text' },
  yearBuilt: { label: 'Year built', kind: 'year' },
  roofYear: { label: 'Roof year', kind: 'year' },
  sprinklers: { label: 'Sprinklers', kind: 'text', options: SPRINKLER_LABEL },
  alarm: { label: 'Alarm', kind: 'text' },
  occupancy: { label: 'Occupancy', kind: 'text' },
  coastMiles: { label: 'Distance to coast', kind: 'miles' },
  floodZone: { label: 'Flood zone', kind: 'text' },
} satisfies Partial<Record<LocationField, Cell>>;
export type LocationCell = keyof typeof LOCATION_CELLS;

const CLAIM_CELLS = {
  dateOfLoss: { label: 'Date of loss', kind: 'date' },
  status: { label: 'Status', kind: 'text', options: { open: 'Open', closed: 'Closed' } },
  paid: { label: 'Paid amount', kind: 'money' },
  reserved: { label: 'Reserved amount', kind: 'money' },
  incurred: { label: 'Incurred amount', kind: 'money' },
} satisfies Partial<Record<keyof ClaimRow, Cell>>;
export type ClaimCell = keyof typeof CLAIM_CELLS;

/** A cell of the schedule. The id is "loc-2.sprinklers". */
export const locationCell = (row: LocationRow, field: LocationCell): Correctable =>
  cell(`${row.id}.${field}`, LOCATION_CELLS[field], row.name ?? `location ${row.number}`, row[field], row.sources[field]);

/** The date, the status or an amount of a claim. The id is "claim-1.paid". */
export const claimCell = (row: ClaimRow, field: ClaimCell): Correctable =>
  cell(`${row.id}.${field}`, CLAIM_CELLS[field], row.claimNumber ? `claim ${row.claimNumber}` : 'claim without a number', row[field], row.source);

/** The same value in another version of the analysis. Null when it is no longer there, or when another row has taken its place. */
export function sameCorrectable(analysis: Analysis, { id, label }: Correctable): Correctable | null {
  const separator = id.lastIndexOf('.');
  const [rowId, field] = [id.slice(0, separator), id.slice(separator + 1)];
  const location = analysis.locations.find((row) => row.id === rowId);
  const claim = analysis.losses.claims.find((row) => row.id === rowId);
  const found = analysis.facts.find((fact) => fact.id === id)
    ?? (location && field in LOCATION_CELLS ? locationCell(location, field as LocationCell) : null)
    ?? (claim && field in CLAIM_CELLS ? claimCell(claim, field as ClaimCell) : null);
  return found?.label === label ? found : null;
}

function cell(id: string, { label, kind, options }: Cell, row: string, value: FactValue, source: SourceRef | undefined): Correctable {
  const display = value === null ? 'Not provided' : (options?.[String(value)] ?? show(kind, value));
  return { id, label: `${label}, ${row}`, valueType: kind, value, display, sources: source ? [source] : [], ...(options ? { options: Object.values(options) } : {}) };
}

function show(kind: ValueKind, value: FactValue): string {
  if (kind === 'year') return String(value);
  return kind === 'miles' ? `${value} mi` : formatFactValue(kind, value);
}

/** "Correct building value, Turlock cold annex". Abbreviations such as NAICS keep their capitals. */
export const correctionTitle = ({ label }: Pick<Correctable, 'label'>): string => `Correct ${/^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label}`;

/** What to type for each kind of value. */
export const HINT: Record<ValueKind, string> = {
  text: 'Enter the corrected text.',
  money: 'Enter one amount, for example $4,200,000 or 4.2 million.',
  date: 'Enter one date, for example March 1, 2027.',
  count: 'Enter a whole number, for example 4.',
  percent: 'Enter a percentage, for example 25%.',
  boolean: 'Choose yes or no.',
  year: 'Enter a year, for example 1998.',
  miles: 'Enter a distance in miles, for example 3.5.',
};

/** How the typed text will read once it is saved. Null when it is not a value of this kind. */
export function savedDisplay(kind: ValueKind, typed: string): string | null {
  const text = typed.trim();
  if (kind === 'year') return /^(?:1[6-9]|20)\d\d$/.test(text) ? text : null;
  if (kind === 'miles') {
    const miles = /^(\d{1,4}(?:\.\d+)?)(?: ?mi(?:les)?)?$/i.exec(text)?.[1];
    return miles === undefined ? null : show(kind, Number(miles));
  }
  const value = readTypedValue(kind, text);
  return value === null ? null : show(kind, value);
}

/** The correction behind each value of this analysis, the newest one per value. A correction made after the analysis is not in it yet. */
export function appliedCorrections({ corrections, analysis }: SubmissionDetail): ReadonlyMap<string, FactCorrection> {
  const applied = corrections.filter((correction) => analysis !== null && correction.at <= analysis.createdAt);
  return new Map(applied.sort((a, b) => a.at.localeCompare(b.at)).map((correction) => [correction.factId, correction]));
}

/** Why a value differs from the document. */
export const correctionNote = ({ previousDisplay, byName, at, reason }: FactCorrection): string =>
  `Was ${previousDisplay === 'Not provided' ? 'not provided' : previousDisplay}. Changed by ${byName}, ${formatDateTime(at)}: ${reason}`;
