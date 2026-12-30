import { parseDate } from '../../../shared/format';

export interface TypedValue {
  type: 'number' | 'date' | 'text' | 'empty';
  /** A number, an ISO date, or the text itself. Percentages are fractions, as in a spreadsheet. */
  value: string | number | null;
}

const NUMBER = /^(\()?\s*([-\u2212+])?\s*(?:US\$|USD|[$€£])?\s*([-\u2212])?\s*(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?\s*(%)?\s*(\))?(CR|-)?$/i;
const DATE = /^(?:\d{4}-\d{1,2}-\d{1,2}(?:T[\d:.]+Z?)?|\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})|[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2}[ -][A-Za-z]{3,9}\.?,?[ -](?:\d{4}|\d{2}))$/;
/** Longer digit strings are account or policy numbers, and lose digits as numbers. */
const MAX_NUMBER_DIGITS = 15;

/** Reads the whole text of a cell as a number or date. A cell that holds anything else stays text. */
export function readTypedValue(text: string): TypedValue {
  const trimmed = text.trim();
  if (!trimmed) return { type: 'empty', value: null };
  const number = readNumber(trimmed);
  if (number !== null) return { type: 'number', value: number };
  const date = DATE.test(trimmed) ? readDate(trimmed) : null;
  if (date) return { type: 'date', value: date };
  return { type: 'text', value: trimmed };
}

function readNumber(text: string): number | null {
  const compact = text.replace(/\s+/g, ' ');
  if (compact.length > 40 || !/\d/.test(compact)) return null;
  const match = NUMBER.exec(compact);
  if (!match) return null;
  const [, open, sign, innerSign, whole = '', fraction = '', percent, close, credit] = match;
  if (Boolean(open) !== Boolean(close) || !(whole || fraction)) return null;
  // "01085" is a ZIP code and "007" an identifier.
  if (/^0\d/.test(whole) || whole.replace(/,/g, '').length > MAX_NUMBER_DIGITS) return null;
  if (credit && !fraction) return null;
  const value = Number(`${whole.replace(/,/g, '') || '0'}${fraction}`);
  const isNegative = Boolean(open) || Boolean(credit) || (sign !== undefined && sign !== '+') || Boolean(innerSign);
  return (isNegative ? -value : value) / (percent ? 100 : 1);
}

/** Adds "1-Mar-27" and "01 MAR 2027" to the formats the shared parser knows. */
function readDate(text: string): string | null {
  const named = /^(\d{1,2})[ -]([A-Za-z]{3,9})\.?,?[ -](\d{4}|\d{2})$/.exec(text);
  if (!named) return parseDate(text);
  const [, day, month, year] = named;
  const fullYear = year!.length === 4 ? year : Number(year) < 50 ? `20${year}` : `19${year}`;
  return parseDate(`${day} ${month} ${fullYear}`);
}
