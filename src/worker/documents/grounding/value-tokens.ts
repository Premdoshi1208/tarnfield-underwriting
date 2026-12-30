import { readTypedValue } from '../sheet/cell-value';
import type { Span } from './folded-text';

export interface NumberToken extends Span {
  /** Readings of the token: "28%" is 28 and 0.28, "$18.4M" is 18.4 and 18,400,000. */
  values: number[];
  unit: 'currency' | 'percent' | null;
}

export interface DateToken extends Span {
  iso: string;
}

const AMOUNT = String.raw`\(?(?:US\$|USD ?|[$€£])? ?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?: ?%| ?(?:percent|million|billion|thousand|mm|bn)\b|[mbk]\b)?\)?`;
const NUMBER_TOKEN = new RegExp(String.raw`(?<![\w.,/-])${AMOUNT}(?!\w|[/.,-]\d)`, 'gi');
const MONTH = String.raw`(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*`;
const DATE_TOKEN = new RegExp(
  String.raw`(?<!\d)(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2}))(?!\d)|\b${MONTH}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}\b|\b\d{1,2}[ -]${MONTH}\.?,?[ -](?:\d{4}|\d{2})\b`,
  'gi',
);

const SCALE: Record<string, number> = { thousand: 1e3, k: 1e3, million: 1e6, mm: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9 };

export function readAmount(text: string): Omit<NumberToken, 'start' | 'end'> | null {
  const match = /^(\(?)\s*(US\$|USD|[$€£])?\s*(-?)\s*([\d,]+(?:\.\d+)?)\s*(%|[a-z]+)?\s*\)?$/i.exec(text.trim());
  if (!match) return null;
  const [, open, currency, minus, digits, suffix = ''] = match;
  const plain = readTypedValue(digits!);
  if (plain.type !== 'number') return null;
  const amount = Number(plain.value);
  const unit = suffix.toLowerCase();
  if (unit === '%' || unit === 'percent') return { values: withSign([amount, amount / 100], minus, open), unit: 'percent' };
  if (unit && !SCALE[unit]) return null;
  return { values: withSign(unit ? [amount * SCALE[unit]!, amount] : [amount], minus, open), unit: currency ? 'currency' : null };
}

/** Parentheses mean a negative amount in accounts and nothing at all in "(815) 555-0142", so both readings are kept. */
function withSign(values: number[], minus: string | undefined, open: string | undefined): number[] {
  if (minus) return values.map((value) => -value);
  return open ? [...values, ...values.map((value) => -value)] : values;
}

export function findNumbers(text: string): NumberToken[] {
  return Array.from(text.matchAll(NUMBER_TOKEN)).flatMap((match) => {
    const token = match[0].trim();
    const start = match.index + match[0].indexOf(token);
    // A lone parenthesis belongs to the sentence, not to the number.
    const unbalancedOpen = token.startsWith('(') && !token.endsWith(')') ? 1 : 0;
    const unbalancedClose = token.endsWith(')') && !token.startsWith('(') ? 1 : 0;
    const amount = readAmount(token.slice(unbalancedOpen, token.length - unbalancedClose));
    return amount ? [{ ...amount, start: start + unbalancedOpen, end: start + token.length - unbalancedClose }] : [];
  });
}

export function findDates(text: string): DateToken[] {
  return Array.from(text.matchAll(DATE_TOKEN)).flatMap((match) => {
    const { type, value } = readTypedValue(match[0]);
    return type === 'date' ? [{ start: match.index, end: match.index + match[0].length, iso: String(value) }] : [];
  });
}

/** Same amount, unless one of them is money and the other a percentage. */
export function sameAmount(a: Omit<NumberToken, 'start' | 'end'>, b: Omit<NumberToken, 'start' | 'end'>): boolean {
  if (a.unit && b.unit && a.unit !== b.unit) return false;
  return a.values.some((x) => b.values.some((y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x))));
}
