/**
 * A band is one horizontal strip of cells: a table row, a line of a form grid
 * or a row of boxed fields. Every cell wraps its own text, the tallest one sets
 * the height, and long text continues on the next page.
 */
import type { RGB } from 'pdf-lib';
import type { Align, Composer, TextStyle } from './composer';

export interface BandCell {
  width: number;
  text: string;
  style: TextStyle;
  align?: Align;
  fill?: RGB;
  /** Small label printed above the text. */
  caption?: { text: string; style: TextStyle };
}

export interface BandOptions {
  x?: number;
  paddingX?: number;
  paddingY?: number;
  minHeight?: number;
  /** Outline around every cell. */
  border?: RGB;
  /** Rule under the whole band. */
  underline?: RGB;
  /** Lines up the last lines instead of the first ones. Used for table headers. */
  alignBottom?: boolean;
  /** Runs after a page break and before the band continues, for example to repeat a table header. */
  onPageBreak?: () => void;
}

/** Shorter cells move to the next page whole. */
const LONGEST_UNSPLIT = 6;
const FEWEST_LINES_BEFORE_BREAK = 3;
const FEWEST_LINES_AFTER_BREAK = 2;

export function drawBand(page: Composer, cells: readonly BandCell[], options: BandOptions = {}): void {
  const { paddingX = 5, paddingY = 4, minHeight = 0 } = options;
  const captionHeight = Math.max(0, ...cells.map((cell) => cell.caption?.style.leading ?? 0));
  const leading = Math.max(...cells.map((cell) => cell.style.leading));
  const frame = captionHeight + paddingY * 2;
  let pending = cells.map((cell) => page.wrap(cell.text, cell.style, cell.width - paddingX * 2));
  let continued = false;

  const lineCount = () => Math.max(...pending.map((lines) => lines.length));
  const draw = (lines: string[][]) => {
    const textHeight = Math.max(...cells.map((cell, index) => cell.style.leading * lines[index]!.length));
    drawCells(page, cells, lines, { ...options, paddingX, paddingY, height: Math.max(minHeight, frame + textHeight), captionHeight, continued });
  };

  while (Math.max(minHeight, frame + lineCount() * leading) > page.remaining) {
    const capacity = Math.floor((page.remaining - frame) / leading);
    const take = Math.min(capacity, lineCount() - FEWEST_LINES_AFTER_BREAK);
    if (lineCount() > LONGEST_UNSPLIT && take >= FEWEST_LINES_BEFORE_BREAK) {
      draw(pending.map((lines) => lines.slice(0, take)));
      pending = pending.map((lines) => lines.slice(take));
      continued = true;
    }
    page.newPage();
    options.onPageBreak?.();
  }
  draw(pending);
}

interface CellLayout extends BandOptions {
  paddingX: number;
  paddingY: number;
  height: number;
  captionHeight: number;
  continued: boolean;
}

function drawCells(page: Composer, cells: readonly BandCell[], lines: string[][], layout: CellLayout): void {
  const { x = page.left, paddingX, paddingY, height, captionHeight, border, underline, alignBottom, continued } = layout;
  const top = page.y;
  const tallest = Math.max(...lines.map((cellLines) => cellLines.length));
  drawFills(page, cells, x, height);
  let cellX = x;
  cells.forEach((cell, index) => {
    const cellLines = lines[index]!;
    const inner = { align: cell.align ?? 'left', width: cell.width - paddingX * 2 };
    if (border) page.rect(cellX, top, cell.width, height, { border });
    if (cell.caption) {
      page.text(continued ? `${cell.caption.text} (continued)` : cell.caption.text, cellX + paddingX, top + paddingY, cell.caption.style);
    }
    const drop = alignBottom ? (tallest - cellLines.length) * cell.style.leading : 0;
    cellLines.forEach((line, lineIndex) => {
      page.text(line, cellX + paddingX, top + paddingY + captionHeight + drop + lineIndex * cell.style.leading, cell.style, inner);
    });
    cellX += cell.width;
  });
  if (underline) page.line(x, top + height, cellX, top + height, underline);
  page.y = top + height;
}

/** Neighboring cells of one color are painted as one area, which avoids hairline gaps between them. */
function drawFills(page: Composer, cells: readonly BandCell[], x: number, height: number): void {
  let start = x;
  let width = 0;
  cells.forEach((cell, index) => {
    width += cell.width;
    if (cells[index + 1]?.fill === cell.fill && index < cells.length - 1) return;
    if (cell.fill) page.rect(start, page.y, width, height, { fill: cell.fill });
    start += width;
    width = 0;
  });
}
