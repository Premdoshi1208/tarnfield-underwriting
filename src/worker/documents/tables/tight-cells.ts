import { findDates, findNumbers } from '../grounding/value-tokens';
import { fractionAt } from '../pdf/character-widths';
import { isHeading, isTotalLabel } from './headings';
import { splitPiece, type PageLine, type Piece } from './page-grid';

/** How far apart two edges of one column may be, in line heights. Places inside a text are estimates. */
const TOLERANCE = 0.3;
const MAX_ROUNDS = 5;

/** A space inside a text, where one cell may end and the next one begin. */
interface Seam {
  /** Index of the space in the text of the piece. */
  index: number;
  /** Where the word before the space ends and the next one begins. */
  left: number;
  right: number;
  /** Where the whole piece starts and ends. */
  start: number;
  end: number;
  /** True next to a date or an amount such as "$216,250", as in "$216,250 Closed". */
  bordersValue: boolean;
}

/**
 * Takes cells apart that stand so close together that they were read as one
 * text, which happens in tables with little space between the columns. Other
 * lines of the same table show where its columns begin and end.
 */
export function separateTightCells(heading: PageLine[], body: PageLine[]): { heading: PageLine[]; body: PageLine[] } {
  let lines = [...heading, ...body];
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const seams = lines.map((line) => line.pieces.map(seamsOf));
    const separated = lines.map((line, index) => {
      if (line.pieces.length < 2) return line;
      const pieces = line.pieces.flatMap((piece, order) => {
        if (order === 0 && isTotalLabel(piece.text)) return [piece];
        const seam = seams[index]![order]!.find((candidate) => isColumnBoundary(candidate, index, lines, seams, heading.length));
        return seam ? splitPiece(piece, seam.index) : [piece];
      });
      return pieces.length === line.pieces.length ? line : { ...line, pieces };
    });
    if (separated.every((line, index) => line === lines[index])) break;
    lines = separated;
  }
  return { heading: lines.slice(0, heading.length), body: lines.slice(heading.length) };
}

function seamsOf(piece: Piece): Seam[] {
  if (!piece.text.includes(' ')) return [];
  const { text, x0, x1 } = piece;
  const placeOf = (index: number) => x0 + (x1 - x0) * fractionAt(text, index);
  const values = [...findDates(text), ...findNumbers(text).filter(({ start, end }) => /[$€£.,]/.test(text.slice(start, end)))];
  return [...text.matchAll(/ /g)]
    .filter(({ index }) => !values.some((value) => value.start < index && value.end > index))
    .map(({ index }) => ({
      index,
      left: placeOf(index),
      right: placeOf(index + 1),
      start: x0,
      end: x1,
      bordersValue: values.some((value) => value.end === index || value.start === index + 1),
    }));
}

function isColumnBoundary(seam: Seam, own: number, lines: PageLine[], seams: Seam[][][], headingLines: number): boolean {
  const tolerance = TOLERANCE * (lines[own]!.bottom - lines[own]!.top);
  const isNear = (a: number, b: number) => Math.abs(a - b) <= tolerance;
  const others = lines.map((_, index) => index).filter((index) => index !== own && lines[index]!.pieces.length > 1);

  // Other lines must have a cell on either side. Text starts at the left edge of a column, numbers end at the right edge.
  const confirming = others.filter((index) =>
    lines[index]!.pieces.some((right, order, pieces) => {
      const left = pieces[order - 1];
      if (!left || left.x1 <= seam.start || right.x0 >= seam.end) return false;
      return (right.type !== 'number' && isNear(right.x0, seam.right)) || (left.type !== 'text' && isNear(left.x1, seam.left));
    }),
  ).length;
  const crossing = others.filter((index) => lines[index]!.pieces.some((piece, order) => crosses(piece, seams[index]![order]!, (seam.left + seam.right) / 2, tolerance))).length;
  if (crossing > confirming / 4) return false;
  if (confirming >= 2 || (confirming === 1 && seam.bordersValue)) return true;

  // When every line is tight in the same place, no edge is left to compare with. Two headings in one text settle it.
  const isBetweenHeadings = lines.slice(0, headingLines).some((line, index) =>
    line.pieces.some((piece, order) =>
      seams[index]![order]!.some((other) => isNear(other.left, seam.left) && isNear(other.right, seam.right) && isHeading(piece.text.slice(0, other.index)) && isHeading(piece.text.slice(other.index + 1))),
    ),
  );
  return seam.bordersValue && isBetweenHeadings;
}

/** True when a word of the piece reaches clearly over both sides of the position. */
function crosses(piece: Piece, seams: Seam[], x: number, tolerance: number): boolean {
  return piece.x0 < x - tolerance && piece.x1 > x + tolerance && !seams.some((seam) => seam.left <= x + tolerance && seam.right >= x - tolerance);
}
