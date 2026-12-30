/**
 * Text with the differences removed that do not matter when looking for a quote,
 * and the original place of every character kept.
 */
export interface FoldedText {
  text: string;
  /** Offset in the original text for every character of `text`. */
  offsets: number[];
}

/**
 * exact        whitespace and typographic quotes and dashes
 * ignoreCase   also upper and lower case
 * loose        also separators such as colons, currency symbols, thousands separators and ".00"
 */
export type Folding = 'exact' | 'ignoreCase' | 'loose';

const TYPOGRAPHY: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201A': "'", '\u201C': '"', '\u201D': '"', '\u201E': '"',
  '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2013': '-', '\u2014': '-', '\u2212': '-',
  '\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl',
};

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9';

const SPACE = 32;

export function foldText(source: string, folding: Folding): FoldedText {
  // Character codes instead of a string, because looking at the end of a growing string copies all of it.
  const codes: number[] = [];
  const offsets: number[] = [];
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (folding === 'loose') {
      const skipped = numberDecoration(source, i);
      if (skipped > 0) {
        i += skipped - 1;
        continue;
      }
    }
    if (/\s/.test(char) || (folding === 'loose' && /[:;|"'()[\]{}\u2018-\u201E\u2022]/.test(char))) {
      if (codes.length > 0 && codes[codes.length - 1] !== SPACE) {
        codes.push(SPACE);
        offsets.push(i);
      }
      continue;
    }
    const plain = TYPOGRAPHY[char] ?? char;
    const lower = folding === 'exact' ? plain : plain.toLowerCase();
    const folded = lower.length === plain.length ? lower : plain;
    for (let j = 0; j < folded.length; j += 1) {
      codes.push(folded.charCodeAt(j));
      offsets.push(i);
    }
  }
  return { text: fromCodes(codes), offsets };
}

/** In portions, because a call takes a limited number of arguments. */
function fromCodes(codes: number[]): string {
  const portion = 8192;
  let text = '';
  for (let from = 0; from < codes.length; from += portion) text += String.fromCharCode(...codes.slice(from, from + portion));
  return text;
}

/** Length of a currency symbol, thousands separator or ".00" at this place, or 0. */
function numberDecoration(source: string, at: number): number {
  const rest = source.slice(at, at + 5);
  if (/^[$€£]\s?[\d.]/.test(rest)) return 1;
  if (!isDigit(source[at - 1])) return 0;
  if (/^,\d{3}(?!\d)/.test(rest)) return 1;
  return /^\.00(?!\d)/.test(rest) ? 3 : 0;
}

export interface Span {
  start: number;
  end: number;
}

/** Quotes this long may start or end inside a word, because models cut long quotes at a length limit. */
const LONG_QUOTE = 24;

/** All places where the needle stands on its own, in offsets of the original text. */
export function findAll(haystack: FoldedText, needle: string): Span[] {
  const spans: Span[] = [];
  if (!needle) return spans;
  for (let at = haystack.text.indexOf(needle); at >= 0; at = haystack.text.indexOf(needle, at + 1)) {
    if (needle.length < LONG_QUOTE && cutsToken(haystack.text, at, at + needle.length)) continue;
    spans.push({ start: haystack.offsets[at]!, end: haystack.offsets[at + needle.length - 1]! + 1 });
  }
  return spans;
}

/** True when the span starts or ends inside a longer word or number, such as "400,000" in "18,400,000". */
export function cutsToken(text: string, start: number, end: number): boolean {
  const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
  const isSeparator = (char: string | undefined) => char === '.' || char === ',' || char === ':';
  if (isWord(text[start]) && isWord(text[start - 1])) return true;
  if (isWord(text[end - 1]) && isWord(text[end])) return true;
  if (isDigit(text[start]) && isSeparator(text[start - 1]) && isDigit(text[start - 2])) return true;
  return isDigit(text[end - 1]) && isSeparator(text[end]) && isDigit(text[end + 1]);
}
