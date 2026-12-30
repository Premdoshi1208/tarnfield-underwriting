/**
 * Claims as a person counts them. A new loss run repeats the claims of an earlier one, and a report can
 * split one claim by coverage. The server counts with the same rule, see `src/worker/analysis/losses.ts`.
 */
import type { ClaimRow, LossHistory, LossPeriod, SourceRef } from '../../../shared/domain';

export interface ListedClaim {
  /** As the loss run with the latest valuation prints it, with its coverage lines added up. */
  claim: ClaimRow;
  /** The printed lines behind these figures. */
  lines: ClaimRow[];
  /** The same claim in every loss run, the lines shown here included. */
  rows: ClaimRow[];
  /** One place for each loss run that prints the claim, the one shown here first. */
  sources: SourceRef[];
}

export function listClaims({ claims, periods }: LossHistory): ListedClaim[] {
  const groups: ClaimRow[][] = [];
  for (const claim of claims) {
    const group = groups.find((rows) => rows.some((row) => isSameClaim(row, claim)));
    if (group) group.push(claim);
    else groups.push([claim]);
  }
  return groups.map((rows) => {
    const reports = [...new Set(rows.map((row) => row.source.docId))].map((docId) => {
      const lines = distinctLines(rows.filter((row) => row.source.docId === docId));
      return { claim: addUp(lines), lines, valuation: valuationOf(lines[0]!, periods) };
    });
    // When valuations tie or are unknown, the higher amount is shown, so that a loss is never understated.
    reports.sort((a, b) => b.valuation.localeCompare(a.valuation) || (incurred(b.claim) ?? 0) - (incurred(a.claim) ?? 0));
    const { claim, lines } = reports[0]!;
    return { claim, lines, rows, sources: reports.map((report) => report.claim.source) };
  });
}

const letters = (text: string | null): string => (text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** "Harrowgate Mutual Ins. Co." and "Harrowgate Mutual Insurance Company" are one carrier. */
const carrierOf = (row: ClaimRow): string => letters((row.carrier ?? '').replace(/\bins\b/gi, 'insurance').replace(/\b(?:company|co|corporation|corp|inc|llc)\b/gi, ''));

function isSameClaim(a: ClaimRow, b: ClaimRow): boolean {
  const sameReport = a.source.docId === b.source.docId;
  const [carrierA, carrierB] = [carrierOf(a), carrierOf(b)];
  const sameCarrier = carrierA.startsWith(carrierB) || carrierB.startsWith(carrierA);
  const datesDiffer = a.dateOfLoss !== null && b.dateOfLoss !== null && a.dateOfLoss !== b.dateOfLoss;
  const [numberA, numberB] = [letters(a.claimNumber), letters(b.claimNumber)];
  // Carriers reuse short numbers, so a number with another date is the same claim only when one carrier printed both reports.
  if (numberA && numberB) return numberA === numberB && !(datesDiffer && (sameReport || !sameCarrier));
  return !sameReport && sameCarrier && a.dateOfLoss !== null && a.dateOfLoss === b.dateOfLoss && letters(a.cause ?? a.description) === letters(b.cause ?? b.description);
}

/** The policy period around the date of loss says when the amounts were valued. */
function valuationOf(claim: ClaimRow, periods: LossPeriod[]): string {
  const report = periods.filter((period) => period.source.docId === claim.source.docId);
  const around = report.filter(({ from, to }) => claim.dateOfLoss !== null && (from ?? '9999') <= claim.dateOfLoss && claim.dateOfLoss <= (to ?? ''));
  return (around.length > 0 ? around : report).map((period) => period.valuationDate ?? '').sort().at(-1) ?? '';
}

const distinctLines = (rows: ClaimRow[]): ClaimRow[] =>
  [...new Map(rows.map((row) => [JSON.stringify([row.line, row.description, row.paid, row.reserved, row.incurred]), row])).values()];

const incurred = (claim: ClaimRow): number | null => claim.incurred ?? sum([claim.paid, claim.reserved]);

function sum(amounts: Array<number | null>): number | null {
  const known = amounts.filter((amount) => amount !== null);
  return known.length > 0 ? known.reduce((total, amount) => total + amount, 0) : null;
}

function addUp(lines: ClaimRow[]): ClaimRow {
  const first = lines[0]!;
  if (lines.length === 1) return first;
  return {
    ...first,
    paid: sum(lines.map((line) => line.paid)), reserved: sum(lines.map((line) => line.reserved)), incurred: sum(lines.map(incurred)),
    status: lines.some((line) => line.status === 'open') ? 'open' : first.status, verified: lines.every((line) => line.verified),
  };
}
