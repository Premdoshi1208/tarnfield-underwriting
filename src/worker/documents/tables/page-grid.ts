import type { PageInfo, TextLine } from '../../../shared/domain';
import { fractionAt } from '../pdf/character-widths';
import { readTypedValue } from '../sheet/cell-value';

/** Text of one cell on one line, in points. */
export interface Piece {
  text: string;
  start: number;
  end: number;
  x0: number;
  x1: number;
  type: 'number' | 'date' | 'text';
}

export interface PageLine {
  line: TextLine;
  pieces: Piece[];
  top: number;
  bottom: number;
}

export interface Column {
  x0: number;
  x1: number;
}

export function toPageLines(lines: TextLine[], page: PageInfo): PageLine[] {
  return lines.flatMap((line) => {
    const segments = line.segments ?? [];
    if (segments.length === 0 || !line.bbox) return [];
    const top = line.bbox[1] * page.height;
    const bottom = line.bbox[3] * page.height;
    // Print that runs up the margin is not part of any row.
    if (segments.length === 1 && line.text.length > 3 && bottom - top > (line.bbox[2] - line.bbox[0]) * page.width) return [];
    return [{ line, top, bottom, pieces: segments.map(({ text, start, end, bbox }) => toPiece(text, start, end, bbox[0] * page.width, bbox[2] * page.width)) }];
  });
}

function toPiece(text: string, start: number, end: number, x0: number, x1: number): Piece {
  const { type } = readTypedValue(text);
  return { text, start, end, x0, x1, type: type === 'empty' ? 'text' : type };
}

export function overlap(a: Column, b: Column): number {
  return Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
}

const heightOf = (line: PageLine) => line.bottom - line.top;

/** White space between two lines, in line heights. */
export function gapBetween(above: PageLine, below: PageLine): number {
  return (below.top - above.bottom) / Math.min(heightOf(above), heightOf(below));
}

/** A line with several cells and a number, an amount or a date in one of them. */
export function isValueLine(line: PageLine): boolean {
  return line.pieces.length >= 2 && !isTextOnly(line);
}

export function isTextOnly(line: PageLine): boolean {
  return line.pieces.every((piece) => piece.type === 'text');
}

/** Headings and notes that run across a table touch several columns. */
export function staysInColumns(line: PageLine, columns: Column[]): boolean {
  return line.pieces.every((piece) => {
    const covered = columns.filter((column) => overlap(piece, column) > Math.min(4, (column.x1 - column.x0) / 2));
    return covered.length === 1 || (covered.length === 0 && piece.text.length <= 40);
  });
}

/** Cost, in points, of leaving a piece without a column. Farther than this it does not belong to any. */
const NO_COLUMN = 36;
const ALIGNED = 2.5;

/**
 * Assigns the pieces of a line to columns so that the order is kept and every
 * column takes at most one piece. Pieces go where they overlap, share an edge or
 * are closest. Returns the column of each piece, or -1.
 */
export function assignColumns(pieces: Column[], columns: Column[]): number[] {
  const cost = (piece: Column, column: Column) => {
    const shared = overlap(piece, column);
    const isAligned = Math.abs(piece.x0 - column.x0) <= ALIGNED || Math.abs(piece.x1 - column.x1) <= ALIGNED;
    if (shared <= 0) return -shared;
    return isAligned ? -2 : -Math.min(1, shared / (piece.x1 - piece.x0));
  };

  // best[p][c]: lowest cost of placing the first p pieces in the first c columns.
  const best = Array.from({ length: pieces.length + 1 }, (_, p) => Array.from({ length: columns.length + 1 }, () => p * NO_COLUMN));
  for (let p = 1; p <= pieces.length; p += 1) {
    for (let c = 1; c <= columns.length; c += 1) {
      const placed = best[p - 1]![c - 1]! + cost(pieces[p - 1]!, columns[c - 1]!);
      best[p]![c] = Math.min(placed, best[p]![c - 1]!, best[p - 1]![c]! + NO_COLUMN);
    }
  }

  const assigned = pieces.map(() => -1);
  let p = pieces.length;
  let c = columns.length;
  while (p > 0 && c > 0) {
    if (best[p]![c] === best[p]![c - 1]) c -= 1;
    else if (best[p]![c] === best[p - 1]![c]! + NO_COLUMN) p -= 1;
    else {
      assigned[p - 1] = c - 1;
      p -= 1;
      c -= 1;
    }
  }
  return assigned;
}

/** Takes a piece apart at the space with the given index. The place of the space is estimated from the widths of the letters. */
export function splitPiece({ text, start, end, x0, x1 }: Piece, space: number): [Piece, Piece] {
  const placeOf = (index: number) => x0 + (x1 - x0) * fractionAt(text, index);
  return [
    toPiece(text.slice(0, space), start, start + space, x0, placeOf(space)),
    toPiece(text.slice(space + 1), start + space + 1, end, placeOf(space + 1), x1),
  ];
}
