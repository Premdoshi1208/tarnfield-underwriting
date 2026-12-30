/**
 * Text preparation and measurement for the standard PDF fonts. They need no
 * embedding, but they only encode Windows-1252, so everything printed passes
 * through `toPrintable` first.
 */
import type { PDFFont } from 'pdf-lib';

/** The part of Windows-1252 that differs from Latin-1. */
const WINDOWS_1252_PUNCTUATION = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/** Characters that Unicode decomposition does not reduce to something printable. */
const PLAIN_EQUIVALENT: Record<string, string> = {
  '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2015': '—', '\u2212': '-', '\u2043': '-',
  '\u2032': "'", '\u2033': '"', '\u201B': '‘', '\u201F': '“', '\u2044': '/', '\u2215': '/',
  '\u2190': '<-', '\u2192': '->', '\u2194': '<->', '\u21D2': '=>',
  '\u2248': '~', '\u2260': '!=', '\u2264': '<=', '\u2265': '>=',
  '\u25A0': '•', '\u25AA': '•', '\u25CB': '•', '\u25CF': '•', '\u25E6': '•', '\u2219': '•',
  '\u2610': '[ ]', '\u2611': '[x]', '\u2612': '[x]', '\u2713': '[x]', '\u2714': '[x]', '\u2715': '[x]', '\u2717': '[x]',
  'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'Ħ': 'H', 'ħ': 'h', 'ı': 'i', 'Ŋ': 'N', 'ŋ': 'n', 'Ŧ': 'T', 'ŧ': 't', 'ẞ': 'SS',
};

const INVISIBLE_OR_DECORATIVE = /[\p{C}\p{M}\p{Extended_Pictographic}\p{Emoji_Presentation}]/u;

function isEncodable(char: string): boolean {
  const code = char.codePointAt(0)!;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff && code !== 0xad) || WINDOWS_1252_PUNCTUATION.has(char);
}

function plainEquivalent(char: string): string {
  const known = PLAIN_EQUIVALENT[char];
  if (known !== undefined) return known;
  if (INVISIBLE_OR_DECORATIVE.test(char)) return '';
  const base = char.normalize('NFKD').replace(/\p{M}/gu, '');
  if (base === char) return '?';
  return Array.from(base, (c) => (isEncodable(c) ? c : (PLAIN_EQUIVALENT[c] ?? '?'))).join('');
}

/** Keeps line breaks, turns every other kind of white space into a plain space and replaces what the fonts cannot show. */
export function toPrintable(text: string): string {
  let out = '';
  for (const char of text.normalize('NFC').replace(/\r\n?/g, '\n')) {
    if (char === '\n' || isEncodable(char)) out += char;
    else if (/\s/u.test(char)) out += ' ';
    else out += plainEquivalent(char);
  }
  return out;
}

const glyphWidths = new WeakMap<PDFFont, Map<string, number>>();

/**
 * Width as drawn. pdf-lib's own measurement subtracts kerning that its text
 * operator never applies, which would push right-aligned figures out of line.
 */
export function textWidth(font: PDFFont, text: string, size: number): number {
  let widths = glyphWidths.get(font);
  if (!widths) glyphWidths.set(font, (widths = new Map()));
  let total = 0;
  for (const char of text) {
    let width = widths.get(char);
    if (width === undefined) widths.set(char, (width = font.widthOfTextAtSize(char, 1)));
    total += width;
  }
  return total * size;
}

/** Splits a word that is wider than the column, after a hyphen, slash or at-sign when there is one. */
function breakWord(font: PDFFont, word: string, size: number, maxWidth: number): string[] {
  const pieces: string[] = [];
  let rest = word;
  while (textWidth(font, rest, size) > maxWidth) {
    let fits = 1;
    while (fits < rest.length && textWidth(font, rest.slice(0, fits + 1), size) <= maxWidth) fits += 1;
    const opportunity = Math.max(...['-', '/', '@', ',', '.'].map((mark) => rest.lastIndexOf(mark, fits - 1)));
    const cut = opportunity > 0 ? opportunity + 1 : fits;
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** Greedy line breaking. Always returns at least one line, so an empty value still takes up a row. */
export function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ').filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(font, candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      const pieces = breakWord(font, word, size, maxWidth);
      line = pieces.pop() ?? '';
      lines.push(...pieces);
    }
    lines.push(line);
  }
  return lines;
}

const SMALLEST_FIT = 0.7;

/** Makes one line fit its space: a little smaller first, then shortened with an ellipsis. */
export function fitLine(font: PDFFont, text: string, size: number, maxWidth: number): { text: string; size: number } {
  const width = textWidth(font, text, size);
  if (width <= maxWidth + 0.01) return { text, size };
  const reduced = Math.max(size * SMALLEST_FIT, (size * maxWidth) / width);
  if (textWidth(font, text, reduced) <= maxWidth + 0.01) return { text, size: reduced };
  let kept = text;
  while (kept && textWidth(font, `${kept}…`, reduced) > maxWidth) kept = kept.slice(0, -1);
  return { text: `${kept.trimEnd()}…`, size: reduced };
}
