/** Measures and wraps text in the standard Helvetica fonts, which only know the WinAnsi character set. */
import { StandardFonts } from 'pdf-lib';
import type { PDFDocument, PDFFont } from 'pdf-lib';
import type { FontName, TextStyle } from './theme';

/**
 * A space that never ends a line, for our own labels such as "page 12". No-break
 * spaces in people's text are ordinary spaces here, because pasted email is full of them.
 */
export const TIE = '\uE000';
const NO_BREAK_SPACE = '\u00A0';

const WIN_ANSI_EXTRAS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

const REPLACEMENTS: Record<string, string> = {
  [TIE]: NO_BREAK_SPACE, '\t': ' ', '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2212': '-', '\u2015': '—', '\u2032': "'", '\u2033': '"',
  '\u2190': '<-', '\u2192': '->', '\u2264': '<=', '\u2265': '>=', '\u2260': '!=', '\u2248': '~', '\u25CF': '•', '\u25A0': '•',
  'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i',
};

/** Soft hyphens, joiners, direction marks and the like, which would otherwise turn into question marks. */
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;

const isWinAnsi = (char: string) => (char >= ' ' && char <= '~') || (char >= '\u00A1' && char <= '\u00FF') || WIN_ANSI_EXTRAS.has(char);

function toWinAnsiCharacter(char: string): string {
  if (char === '\n' || isWinAnsi(char)) return char;
  const known = REPLACEMENTS[char];
  if (known !== undefined) return known;
  if (/\s/.test(char)) return ' ';
  const plain = Array.from(char.normalize('NFKD').replace(/\p{M}/gu, ''));
  return plain.length > 0 && plain.every(isWinAnsi) ? plain.join('') : '?';
}

/** Replaces what Helvetica cannot draw: accents are dropped, symbols spelled out, anything else becomes a question mark. */
export function toWinAnsi(text: string): string {
  return Array.from(text.replace(/\r\n?/g, '\n').replace(INVISIBLE, ''), toWinAnsiCharacter).join('');
}

/** Places where a file name or address may be broken when it is wider than its column. Not after a full stop, which would part a name from its extension. */
const BREAK_AFTER = /(?<=[-_/,@:;])/;

export class Typesetter {
  private readonly widths = new Map<string, number>();

  private constructor(readonly fonts: Record<FontName, PDFFont>) {}

  static async create(pdf: PDFDocument): Promise<Typesetter> {
    const [regular, bold] = await Promise.all([pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold)]);
    return new Typesetter({ regular, bold });
  }

  /**
   * Width as drawn. Characters are measured one at a time because pdf-lib
   * includes kerning in its own figure but does not apply it when drawing,
   * which would leave right-aligned text short of the edge.
   */
  width(text: string, style: Pick<TextStyle, 'font' | 'size'>): number {
    let total = 0;
    for (const char of text) total += this.characterWidth(char, style.font);
    return total * style.size;
  }

  /** Lines no wider than `maxWidth`. Line breaks in the text are kept. */
  wrap(text: string, style: Pick<TextStyle, 'font' | 'size'>, maxWidth: number): string[] {
    const lines = toWinAnsi(text).split('\n').flatMap((paragraph) => this.wrapParagraph(paragraph, style, maxWidth));
    return lines.map((line) => line.replaceAll(NO_BREAK_SPACE, ' '));
  }

  /** One line, cut with an ellipsis when it is too long. */
  truncate(text: string, style: Pick<TextStyle, 'font' | 'size'>, maxWidth: number): string {
    const line = toWinAnsi(text).replace(/\s+/g, ' ').trim();
    if (this.width(line, style) <= maxWidth) return line;
    let end = line.length;
    while (end > 0 && this.width(`${line.slice(0, end).trimEnd()}...`, style) > maxWidth) end -= 1;
    return `${line.slice(0, end).trimEnd()}...`;
  }

  private wrapParagraph(paragraph: string, style: Pick<TextStyle, 'font' | 'size'>, maxWidth: number): string[] {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ').filter(Boolean)) {
      const extended = line ? `${line} ${word}` : word;
      if (this.width(extended, style) <= maxWidth) {
        line = extended;
        continue;
      }
      if (line) lines.push(line);
      const pieces = this.breakWord(word, style, maxWidth);
      lines.push(...pieces.slice(0, -1));
      line = pieces.at(-1) ?? '';
    }
    return [...lines, line];
  }

  private breakWord(word: string, style: Pick<TextStyle, 'font' | 'size'>, maxWidth: number): string[] {
    if (this.width(word, style) <= maxWidth) return [word];
    const pieces: string[] = [];
    let piece = '';
    for (const part of word.split(BREAK_AFTER)) {
      const units = this.width(part, style) <= maxWidth ? [part] : Array.from(part);
      for (const unit of units) {
        if (piece && this.width(piece + unit, style) > maxWidth) {
          pieces.push(piece);
          piece = '';
        }
        piece += unit;
      }
    }
    return [...pieces, piece];
  }

  private characterWidth(char: string, font: FontName): number {
    const key = `${font}${char}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      width = this.fonts[font].widthOfTextAtSize(char, 1);
      this.widths.set(key, width);
    }
    return width;
  }
}
