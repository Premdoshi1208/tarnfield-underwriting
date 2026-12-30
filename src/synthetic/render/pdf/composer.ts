/**
 * A page and a cursor on top of pdf-lib. Positions are measured in points from
 * the top left corner, the way a layout is read, and converted when drawn.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { PDFFont, PDFPage, RGB } from 'pdf-lib';
import { SYNTHETIC_NOTICE } from '../notice';
import { HAIRLINE, INK, MUTED } from './colors';
import { fitLine, textWidth, toPrintable, wrapText } from './text';

export type Align = 'left' | 'center' | 'right';
export type Typeface = 'sans' | 'serif' | 'mono';
export type PageSize = readonly [width: number, height: number];

export const LETTER: PageSize = [612, 792];
export const LETTER_LANDSCAPE: PageSize = [792, 612];
export const LEGAL_LANDSCAPE: PageSize = [1008, 612];

export interface TextStyle {
  font: PDFFont;
  size: number;
  /** Distance between baselines. */
  leading: number;
  color: RGB;
}

export interface TextPlacement {
  align?: Align;
  /** Space for the line. Reaches to the right margin by default. */
  width?: number;
}

export interface DocumentSetup {
  title: string;
  author: string;
  /** ISO date stored in the file. Fixed, so that one scenario always produces the same bytes. */
  date: string;
  typeface: Typeface;
  size?: PageSize;
  margins?: Partial<Margins>;
  /** Draws the letterhead or running head and leaves the cursor where the content starts. */
  header?: (page: Composer, pageNumber: number) => void;
  /** Printed at the left of the footer, for example a form number. */
  footer?: string;
  /** Hairline above the footer. On unless the layout frames the page itself. */
  footerRule?: boolean;
}

interface Margins { top: number; right: number; bottom: number; left: number }

interface Fonts { regular: PDFFont; bold: PDFFont; italic: PDFFont; signature: PDFFont }

const TYPEFACES: Record<Typeface, [StandardFonts, StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique],
};

const DEFAULT_MARGINS: Margins = { top: 40, right: 44, bottom: 52, left: 44 };

/** Baseline position inside a line box. Styles with equal leading share a baseline, whatever their size. */
const BASELINE = 0.72;

export class Composer {
  /** Distance from the top of the page to the next free line. */
  y = 0;
  private page!: PDFPage;
  private readonly margins: Margins;
  private readonly size: PageSize;

  private constructor(private readonly doc: PDFDocument, private readonly fonts: Fonts, private readonly setup: DocumentSetup) {
    this.margins = { ...DEFAULT_MARGINS, ...setup.margins };
    this.size = setup.size ?? LETTER;
  }

  static async create(setup: DocumentSetup): Promise<Composer> {
    const doc = await PDFDocument.create({ updateMetadata: false });
    const date = new Date(`${setup.date}T15:00:00Z`);
    doc.setTitle(toPrintable(setup.title));
    doc.setAuthor(toPrintable(setup.author));
    doc.setSubject(SYNTHETIC_NOTICE);
    doc.setCreationDate(date);
    doc.setModificationDate(date);
    const [regular, bold, italic, signature] = await Promise.all(
      [...TYPEFACES[setup.typeface], StandardFonts.TimesRomanBoldItalic].map((name) => doc.embedFont(name)),
    ) as [PDFFont, PDFFont, PDFFont, PDFFont];
    const composer = new Composer(doc, { regular, bold, italic, signature }, setup);
    composer.newPage();
    return composer;
  }

  get left(): number { return this.margins.left; }
  get right(): number { return this.size[0] - this.margins.right; }
  get width(): number { return this.right - this.left; }
  /** Lowest point that content may reach. The footer is below it. */
  get bottom(): number { return this.size[1] - this.margins.bottom; }
  get remaining(): number { return this.bottom - this.y; }
  get pageNumber(): number { return this.doc.getPageCount(); }

  style(weight: keyof Fonts, size: number, color: RGB = INK, leading = size * 1.32): TextStyle {
    return { font: this.fonts[weight], size, leading, color };
  }

  newPage(): void {
    this.page = this.doc.addPage([...this.size]);
    this.y = this.margins.top;
    this.setup.header?.(this, this.pageNumber);
  }

  /** Starts a new page unless this much height is still free. */
  reserve(height: number): void {
    if (this.remaining < height) this.newPage();
  }

  /** Draws one line whose line box starts at `top`. A line that is too long is reduced, never run over. */
  text(value: string, x: number, top: number, style: TextStyle, { align = 'left', width = this.right - x }: TextPlacement = {}): void {
    const printable = toPrintable(value).replace(/\n/g, ' ').trim();
    if (!printable) return;
    const { text, size } = fitLine(style.font, printable, style.size, width);
    const slack = width - textWidth(style.font, text, size);
    const offset = align === 'right' ? slack : align === 'center' ? slack / 2 : 0;
    this.page.drawText(text, {
      x: x + offset,
      y: this.size[1] - (top + style.leading * BASELINE),
      font: style.font,
      size,
      color: style.color,
    });
  }

  /** Two texts on one line, at the left and right margins. The left one may use `share` of the width. */
  opposite(left: string, right: string, top: number, leftStyle: TextStyle, rightStyle: TextStyle = leftStyle, share = 0.6): void {
    this.text(left, this.left, top, leftStyle, { width: this.width * share - 6 });
    this.text(right, this.left + this.width * share + 6, top, rightStyle, { align: 'right', width: this.width * (1 - share) - 6 });
  }

  wrap(value: string, style: TextStyle, width: number): string[] {
    return wrapText(style.font, toPrintable(value), style.size, width);
  }

  measure(value: string, style: TextStyle): number {
    return textWidth(style.font, toPrintable(value), style.size);
  }

  /** Draws a wrapped paragraph at the cursor and continues on the next page when it has to. */
  paragraph(value: string, style: TextStyle, options: { x?: number; width?: number; align?: Align; after?: number } = {}): void {
    const { x = this.left, width = this.right - x, align = 'left', after = 0 } = options;
    const lines = this.wrap(value, style, width);
    lines.forEach((line, index) => {
      const keepTogether = index === 0 && lines.length > 1 ? 2 : 1;
      this.reserve(style.leading * keepTogether);
      this.text(line, x, this.y, style, { align, width });
      this.y += style.leading;
    });
    this.y += after;
  }

  rect(x: number, top: number, width: number, height: number, options: { fill?: RGB; border?: RGB; borderWidth?: number }): void {
    const { fill, border, borderWidth = 0.6 } = options;
    this.page.drawRectangle({
      x,
      y: this.size[1] - top - height,
      width,
      height,
      ...(fill ? { color: fill } : {}),
      ...(border ? { borderColor: border, borderWidth } : {}),
    });
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB = HAIRLINE, thickness = 0.6): void {
    const flip = (y: number) => this.size[1] - y;
    this.page.drawLine({ start: { x: x1, y: flip(y1) }, end: { x: x2, y: flip(y2) }, color, thickness });
  }

  /** Horizontal rule across the text area. */
  rule(top: number = this.y, color: RGB = HAIRLINE, thickness = 0.6): void {
    this.line(this.left, top, this.right, top, color, thickness);
  }

  /** Filled polygon, with points measured from the top left corner of the page. */
  shape(points: ReadonlyArray<readonly [x: number, y: number]>, fill: RGB): void {
    const path = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
    this.page.drawSvgPath(`${path} Z`, { x: 0, y: this.size[1], color: fill, borderWidth: 0 });
  }

  async finish(): Promise<Uint8Array> {
    const pages = this.doc.getPages();
    const style = this.style('regular', 7, MUTED);
    pages.forEach((page, index) => {
      this.page = page;
      const top = this.size[1] - this.margins.bottom + 16;
      if (this.setup.footerRule ?? true) this.rule(top);
      const side = (this.width - this.measure(SYNTHETIC_NOTICE, style)) / 2 - 10;
      this.text(this.setup.footer ?? '', this.left, top + 5, style, { width: side });
      this.text(SYNTHETIC_NOTICE, this.left, top + 5, style, { align: 'center', width: this.width });
      this.text(`Page ${index + 1} of ${pages.length}`, this.right - side, top + 5, style, { align: 'right', width: side });
    });
    return this.doc.save();
  }
}
