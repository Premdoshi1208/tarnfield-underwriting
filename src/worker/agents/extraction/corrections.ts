/** Puts the values that people corrected in place of the extracted ones. What the documents said is kept. */
import type { ClaimRow, Fact, FactCorrection, FactKey, LocationRow, LossPeriod } from '../../../shared/domain';
import { deriveIsoClass } from '../../analysis';
import { FACTS } from './fact-catalog';
import { missingFact } from './statement';

const isFactKey = (id: string): id is FactKey => Object.hasOwn(FACTS, id);

/** The last correction of a value counts. */
const latestById = (corrections: FactCorrection[]): Map<string, FactCorrection> =>
  new Map([...corrections].sort((a, b) => a.at.localeCompare(b.at)).map((correction) => [correction.factId, correction]));

export function correctFacts(facts: Fact[], corrections: FactCorrection[]): Fact[] {
  const latest = latestById(corrections);
  // A corrected value stays, also when the documents no longer give a reason to look for it.
  const known = [...facts, ...[...latest.keys()].filter(isFactKey).filter((key) => !facts.some((fact) => fact.id === key)).map(missingFact)];
  return known.map((fact) => {
    const correction = latest.get(fact.id);
    if (!correction) return fact;
    const { value, display, sources, confidence, openParts: _settled, ...rest } = fact;
    return { ...rest, sources, value: correction.newValue, display: correction.newDisplay, status: 'corrected', confidence: null, quality: 'high', method: 'human', model: null, original: { value, display, sources, confidence }, correction };
  });
}

/** Cells of tables are addressed as "loc-2.sprinklers" and "claim-1.paid". The workspace has checked the field and the kind of value. */
function correctedCells<Row extends { id: string }>(row: Row, corrections: Map<string, FactCorrection>): Partial<Row> {
  const cells = [...corrections].filter(([factId]) => factId.startsWith(`${row.id}.`)).map(([factId, { newValue }]) => [factId.slice(row.id.length + 1), newValue]);
  return Object.fromEntries(cells) as Partial<Row>;
}

const changesAny = (cells: object, ...fields: string[]): boolean => fields.some((field) => field in cells);

/** Printed totals speak of the values before a correction, so they are no longer compared with the corrected ones. */
export function correctSchedule(schedule: { rows: LocationRow[]; statedTotal: number | null }, corrections: FactCorrection[]): { rows: LocationRow[]; statedTotal: number | null } {
  const latest = latestById(corrections);
  let isRevalued = false;
  const rows = schedule.rows.map((row) => {
    const cells = correctedCells(row, latest);
    const corrected = { ...row, ...cells, ...('construction' in cells ? { isoClass: deriveIsoClass(cells.construction ?? null) } : {}) };
    if (!changesAny(cells, 'building', 'contents', 'businessIncome')) return corrected;
    isRevalued = true;
    return { ...corrected, statedTotal: null, computedTotal: (corrected.building ?? 0) + (corrected.contents ?? 0) + (corrected.businessIncome ?? 0) };
  });
  return { rows, statedTotal: isRevalued ? null : schedule.statedTotal };
}

export function correctLosses(losses: { claims: ClaimRow[]; periods: LossPeriod[] }, corrections: FactCorrection[]): { claims: ClaimRow[]; periods: LossPeriod[] } {
  const latest = latestById(corrections);
  const revalued = new Set<string>();
  const claims = losses.claims.map((claim): ClaimRow => {
    const cells = correctedCells(claim, latest);
    if (Object.keys(cells).length === 0) return claim;
    const corrected = { ...claim, ...cells, verified: true };
    if (!changesAny(cells, 'paid', 'reserved', 'incurred')) return corrected;
    revalued.add(claim.source.docId);
    return 'incurred' in cells ? corrected : { ...corrected, incurred: (corrected.paid ?? 0) + (corrected.reserved ?? 0) };
  });
  return { claims, periods: losses.periods.map((period) => (revalued.has(period.source.docId) ? { ...period, printedIncurred: null } : period)) };
}
