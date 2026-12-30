/** Compares what the model read with the printed lines. Only what is printed there counts as verified. */
import type { SourceRef } from '../../../../shared/domain';
import { formatMoney, parseDate, parseMoney } from '../../../../shared/format';
import { foldWords } from '../../../analysis/text';
import { refForSpan } from '../../../documents';
import type { CaseDocument } from '../../case/case-documents';
import type { ClaimAnswer } from './ask-for-claims';

/** A claim can wrap onto this many further lines. */
const WRAPPED_LINES = 2;

export interface PrintedLines {
  /** The lines of one claim as one text. */
  text: string;
  source: SourceRef;
}

const compact = (value: string): string => foldWords(value).replaceAll(' ', '');

/** Position of each line in the text of the document, counted from 1 as in the prompt. */
export function lineStarts(text: string): number[] {
  const starts = [0];
  for (let next = text.indexOf('\n'); next >= 0; next = text.indexOf('\n', next + 1)) starts.push(next + 1);
  return starts;
}

/** The line with the claim number. Models are sometimes off by one or two, so the number decides. */
export function findLine(lines: string[], claimed: number, printed: string | null): number {
  if (printed === null || compact(printed) === '') return claimed;
  const wanted = compact(printed);
  const holds = (line: number) => compact(lines[line - 1] ?? '').includes(wanted);
  if (holds(claimed)) return claimed;
  const others = lines.map((_line, index) => index + 1).filter(holds).sort((a, b) => Math.abs(a - claimed) - Math.abs(b - claimed));
  return others[0] ?? claimed;
}

/** Amounts, dates and headings of the next entry end a claim. What follows directly is the rest of its description. */
const isContinuation = (line: string): boolean => line.trim() !== '' && !/\d[\d,]{2,}|\btotals?\b|\bpolicy\b|\bpage\b|\d+\/\d+/i.test(line);

export function printedLines(document: CaseDocument, lines: string[], starts: number[], line: number): PrintedLines | null {
  const first = lines[line - 1];
  if (first === undefined) return null;
  let last = line;
  while (last - line < WRAPPED_LINES && lines[last] !== undefined && isContinuation(lines[last]!)) last += 1;
  // The wrapped part belongs to other columns, so only the first line is quoted.
  return { text: lines.slice(line - 1, last).join('\n'), source: refForSpan(document, starts[line - 1]!, starts[line - 1]! + first.length) };
}

const AMOUNT = /\$?\s?\d[\d,]*(?:\.\d+)?/g;
const DATES = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}|[A-Za-z]{3,9}\.?\s*\d{1,2},?\s*\d{4}/g;

export const amountsIn = (text: string): number[] => [...text.replace(DATES, ' ').matchAll(AMOUNT)].flatMap(([printed]) => parseMoney(printed) ?? []);
export const datesIn = (text: string): string[] => [...text.matchAll(DATES)].flatMap(([printed]) => parseDate(printed) ?? []);

/** A zero is often printed as a dash or left out. Every other amount has to be there. */
const isPrinted = (value: number | null, amounts: number[]): boolean => value === null || value === 0 || amounts.includes(value);

/** What does not match, in words that help the model to correct it. */
export function claimProblems(claim: ClaimAnswer, printed: PrintedLines | null): string[] {
  const name = `Claim ${claim.claim_number ?? 'without a number'}`;
  if (!printed) return [`${name}: there is no line ${claim.line}.`];
  const amounts = amountsIn(printed.text);
  const problems: string[] = [];
  if (claim.claim_number === null || !compact(printed.text).includes(compact(claim.claim_number))) problems.push(`${name}: line ${claim.line} does not show this claim number.`);
  const day = parseDate(claim.date_of_loss);
  if (day === null || !datesIn(printed.text).includes(day)) problems.push(`${name}: the line does not show ${claim.date_of_loss ?? 'a date of loss'}.`);
  for (const [label, value] of [['paid', claim.paid], ['reserved', claim.reserved], ['incurred', claim.incurred]] as const) {
    if (!isPrinted(value, amounts)) problems.push(`${name}: the line does not show ${label} ${formatMoney(value)}.`);
  }
  if (claim.paid === null && claim.incurred === null) problems.push(`${name}: no amount was given.`);
  if (claim.paid !== null && claim.reserved !== null && claim.incurred !== null && claim.paid + claim.reserved !== claim.incurred) problems.push(`${name}: paid ${formatMoney(claim.paid)} and reserved ${formatMoney(claim.reserved)} do not add up to incurred ${formatMoney(claim.incurred)}.`);
  if (claim.status !== null && !new RegExp(String.raw`\b${claim.status}`, 'i').test(printed.text)) problems.push(`${name}: the line does not show that it is ${claim.status}.`);
  return problems;
}
