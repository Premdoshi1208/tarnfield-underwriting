/**
 * Draws on one page, with positions measured from the top left.
 *
 * Text goes straight to the content stream. pdf-lib's own `drawText` registers
 * the font again under a random name on every call, which bloats the file and
 * makes two exports of the same report differ.
 */
import {
  LineCapStyle, PDFName, beginText, endText, fill, lineTo, moveText, moveTo, rectangle, setFillingRgbColor, setFontAndSize, setLineWidth, setStrokingRgbColor, showText, stroke,
} from 'pdf-lib';
import type { PDFPage, RGB } from 'pdf-lib';
import { COLOR, PAGE, baselineOf } from './theme';
import type { FontName, TextStyle } from './theme';
import type { Typesetter } from './typesetter';

const FONT_KEY: Record<FontName, string> = { regular: 'F1', bold: 'F2' };

const round = (n: number) => Math.round(n * 100) / 100;

const roundedRectangle = (w: number, h: number, r: number) =>
  `M${r} 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${h - r} A${r} ${r} 0 0 1 ${w - r} ${h} H${r} A${r} ${r} 0 0 1 0 ${h - r} V${r} A${r} ${r} 0 0 1 ${r} 0 Z`;

/** The ridge from the Tarnfield mark, on a 32 by 32 grid. */
const RIDGE = 'M5.5 17.5 L12.4 8.2 A0.9 0.9 0 0 1 13.85 8.2 L16.95 12.4 L18.95 9.7 A0.9 0.9 0 0 1 20.4 9.7 L26.5 17.5 Z';
/** Its reflection, which doubles as lines of a document. */
const REFLECTION: Array<[from: number, to: number, y: number]> = [[5.5, 26.5, 19.9], [9, 23, 23.1], [12.5, 19.5, 26.3]];

export class Canvas {
  constructor(readonly page: PDFPage, readonly type: Typesetter) {
    for (const name of Object.keys(FONT_KEY) as FontName[]) {
      page.node.setFontDictionary(PDFName.of(FONT_KEY[name]), type.fonts[name].ref);
    }
  }

  /** Draws one line. `top` is the top of the line box. The text must already be WinAnsi. */
  text(text: string, x: number, top: number, style: TextStyle): void {
    if (!text) return;
    this.page.pushOperators(
      beginText(),
      setFillingRgbColor(style.color.red, style.color.green, style.color.blue),
      setFontAndSize(FONT_KEY[style.font], round(style.size)),
      moveText(round(x), round(PAGE.height - top - baselineOf(style))),
      showText(this.type.fonts[style.font].encodeText(text)),
      endText(),
    );
  }

  textRight(text: string, right: number, top: number, style: TextStyle): void {
    this.text(text, right - this.type.width(text, style), top, style);
  }

  fillRectangle(x: number, top: number, width: number, height: number, color: RGB): void {
    this.page.pushOperators(
      setFillingRgbColor(color.red, color.green, color.blue),
      rectangle(round(x), round(PAGE.height - top - height), round(width), round(height)),
      fill(),
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB = COLOR.line, width = 0.6): void {
    this.page.pushOperators(
      setStrokingRgbColor(color.red, color.green, color.blue),
      setLineWidth(width),
      moveTo(round(x1), round(PAGE.height - y1)),
      lineTo(round(x2), round(PAGE.height - y2)),
      stroke(),
    );
  }

  panel(x: number, top: number, width: number, height: number, options: { fill?: RGB; border?: RGB; radius?: number }): void {
    this.page.drawSvgPath(roundedRectangle(width, height, options.radius ?? 4), {
      x: round(x), y: round(PAGE.height - top), color: options.fill, borderColor: options.border, borderWidth: options.border ? 0.8 : 0,
    });
  }

  /** The Tarnfield mark. */
  mark(x: number, top: number, size: number): void {
    const scale = size / 32;
    const at = { x: round(x), y: round(PAGE.height - top), scale };
    this.page.drawSvgPath(roundedRectangle(32, 32, 6), { ...at, color: COLOR.teal });
    this.page.drawSvgPath(RIDGE, { ...at, color: COLOR.paper });
    for (const [from, to, y] of REFLECTION) {
      this.page.drawSvgPath(`M${from} ${y} L${to} ${y}`, { ...at, borderColor: COLOR.tarn, borderWidth: 1.9, borderLineCap: LineCapStyle.Round });
    }
  }
}
