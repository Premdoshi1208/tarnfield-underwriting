/** Reads one loss run: the instruction model finds the claims, code compares every one with its printed line, and mistakes go back once. */
import type { ClaimRow, LossPeriod, SourceRef } from '../../../../shared/domain';
import { formatMoney, parseDate, plural } from '../../../../shared/format';
import { classifyCause } from '../../../analysis';
import { groundQuote, refForSpan } from '../../../documents';
import type { CaseDocument } from '../../case/case-documents';
import { oneLine } from '../../run/prompt';
import type { StepContext } from '../../run/step-context';
import type { Statement } from '../statement';
import type { ClaimAnswer, LossRunAnswer, PolicyAnswer } from './ask-for-claims';
import { askForClaims } from './ask-for-claims';
import type { PrintedLines } from './match-lines';
import { amountsIn, claimProblems, datesIn, findLine, lineStarts, printedLines } from './match-lines';

export interface LossRunReading {
  /** Without ids, which count over all loss runs. */
  claims: Array<Omit<ClaimRow, 'id'>>;
  periods: LossPeriod[];
  insured: Statement | null;
}

/** A longer report is read in parts, because the answer about it would be too long. */
const LINES_PER_PART = 80;
const PROBLEMS_SENT_BACK = 10;

interface Checked {
  answer: LossRunAnswer;
  claims: Array<{ claim: ClaimAnswer; printed: PrintedLines | null; line: number; problems: string[] }>;
  /** Printed lines that look like claims but are not in the answer. */
  overlooked: number[];
  problems: string[];
}

export async function readLossRun(document: CaseDocument, { models, attemptExtra }: Pick<StepContext, 'models' | 'attemptExtra'>): Promise<LossRunReading> {
  const { text } = document.parsed;
  const lines = text.split('\n');
  const starts = lineStarts(text);
  const parts: string[][] = [];
  for (let first = 0; first < lines.length; first += LINES_PER_PART) parts.push(lines.slice(first, first + LINES_PER_PART));

  const answers = await Promise.all(parts.map((part, index) => askForClaims(document, part, index * LINES_PER_PART + 1, models)));
  const [model] = answers.map((each) => each.model);
  let result = check(joined(answers.map(({ answer }) => answer)), document, lines, starts);
  if (result.problems.length > 0 && parts.length === 1) {
    const earlier = { answer: result.answer, problems: result.problems.slice(0, PROBLEMS_SENT_BACK) };
    // Without a second answer the first one stands. What does not match in it is then shown as not verified.
    const corrected = await attemptExtra(async () => (await askForClaims(document, lines, 1, models, earlier)).answer, () => earlier.answer);
    const second = check(corrected, document, lines, starts);
    if (second.problems.length < result.problems.length) result = second;
  }

  const letterhead = printed(document, result.answer.carrier);
  const carrier = letterhead && inNormalCase(letterhead);
  const insured = result.answer.insured === null ? null : groundQuote(document, result.answer.insured);
  return {
    claims: [...result.claims.map((claim) => toRow(claim, carrier)), ...result.overlooked.map((line) => unreadRow(document, lines, starts, line, carrier))],
    periods: result.answer.policies.map((policy) => toPeriod(policy, document, lines, starts, carrier)),
    insured: insured && { key: 'named_insured', value: oneLine(insured.quote), sources: [insured], confidence: null, method: 'language_model', model: model ?? null },
  };
}

function joined(answers: LossRunAnswer[]): LossRunAnswer {
  const policies = answers.flatMap((answer) => answer.policies);
  return {
    insured: answers.find(({ insured }) => insured !== null)?.insured ?? null,
    carrier: answers.find(({ carrier }) => carrier !== null)?.carrier ?? null,
    policies: policies.filter((policy, index) => policies.findIndex((other) => other.policy_number === policy.policy_number) === index),
    claims: answers.flatMap((answer) => answer.claims),
  };
}

// ---- Checks -----------------------------------------------------------------------

const NOT_A_CLAIM = /\b(?:totals?|terms?|period|valued|valuation|policy)\b/i;

function check(answer: LossRunAnswer, document: CaseDocument, lines: string[], starts: number[]): Checked {
  const read = answer.claims.map((claim) => {
    const line = findLine(lines, claim.line, claim.claim_number);
    const found = printedLines(document, lines, starts, line);
    return { claim, printed: found, line, problems: claimProblems(claim, found) };
  });
  // A claim that is printed nowhere was made up.
  const claims = read.filter(({ claim, printed: found }) => found !== null && (claim.claim_number === null || groundQuote(document, claim.claim_number) !== null));
  const covered = new Set(claims.map(({ line }) => line));
  const overlooked = lines.flatMap((text, index) => (covered.has(index + 1) || NOT_A_CLAIM.test(text) || datesIn(text).length !== 1 || amountsIn(text).length < 2 ? [] : [index + 1]));
  return {
    answer, claims, overlooked,
    problems: [
      ...claims.flatMap(({ problems }) => problems),
      ...overlooked.map((line) => `Line ${line} looks like a claim but is missing from the list.`),
      ...totalProblems(answer.policies, claims.map(({ claim }) => claim)),
      ...(answer.policies.length === 0 ? ['No policy was given.'] : []),
    ],
  };
}

function totalProblems(policies: PolicyAnswer[], claims: ClaimAnswer[]): string[] {
  if (policies.length === 0 || policies.some((policy) => policy.claim_count === null && policy.total_incurred === null)) return [];
  const count = policies.reduce((sum, policy) => sum + (policy.claim_count ?? 0), 0);
  const total = policies.reduce((sum, policy) => sum + (policy.total_incurred ?? 0), 0);
  const added = claims.reduce((sum, { paid, reserved, incurred }) => sum + (incurred ?? (paid ?? 0) + (reserved ?? 0)), 0);
  return [
    ...(policies.every((policy) => policy.claim_count !== null) && count !== claims.length ? [`The printed totals speak of ${plural(count, 'claim')}, but the list has ${claims.length}.`] : []),
    ...(policies.every((policy) => policy.total_incurred !== null) && total !== added ? [`The printed total incurred is ${formatMoney(total)}, but the claims add up to ${formatMoney(added)}.`] : []),
  ];
}

// ---- Results ----------------------------------------------------------------------

/** Text the model copied, in the words of the document. Null when it is not there. */
function printed(document: CaseDocument, quote: string | null): string | null {
  const found = quote === null ? null : groundQuote(document, quote);
  return found && oneLine(found.quote);
}

/** Letterheads are often printed in capitals. Abbreviations keep theirs. */
function inNormalCase(name: string): string {
  if (/[a-z]/.test(name)) return name;
  return name.replace(/[A-Z]{2,}/g, (word) => (/^(?:OF|AND|FOR|THE)$/.test(word) ? word.toLowerCase() : word.length > 3 || /^(?:INC|CO)$/.test(word) ? `${word[0]!}${word.slice(1).toLowerCase()}` : word));
}

function toRow({ claim, printed: found, problems }: Checked['claims'][number], carrier: string | null): Omit<ClaimRow, 'id'> {
  const description = claim.description && oneLine(claim.description);
  return {
    claimNumber: claim.claim_number, dateOfLoss: parseDate(claim.date_of_loss), line: claim.coverage && oneLine(claim.coverage), description, cause: classifyCause(description),
    paid: claim.paid, reserved: claim.reserved, incurred: claim.incurred, status: claim.status, carrier, source: found!.source, verified: problems.length === 0,
  };
}

/** A line that nobody could read is still shown, so that no claim gets lost without a trace. */
function unreadRow(document: CaseDocument, lines: string[], starts: number[], line: number, carrier: string | null): Omit<ClaimRow, 'id'> {
  const text = lines[line - 1]!;
  const source = refForSpan(document, starts[line - 1]!, starts[line - 1]! + text.length);
  return { claimNumber: null, dateOfLoss: datesIn(text)[0] ?? null, line: null, description: oneLine(text), cause: classifyCause(text), paid: null, reserved: null, incurred: null, status: null, carrier, source, verified: false };
}

/** The dates of a policy are printed next to its number or on the lines below. */
const POLICY_LINES = 4;

function toPeriod(policy: PolicyAnswer, document: CaseDocument, lines: string[], starts: number[], carrier: string | null): LossPeriod {
  const { text } = document.parsed;
  const [days, amounts] = [new Set(datesIn(text)), new Set(amountsIn(text))];
  const day = (answer: string | null): string | null => {
    const value = parseDate(answer);
    return value !== null && days.has(value) ? value : null;
  };
  const line = findLine(lines, policy.line, policy.policy_number);
  const [from, to, valuationDate] = [day(policy.from), day(policy.to), day(policy.valued)];
  const nearby = Array.from({ length: POLICY_LINES }, (_, index) => line + index).filter((candidate) => candidate === line || datesIn(lines[candidate - 1] ?? '').some((found) => [from, to, valuationDate].includes(found)));
  const last = Math.min(nearby.at(-1)!, lines.length);
  const source: SourceRef = refForSpan(document, starts[Math.min(line, lines.length) - 1]!, starts[last - 1]! + lines[last - 1]!.length);
  return {
    carrier, policyNumber: printed(document, policy.policy_number), from, to, valuationDate,
    printedCount: policy.claim_count, printedIncurred: policy.total_incurred !== null && (policy.total_incurred === 0 || amounts.has(policy.total_incurred)) ? policy.total_incurred : null, source,
  };
}
