/** Loss history: complete, current, consistent and explained. */
import type { ClaimRow, DocClass, GuideVersion, Issue } from '../../../shared/domain';
import { daysBetween, formatDate, formatMoney, plural } from '../../../shared/format';
import type { CaseFile } from '../../contracts';
import { addMoney, knownFigure } from '../amounts';
import { hasDocument } from '../case-review';
import type { DocumentText } from '../evidence';
import { declaresNone, factOf } from '../facts';
import { numberParam, ruleWithCheck } from '../guide-params';
import { claimCause, claimIncurred, claimNumberKey, claimPaid, claimReserve, describeClaim, periodOf, totalIncurred } from '../losses';
import { capitalize, isBlank, joinNames } from '../text';
import { isReadable, onlyUnreadable } from './documents';
import type { Detector } from './issue';
import { createIssue, issueValue, theDocument } from './issue';

/** Used when a guide version has no currency rule. */
const DEFAULT_VALUATION_DAYS = 120;

const claimSubject = (claim: ClaimRow): string => (claimNumberKey(claim) === null ? claim.id : claim.claimNumber!);

const incompleteHistory: Detector = (inspection) => {
  const { file, context, coverage } = inspection;
  const { gaps, lookback, years, yearsCovered, yearsExpected, knownUntil, unreadable } = coverage;
  if (!hasDocument(file, 'loss_run') || onlyUnreadable(inspection, 'loss_run') || gaps.length === 0) return [];

  const evidence = file.losses.periods.map((period) => period.source);
  const ruleIds = [ruleWithCheck(context.guide, 'loss_years_below')?.id];
  if (unreadable.length === file.losses.periods.length) {
    return [createIssue({
      code: 'loss_runs_incomplete', kind: 'missing', severity: 'blocking', title: 'Loss runs do not show which policy years they cover',
      detail: `No policy period could be read from the loss runs on file, so nothing confirms the ${plural(years, 'year')} before ${formatDate(lookback.to)}.`,
      evidence, ruleIds,
      brokerAsk: `Please send carrier loss runs that show the policy periods and valuation date, covering ${formatDate(gaps[0]!.from)} to the present.`,
    })];
  }

  const missing = gaps.map((gap) => `${formatDate(gap.from)} to ${gap.to === knownUntil ? 'the present' : formatDate(gap.to)}`);
  const days = gaps.map((gap) => `${formatDate(gap.from)} to ${formatDate(gap.to)} (${plural(daysBetween(gap.from, gap.to), 'day')})`);
  return [createIssue({
    code: 'loss_runs_incomplete', kind: 'missing', severity: 'blocking', title: `Loss runs do not cover ${joinNames(gaps.map((gap) => gap.label))}`,
    detail: [
      `The loss runs on file cover ${yearsCovered} of the ${plural(yearsExpected, 'policy year')} before ${formatDate(lookback.to)}.`,
      `Nothing covers ${joinNames(days)}.`,
      unreadable.length > 0 ? `${capitalize(plural(unreadable.length, 'loss run'))} without a readable policy period ${unreadable.length === 1 ? 'is' : 'are'} not counted.` : '',
    ].filter(Boolean).join(' '),
    evidence, ruleIds,
    brokerAsk: `Please send carrier loss runs covering ${joinNames(missing)}, with a current valuation date.`,
  })];
};

const outdatedValuation: Detector = ({ file, context, coverage }) => {
  const rule = ruleWithCheck(context.guide, 'loss_valuation_older_than');
  const limit = numberParam(rule, 'days') ?? DEFAULT_VALUATION_DAYS;
  const { latestValuation } = coverage;
  const age = latestValuation === null ? 0 : daysBetween(latestValuation, file.receivedAt);
  if (latestValuation === null || age <= limit) return [];
  return [createIssue({
    code: 'loss_run_outdated', kind: 'uncertain', severity: 'minor', title: `Latest loss run is valued ${formatDate(latestValuation)}`,
    detail: `That is ${plural(age, 'day')} before the submission arrived. The guide asks for ${limit} days or fewer. Claims reported since then would not appear.`,
    evidence: file.losses.periods.filter((period) => period.valuationDate?.startsWith(latestValuation)).map((period) => period.source),
    ruleIds: [rule?.id],
    brokerAsk: `The most recent loss run we have is valued ${formatDate(latestValuation)}. Please send an updated one from the current carrier.`,
  })];
};

/** " with $84,000 incurred". Says "at least" when some claims state no amount, and nothing when none does. */
function withAmount(amounts: Array<number | null>, kind: 'incurred' | 'reserved'): string {
  const stated = amounts.filter((amount) => amount !== null);
  return stated.length === 0 ? '' : ` with ${stated.length < amounts.length ? 'at least ' : ''}${formatMoney(addMoney(stated))} ${kind}`;
}

const declarations: Detector = ({ file, context, losses }) => {
  const [declaredLosses, declaredOpen] = [factOf(file, 'declared_losses'), factOf(file, 'declared_open_claims')];
  // A claim closed without payment is not a loss, so it does not contradict the answer.
  const paidClaims = losses.recent.filter((claim) => claimIncurred(claim) !== 0);
  const hidesLosses = declaresNone(declaredLosses) === true && paidClaims.length > 0;
  const hidesOpenClaims = declaresNone(declaredOpen) === true && losses.open.length > 0;
  if (!hidesLosses && !hidesOpenClaims) return [];

  const claims = hidesLosses ? paidClaims : losses.open;
  const shown = hidesLosses
    ? `${plural(claims.length, 'claim')} in the last five years${withAmount(claims.map(claimIncurred), 'incurred')}`
    : `${plural(claims.length, 'open claim')}${withAmount(claims.map(claimReserve), 'reserved')}`;
  const stated = hidesLosses ? 'no losses in the last five years' : 'no open claims';
  const fact = (hidesLosses ? declaredLosses : declaredOpen)!;
  return [createIssue({
    code: 'loss_declaration_mismatch', kind: 'conflict', severity: 'material', title: `Application states ${hidesLosses ? 'no losses' : 'no open claims'}, loss runs show ${claims.length}`,
    detail: `The application states ${stated}. The loss runs show ${shown}: ${joinNames(claims.map(describeClaim))}.`,
    values: [issueValue('Application', fact.display, fact.value, fact.sources[0]), issueValue('Loss runs', capitalize(shown), claims.length, claims[0]!.source)],
    evidence: [...fact.sources, ...claims.map((claim) => claim.source)],
    ruleIds: [ruleWithCheck(context.guide, 'loss_years_below')?.id, hidesOpenClaims ? ruleWithCheck(context.guide, 'open_reserve_at_least')?.id : null],
    brokerAsk: `The application states ${stated}, and the loss runs show ${shown}. Please correct the application or explain the difference.`,
  })];
};

interface PrintedTotals { count: number | null; incurred: number | null }

function disagreesWithRows({ count, incurred }: PrintedTotals, rows: ClaimRow[]): boolean {
  if (count !== null && count !== rows.length && count !== new Set(rows.map((row) => claimNumberKey(row) ?? row.id)).size) return true;
  if (incurred === null || rows.some((row) => claimIncurred(row) === null)) return false;
  return Math.abs(incurred - totalIncurred(rows)) > Math.max(1, rows.length);
}

const printedTotals: Detector = ({ file, context }) => file.losses.periods.flatMap((period): Issue[] => {
  const totals: PrintedTotals = { count: knownFigure(period.printedCount), incurred: knownFigure(period.printedIncurred) };
  const report = file.losses.claims.filter((claim) => claim.source.docId === period.source.docId);
  const own = report.filter((claim) => periodOf(claim, file.losses.periods) === period);
  // A printed total may cover one policy period or the whole report, so it only disagrees when it matches neither.
  if (!disagreesWithRows(totals, own) || !disagreesWithRows(totals, report)) return [];

  const printed = [totals.count === null ? null : plural(totals.count, 'claim'), totals.incurred === null ? null : `${formatMoney(totals.incurred)} incurred`].filter(Boolean).join(' and ');
  const found = `${plural(own.length, 'claim')} and ${formatMoney(totalIncurred(own))} incurred`;
  return [createIssue({
    code: 'loss_total_mismatch', subject: `${period.source.docId}-${period.from ?? 'undated'}`, kind: 'conflict', severity: 'minor',
    title: `Printed totals on the ${isBlank(period.carrier) ? 'carrier' : period.carrier!.trim()} loss run do not match its claims`,
    detail: `The report prints ${printed}. The claims read from it come to ${found}. Check the report for a claim or an amount that was missed.`,
    values: [issueValue('Printed on the loss run', printed, totals.incurred ?? totals.count, period.source), issueValue('Read from its claims', found, totalIncurred(own), own[0]?.source)],
    evidence: [period.source, ...own.map((claim) => claim.source)],
    ruleIds: [ruleWithCheck(context.guide, 'claim_count_over')?.id, ruleWithCheck(context.guide, 'incurred_over')?.id],
    // The likeliest cause is a line we misread, so a person checks the report before anyone writes to the broker.
    brokerAsk: null,
  })];
});

/** "The status letter will follow" names the claim without saying anything about it. */
const DEFERRED = /\b(?:narrative|status|update|details|summary|letter|report)\b[^.\n]{0,40}\b(?:to follow|will follow|forthcoming|pending|on request)\b|\bwill (?:send|forward|provide|follow up)\b[^.\n]{0,40}\b(?:narrative|status|update|details|summary|letter|report)\b/i;

const SENTENCE_END = /(?<=[.!?])\s+|\n+/;
const LONGEST_SENTENCE = 500;

function sentenceAround(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - LONGEST_SENTENCE), start).split(SENTENCE_END).at(-1)!;
  const after = text.slice(end, end + LONGEST_SENTENCE).split(SENTENCE_END)[0]!;
  return `${before}${text.slice(start, end)}${after}`;
}

/** The first letter or email that discusses the claim by number. */
function discussionOf(claim: ClaimRow, correspondence: DocumentText[]): DocumentText | null {
  const key = claimNumberKey(claim);
  if (key === null) return null;
  const number = new RegExp(`(?<![A-Za-z0-9])${[...key].join('[\\s\\-\\u2010-\\u2015./#]*')}(?![A-Za-z0-9])`, 'gi');
  return correspondence.find(({ text }) => [...text.matchAll(number)].some((match) => !DEFERRED.test(sentenceAround(text, match.index, match.index + match[0].length)))) ?? null;
}

function aboutOpenClaim(claim: ClaimRow, discussion: DocumentText | null, file: CaseFile, guide: GuideVersion): Issue[] {
  const rule = ruleWithCheck(guide, 'open_reserve_at_least');
  const cause = claimCause(claim);
  const [paidAmount, reservedAmount] = [claimPaid(claim), claimReserve(claim)];
  const reserve = reservedAmount === null ? 'an unknown reserve' : `${formatMoney(reservedAmount)} reserved`;
  const paid = paidAmount === null ? 'an unknown amount paid' : `${formatMoney(paidAmount)} paid`;
  const issues = [createIssue({
    code: 'open_claim', subject: claimSubject(claim), kind: 'attention', severity: 'material', title: `Open ${cause ? `${cause} ` : ''}claim with ${reserve}`,
    detail: `${capitalize(describeClaim(claim))} is open with ${paid} and ${reserve}. ${discussion ? `It is discussed in ${theDocument(file, discussion.docId)}.` : 'No letter or email on file discusses it.'}`,
    evidence: [claim.source],
    ruleIds: [rule?.id],
    brokerAsk: null,
  })];
  if (discussion === null) {
    issues.push(createIssue({
      code: 'open_claim_narrative_missing', subject: claimSubject(claim), kind: 'missing', severity: 'material', title: `No status narrative for the open ${cause ? `${cause} ` : ''}claim`,
      detail: `${claimNumberKey(claim) === null ? 'The claim number could not be read, so no letter or email could be matched to it.' : `No letter or email on file explains the status of claim ${claim.claimNumber!.trim()}.`} Every open claim needs a short account from the broker or carrier.`,
      evidence: [claim.source],
      ruleIds: [rule?.id],
      brokerAsk: `Please send a short status update on ${describeClaim(claim)}: what happened, what has been paid, what is still open, and any repairs or changes made since.`,
    }));
  }
  return issues;
}

const CARRIES_NO_NARRATIVE: ReadonlySet<DocClass | null> = new Set<DocClass | null>(['loss_run', 'application', 'schedule_of_values']);

const openClaims: Detector = ({ file, context, losses }) => {
  const correspondence = context.texts.filter((text) => !CARRIES_NO_NARRATIVE.has(text.docClass) && isReadable(text));
  return losses.open.flatMap((claim) => aboutOpenClaim(claim, discussionOf(claim, correspondence), file, context.guide));
};

export const lossDetectors: Detector[] = [incompleteHistory, outdatedValuation, declarations, printedTotals, openClaims];
