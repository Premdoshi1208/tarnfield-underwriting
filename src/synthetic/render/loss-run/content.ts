/** Wording and grouping shared by the three loss run layouts. */
import { formatDate } from '../../../shared/format';
import type { ScenarioClaim, ScenarioLossRun } from '../../types';
import { addYears } from '../values';

export interface LossRunReport {
  insured: string;
  lossRun: ScenarioLossRun;
}

export interface PolicyTerm { from: string; to: string; claims: ScenarioClaim[] }

/**
 * Splits the reported period into annual terms. A claim dated outside the
 * period stays with the nearest term, so that no claim is dropped.
 */
export function policyTerms({ from, to, claims }: ScenarioLossRun): PolicyTerm[] {
  const terms: PolicyTerm[] = [];
  for (let start = from, year = 1; start < to; year += 1) {
    const next = addYears(from, year);
    const end = next < to ? next : to;
    terms.push({ from: start, to: end, claims: [] });
    start = end;
  }
  if (terms.length === 0) terms.push({ from, to, claims: [] });
  for (const claim of byDate(claims)) {
    const term = terms.find(({ to: end }) => claim.date < end) ?? terms[terms.length - 1]!;
    term.claims.push(claim);
  }
  return terms;
}

export const byDate = (claims: readonly ScenarioClaim[]): ScenarioClaim[] => [...claims].sort((a, b) => a.date.localeCompare(b.date));

export function noLossesStatement({ from, to, valuation }: ScenarioLossRun, dateStyle: 'long' | 'numeric'): string {
  const date = (isoDate: string) => formatDate(isoDate, dateStyle);
  return `No losses have been reported for the policy period ${date(from)} to ${date(to)}, valued as of ${date(valuation)}.`;
}
