import { PDFDocument } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import { describe, expect, it } from 'vitest';
import type { AgentRun, Analysis, AuditEvent, ClaimRow, Decision, DocumentRecord, LocationRow, SourceRef, SubmissionDetail, SubmissionSummary } from '../../src/shared/domain';
import { formatMoney } from '../../src/shared/format';
import { ASSISTANTS, UNDERWRITERS } from '../../src/shared/people';
import { computeLossStats, computeTotals } from '../../src/worker/analysis';
import { buildAuditPackage, buildDecisionReport, computeMetrics, decisionsToCsv, eventsToCsv, submissionsToCsv } from '../../src/worker/reporting';
import type { DecisionReportInput, MetricsInput } from '../../src/worker/reporting';
import { Flow } from '../../src/worker/reporting/pdf/flow';
import { PAGE } from '../../src/worker/reporting/pdf/theme';
import { TIE } from '../../src/worker/reporting/pdf/typesetter';
import { decisionSection } from '../../src/worker/reporting/report/assessment';
import { evidenceSection, integritySection } from '../../src/worker/reporting/report/record';
import { sourceLabels } from '../../src/worker/reporting/report/sources';
import { exposureSection, lossesSection } from '../../src/worker/reporting/report/submission';
import { canonicalJson, hashOf } from '../../src/worker/workspace/canonical';
import { chainSeedEvents } from '../../src/worker/workspace/events';
import {
  GENERATED_AT, GUIDE, auditTrail, buildRun, claim, decide, delmar, kesslerOverride, largeReferral, orrinUndecided, period, person, sha256, verifiedChain, withDecisions, wordy,
} from './reporting-fixtures';

// ---- Reading a report back ------------------------------------------------------

type Case = { detail: SubmissionDetail; events: AuditEvent[] };

const reportInput = ({ detail, events }: Case, extra: Partial<DecisionReportInput> = {}): DecisionReportInput => ({
  detail, events, chain: verifiedChain(events), guide: GUIDE, generatedAt: GENERATED_AT, generatedBy: person('elena.vasquez'), ...extra,
});

const report = (source: Case, extra: Partial<DecisionReportInput> = {}) => buildDecisionReport(reportInput(source, extra));

async function pagesOf(source: Case, extra: Partial<DecisionReportInput> = {}): Promise<string[]> {
  const { text } = await extractText(await report(source, extra), { mergePages: false });
  return text.map((page) => page.replace(/\s+/g, ' '));
}

const textOf = async (source: Case, extra: Partial<DecisionReportInput> = {}) => (await pagesOf(source, extra)).join(' ');

/** Extraction may add or drop spaces where a line wraps, so passages are compared without any. */
const squash = (text: string) => text.replace(/\s+/g, '');

interface Run { page: number; text: string; left: number; right: number; baseline: number; size: number }

/** Every piece of text with its position in points from the bottom left. */
async function runsOf(bytes: Uint8Array): Promise<Run[]> {
  const pdf = await getDocumentProxy(bytes);
  const runs: Run[] = [];
  for (let page = 1; page <= pdf.numPages; page += 1) {
    const { items } = await (await pdf.getPage(page)).getTextContent();
    for (const item of items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [, , , size, left, baseline] = item.transform as [number, number, number, number, number, number];
      runs.push({ page, text: item.str, left, right: left + item.width, baseline, size });
    }
  }
  return runs;
}

/** Between the running header and the footer. */
const isBody = (run: Run) => run.baseline >= PAGE.height - PAGE.bottom && run.baseline <= PAGE.height - PAGE.top;
const isFooter = (run: Run) => Math.abs(run.baseline - 29.3) < 0.1;
const isInside = (run: Run) => run.left >= PAGE.left - 0.1 && run.right <= PAGE.right + 0.1 && run.baseline <= 756 && (run.baseline >= PAGE.height - PAGE.bottom || isFooter(run));

/** Text outside the margins or on top of other text. */
function layoutFaults(runs: Run[]): string[] {
  const faults = runs.filter((run) => !isInside(run)).map((run) => `page ${run.page}: "${run.text}" is outside the margins`);
  for (const [i, a] of runs.entries()) {
    for (const b of runs.slice(i + 1)) {
      if (b.page !== a.page) break;
      const sideBySide = a.right <= b.left + 0.5 || b.right <= a.left + 0.5;
      const stacked = Math.abs(a.baseline - b.baseline) >= 0.72 * Math.min(a.size, b.size);
      if (!sideBySide && !stacked) faults.push(`page ${a.page}: "${a.text}" overlaps "${b.text}"`);
    }
  }
  return faults;
}

const CASES: Array<[string, () => Case]> = [
  ['a clean file', delmar], ['an override', kesslerOverride], ['no decision', orrinUndecided], ['seven locations and six claims', largeReferral],
  ['forty locations', () => largeReferral(40)], ['very long text', wordy],
];

/** A case with something changed. */
const changed = (build: () => Case, change: (detail: SubmissionDetail & { analysis: Analysis }) => void) => (): Case => {
  const copy = structuredClone(build());
  change(copy.detail as SubmissionDetail & { analysis: Analysis });
  return copy;
};

/** The first `count` locations with other values, and the totals that follow from them. */
const revalued = (count: number, values: Partial<LocationRow>, declaredTiv: number | null) =>
  changed(delmar, ({ analysis, summary }) => {
    for (const location of analysis.locations.slice(0, count)) Object.assign(location, { building: null, contents: null, businessIncome: null, statedTotal: null, computedTotal: 0, ...values });
    analysis.totals = computeTotals({ locations: analysis.locations, declaredTiv, scheduleStatedTiv: null });
    summary.tiv = analysis.totals.tiv;
  });

/** Claims from a loss run valued in March 2024 and from one valued in December 2026, and the statistics that follow from them. */
const reclaimed = (rows: (older: DocumentRecord, newer: DocumentRecord) => ClaimRow[], lastPeriodEnds = '2027-03-01') =>
  changed(delmar, ({ analysis, documents, summary }) => {
    const [older, newer] = [{ ...documents[2]!, id: 'older', filename: 'Older_Loss_Run.pdf' }, documents[2]!];
    const claims = rows(older, newer);
    const periods = [period(older, 'Harbor Mutual Insurance', 'HMP-1', '2022-03-01', '2024-03-01', '2024-03-15', []), period(newer, 'Harbor Mutual Insurance', 'HMP-2', '2024-03-01', lastPeriodEnds, '2026-12-05', [])];
    analysis.losses = { claims, periods, stats: computeLossStats(claims, periods, { effectiveDate: summary.effectiveDate, receivedAt: summary.receivedAt }) };
  });

describe('decision report', () => {
  it('states who decided, with which authority, why, and on what conditions', async () => {
    const text = await textOf(delmar());
    expect(text).toContain('Final decision Proceed to quote Daniel Okafor, Underwriter December 29, 2026 at 15:12 UTC');
    expect(text).toContain('Up to $20,000,000. Total insured value at the time was $18,400,000.');
    expect(text).toContain('Values reconcile with the schedule and the Toledo water loss has been properly remediated.');
    expect(text).toContain('$25,000 water damage deductible at Toledo');
    expect(text).toContain('The decision is consistent with the suggestion, which was "Proceed to quote review".');
    expect(text).not.toContain('Override reason');
  });

  it('shows an override with its reason and every condition', async () => {
    const source = kesslerOverride();
    const text = squash(await textOf(source));
    const [decision] = source.detail.decisions;
    expect(text).toContain(squash('Departs from the AI suggestion. See section 7.'));
    expect(text).toContain(squash('The decision departs from the suggestion, which was "Consider decline".'));
    expect(text).toContain(squash(`Override reason ${decision!.overrideReason}`));
    decision!.conditions.forEach((condition, i) => expect(text).toContain(squash(`${i + 1}. ${condition}`)));
  });

  it('labels the suggestion as machine output and never as a decision', async () => {
    const text = await textOf(orrinUndecided());
    expect(text).toContain('AI suggestion, not a decision Request information');
    expect(text).toContain('It carries no authority. A named person decides.');
  });

  it('works before anyone has decided', async () => {
    const text = await textOf(orrinUndecided());
    expect(text).toContain('No final decision recorded');
    expect(text).toContain('Nobody has quoted, declined or referred this submission. Its status is incomplete.');
    expect(text).not.toContain('Made by a person');
    // Two of five years are covered, so the report must not claim a clean loss record.
    expect(text).toContain('Claims, five years 0 2 of 5 years covered');
    expect(text).toContain('Not covered by any loss run: Apr 2024 to Dec 2026.');
    expect(text).not.toContain('No claims in the last five years');
  });

  it('counts a repeated claim once everywhere, and a derived amount never as missing', async () => {
    const repeated = await textOf(reclaimed((older, newer) => [claim(older, 1, 'HM-24-01877', '2024-02-11', 'Burst main', 50_000, 30_000), claim(newer, 2, 'HM-24-01877', '2024-02-11', 'Burst main', 84_250)])());
    expect(repeated.match(/Claim HM-24-01877/g)).toHaveLength(1);
    expect(repeated).not.toContain('$80,000');
    const derived = await textOf(reclaimed((_, newer) => [claim(newer, 1, 'HM-25-1', '2025-02-11', 'Fall', 10_000, 5_000, { incurred: null })])());
    expect(derived).not.toContain('no amount');
  });

  it('keeps a cover figure in its own column, whatever its size', async () => {
    const source = changed(delmar, ({ analysis }) => { analysis.losses.stats.fiveYearIncurred = 1_234_567_890_123; });
    expect(layoutFaults(await runsOf(await report(source())))).toEqual([]);
  });

  it('shows claims from a loss run whose policy period could not be read', async () => {
    const source = reclaimed((_, newer) => [claim(newer, 1, 'HM-25-1', '2025-02-11', 'Fall', 10_000)])();
    const { analysis, summary } = source.detail;
    const { claims } = analysis!.losses;
    analysis!.losses = { claims, periods: [], stats: computeLossStats(claims, [], { effectiveDate: summary.effectiveDate, receivedAt: summary.receivedAt }) };
    const text = await textOf(source);
    expect(text).toContain('1 claim in the last five years, $10,000 incurred. None are open. Loss runs cover 0 of the 5 years before the effective date.');
    expect(text).toContain('Claims, five years 1 0 of 5 years covered');
    expect(text).toContain('HM-25-1 Feb 11, 2025');
    expect(text).not.toContain('No loss runs are available');
    expect(text).not.toContain('Loss runs supplied');
  });

  it('works for a file that was never prepared', async () => {
    const { detail } = orrinUndecided();
    const text = await textOf({ detail: { ...detail, analysis: null, analysisVersions: [], latestRun: null }, events: [] });
    expect(text).toContain('No final decision recorded');
    expect(text).toContain('The file has not been prepared, so there is no suggestion.');
    expect(text).toContain('No activity is recorded for this submission.');
    expect(text).toContain('Orrin_Application.pdf');
  });

  it('keeps earlier actions and says when a referral is still waiting', async () => {
    const { detail, events } = largeReferral();
    const referred = withDecisions(detail, [detail.decisions[0]!]);
    const waiting = await textOf({ detail: referred, events });
    expect(waiting).toContain('Latest decision Refer to senior authority Daniel Okafor, Underwriter');
    expect(waiting).toContain('A senior underwriter has not decided on this referral yet. No quote or decline has been recorded.');

    const returned = { ...referred, summary: { ...referred.summary, status: 'returned' as const } };
    expect(await textOf({ detail: returned, events })).toContain('Status now: returned');

    const decided = await textOf({ detail, events });
    expect(decided).toContain('Final decision Proceed to quote Margaret Liang, Senior Underwriter');
    expect(decided).toContain('Earlier decisions on this submission');
    expect(decided).toContain('Refer to senior authority');
  });

  it('lists every document with its full fingerprint, and where each value was found', async () => {
    const source = largeReferral();
    const text = await textOf(source);
    for (const document of source.detail.documents) {
      expect(text).toContain(document.filename);
      expect(text).toContain(document.sha256);
    }
    expect(text).toContain('Pool_and_Liquor_Supplement.pdf, page 1');
    expect(text).toContain('Calloway SOV rev2.xlsx, sheet SOV, cells I5:I11');
    expect(text).toContain('Read as $24,600,000, changed by Priya Raman');
  });

  it('gathers the pages and cells of a file into one reference', async () => {
    const text = squash(await textOf(largeReferral()));
    for (const evidence of [
      'Calloway_Hospitality_Application.pdf, page 2; Calloway SOV rev2.xlsx, sheet SOV, cells I5:I11',
      'Calloway SOV rev2.xlsx, sheet SOV, cells M5:M6 and M11',
      'Calloway SOV rev2.xlsx, sheet SOV, cells G7 and I7',
      'Tidewater_Loss_Run_2022-2024.pdf, page 1; Meridian_Loss_Run_2024-2026.pdf, page 1',
    ]) expect(text).toContain(squash(`Evidence: ${evidence}`));
  });

  it('names corrected cells of the schedule and keeps the first reading of a value corrected twice', async () => {
    const { detail, events } = largeReferral();
    const [revenue, sprinklers] = detail.corrections;
    const again = { ...revenue!, id: 'cor-3', previousDisplay: '$26,400,000', newDisplay: '$26,500,000', newValue: 26_500_000, at: '2026-12-29T13:40:00.000Z' };
    const facts = detail.analysis!.facts.map((fact) => (fact.id === again.factId ? { ...fact, value: again.newValue, display: again.newDisplay, correction: again } : fact));
    const text = await textOf({ detail: { ...detail, corrections: [revenue!, sprinklers!, again], analysis: { ...detail.analysis!, facts } }, events });
    expect(text).toContain('Sprinklers, Blue Ridge Lodge');
    expect(text).not.toContain(sprinklers!.factId);
    expect(text).toContain('1 value in this table was corrected by a person. Section 1 shows what the schedule says.');
    expect(text).toContain('Read as $24,600,000, changed by Priya Raman');
  });

  it('says which document each loss run came from, even when it lists no claims', async () => {
    const text = squash(await textOf(orrinUndecided()));
    expect(text).toContain(squash('LM-CP-22817 Apr 1, 2021 to Apr 1, 2024 Apr 15, 2024 Lakeshore_Loss_Run_2021-2024.pdf, page 1'));
  });

  it('prints what a note says and not only that there is one', async () => {
    expect(await textOf(kesslerOverride())).toContain('Margaret Liang added a note. Spoke to Dale Hutchins. Liability is going to an aviation market.');
  });

  it('shows what the person saw when the analysis has changed since the decision', async () => {
    const { detail, events } = largeReferral();
    const [referral] = detail.decisions;
    const current = await textOf({ detail: withDecisions(detail, [referral!]), events });
    expect(current).toContain('Rules cited AE-02, PR-01, PR-04, PR-07, CT-01, GL-02, LH-03, LH-04 and LH-05');
    expect(current).not.toContain('Values at the time');

    const earlier = { ...referral!, suggestionAtDecision: 'request_information' as const, snapshot: { ...referral!.snapshot, analysisVersion: 1, keyFacts: [{ label: 'Total insured value', display: '$45,300,000', source: 'Calloway SOV.xlsx, SOV I12' }] } };
    const superseded = await textOf({ detail: withDecisions(detail, [earlier]), events });
    expect(superseded).toContain('Values at the time Total insured value: $45,300,000 (Calloway SOV.xlsx, SOV I12)');
    expect(superseded).toContain('This decision was based on analysis version 1. The rest of this report describes version 4.');
    expect(current).toContain('AI suggestion, not a decision Consider referral Authority needed: Senior Underwriter Analysis version 4, guide 2026.2');
    expect(superseded).toContain('AI suggestion, not a decision Request information Analysis version 1, guide 2026.2');
  });

  it('shows locations, claims, issues and the rules that apply', async () => {
    const { detail, events } = largeReferral();
    const text = await textOf({ detail, events });
    const { locations, losses, issues } = detail.analysis!;
    for (const location of locations) expect(text).toContain(formatMoney(location.computedTotal));
    for (const { claimNumber } of losses.claims) expect(text).toContain(claimNumber);
    for (const issue of issues) expect(text).toContain(issue.title);
    expect(text).toContain('7 locations $33,600,000 $7,000,000 $6,200,000 $46,800,000');
    expect(text).toContain('6 claims $265,150 $140,000 $405,150');
    expect(text).toContain('1 claim has no amount on the loss run, so the totals below are incomplete.');
    expect(text).toContain('version 2026.2');
    expect(text).toContain('Refer when any location is within 25 miles of the Atlantic or Gulf coast.');
    expect(text).toContain('31 rules checked. Apply: 9.');
    expect(text).toContain(GUIDE.contentHash);
  });

  it.each<[string, () => Case, string[]]>([
    ['the key figures', largeReferral, ['Total insured value $46,800,000 Locations 7 Claims, five years 6 Incurred, five years $405,150 1 claim has no amount Open issues 2']],
    ['where and how each building stands', largeReferral, ['Hotel. 4 miles from the coast. Flood zone X.', 'Modified fire resistive ISO class 5. Built 1962. 5 stories.']],
    ['how each issue stands', largeReferral, ['Acknowledged by Margaret Liang when deciding', 'Accepted by Daniel Okafor Checked against the original.', 'Resolved by new evidence The revised schedule']],
    ['that nobody acknowledged an issue', changed(largeReferral, ({ decisions }) => { decisions[1]!.acknowledgedIssueIds = []; }), ['Open claim with $140,000 reserved (not acknowledged)']],
    ['why a rule applies', largeReferral, ['Total insured value: $46,800,000. Limit: $20,000,000.', 'Checked by calculation.', 'Judged by a model, 96% likely to apply.']],
    ['which rules cannot be confirmed', orrinUndecided, ['Cannot confirm The schedule lists insulated metal panels and gives no fire rating.']],
    ['what to follow up', largeReferral, ['Follow-up 1. Ask for the update years at Harborview and Gay Street Suites 2. Confirm the named storm deductible']],
    ['that the model and the rules disagreed', kesslerOverride, ['The language model proposed "Consider referral". The guide rules lead to "Consider decline", and the rules take precedence.']],
    ['that the model proposed nothing', changed(delmar, ({ analysis }) => { analysis.recommendation!.modelAction = null; }), ['The suggestion comes from the guide rules alone.']],
    ['that support for a statement is weak', kesslerOverride, ['Based on: Business description. The evidence supports this only weakly.']],
    ['what a statement rests on when the documents give no name or number', changed(delmar, ({ analysis }) => {
      analysis.locations[1]!.name = null;
      analysis.losses.claims[0]!.claimNumber = null;
      analysis.recommendation!.rationale[0]!.cites = ['L:loc-2', 'C:claim-1', 'T:losses'];
    }), ['Based on: Location 2 (Toledo, OH); a claim without a number; loss statistics.']],
    ['which cell was corrected when the location has no name', changed(largeReferral, ({ analysis }) => { analysis.locations[2]!.name = null; }), ['Sprinklers, Location 3 (Asheville, NC) Fully sprinklered Partly sprinklered']],
    ['what the evidence check removed and found', changed(delmar, ({ analysis }) => {
      const checks = [{ id: 'quotes', label: 'Quotes found in the documents', status: 'warning' as const, detail: 'One quote was found only approximately.' }];
      analysis.verification = { ...analysis.verification!, statementsRemoved: [{ text: 'A claim.', reason: 'No source.' }], checks };
    }), ['1 statement was removed because the evidence did not support it.', 'Quotes found in the documents: One quote was found only approximately.']],
    ['that a senior underwriter took over', largeReferral, ['The suggestion was to refer to senior authority. A senior underwriter decided, as it asked.']],
    ['what was not known when deciding', changed(delmar, ({ decisions: [decision] }) => { Object.assign(decision!, { suggestionAtDecision: null, authorityLimit: null, tivAtDecision: null }); }),
      ['There was no suggestion to compare with.', 'No limit is recorded. Total insured value at the time was not known.']],
    ['which rules applied, and the fingerprint of the snapshot', delmar, ['Rules that applied AE-01: Target classes', `Snapshot fingerprint (SHA-256): ${delmar().detail.decisions[0]!.snapshot.hash}`]],
    ['what was done before the decision', changed(delmar, (detail) => { detail.decisions.unshift(decide(detail, 'request_information', 'priya.raman', '2026-12-28T16:00:00.000Z', 'The signature page was missing.')); }),
      ['Earlier decisions on this submission', 'Request information Priya Raman, Underwriting Assistant The signature page was missing.']],
    ['how sure a reading is', largeReferral, ['$26,400,000 (corrected)', 'Outdoor pools at three hotels, fenced, no diving boards (low confidence)']],
    ['that documents disagree', changed(delmar, ({ analysis }) => {
      const [name] = analysis.facts;
      Object.assign(name!, { status: 'conflict', alternates: [{ value: 'Delmar Printing', display: 'Delmar Printing', confidence: 0.9, source: analysis.losses.periods[0]!.source }] });
    }), ['Delmar Print Works, LLC (documents disagree)', 'Also stated as Delmar Printing in Harbor_Mutual_Loss_Run.pdf, page 1']],
    ['which document could not be read', changed(delmar, ({ documents }) => { Object.assign(documents[3]!, { parseStatus: 'failed', parseError: 'The file is password protected.' }); }), ['The file is password protected.']],
    ['which document has pages nobody could read', changed(delmar, ({ documents }) => { documents[3]!.textQuality = 'unreadable'; }), ['Some pages could not be read. Check the original.']],
    ['which document is a scan', changed(delmar, ({ documents }) => { documents[3]!.textQuality = 'ocr'; }), ['Contains scanned pages. Their text was recognized by software and can be wrong. Supporting document']],
    ['how much of the loss history is covered', orrinUndecided, ['The loss runs supplied show no claims in the last five years. Loss runs cover 2 of the 5 years before the effective date.']],
    ['where a long quote was cut', delmar, ['"Sheet-fed and web offset printing of catalogs, direct mail and packaging inserts for regional retailers. Bindery and finishing on site..."']],
    ['what was looked for and not found', orrinUndecided, ['Looked for and not found: Refrigeration protection.', 'Rockford cold store 2250 Harrison Avenue Rockford, IL 61104', 'Not stated']],
    ['that a location has no value', revalued(1, {}, 18_400_000), ['1 location has no value on the schedule, so the total below is incomplete.', 'Full Not stated Not stated Not stated Not stated 2', '$11,200,000, the sum of 2 of 3 locations']],
    ['the value of a location that prints only its total', revalued(1, { statedTotal: 7_200_000 }, 18_400_000), ['Full Not stated Not stated Not stated $7,200,000 2', '3 locations $5,400,000 $4,200,000 $1,600,000 $18,400,000', 'the sum of 3 locations']],
    ['that only the application gives a value', revalued(3, {}, 18_400_000), ['The application declares $18,400,000. The schedule states no values to confirm it.', '3 locations Not stated Not stated Not stated Not stated', '$18,400,000, as declared']],
    ['that nothing gives a value', revalued(3, {}, null), ['Neither the application nor the schedule states any values.', 'Total insured value Not provided']],
    ['each claim once, as the later loss run has it', reclaimed((older, newer) => [claim(older, 1, 'HM-24-01877', '2024-02-11', 'Burst main', 50_000, 30_000), claim(newer, 2, 'HM-24-01877', '2024-02-11', 'Burst main', 84_250)]),
      ['1 claim in the last five years, $84,250 incurred. None are open.', 'The loss runs print some claims more than once.', '1 claim $84,250 $0 $84,250', 'Claim HM-24-01877 $84,250 incurred, Feb 11, 2024 Harbor_Mutual_Loss_Run.pdf, page 1']],
    ['one amount for a claim with several coverage lines', reclaimed((_, newer) => [claim(newer, 1, 'HM-25-1', '2025-02-11', 'Fire', 10_000), claim(newer, 2, 'HM-25-1', '2025-02-11', 'Fire', 4_000, 0, { line: 'Business income' })]),
      ['Coverage lines of one claim are added up, and the latest valuation replaces earlier ones.', '1 claim $14,000 $0 $14,000']],
    ['what a claim adds up to when the loss run does not', reclaimed((_, newer) => [claim(newer, 1, 'HM-25-1', '2025-02-11', 'Fall', 10_000, 5_000, { incurred: null, status: null })]),
      ['1 claim is open with $5,000 reserved.', 'Open $10,000 $5,000 $15,000', '1 claim $10,000 $5,000 $15,000', '$15,000 incurred, Feb 11, 2025']],
    ['which claims the five-year figures leave out', reclaimed((older, newer) => [claim(older, 1, 'HM-20-1', '2020-02-11', 'Hail', 9_000), claim(newer, 2, 'HM-25-1', '2025-02-11', 'Fall', 10_000)]),
      ['1 claim in the last five years, $10,000 incurred. 1 claim in the table is older or has no date. None are open.', '2 claims $19,000 $0 $19,000']],
    ['that only older claims are known', reclaimed((older) => [claim(older, 1, 'HM-20-1', '2020-02-11', 'Hail', 9_000)], '2025-03-01'),
      ['The loss runs supplied show no claims in the last five years. 1 claim in the table is older or has no date. None are open. Loss runs cover 3 of the 5 years before the effective date.']],
    ['on the cover that figures are incomplete', reclaimed((_, newer) => [claim(newer, 1, 'HM-25-1', '2025-01-11', 'Fall', 1_265_150, 140_000), claim(newer, 2, 'HM-25-2', '2025-01-12', 'Roof', 0, 0, { paid: null, reserved: null, incurred: null })], '2025-03-01'),
      ['Claims, five years 2 3 of 5 years covered Incurred, five years $1,405,150 3 of 5 years covered 1 claim has no amount Open issues']],
    ['on the cover that a location has no value', revalued(1, {}, 18_400_000), ['Total insured value $11,200,000 1 location has no value Locations 3']],
    ['on the cover that a value was only declared', revalued(3, {}, 18_400_000), ['Total insured value $18,400,000 Declared, not confirmed Locations 3']],
    ['when a first response is due', orrinUndecided, ['First response None yet Due December 31, 2026 at 14:14 UTC']],
    ['how many events are left out', delmar, ['4 of 8 events are listed. Automatic steps are left out; the audit package has every event.']],
    ['which claims are open or unverified', largeReferral, ['1 claim is open with $140,000 reserved. Loss runs cover all 5 years before the effective date.', 'Not matched to the printed line. Check the document.']],
    ['which record the policy system holds', changed(delmar, (detail) => { detail.policySync = { status: 'synced', externalId: 'PAS-7410001', lastAttemptAt: '2026-12-30T13:44:00.000Z', attempts: 1 }; }), ['Record PAS-7410001, sent December 30, 2026 at 13:44 UTC']],
    ['that the policy system is behind', changed(delmar, (detail) => { detail.policySync = { status: 'out_of_date', externalId: 'PAS-7410001', lastAttemptAt: '2026-12-30T13:44:00.000Z', attempts: 1 }; }), ['Record PAS-7410001 is out of date. This submission changed after it was sent.']],
    ['that sending failed', changed(delmar, (detail) => { detail.policySync = { status: 'failed', externalId: null, lastAttemptAt: '2026-12-30T13:44:00.000Z', attempts: 3 }; }), ['Not recorded. The last attempt failed on December 30, 2026 at 13:44 UTC.']],
  ])('says %s', async (_name, build, passages) => {
    const text = squash(await textOf(build()));
    expect(passages.filter((passage) => !text.includes(squash(passage)))).toEqual([]);
  });

  it('claims nothing about corrections or models that belong to another version', async () => {
    const source = changed(largeReferral, (detail) => {
      detail.analysis.createdAt = detail.corrections[0]!.at;
      detail.latestRun = { ...buildRun(detail.analysis), analysisVersion: 5 };
    });
    const text = await textOf(source());
    expect(text).not.toContain('in this table was corrected');
    expect(text).not.toContain('Models:');
    expect(await textOf(largeReferral())).toContain('Models: clairic-flash.');
  });

  it('refers to pages and cells the way a person would', () => {
    const label = (refs: Array<Partial<SourceRef>>) => sourceLabels(refs.map((ref) => ({ docId: 'd', filename: 'Book.xlsx', kind: 'xlsx', quote: '', ...ref }))).map((text) => text.replaceAll(TIE, ' '));
    const cells = (...addresses: string[]) => addresses.map((address) => ({ sheet: 'SOV', cell: address }));
    expect(label(cells('H5', 'H6', 'H7'))).toEqual(['Book.xlsx, sheet SOV, cells H5:H7']);
    expect(label(cells('H5', 'I6', 'I7', 'I9'))).toEqual(['Book.xlsx, sheet SOV, cells H5, I6:I7 and I9']);
    expect(label([{ filename: 'A.pdf', kind: 'pdf', page: 2 }, { filename: 'A.pdf', kind: 'pdf', page: 4 }, { filename: 'A.pdf', kind: 'pdf', page: 2 }])).toEqual(['A.pdf, pages 2 and 4']);
    expect(label([{ filename: 'Email from Crestline', kind: 'email', page: 1 }])).toEqual(['Email from Crestline']);
  });

  it('says by how much the application, the schedule and its printed total differ', async () => {
    const { detail, events } = delmar();
    const withTotals = (change: Partial<Analysis['totals']>) => textOf({ detail: { ...detail, analysis: { ...detail.analysis!, totals: { ...detail.analysis!.totals, ...change } } }, events });
    expect(await withTotals({})).toContain('The application declares $18,400,000, the same as the schedule.');
    const differing = await withTotals({ declaredTiv: 17_900_000, scheduleStatedTiv: 18_300_000 });
    expect(differing).toContain('The application declares $17,900,000. The schedule adds up to $18,400,000, a difference of $500,000.');
    expect(differing).toContain('The schedule prints a total of $18,300,000. Its rows add up to $18,400,000, and that sum is used here.');
    expect(await withTotals({ declaredTiv: null })).toContain('The application does not state a total insured value');
    const cents = await withTotals({ declaredTiv: 18_400_000.4, scheduleStatedTiv: 18_399_999.8 });
    expect(cents).toContain('The application declares $18,400,000, the same as the schedule.');
    expect(cents).not.toContain('prints a total');
  });

  it('reports the state of the audit chain, intact or broken', async () => {
    const source = delmar();
    const intact = await textOf(source);
    expect(intact).toContain('All 214 entries were recomputed on December 30, 2026 at 14:03 UTC and every link holds.');
    expect(intact).toContain(verifiedChain(source.events).headHash);
    const broken = await textOf(source, { chain: { ok: false, eventsChecked: 41, headHash: sha256('x'), brokenAtSeq: 42, recordsChecked: 0, recordProblem: null, verifiedAt: GENERATED_AT } });
    expect(broken).toContain('failed, after 41 entries. The links between the entries hold up to entry 41 and break at entry 42.');
    expect(broken).toContain('Do not rely on the activity history');
    expect(broken).not.toContain('every link holds');
  });

  it('says which stored record no longer matches the log', async () => {
    const source = delmar();
    expect(await textOf(source)).toContain('62 stored records made in this workspace were compared with the hash in the log, and nothing differs.');
    const recordProblem = 'Version 2 of SUB-10482 differs from its entry in the log.';
    const text = await textOf(source, { chain: { ...verifiedChain(source.events), ok: false, recordProblem } });
    expect(text).toContain(`failed, after 214 entries. ${recordProblem} Do not rely on the activity history`);
  });

  it('is honest about what it is not', async () => {
    const text = await textOf(delmar());
    for (const sentence of ['All data is synthetic.', 'simulated identities', 'tamper-evident inside this application. It is not a certified record']) expect(text).toContain(sentence);
  });

  it('says so when the analysis is stale, partial, or used another guide version', async () => {
    const { detail, events } = delmar();
    const text = await textOf({
      detail: { ...detail, analysis: { ...detail.analysis!, status: 'partial', guideVersion: '2026.1' }, stale: { isStale: true, reason: 'A new guide version was published.' } }, events,
    });
    expect(text).toContain('The analysis in this report is out of date. A new guide version was published.');
    expect(text).toContain('Some preparation steps failed');
    expect(text).toContain('The analysis used guide version 2026.1. The wording below is from version 2026.2.');
  });

  it('leaves out events of other submissions', async () => {
    const { detail, events } = delmar();
    const foreign = auditTrail('SUB-99999', 'Someone Else, Inc.', [['2026-12-29T10:00:00.000Z', 'note.added', 'priya.raman', 'Priya Raman added a note.', { text: 'A note about another file.' }]]);
    expect(await textOf({ detail, events: [...events, ...foreign] })).not.toContain('A note about another file.');
  });

  it('gives the same bytes for the same input', async () => {
    const [first, second] = await Promise.all([report(largeReferral()), report(largeReferral())]);
    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(true);
    expect((await PDFDocument.load(first, { updateMetadata: false })).getCreationDate()).toEqual(new Date(GENERATED_AT));
  });

  it('replaces characters the standard fonts lack and keeps the rest', async () => {
    const { detail, events } = delmar();
    const [decision] = detail.decisions;
    const text = await textOf({ detail: { ...detail, decisions: [{ ...decision!, reason: 'Umlaut: Müller & Söhne. Arrow \u2192, at least \u2265 $20M, \u201cquoted\u201d. Emoji \u{1F600}. Tab\there. In\u00ADvis\u200Bible\uFE0F.' }] }, events });
    expect(text).toContain('Umlaut: Müller & Söhne. Arrow ->, at least >= $20M, \u201cquoted\u201d. Emoji ?. Tab here. Invisible.');
  });
});

describe('report layout', () => {
  it.each(CASES)('numbers every page and repeats the running header: %s', async (_name, build) => {
    const source = build();
    const pages = await pagesOf(source);
    pages.forEach((text, index) => {
      expect(text).toContain(`Page ${index + 1} of ${pages.length}`);
      expect(text).toContain('Synthetic demonstration data. Not a certified record.');
      expect(text).toContain('Underwriting decision report');
      expect(text).toContain(source.detail.summary.id);
    });
  });

  it.each(CASES)('keeps text inside the margins and off other text: %s', async (_name, build) => {
    expect(layoutFaults(await runsOf(await report(build())))).toEqual([]);
  });

  it('prints every word of long text exactly once, across lines, cells and pages', async () => {
    const { detail, events } = largeReferral();
    const analysis = detail.analysis!;
    const given: string[] = [];
    /** Numbered words, so that a lost or repeated one can be named. */
    const words = (count: number) => {
      const added = Array.from({ length: count }, (_, i) => `w${String(given.length + i).padStart(5, '0')}`);
      given.push(...added);
      return added.join(' ');
    };
    const pages = await pagesOf({
      detail: {
        ...detail,
        decisions: detail.decisions.map((d) => ({ ...d, disagreedWithSuggestion: true, reason: words(350), overrideReason: words(350), conditions: [words(45), words(45), words(45)] })),
        analysis: {
          ...analysis,
          issues: analysis.issues.map((issue) => ({ ...issue, detail: words(250) })),
          losses: { ...analysis.losses, claims: analysis.losses.claims.map((row) => ({ ...row, description: words(80) })) },
          recommendation: { ...analysis.recommendation!, summary: words(80), rationale: analysis.recommendation!.rationale.map((r) => ({ ...r, text: words(80) })) },
        },
      },
      events: events.map((event) => ({ ...event, summary: words(80) })),
    });
    const printed = pages.join(' ').match(/w\d{5}/g) ?? [];
    expect(printed.sort()).toEqual(given);
    // The text has to cross page breaks, or this proves nothing about them.
    expect(pages.filter((page) => (page.match(/w\d{5}/g) ?? []).length > 100).length).toBeGreaterThan(5);
  });

  it('lines amounts up on the right', async () => {
    const runs = await runsOf(await report(largeReferral()));
    const { page } = runs.find((run) => run.text === 'Exposure by location')!;
    for (const total of ['$33,600,000', '$7,000,000', '$6,200,000', '$46,800,000']) {
      const { right } = runs.find((run) => run.page === page && run.text === total)!;
      const column = runs.filter((run) => run.page === page && run.text.startsWith('$') && Math.abs(run.right - right) < 0.2);
      expect(column.length, total).toBe(8);
    }
  });
});

describe('page breaks', () => {
  /** Starting heights down the whole page, in steps smaller than the shortest row. */
  const OFFSETS = Array.from({ length: 48 }, (_, i) => 1 + i * 14);

  /** Texts in the body of each page when `fill` starts `offset` points down the first one. */
  async function layOut(offset: number, fill: (flow: Flow) => void): Promise<string[][]> {
    const flow = await Flow.create(await PDFDocument.create(), { title: 'Title', reference: 'Reference', footer: 'Footer' }, PAGE.top);
    flow.area(offset, () => undefined);
    fill(flow);
    const runs = await runsOf(await flow.finish());
    expect(layoutFaults(runs), `${offset} points down`).toEqual([]);
    const pages = Array.from({ length: runs.at(-1)!.page }, (_, i) => runs.filter((run) => run.page === i + 1 && isBody(run)).map((run) => run.text));
    return pages.filter((page) => page.length > 0);
  }

  it.each([
    ['one row', 1, 1], ['many rows', 70, 1], ['rows of many lines', 6, 14], ['rows longer than a page', 2, 80],
  ])('keep a table with %s attached to its heading, header and total', async (_name, count, height) => {
    const rows = Array.from({ length: count }, (_, i) => Array.from({ length: height }, (__, line) => `row ${i} line ${line}`));
    for (const offset of OFFSETS) {
      const pages = await layOut(offset, (flow) => {
        flow.section(1, 'Heading');
        flow.introduction('Introduction');
        flow.table({ columns: [{ header: 'Header', width: 1 }], rows: rows.map((lines) => [lines.join('\n')]), total: ['Total'] });
      });
      const [first, ...others] = pages;
      expect(first!.slice(0, 5), `${offset} points down`).toEqual(['1', 'Heading', 'Introduction', 'Header', 'row 0 line 0']);
      for (const page of others) expect([page[0], page[1]], `${offset} points down`).toEqual(['Header', expect.stringMatching(/^row/)]);
      expect(pages.flat().filter((text) => text.startsWith('row')), `${offset} points down`).toEqual(rows.flat());
      expect(pages.at(-1)!.slice(-2), `${offset} points down`).toEqual([rows.flat().at(-1), 'Total']);
    }
  });

  it.each([2, 3, 20])('never leave the last row of a table without a header alone (%i rows)', async (count) => {
    const rows = Array.from({ length: count }, (_, i) => `row ${i}`);
    for (const offset of OFFSETS) {
      const pages = await layOut(offset, (flow) => {
        flow.section(1, 'Heading');
        flow.table({ columns: [{ width: 1 }], rows: rows.map((text) => [text]) });
      });
      expect(pages.flat(), `${offset} points down`).toEqual(['1', 'Heading', ...rows]);
      expect(pages.at(-1)!.filter((text) => text.startsWith('row')).length, `${offset} points down`).toBeGreaterThan(1);
    }
  });

  it('move a short table to the next page whole, but only when that leaves less than a third of a page blank', async () => {
    const rows = Array.from({ length: 15 }, (_, i) => [`row ${i}`]);
    for (const offset of OFFSETS) {
      const pages = await layOut(offset, (flow) => flow.table({ columns: [{ width: 1 }], rows, keepTogether: true }));
      const room = PAGE.bottom - PAGE.top - offset;
      expect(pages.length, `${offset} points down`).toBe(room >= (PAGE.bottom - PAGE.top) / 3 && room < 15 * 19.5 ? 2 : 1);
    }
  });

  it('never leave one line of a paragraph alone', async () => {
    const lines = Array.from({ length: 6 }, (_, i) => `line ${i}`);
    for (const offset of OFFSETS) {
      const pages = await layOut(offset, (flow) => flow.text(lines.join('\n')));
      expect(pages.flat()).toEqual(lines);
      expect(pages.filter((page) => page.length === 1), `${offset} points down`).toEqual([]);
    }
  });

  it.each<[string, (flow: Flow, input: DecisionReportInput) => void, () => Case, RegExp]>([
    ['the comparison of totals', exposureSection, largeReferral, /Exposure by location The application declares .* corrected by a person\. .* No\. Location .* 1 Harborview Hotel/],
    ['the warning about missing amounts', lossesSection, largeReferral, /1 claim has no amount on the loss run, so the totals below are incomplete\. Claim Date of loss .* TW-22-00318/],
    ['a referral that is still waiting', decisionSection, changed(largeReferral, (detail) => { Object.assign(detail, withDecisions(detail, [detail.decisions[0]!])); }), /Human decision .* Refer to senior authority A senior underwriter has not decided/],
    ['the state of the activity log', integritySection, delmar, /Integrity of the activity log Intact Every entry/],
  ])('keep %s on one page with what it is about', async (_name, section, build, passage) => {
    const input = reportInput(build());
    for (const offset of OFFSETS) {
      const pages = await layOut(offset, (flow) => section(flow, input));
      expect(pages.filter((page) => passage.test(page.join(' '))).length, `${offset} points down`).toBe(1);
    }
  });

  it('never part a page or cell number from the word before it', async () => {
    const { detail, events } = delmar();
    for (let length = 4; length <= 44; length += 1) {
      const renamed = JSON.parse(JSON.stringify(detail).replaceAll(detail.documents[0]!.filename, `${'a'.repeat(length)}.pdf`)) as SubmissionDetail;
      const pages = await layOut(0, (flow) => evidenceSection(flow, reportInput({ detail: renamed, events })));
      expect(pages.flat().filter((text) => /, (pages?|cells?)$/.test(text)), `file name of ${length + 4} characters`).toEqual([]);
    }
  });
});

// ---- CSV ------------------------------------------------------------------------------

/** A strict RFC 4180 reader. */
function readCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = csv.startsWith('\uFEFF') ? 1 : 0;
  while (at < csv.length) {
    let field = '';
    if (csv[at] === '"') {
      for (at += 1; ; at += 1) {
        if (at >= csv.length) throw new Error('Unclosed quote');
        if (csv[at] !== '"') field += csv[at];
        else if (csv[at + 1] === '"') { field += '"'; at += 1; } else break;
      }
      at += 1;
    } else {
      while (at < csv.length && csv[at] !== ',' && csv[at] !== '\r') {
        if (csv[at] === '"' || csv[at] === '\n') throw new Error(`Unquoted ${JSON.stringify(csv[at])}`);
        field += csv[at];
        at += 1;
      }
    }
    row.push(field);
    if (csv[at] === ',') { at += 1; continue; }
    if (csv.slice(at, at + 2) !== '\r\n') throw new Error(`Expected a line end at ${at}`);
    rows.push(row);
    row = [];
    at += 2;
  }
  return rows;
}

const records = (csv: string) => {
  const [header, ...rows] = readCsv(csv);
  return rows.map((row) => Object.fromEntries(header!.map((name, i) => [name, row[i]])));
};

const eventSaying = (summary: string) => auditTrail('SUB-1', 'Any, Inc.', [['2026-12-29T10:00:00.000Z', 'note.added', 'priya.raman', summary]]);

describe('CSV exports', () => {
  it('quotes separators, quotes and line breaks', () => {
    const summary = 'He said "no, not yet",\r\nthen left; twice';
    const csv = eventsToCsv(eventSaying(summary));
    expect(csv).toContain('"He said ""no, not yet"",\r\nthen left; twice"');
    expect(records(csv)).toEqual([expect.objectContaining({ Summary: summary, Insured: 'Any, Inc.', Actor: 'Priya Raman', Role: 'assistant' })]);
  });

  it.each([
    ['=HYPERLINK("http://example.test","Open")'], ['+1 555 0100'], ['-2+3+cmd|\' /C calc\'!A0'], ['@SUM(A1:A9)'], ['\tplain text'], ['\r=1+1'], ['  =1+1'], ['-1,200'], ['- not a number'],
  ])('stops a spreadsheet from running %j', (text) => {
    expect(records(eventsToCsv(eventSaying(text)))[0]!.Summary).toBe(`'${text}`);
  });

  it.each([['-12.5'], ['+7'], ['-.5'], ['-1e3'], ['12'], ['a=b'], ['Delmar - Toledo'], ["'quoted'"]])('leaves %j alone', (text) => {
    expect(records(eventsToCsv(eventSaying(text)))[0]!.Summary).toBe(text);
  });

  it('marks the file as UTF-8 for Excel only when it has to', () => {
    expect(eventsToCsv(eventSaying('Plain')).startsWith('Entry,Time (UTC),')).toBe(true);
    expect(eventsToCsv(eventSaying('Söhne')).startsWith('\uFEFFEntry,')).toBe(true);
  });

  it('writes only a header when there is nothing to export', () => {
    expect(readCsv(eventsToCsv([]))).toHaveLength(1);
    expect(readCsv(submissionsToCsv([]))).toHaveLength(1);
    expect(readCsv(decisionsToCsv([]))).toHaveLength(1);
  });

  it('exports events completely enough to recompute the chain', () => {
    const events = chainSeedEvents(largeReferral().events.map(({ seq: _seq, prevHash: _prev, hash: _hash, origin: _origin, ...event }) => event));
    let previous = '0'.repeat(64);
    for (const row of records(eventsToCsv(events))) {
      const content = {
        seq: Number(row.Entry), id: row['Event id']!, at: row['Time (UTC)']!, category: row.Category, type: row.Event, submissionId: row.Submission || null, insured: row.Insured || null,
        actor: { kind: row['Actor type'], id: row['Actor id'], name: row.Actor, role: row.Role || null }, summary: row.Summary, data: JSON.parse(row['Data (JSON)']!), origin: row.Origin,
      };
      expect(row['Previous hash']).toBe(previous);
      expect(row.Hash).toBe(sha256(`${previous}\n${canonicalJson(content)}`));
      previous = row.Hash!;
    }
  });

  it('exports submissions in the words of the interface', () => {
    const { summary } = kesslerOverride().detail;
    expect(records(submissionsToCsv([{ ...summary, insured: '=cmd', duplicateIds: ['SUB-1', 'SUB-2'] }]))[0]).toMatchObject({
      Submission: 'SUB-10468', Insured: "'=cmd", Status: 'Quoted', Coverage: 'Commercial property; General liability', 'Total insured value': '9400000', Underwriter: 'Margaret Liang',
      'AI suggestion': 'Consider decline', Decision: 'Proceed to quote', 'Departs from suggestion': 'Yes', 'Possible duplicates': 'SUB-1; SUB-2', 'Issue codes': '',
    });
    const undecided = records(submissionsToCsv([{ ...orrinUndecided().detail.summary, tiv: null, underwriterId: null, analysisVersion: 0 }]))[0];
    expect(undecided).toMatchObject({ Decision: '', 'Departs from suggestion': '', 'Total insured value': '', Underwriter: '', 'Analysis version': '' });
  });

  it('exports decisions with their reasons and hashes', () => {
    const { detail } = kesslerOverride();
    const [decision] = detail.decisions;
    const [row] = records(decisionsToCsv(detail.decisions, [detail.summary]));
    expect(row).toMatchObject({
      Submission: 'SUB-10468', Insured: 'Kessler Machine Shop, Inc.', Decision: 'Proceed to quote', Final: 'Yes', 'Decided by': 'Margaret Liang', Role: 'Senior Underwriter', 'Authority limit': '60000000',
      'Departs from suggestion': 'Yes', Reason: decision!.reason, 'Override reason': decision!.overrideReason, Conditions: decision!.conditions.join('; '), 'Rules cited': 'CT-03; GL-03',
      'Snapshot hash': decision!.snapshot.hash, 'Guide hash': GUIDE.contentHash,
    });
    expect(records(decisionsToCsv(detail.decisions))[0]!.Insured).toBe('');
  });
});

// ---- Audit package ------------------------------------------------------------------------

describe('audit package', () => {
  const older = { ...GUIDE, version: '2026.1' };
  const build = () => {
    const { detail, events } = largeReferral();
    const latest = detail.analysis!;
    const chained = chainSeedEvents(events.map(({ seq: _seq, prevHash: _prev, hash: _hash, origin: _origin, ...event }) => event));
    return buildAuditPackage({
      workspaceId: 'ws-7f3a', detail, analyses: [{ ...latest, version: 2 }, { ...latest, version: 1, guideVersion: '2026.1' }], runs: [buildRun(latest)],
      events: [...chained, ...auditTrail('SUB-99999', 'Someone Else, Inc.', [['2026-12-29T10:00:00.000Z', 'note.added', 'priya.raman', 'Other file.']], { firstSeq: 900 })],
      chain: verifiedChain(chained), guides: [GUIDE, older, { ...GUIDE, version: '2025.9' }], generatedAt: GENERATED_AT, generatedBy: person('elena.vasquez'),
    });
  };

  it('names its schema, workspace and author', () => {
    const { schema, export: meta } = build();
    expect(schema).toEqual({ name: 'tarnfield.audit-package', version: '1.0.0' });
    expect(meta).toMatchObject({ workspaceId: 'ws-7f3a', submissionId: 'SUB-10455', generatedAt: GENERATED_AT, generatedBy: { id: 'elena.vasquez', name: 'Elena Vasquez', role: 'compliance' } });
    expect(meta.limitations.join(' ')).toContain('not a certified record');
  });

  it('holds the whole submission', () => {
    const { detail, events } = largeReferral();
    const pack = build();
    expect(pack.documents.map((d) => d.sha256)).toEqual(detail.documents.map((d) => d.sha256));
    expect(pack.documents.every((d) => !('url' in d))).toBe(true);
    expect(pack.analyses.map((a) => a.version)).toEqual([1, 2]);
    expect(pack.runs[0]!.models).toEqual(['@cf/cloudflare/clairic-flash']);
    expect(pack.corrections[0]).toMatchObject({ previousDisplay: '$24,600,000', newDisplay: '$26,400,000', byName: 'Priya Raman' });
    expect(pack.decisions.map((d) => d.snapshot.hash)).toEqual(detail.decisions.map((d) => d.snapshot.hash));
    expect(pack.events.map((event) => event.summary)).toEqual(events.map((event) => event.summary));
    expect(pack.events.every((event) => event.submissionId === 'SUB-10455')).toBe(true);
    expect(pack.export.counts).toEqual({ documents: 6, analyses: 2, runs: 1, corrections: 2, messages: 0, decisions: 2, events: events.length, guides: 2, policyAttempts: 0 });
  });

  it('includes the guide versions that were used and names any that are missing', () => {
    const pack = build();
    expect(pack.guides.map((guide) => guide.version)).toEqual(['2026.2', '2026.1']);
    expect(pack.guides[0]!.rules).toHaveLength(31);
    expect(pack.guidesNotIncluded).toEqual([]);
    const { detail, events } = delmar();
    const without = buildAuditPackage({ workspaceId: 'w', detail, analyses: [detail.analysis!], runs: [], events, chain: verifiedChain(events), guides: [older], generatedAt: GENERATED_AT, generatedBy: person('elena.vasquez') });
    expect(without.guidesNotIncluded).toEqual(['2026.2']);
  });

  it('can be verified by following its own instructions after a round trip through JSON', () => {
    const { packageHash, ...content } = JSON.parse(JSON.stringify(build())) as ReturnType<typeof build>;
    expect(hashOf(content)).toBe(packageHash);
    for (const { prevHash, hash, ...event } of content.events) expect(sha256(`${prevHash}\n${canonicalJson(event)}`)).toBe(hash);
    content.decisions[0]!.reason += ' Edited.';
    expect(hashOf(content)).not.toBe(packageHash);
  });
});

// ---- Metrics ---------------------------------------------------------------------------------

/** A Wednesday. The workspace was created two hours earlier. */
const NOW = new Date('2026-12-30T14:00:00.000Z');
const MADE = '2026-12-30T12:00:00.000Z';

const inboxRow = (id: string, receivedAt: string, status: SubmissionSummary['status'], extra: Partial<SubmissionSummary> = {}): SubmissionSummary => ({
  ...delmar().detail.summary, id, receivedAt, status, dueAt: '2027-01-29T00:00:00.000Z', firstResponseAt: null, decidedAt: null, decision: null, overridden: false, suggestion: null,
  issueCodes: [], tiv: null, assistantId: null, underwriterId: null, updatedAt: receivedAt, origin: 'seed', ...extra,
});

const decisionOn = (submissionId: string, type: 'quote' | 'refer', by: string, at: string, departed = false, triggered: string[] = []): Decision => {
  const base = decide(delmar().detail, type, by, at, 'A reason that is long enough.');
  const triggeredRules = triggered.map((id) => ({ id, title: `Title of ${id} at the time`, effect: id.startsWith('AE') ? 'condition' as const : 'refer' as const }));
  return { ...base, id: `${submissionId}-${type}`, submissionId, suggestionAtDecision: 'consider_referral', disagreedWithSuggestion: departed, snapshot: { ...base.snapshot, triggeredRules } };
};

const run = (id: string, startedAt: string, durationMs: number | null, status: AgentRun['status'], neurons: number, modelCalls: number): AgentRun => {
  const base = buildRun(delmar().detail.analysis!);
  return { ...base, id, startedAt, durationMs, status, totals: { ...base.totals, neurons, modelCalls } };
};

function metricsInput(): MetricsInput {
  const summaries = [
    inboxRow('S1', '2026-12-30T02:00:00.000Z', 'received', { dueAt: '2027-01-04T02:00:00.000Z', assistantId: 'priya.raman', updatedAt: '2026-12-30T11:00:00.000Z' }),
    inboxRow('S2', '2026-12-28T14:00:00.000Z', 'needs_info', { dueAt: '2026-12-31T14:00:00.000Z', issueCodes: ['loss_run_outdated', 'sprinkler_status_missing'], assistantId: 'priya.raman', underwriterId: 'daniel.okafor', tiv: 10_000_000 }),
    inboxRow('S3', '2026-12-24T14:00:00.000Z', 'awaiting_broker', { firstResponseAt: '2026-12-25T14:00:00.000Z', issueCodes: ['loss_run_outdated', 'open_claim'], assistantId: 'tom.alvarez', underwriterId: 'daniel.okafor', tiv: 5_000_000 }),
    inboxRow('S4', '2026-12-21T14:00:00.000Z', 'ready', { dueAt: '2026-12-24T14:00:00.000Z', underwriterId: 'margaret.liang', tiv: 30_000_000 }),
    inboxRow('S5', '2026-12-22T14:00:00.000Z', 'referred', { firstResponseAt: '2026-12-24T14:00:00.000Z', underwriterId: 'margaret.liang', tiv: 40_000_000, decision: 'refer', suggestion: 'consider_referral' }),
    inboxRow('S6', '2026-12-14T14:00:00.000Z', 'quoted', { firstResponseAt: '2026-12-17T14:00:00.000Z', decidedAt: '2026-12-18T14:00:00.000Z', decision: 'quote', suggestion: 'consider_referral', underwriterId: 'daniel.okafor', tiv: 25_000_000 }),
    // No decision record is supplied for this one, so its row has to do.
    inboxRow('S7', '2026-12-15T14:00:00.000Z', 'declined', { firstResponseAt: '2026-12-17T14:00:00.000Z', decidedAt: '2026-12-17T14:00:00.000Z', decision: 'decline', overridden: true, suggestion: 'quote_review', underwriterId: 'daniel.okafor', tiv: 9_000_000 }),
    // Seeded, but answered and decided by a reviewer in this workspace.
    inboxRow('S8', '2026-12-29T14:00:00.000Z', 'quoted', { firstResponseAt: '2026-12-30T13:30:00.000Z', decidedAt: '2026-12-30T13:30:00.000Z', decision: 'quote', overridden: true, suggestion: 'consider_referral', touched: true, tiv: 7_000_000 }),
    inboxRow('L1', '2026-12-30T12:15:00.000Z', 'ready', { origin: 'live', dueAt: '2026-12-30T13:00:00.000Z', assistantId: 'priya.raman', underwriterId: 'daniel.okafor', tiv: 8_000_000 }),
  ];
  const seeded = [
    ...auditTrail('S2', 'S2', [['2026-12-29T14:00:00.000Z', 'submission.status_changed', 'system', '', { from: 'processing', to: 'needs_info' }], ['2026-12-29T15:00:00.000Z', 'fact.corrected', 'priya.raman', '']]),
    ...auditTrail('S3', 'S3', [['2026-12-28T14:00:00.000Z', 'broker.request_approved', 'tom.alvarez', '']], { firstSeq: 10 }),
    ...auditTrail('S4', 'S4', [['2026-12-22T14:00:00.000Z', 'submission.status_changed', 'system', '', { from: 'processing', to: 'needs_info' }], ['2026-12-23T14:00:00.000Z', 'submission.status_changed', 'system', '', { from: 'processing', to: 'ready' }]], { firstSeq: 20 }),
    ...auditTrail('S5', 'S5', [['2026-12-24T14:00:00.000Z', 'decision.recorded', 'daniel.okafor', '']], { firstSeq: 30 }),
  ];
  const live = [
    ...auditTrail('', 'none', [[MADE, 'workspace.created', 'system', '']], { origin: 'live', firstSeq: 100 }),
    // Prepared again today and still incomplete: its wait goes on from yesterday.
    ...auditTrail('S2', 'S2', [['2026-12-30T12:59:00.000Z', 'submission.status_changed', 'system', '', { from: 'needs_info', to: 'processing' }], ['2026-12-30T13:00:00.000Z', 'submission.status_changed', 'system', '', { from: 'processing', to: 'needs_info' }], ['2026-12-30T13:05:00.000Z', 'fact.corrected', 'priya.raman', ''], ['2026-12-30T13:06:00.000Z', 'fact.corrected', 'priya.raman', '']], { origin: 'live', firstSeq: 110 }),
    ...auditTrail('L1', 'L1', [['2026-12-30T12:30:00.000Z', 'submission.status_changed', 'system', '', { from: 'processing', to: 'ready' }], ['2026-12-30T12:40:00.000Z', 'broker.request_approved', 'priya.raman', '']], { origin: 'live', firstSeq: 120 }),
    ...auditTrail('S8', 'S8', [['2026-12-30T13:30:00.000Z', 'decision.recorded', 'daniel.okafor', '']], { origin: 'live', firstSeq: 130 }),
  ];
  return {
    summaries, events: [...live, ...seeded], rules: GUIDE, now: NOW,
    decisions: [
      decisionOn('S5', 'refer', 'daniel.okafor', '2026-12-24T14:00:00.000Z', false, ['AE-02', 'PR-01', 'LH-03']),
      decisionOn('S6', 'refer', 'daniel.okafor', '2026-12-17T14:00:00.000Z', false, ['PR-01', 'XX-99']),
      decisionOn('S6', 'quote', 'margaret.liang', '2026-12-18T14:00:00.000Z'),
      decisionOn('S8', 'quote', 'daniel.okafor', '2026-12-30T13:30:00.000Z', true),
    ],
    runs: [
      run('seeded', '2026-12-21T14:05:00.000Z', 900_000, 'complete', 999, 99),
      run('a', '2026-12-30T12:20:00.000Z', 30_000, 'complete', 128.1, 14), run('b', '2026-12-30T12:25:00.000Z', 60_000, 'partial', 130.2, 15), run('c', '2026-12-30T12:55:00.000Z', 42_000, 'complete', 0, 16),
      run('failed', '2026-12-30T13:10:00.000Z', 5_000, 'failed', 3, 1), run('running', '2026-12-30T13:59:30.000Z', null, 'running', 12, 2),
    ],
    baselineWeekly: [{ weekStart: '2026-12-14', received: 290, decided: 281, averageFirstResponseDays: 3.1 }],
  };
}

describe('metrics', () => {
  it('describes the seeded history without what reviewers did here', () => {
    expect(computeMetrics(metricsInput()).history).toEqual({
      submissions: 8,
      open: 5,
      overdue: 1, // S4. S1 and S2 are not due yet and the others have been answered.
      dueSoon: 1, // S2, due in exactly one business day. S1 is due in 2.5.
      averageFirstResponseDays: 2, // S3 1, S5 2, S6 3, S7 2. S8 was answered here.
      awaitingInformationPercent: 40, // S2 and S3 of five.
      pipelineTiv: 85_000_000, // 10 + 5 + 30 + 40 million. S1 has no value yet.
      overrideRate: 0.25, // S7 of S5, S6 twice and S7. S8 was decided here.
    });
  });

  it('counts only this workspace in the live figures', () => {
    expect(computeMetrics(metricsInput()).live).toEqual({
      runs: 5, averagePreparationSeconds: 44, medianPreparationSeconds: 42, decisions: 1, corrections: 2, brokerRequests: 1, neurons: 273.3, modelCalls: 48,
    });
  });

  it('leaves decisions made without a suggestion out of the override rate', () => {
    const input = metricsInput();
    const summaries = input.summaries.map((s) => (s.id === 'S7' ? { ...s, suggestion: null } : s));
    expect(computeMetrics({ ...input, summaries }).history.overrideRate).toBe(0);
  });

  it('takes the middle of an even number of runs', () => {
    const input = metricsInput();
    expect(computeMetrics({ ...input, runs: [30_000, 60_000, 42_000, 90_000].map((ms, i) => run(`r${i}`, '2026-12-30T12:20:00.000Z', ms, 'complete', 0, 0)) }).live.medianPreparationSeconds).toBe(51);
  });

  it('counts submissions by status in workflow order', () => {
    const { byStatus } = computeMetrics(metricsInput());
    expect(byStatus.map(({ status, count }) => `${status} ${count}`)).toEqual([
      'received 1', 'processing 0', 'needs_info 1', 'awaiting_broker 1', 'ready 2', 'referred 1', 'returned 0', 'failed 0', 'quoted 2', 'declined 1',
    ]);
  });

  it('shares open work out by person', () => {
    const { workload, assistantWorkload } = computeMetrics(metricsInput());
    expect(workload).toHaveLength(UNDERWRITERS.length);
    expect(assistantWorkload).toHaveLength(ASSISTANTS.length);
    expect(workload.find((w) => w.personId === 'daniel.okafor')).toMatchObject({ name: 'Daniel Okafor', open: 3, decided: 2, tiv: 23_000_000 });
    expect(workload.find((w) => w.personId === 'margaret.liang')).toMatchObject({ role: 'senior_underwriter', open: 2, decided: 1, tiv: 70_000_000 });
    expect(assistantWorkload.find((w) => w.personId === 'priya.raman')!.open).toBe(3);
  });

  it('names missing items in plain words', () => {
    expect(computeMetrics(metricsInput()).missingItems).toEqual([
      { code: 'loss_run_outdated', label: 'Current loss runs', count: 2 }, { code: 'sprinkler_status_missing', label: 'Sprinkler status', count: 1 },
    ]);
  });

  it('groups open work by business days since receipt', () => {
    expect(computeMetrics(metricsInput()).aging).toEqual([
      { bucket: 'Under 1 day', count: 2, submissionIds: ['S1', 'L1'] }, { bucket: '1 to 2 days', count: 0, submissionIds: [] }, { bucket: '2 to 3 days', count: 1, submissionIds: ['S2'] },
      { bucket: '3 to 5 days', count: 1, submissionIds: ['S3'] }, { bucket: 'Over 5 days', count: 2, submissionIds: ['S4', 'S5'] },
    ]);
  });

  it('measures how long open work has been in its stage', () => {
    const { bottlenecks } = computeMetrics(metricsInput());
    expect(bottlenecks.map((b) => [b.label, b.count])).toEqual([['Referred', 1], ['Ready for review', 2], ['Awaiting broker', 1], ['Incomplete', 1], ['New', 1]]);
    // Ready: S4 for five days and L1 for an hour and a half.
    [4, (5 + 1.5 / 24) / 2, 2, 1, 0.5].forEach((days, i) => expect(bottlenecks[i]!.averageDays).toBeCloseTo(days, 6));
  });

  it('explains referrals by the rules behind them', () => {
    expect(computeMetrics(metricsInput()).referralReasons).toEqual([
      { ruleId: 'PR-01', title: 'Standard property authority', count: 2 }, { ruleId: 'LH-03', title: 'Loss frequency', count: 1 }, { ruleId: 'XX-99', title: 'Title of XX-99 at the time', count: 1 },
    ]);
  });

  it('counts each final decision once', () => {
    const { decisions, weekly } = computeMetrics(metricsInput());
    expect(decisions).toEqual({ quote: 2, decline: 1, refer: 2, overridden: 2, total: 5 });
    expect(weekly).toEqual([{ weekStart: '2026-12-14', received: 290, decided: 281 }]);
  });

  it('says nothing when there is nothing to measure', () => {
    const { history, live, bottlenecks } = computeMetrics({ summaries: [], events: [], runs: [], decisions: [], rules: GUIDE, baselineWeekly: [], now: NOW });
    expect(history).toMatchObject({ submissions: 0, averageFirstResponseDays: null, overrideRate: null, awaitingInformationPercent: 0 });
    expect(live).toMatchObject({ runs: 0, averagePreparationSeconds: null, medianPreparationSeconds: null });
    expect(bottlenecks).toEqual([]);
  });
});
