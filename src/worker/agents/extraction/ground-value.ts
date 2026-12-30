/** Finds where a value is printed. A value that is not in the document is not used, whoever gave it. */
import type { FactKey, SourceRef } from '../../../shared/domain';
import { formatMoney, parseCount, parseDate, parseMoney, parsePercent } from '../../../shared/format';
import { foldWords, isBlank } from '../../analysis/text';
import type { LoadedDocument } from '../../contracts';
import { groundQuote, refForSpan } from '../../documents';
import { oneLine } from '../run/prompt';
import { FACTS } from './fact-catalog';

export interface GroundedValue {
  value: string | number;
  source: SourceRef;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** Smaller numbers are printed all over a document, so for them the place next to a label decides. */
const COMMON_NUMBER = 1_000;

export function groundValue(document: LoadedDocument, key: FactKey, raw: unknown, nearLabel: string[] = FACTS[key].printedAs): GroundedValue | null {
  if (typeof raw === 'string' && isBlank(raw)) return null;
  switch (FACTS[key].valueType) {
    case 'money': return groundNumber(document, parseMoney(asNumberOrText(raw)), parseMoney, nearLabel);
    case 'percent': return groundNumber(document, parsePercent(asNumberOrText(raw)), parseMoney, nearLabel);
    case 'count': return groundNumber(document, parseCount(asNumberOrText(raw)), parseCount, nearLabel);
    case 'date': return typeof raw === 'string' ? groundDate(document, raw, nearLabel) : null;
    default: return typeof raw === 'string' ? groundText(document, key === 'naics' ? withoutTitle(raw) : raw, nearLabel) : null;
  }
}

/** Some forms print the name of the industry behind its code. */
export const withoutTitle = (naics: string): string => /\b\d{2,6}\b/.exec(naics)?.[0] ?? naics;

const asNumberOrText = (raw: unknown): number | string | null => (typeof raw === 'number' || typeof raw === 'string' ? raw : null);

function groundNumber(document: LoadedDocument, value: number | null, parse: (text: string) => number | null, labels: string[]): GroundedValue | null {
  if (value === null || value < 0) return null;
  if (value < COMMON_NUMBER) {
    const source = numberNearLabel(document, value, labels);
    return source && { value, source };
  }
  // A year is printed without the comma that an amount has.
  const source = groundQuote(document, String(value), { nearLabel: labels }) ?? groundQuote(document, formatMoney(value), { nearLabel: labels });
  return source && parse(source.quote) === value ? { value, source } : null;
}

/** How far a number may be from its label, for example in the row below. */
const REACH = 240;

/** The occurrence closest to one of the labels, as digits or as a word. */
function numberNearLabel(document: LoadedDocument, value: number, labels: string[]): SourceRef | null {
  const text = document.parsed.text.toLowerCase();
  const forms = [String(value), NUMBER_WORDS[value]].filter((form) => form !== undefined).join('|');
  const numbers = [...text.matchAll(new RegExp(String.raw`(?<![\w.,/$-])(?:${forms})(?![\w/]|[.,-]\d)`, 'g'))].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  const placesOf = (label: string) => {
    const places: Array<{ start: number; end: number }> = [];
    for (let start = text.indexOf(label); start >= 0; start = text.indexOf(label, start + 1)) places.push({ start, end: start + label.length });
    return places;
  };
  const printed = labels.flatMap(placesOf);
  const distance = (number: { start: number; end: number }) => Math.min(...printed.map((label) => (label.start >= number.end ? label.start - number.end : Math.abs(number.start - label.end))));
  const [closest] = numbers.map((number) => ({ number, away: distance(number) })).filter(({ away }) => away <= REACH).sort((a, b) => a.away - b.away);
  return closest ? refForSpan(document, closest.number.start, closest.number.end) : null;
}

function groundDate(document: LoadedDocument, raw: string, nearLabel: string[]): GroundedValue | null {
  const value = parseDate(raw);
  const source = value && groundQuote(document, raw, { nearLabel });
  return value && source && parseDate(source.quote) === value ? { value, source } : null;
}

function groundText(document: LoadedDocument, raw: string, nearLabel: string[]): GroundedValue | null {
  const words = foldWords(raw);
  // An empty field next to its label tempts a model to answer with the label.
  if (words === '' || nearLabel.some((label) => foldWords(label) === words)) return null;
  const source = groundQuote(document, raw, { nearLabel }) ?? groundLongText(document, raw);
  return source && { value: oneLine(source.quote), source };
}

const LONG_TEXT = 100;

/** Models drop or change a word in longer texts now and then. The first sentences that are printed exactly like that are kept. */
function groundLongText(document: LoadedDocument, raw: string): SourceRef | null {
  if (raw.length < LONG_TEXT) return null;
  const sentences = oneLine(raw).match(/[^.!?]+[.!?]*\s*/g) ?? [];
  for (let count = sentences.length - 1; count > 0; count -= 1) {
    const source = groundQuote(document, sentences.slice(0, count).join('').trim());
    if (source) return source;
  }
  return null;
}
