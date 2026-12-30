/** Measures table rows: wraps cell content into lines and divides rows that are too tall for a page. */
import type { RGB } from 'pdf-lib';
import { CONTENT_WIDTH, PAGE, baselineOf } from './theme';
import type { FontName, TextStyle } from './theme';
import { toWinAnsi } from './typesetter';
import type { Typesetter } from './typesetter';

export interface Block {
  text: string;
  /** The table's own cell style when absent. `font` and `color` adjust either. */
  style?: TextStyle;
  font?: FontName;
  color?: RGB;
  /** Extra space above, ignored at the top of a cell. */
  gap?: number;
  /** List marker such as "1." with the text hanging beside it. */
  marker?: string;
}
export type Cell = string | Block | Block[];

export interface Column {
  header?: string;
  /** In points, before scaling to the page. */
  width: number;
  align?: 'left' | 'right';
  /** Keep values on one line, using smaller type if needed. For amounts. */
  oneLine?: boolean;
}

export interface PlacedColumn {
  x: number;
  width: number;
  align: 'left' | 'right';
  oneLine: boolean;
}

interface Line {
  text: string;
  style: TextStyle;
  gap: number;
  indent: number;
  marker?: string;
}

export interface Row {
  cells: Line[][];
  padding: number;
}

const INSET = 5;
/** Space between a list marker and its text. */
const MARKER_GAP = 5;

/** `flush` lines the outer edges up with the page margins, for tables without a shaded header. */
export function placeColumns(columns: Column[], options: { flush: boolean }): PlacedColumn[] {
  const scale = CONTENT_WIDTH / columns.reduce((sum, column) => sum + column.width, 0);
  let left: number = PAGE.left;
  return columns.map((column, index) => {
    const before = options.flush && index === 0 ? 0 : INSET;
    const after = options.flush && index === columns.length - 1 ? 0 : INSET;
    const width = column.width * scale;
    const x = left + before;
    left += width;
    return { x, width: width - before - after, align: column.align ?? 'left', oneLine: column.oneLine ?? false };
  });
}

export function layOutRow(type: Typesetter, cells: Cell[], columns: PlacedColumn[], base: TextStyle, padding: number): Row {
  return { padding, cells: columns.map((column, index) => layOutCell(type, cells[index] ?? '', column, base)) };
}

function layOutCell(type: Typesetter, cell: Cell, column: PlacedColumn, base: TextStyle): Line[] {
  const blocks: Block[] = typeof cell === 'string' ? [{ text: cell }] : Array.isArray(cell) ? cell : [cell];
  const markers = Math.max(0, ...blocks.map((block) => type.width(block.marker ?? '', block.style ?? base)));
  return blocks.filter((block) => block.text).flatMap((block) => {
    const plain = block.style ?? base;
    const style: TextStyle = { ...plain, font: block.font ?? plain.font, color: block.color ?? plain.color };
    if (column.oneLine) {
      const text = toWinAnsi(block.text);
      const size = Math.min(style.size, (style.size * column.width) / Math.max(type.width(text, style), 1));
      return [{ text, style: { ...style, size }, gap: block.gap ?? 0, indent: 0 }];
    }
    const indent = block.marker ? markers + MARKER_GAP : 0;
    return type.wrap(block.text, style, column.width - indent).map((text, i) => ({ text, style, indent, gap: i === 0 ? (block.gap ?? 0) : 0, marker: i === 0 ? block.marker : undefined }));
  });
}

/** Where the first line of every cell sits, measured from the padding. Small labels line up with larger text beside them. */
export const rowBaseline = (row: Row): number => Math.max(0, ...row.cells.map(([first]) => (first ? baselineOf(first.style) : 0)));

export function rowHeight(row: Row): number {
  const baseline = rowBaseline(row);
  return 2 * row.padding + Math.max(0, ...row.cells.map((lines) => (lines[0] ? baseline - baselineOf(lines[0].style) + linesHeight(lines) : 0)));
}

const linesHeight = (lines: Line[]) => lines.reduce((sum, line, i) => sum + line.style.leading + (i > 0 ? line.gap : 0), 0);

/** Divides a row so that the first part is at most `limit` tall. */
export function splitRow(row: Row, limit: number): [Row, Row] {
  const baseline = rowBaseline(row);
  const counts = row.cells.map((lines) => {
    const room = limit - 2 * row.padding - (lines[0] ? baseline - baselineOf(lines[0].style) : 0);
    let count = lines.length;
    while (count > 0 && linesHeight(lines.slice(0, count)) > room) count -= 1;
    return count;
  });
  return [
    { ...row, cells: row.cells.map((lines, i) => lines.slice(0, counts[i])) },
    { ...row, cells: row.cells.map((lines, i) => lines.slice(counts[i])) },
  ];
}
