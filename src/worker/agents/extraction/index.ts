/** Agent 2: what the documents say. Every value comes with the place where it is printed. */
import type { Analysis, ClaimRow, DocClass, Fact, FactCorrection, LocationRow, LossPeriod } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { claimNumberKey } from '../../analysis';
import { joinNames } from '../../analysis/text';
import type { CaseDocument } from '../case/case-documents';
import type { StepContext } from '../run/step-context';
import type { StepReport } from '../run/tracker';
import { correctFacts, correctLosses, correctSchedule } from './corrections';
import { mergeFacts } from './merge-facts';
import { readDocument } from './read-document';
import { rowsEverRead, withRowIds } from './row-ids';
import { mergeSchedules } from './schedule/read-schedule';
import { confirmSprinklers } from './schedule/sprinklers';
import { importantGaps, searchMissingFacts } from './search-missing-facts';
import type { Reading } from './statement';

export interface ExtractionInput {
  documents: CaseDocument[];
  /** What intake has already read in the messages. */
  messages: Reading[];
  corrections: FactCorrection[];
  /** All earlier versions, oldest first. */
  earlier: Analysis[];
}

export interface ExtractionReport extends StepReport {
  facts: Fact[];
  locations: LocationRow[];
  /** Total printed on the schedule. */
  statedTotal: number | null;
  claims: ClaimRow[];
  periods: LossPeriod[];
  /** Classes of documents that could not be read completely, because no model answered. */
  unread: ReadonlySet<DocClass>;
}

/** The same line of the same loss run. A newer report of a claim is a row of its own, because it can state other amounts. */
const isSameLine = (earlier: ClaimRow, claim: Omit<ClaimRow, 'id'>): boolean =>
  earlier.source.docId === claim.source.docId && (claimNumberKey(earlier) === null ? earlier.source.start === claim.source.start : claimNumberKey(earlier) === claimNumberKey(claim));

export async function runExtraction({ documents, messages, corrections, earlier }: ExtractionInput, context: StepContext): Promise<ExtractionReport> {
  const { models, attempt, attemptExtra } = context;
  const contents = await Promise.all(documents.map((document) => readDocument(document, context)));
  const unread = new Set(contents.filter(({ isComplete }) => !isComplete).flatMap(({ document }) => document.docClass ?? []));

  const corrected = corrections.map(({ factId }) => factId.split('.')[0]!);
  const merged = mergeSchedules(contents.flatMap(({ schedule }) => schedule ?? []), rowsEverRead(earlier.map(({ locations }) => locations)), corrected);
  const rows = await attempt(() => confirmSprinklers(merged.rows, documents, models), () => merged.rows);
  const schedule = correctSchedule({ rows, statedTotal: merged.statedTotal }, corrections);

  const losses = correctLosses({
    claims: withRowIds(contents.flatMap((each) => each.losses.claims), { prefix: 'claim', known: rowsEverRead(earlier.map(({ losses: { claims } }) => claims)), isSame: isSameLine, corrected }),
    periods: contents.flatMap((each) => each.losses.periods),
  }, corrections);

  const readings = [...messages, ...contents];
  const onForms = mergeFacts(readings, documents, unread);
  const gaps = importantGaps(onForms, rows.length > 0);
  const elsewhere = gaps.length === 0 ? [] : await attemptExtra(() => searchMissingFacts(gaps, documents, context), () => []);
  const facts = correctFacts(elsewhere.length === 0 ? onForms : mergeFacts([...readings, ...elsewhere], documents, unread), corrections);

  const found = facts.filter(({ value }) => value !== null);
  const missing = importantGaps(facts, rows.length > 0);
  const read = [plural(found.length, 'value'), plural(rows.length, 'location'), plural(losses.claims.length, 'claim')];
  return {
    facts, locations: schedule.rows, statedTotal: schedule.statedTotal, ...losses, unread,
    summary: `Read ${joinNames(read)}, each with its place in a document.${missing.length > 0 ? ` Not found: ${joinNames(facts.filter(({ key }) => missing.includes(key)).map(({ label }) => label.toLowerCase()))}.` : ''}`,
    handoff: joinNames(read),
    evidenceCount: found.reduce((count, fact) => count + fact.sources.length, 0) + schedule.rows.reduce((count, row) => count + Object.keys(row.sources).length, 0) + losses.claims.length + losses.periods.length,
  };
}
