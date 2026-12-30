import { headingShare, isHeading, isTotalLabel } from './headings';
import { gapBetween, isTextOnly, isValueLine, overlap, staysInColumns, type Column, type PageLine } from './page-grid';

export const MIN_COLUMNS = 3;
/** Share of heading words from which a line counts as a heading by its words alone. */
export const CLEAR_HEADINGS = 0.6;
const UNMISTAKABLE_HEADINGS = 0.8;
/** Largest gap between the lines of one heading, in line heights. */
const HEADING_LINE_GAP = 0.9;
/** Largest gap between two rows, in line heights. */
export const LARGEST_ROW_GAP = 3.2;
/** Lines between a heading and the first line with values, when the first row is several lines high. */
const MAX_LINES_BEFORE_VALUES = 5;

export interface PageHeading {
  firstLine: number;
  /** Index of the first line below the heading. */
  bodyStart: number;
  texts: string[];
  columns: Column[];
}

/** Reads a table heading whose fullest line is line `i`. Headings may run over several lines. */
export function readHeading(lines: PageLine[], i: number, firstFree: number): PageHeading | null {
  const anchor = lines[i]!;
  if (!canBeHeading(anchor)) return null;
  const next = lines[i + 1];
  if (!next || (isTextOnly(next) && next.pieces.length > anchor.pieces.length && gapBetween(anchor, next) < HEADING_LINE_GAP)) return null;

  const firstRow = findFirstRow(lines, i);
  if (firstRow === null) return null;
  const bodyStart = firstRow - linesAboveValues(lines.slice(i, firstRow + 1), anchor.pieces);

  let firstLine = i;
  while (firstLine > firstFree && isHeadingPart(lines[firstLine - 1]!, lines[firstLine]!, anchor)) firstLine -= 1;
  return { firstLine, bodyStart, ...joinHeadingLines(lines.slice(firstLine, bodyStart), i - firstLine) };
}

function canBeHeading(line: PageLine): boolean {
  if (line.pieces.length < MIN_COLUMNS || !isTextOnly(line)) return false;
  return !isTotalLabel(line.pieces[0]!.text) && !line.pieces.some((piece) => piece.text.endsWith(':'));
}

/** Index of the line that carries the first row: the first one with values, or a full line of text under unmistakable headings. */
function findFirstRow(lines: PageLine[], heading: number): number | null {
  const { pieces } = lines[heading]!;
  const isUnmistakable = headingShare(pieces.map((piece) => piece.text)) >= UNMISTAKABLE_HEADINGS;
  for (let i = heading + 1; i < lines.length && i <= heading + MAX_LINES_BEFORE_VALUES; i += 1) {
    if (gapBetween(lines[i - 1]!, lines[i]!) > LARGEST_ROW_GAP) return null;
    if (isValueLine(lines[i]!) || (isUnmistakable && lines[i]!.pieces.length >= pieces.length * 0.7)) return i;
  }
  return null;
}

/**
 * Number of lines between a heading and its first values that belong to the row
 * and not to the heading. The widest gap separates the two, unless a line that
 * runs across the columns, such as "Policy period 2024", already does.
 */
function linesAboveValues(between: PageLine[], columns: Column[]): number {
  const across = between.findIndex((line, index) => index > 0 && index < between.length - 1 && !staysInColumns(line, columns));
  if (across > 0) return between.length - 1 - across;
  let widest = 1;
  for (let j = 2; j < between.length; j += 1) {
    if (gapBetween(between[j - 1]!, between[j]!) >= gapBetween(between[widest - 1]!, between[widest]!) - 0.05) widest = j;
  }
  return between.length - 1 - widest;
}

/** A line directly above a heading belongs to it when each of its texts stands over a single column. */
function isHeadingPart(line: PageLine, below: PageLine, anchor: PageLine): boolean {
  if (!isTextOnly(line) || gapBetween(line, below) > HEADING_LINE_GAP || line.pieces.length > anchor.pieces.length) return false;
  if (line.pieces.length === 1 && !isHeading(line.pieces[0]!.text)) return false;
  return line.pieces.every((piece) => anchor.pieces.filter((column) => overlap(piece, column) > 0).length <= 1 && !piece.text.endsWith(':'));
}

function joinHeadingLines(lines: PageLine[], anchor: number): { texts: string[]; columns: Column[] } {
  const columns: Array<Column & { parts: string[] }> = lines[anchor]!.pieces.map(({ x0, x1 }) => ({ x0, x1, parts: [] }));
  const nearestFirst = lines.map((_, index) => index).sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
  for (const index of nearestFirst) {
    for (const piece of lines[index]!.pieces) {
      let column = columns.reduce((best, other) => (overlap(piece, other) > overlap(piece, best) ? other : best));
      if (overlap(piece, column) <= 0) {
        column = { x0: piece.x0, x1: piece.x1, parts: [] };
        columns.push(column);
      }
      column.x0 = Math.min(column.x0, piece.x0);
      column.x1 = Math.max(column.x1, piece.x1);
      column.parts[index] = [column.parts[index], piece.text].filter(Boolean).join(' ');
    }
  }
  columns.sort((a, b) => a.x0 - b.x0);
  return { texts: columns.map(({ parts }) => parts.filter(Boolean).join(' ')), columns: columns.map(({ x0, x1 }) => ({ x0, x1 })) };
}
