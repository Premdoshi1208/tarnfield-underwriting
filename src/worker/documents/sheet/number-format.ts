/**
 * Shows numbers and dates the way the spreadsheet does, because people compare
 * a citation with what they see on screen. Covers currency, accounting, percent,
 * scaling, scientific, conditional and date formats. Fractions are shown as
 * decimals.
 */

type Token =
  | { type: 'literal'; text: string }
  | { type: 'digit'; required: boolean }
  | { type: 'point' }
  | { type: 'comma' }
  | { type: 'percent' }
  | { type: 'exponent'; digits: number }
  | { type: 'general' }
  | { type: 'date'; code: string }
  | { type: 'elapsed'; code: string }
  | { type: 'meridiem' };

interface Section {
  tokens: Token[];
  condition: ((value: number) => boolean) | null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Built-in formats that follow the system locale. ExcelJS reports a fixed code for them, Excel in the US shows these. */
const LOCALE_FORMATS: Record<string, string> = { 'mm-dd-yy': 'm/d/yyyy', 'm/d/yy "h":mm': 'm/d/yyyy h:mm' };

const DAY_MS = 86_400_000;
/** Day 0 of the spreadsheet calendar. */
const EPOCH_MS = Date.UTC(1899, 11, 30);

const parsedFormats = new Map<string, Section[]>();

export function isDateFormat(format: string): boolean {
  const [first] = sectionsOf(format);
  return Boolean(first?.tokens.some((token) => token.type === 'date' || token.type === 'elapsed' || token.type === 'meridiem'));
}

export function showsTimeOnly(format: string): boolean {
  const codes = (sectionsOf(format)[0]?.tokens ?? []).flatMap((token) => (token.type === 'date' ? [token.code] : []));
  return isDateFormat(format) && !codes.some((code) => /^[yd]/.test(code) || code.length > 2);
}

export function serialFromDate(date: Date): number {
  return (date.getTime() - EPOCH_MS) / DAY_MS;
}

/** Text of a number in the given format. Falls back to the plain number when the format hides it. */
export function displayNumber(value: number, format: string): string {
  const sections = sectionsOf(format);
  const { section, dropSign } = chooseSection(sections, value);
  const shown = section ? renderNumber(section.tokens, dropSign ? Math.abs(value) : value) : '';
  return shown.trim() || plainNumber(value);
}

export function displayDate(date: Date, format: string): string {
  return renderDate(sectionsOf(format)[0]?.tokens ?? [], date).trim();
}

export function plainNumber(value: number): string {
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return String(Number(value.toPrecision(10)));
}

// ---- Reading a format code ---------------------------------------------------

function sectionsOf(format: string): Section[] {
  const code = LOCALE_FORMATS[format] ?? format;
  let sections = parsedFormats.get(code);
  if (!sections) {
    sections = splitSections(code).map(readSection);
    parsedFormats.set(code, sections);
  }
  return sections;
}

function splitSections(code: string): string[] {
  const sections = [''];
  for (const part of code.match(/"[^"]*"?|\\.|\[[^\]]*\]?|;|[^"\\[;]+/g) ?? []) {
    if (part === ';') sections.push('');
    else sections[sections.length - 1] += part;
  }
  return sections;
}

const CONDITIONS: Record<string, (value: number, limit: number) => boolean> = {
  '<': (value, limit) => value < limit,
  '<=': (value, limit) => value <= limit,
  '>': (value, limit) => value > limit,
  '>=': (value, limit) => value >= limit,
  '=': (value, limit) => value === limit,
  '<>': (value, limit) => value !== limit,
};

function readSection(code: string): Section {
  const tokens: Token[] = [];
  let condition: Section['condition'] = null;
  const pattern = /"([^"]*)"?|\\(.)|_.|\*.|\[([^\]]*)\]?|general|am\/pm|a\/p|e([+-])(0+)|y+|m+|d+|h+|s+|[\s\S]/gi;
  for (const match of code.matchAll(pattern)) {
    const [part, quoted, escaped, bracketed, , exponent] = match;
    if (quoted !== undefined) tokens.push({ type: 'literal', text: quoted });
    else if (escaped !== undefined) tokens.push({ type: 'literal', text: escaped });
    else if (bracketed !== undefined) {
      const comparison = /^(<=|>=|<>|<|>|=)\s*(-?[\d.]+)$/.exec(bracketed);
      if (comparison) condition = (value) => CONDITIONS[comparison[1]!]!(value, Number(comparison[2]));
      else if (bracketed.startsWith('$')) tokens.push({ type: 'literal', text: bracketed.slice(1).split('-')[0]! });
      else if (/^(h+|m+|s+)$/i.test(bracketed)) tokens.push({ type: 'elapsed', code: bracketed.toLowerCase() });
    } else if (exponent !== undefined) tokens.push({ type: 'exponent', digits: exponent.length });
    else if (part.length === 2 && part.startsWith('_')) tokens.push({ type: 'literal', text: ' ' });
    else if (part.length === 2 && part.startsWith('*')) continue;
    else if (/^general$/i.test(part)) tokens.push({ type: 'general' });
    else if (/^(am\/pm|a\/p)$/i.test(part)) tokens.push({ type: 'meridiem' });
    else if (/^(y+|m+|d+|h+|s+)$/i.test(part)) tokens.push({ type: 'date', code: part.toLowerCase() });
    else if (part === '0') tokens.push({ type: 'digit', required: true });
    else if (part === '#' || part === '?') tokens.push({ type: 'digit', required: false });
    else if (part === '.') tokens.push({ type: 'point' });
    else if (part === ',') tokens.push({ type: 'comma' });
    else if (part === '%') tokens.push({ type: 'percent' });
    else tokens.push({ type: 'literal', text: part });
  }
  return { tokens, condition };
}

/** Sections stand for positive, negative and zero unless they carry their own conditions. */
function chooseSection(sections: Section[], value: number): { section: Section | undefined; dropSign: boolean } {
  if (sections.some((section) => section.condition)) {
    const index = sections.findIndex((section) => !section.condition || section.condition(value));
    return { section: sections[index], dropSign: false };
  }
  if (value < 0 && sections.length > 1) return { section: sections[1], dropSign: true };
  if (value === 0 && sections.length > 2) return { section: sections[2], dropSign: true };
  return { section: sections[0], dropSign: false };
}

// ---- Numbers -------------------------------------------------------------------

function roundTo(value: number, decimals: number): string {
  const shifted = Number(`${value}e${decimals}`);
  // Exponent notation cannot be shifted this way; such numbers are too small or large for rounding to matter.
  return Number.isFinite(shifted) ? (Math.round(shifted) / 10 ** decimals).toFixed(decimals) : value.toFixed(decimals);
}

function renderNumber(tokens: Token[], value: number): string {
  if (tokens.some((token) => token.type === 'general')) {
    return tokens.map((token) => (token.type === 'general' ? plainNumber(value) : token.type === 'literal' ? token.text : '')).join('');
  }
  const sign = value < 0 ? '-' : '';
  const isDigit = (token: Token) => token.type === 'digit';
  const firstDigit = tokens.findIndex(isDigit);
  if (firstDigit < 0) return tokens.map((token) => (token.type === 'literal' ? token.text : '')).join('');

  const lastDigit = tokens.findLastIndex(isDigit);
  const point = tokens.findIndex((token) => token.type === 'point');
  const integerEnd = point >= 0 ? point : lastDigit + 1;
  const integerDigits = tokens.slice(0, integerEnd).filter((token) => token.type === 'digit');
  const decimalDigits = point >= 0 ? tokens.slice(point).filter((token) => token.type === 'digit') : [];
  const lastIntegerDigit = tokens.slice(0, integerEnd).findLastIndex(isDigit);
  const isComma = (token: Token) => token.type === 'comma';
  const grouped = tokens.slice(firstDigit, lastIntegerDigit).some(isComma);
  const scalingCommas = tokens.slice(lastIntegerDigit + 1).filter(isComma).length;
  const percents = tokens.filter((token) => token.type === 'percent').length;

  let scaled = Math.abs(value) * 100 ** percents;
  for (let i = 0; i < scalingCommas; i += 1) scaled /= 1000;
  scaled = Number(scaled.toPrecision(15));

  const exponentToken = tokens.find((token) => token.type === 'exponent');
  let exponentText = '';
  if (exponentToken) {
    const [mantissa, exponent] = scaled.toExponential(decimalDigits.length).split('e') as [string, string];
    scaled = Number(mantissa);
    exponentText = `E${exponent.startsWith('-') ? '-' : '+'}${exponent.replace(/^[+-]/, '').padStart(exponentToken.digits, '0')}`;
  }

  const [whole, decimals = ''] = roundTo(scaled, decimalDigits.length).split('.') as [string, string?];
  const optionalDecimals = decimalDigits.findLastIndex((token) => token.required) + 1;
  const shownDecimals = decimals.slice(0, optionalDecimals) + decimals.slice(optionalDecimals).replace(/0+$/, '');
  const minimumDigits = integerDigits.filter((token) => token.required).length;
  const digits = (whole === '0' ? '' : whole).padStart(minimumDigits, '0');
  const pieces = spreadDigits(tokens.slice(firstDigit, lastIntegerDigit + 1), digits, grouped);

  let text = '';
  tokens.forEach((token, index) => {
    if (index === firstDigit && index < integerEnd) text += pieces;
    else if (index === point) text += shownDecimals ? `.${shownDecimals}` : '';
    else if (token.type === 'literal' && (index < firstDigit || index > lastIntegerDigit)) text += token.text;
    else if (token.type === 'percent') text += '%';
    else if (token.type === 'exponent') text += exponentText;
  });
  return sign + text;
}

/** Places digits into the integer part, keeping literals such as the hyphen in 00-0000000. */
function spreadDigits(tokens: Token[], digits: string, grouped: boolean): string {
  if (!tokens.some((token) => token.type === 'literal')) return grouped ? digits.replace(/\B(?=(\d{3})+$)/g, ',') : digits;
  let rest = digits;
  let text = '';
  const slots = tokens.filter((token) => token.type !== 'comma');
  for (let index = slots.length - 1; index >= 0; index -= 1) {
    const slot = slots[index]!;
    if (slot.type === 'literal') text = slot.text + text;
    else {
      text = rest.slice(-1) + text;
      rest = rest.slice(0, -1);
    }
  }
  return rest + text;
}

// ---- Dates ---------------------------------------------------------------------

function renderDate(tokens: Token[], date: Date): string {
  const hasMeridiem = tokens.some((token) => token.type === 'meridiem');
  const pad = (value: number, length: number) => String(value).padStart(length, '0');
  const timeCode = (token: Token | undefined) => (token?.type === 'date' || token?.type === 'elapsed' ? token.code[0] : undefined);
  const dateTokens = tokens.filter((token) => token.type === 'date' || token.type === 'elapsed');

  const part = (code: string, isMinute: boolean): string => {
    const hours = date.getUTCHours();
    switch (code[0]) {
      case 'y': return code.length > 2 ? String(date.getUTCFullYear()) : pad(date.getUTCFullYear() % 100, 2);
      case 'd': {
        const weekday = WEEKDAYS[date.getUTCDay()]!;
        return code.length > 3 ? weekday : code.length === 3 ? weekday.slice(0, 3) : pad(date.getUTCDate(), code.length);
      }
      case 'h': return pad(hasMeridiem ? hours % 12 || 12 : hours, Math.min(code.length, 2));
      case 's': return pad(date.getUTCSeconds(), Math.min(code.length, 2));
      default: {
        if (isMinute) return pad(date.getUTCMinutes(), Math.min(code.length, 2));
        const month = MONTHS[date.getUTCMonth()]!;
        if (code.length === 5) return month[0]!;
        return code.length === 4 ? month : code.length === 3 ? month.slice(0, 3) : pad(date.getUTCMonth() + 1, code.length);
      }
    }
  };

  return tokens
    .map((token) => {
      switch (token.type) {
        case 'date': {
          const position = dateTokens.indexOf(token);
          const isMinute = token.code.length <= 2 && (timeCode(dateTokens[position - 1]) === 'h' || timeCode(dateTokens[position + 1]) === 's');
          return part(token.code, isMinute);
        }
        case 'elapsed': {
          const unitsPerDay = { h: 24, m: 1440, s: 86_400 }[token.code[0] as 'h' | 'm' | 's'];
          return pad(Math.floor(serialFromDate(date) * unitsPerDay + 1e-6), token.code.length);
        }
        case 'meridiem': return date.getUTCHours() < 12 ? 'AM' : 'PM';
        case 'literal': return token.text;
        case 'point': return '.';
        case 'comma': return ',';
        case 'digit': return '0';
        default: return '';
      }
    })
    .join('');
}
