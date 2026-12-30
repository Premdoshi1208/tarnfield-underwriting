/** Compares the figures, dates and reference numbers in a generated sentence with the evidence it cites. */
import { MONTH_NAMES, parseDate, parseMoney } from '../../../shared/format';

const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const DAY = new RegExp(String.raw`\b${MONTH}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b`, 'gi');
const MONTH_AND_YEAR = new RegExp(String.raw`\b(${MONTH})\s+(\d{4})\b`, 'gi');
/** Claim, policy and rule numbers, for example "SH-25-09917" and "PR-01". */
const REFERENCE = /\b(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\d)[A-Z0-9]+(?:-[A-Z0-9]+)+\b/g;
const NUMBER = /\$?\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|thousand|[MKB])\b)?/gi;
const WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NUMBER_WORD = new RegExp(String.raw`\b(?:${WORDS.join('|')})\b`, 'gi');

interface Figures {
  /** Whole days, as ISO dates. */
  days: Array<{ printed: string; value: string }>;
  /** "2024-04" */
  months: Array<{ printed: string; value: string }>;
  references: string[];
  numbers: Array<{ printed: string; value: number }>;
}

const monthNumber = (name: string): string => String(MONTH_NAMES.findIndex((month) => month.toLowerCase().startsWith(name.toLowerCase().slice(0, 3))) + 1).padStart(2, '0');

/** Each kind is taken out of the text before the next one is looked for, so that the 15 of a date is not a number as well. */
function figuresIn(text: string): Figures {
  let rest = text;
  const take = <T>(pattern: RegExp, read: (match: RegExpMatchArray) => T): T[] => {
    const found = [...rest.matchAll(pattern)].map(read);
    rest = rest.replace(pattern, ' ; ');
    return found;
  };
  const days = take(DAY, ([printed]) => ({ printed, value: parseDate(printed) ?? printed }));
  const months = take(MONTH_AND_YEAR, ([printed, month, year]) => ({ printed, value: `${year}-${monthNumber(month!)}` }));
  const references = take(REFERENCE, ([printed]) => printed);
  const numbers = take(NUMBER, ([printed]) => ({ printed: printed.trim(), value: parseMoney(printed) ?? Number.NaN }));
  const words = take(NUMBER_WORD, ([printed]) => ({ printed, value: WORDS.indexOf(printed.toLowerCase()) + 2 }));
  return { days, months, references, numbers: [...numbers, ...words] };
}

/** "$18.4M" agrees with 18,400,000 and with 18,380,000, because that is what the printed digits say. Exact numbers have to be equal. */
function agrees({ printed, value }: { printed: string; value: number }, stated: number): boolean {
  if (value === stated) return true;
  const shown = Number(/\d[\d,]*(?:\.\d+)?/.exec(printed)?.[0].replaceAll(',', ''));
  if (!shown || value === shown) return false;
  const lastDigit = (value / shown) * 10 ** -(printed.split('.')[1]?.replace(/\D/g, '').length ?? 0);
  return Math.abs(value - stated) <= lastDigit / 2;
}

/** The figures of a text that the evidence does not state, as they are printed. */
export function unsupportedFigures(text: string, evidence: string[]): string[] {
  const written = figuresIn(text);
  const stated = figuresIn(evidence.join('\n'));
  const statedDays = new Set(stated.days.map(({ value }) => value));
  const statedMonths = new Set([...stated.months.map(({ value }) => value), ...[...statedDays].map((day) => day.slice(0, 7))]);
  // A year on its own is also stated by a full date.
  const statedNumbers = [...stated.numbers.map(({ value }) => value), ...[...statedMonths].map((month) => Number(month.slice(0, 4)))];
  return [
    ...written.days.filter(({ value }) => !statedDays.has(value)).map(({ printed }) => printed),
    ...written.months.filter(({ value }) => !statedMonths.has(value)).map(({ printed }) => printed),
    ...written.references.filter((reference) => !evidence.some((item) => item.includes(reference))),
    ...written.numbers.filter((number) => !statedNumbers.some((value) => agrees(number, value))).map(({ printed }) => printed),
  ];
}
