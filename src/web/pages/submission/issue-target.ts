/** Where an issue is settled: the one value to correct, or the rows that it is about. */
import type { Analysis, Issue, SourceRef } from '../../../shared/domain';
import { locationCell, type Correctable, type LocationCell } from './correctable';
import { locationValue, misprintedTotal } from './locations';
import { sameSpot } from './same-spot';

const FACTS_FOR_ISSUE: Record<string, string[]> = {
  tiv_mismatch: ['declared_tiv'],
  location_count_mismatch: ['declared_location_count'],
  insured_name_mismatch: ['named_insured'],
  effective_date_mismatch: ['effective_date'],
  effective_date_missing: ['effective_date'],
  effective_date_window: ['effective_date'],
  application_unsigned: ['application_signed_date'],
  refrigeration_protection_missing: ['refrigeration_protection'],
  dust_collection_missing: ['dust_collection'],
  loss_declaration_mismatch: ['declared_losses', 'declared_open_claims'],
};

const CELL_FOR_ISSUE: Record<string, LocationCell> = {
  sprinkler_status_missing: 'sprinklers',
  construction_missing: 'construction',
  occupancy_missing: 'occupancy',
};

/** The location, claim, document or fact an issue is about, when its code can occur more than once. */
const subjectOf = (issue: Issue): string => issue.id.slice(issue.code.length + 1);
const cites = (issue: Issue, refs: SourceRef[]): boolean => refs.some((ref) => issue.evidence.some((cited) => sameSpot(cited, ref)));

/** The value a person would correct to settle an issue, if there is a single one. */
export function correctableForIssue(issue: Issue, analysis: Analysis): Correctable | null {
  const subject = subjectOf(issue);
  const field = CELL_FOR_ISSUE[issue.code];
  if (field) {
    const row = analysis.locations.find((location) => location.id === subject);
    return row ? locationCell(row, field) : null;
  }
  const keys = FACTS_FOR_ISSUE[issue.code] ?? (issue.code === 'low_confidence_value' ? [subject] : []);
  const facts = analysis.facts.filter((fact) => keys.includes(fact.id));
  return facts.find((fact) => cites(issue, fact.sources)) ?? facts[0] ?? null;
}

/** The row under the schedule that shows its total. */
export const TOTAL_ROW = 'total';

export interface IssueRows {
  part: 'locations' | 'claims';
  /** Ids of locations or claims, or the total of the schedule. */
  rows: string[];
}

/** The rows of the schedule or of the loss runs that an issue is about. Null when it is about none, or when one cell settles it. */
export function rowsForIssue(issue: Issue, analysis: Analysis): IssueRows | null {
  if (CELL_FOR_ISSUE[issue.code]) return null;
  const subject = subjectOf(issue);
  if (subject === '' && ['tiv_mismatch', 'schedule_total_error'].includes(issue.code)) {
    // The total is off. A row without a value, or one whose printed total differs, is the likely reason.
    const suspects = analysis.locations.filter((row) => locationValue(row) === null || misprintedTotal(row) !== null);
    return { part: 'locations', rows: suspects.length > 0 ? suspects.map((row) => row.id) : [TOTAL_ROW] };
  }
  const locations = analysis.locations.filter((row) => row.id === subject || cites(issue, Object.values(row.sources)));
  if (locations.length > 0) return { part: 'locations', rows: locations.map((row) => row.id) };
  const claims = analysis.losses.claims.filter((row) => cites(issue, [row.source]));
  return claims.length > 0 ? { part: 'claims', rows: claims.map((row) => row.id) } : null;
}
