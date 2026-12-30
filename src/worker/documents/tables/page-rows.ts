import { headingShare, isTotalLabel, tableTotal, type TotalRow } from './headings';
import { assignColumns, gapBetween, isTextOnly, isValueLine, overlap, staysInColumns, type Column, type PageLine, type Piece } from './page-grid';
import { CLEAR_HEADINGS, LARGEST_ROW_GAP, MIN_COLUMNS } from './page-heading';

/** Lines of one cell are closer than this, in line heights. Rows and group headings stand further apart. */
const WRAP_GAP = 0.5;

export interface GridRow {
  /** Pieces by column, top to bottom. */
  cells: Piece[][];
  lines: PageLine[];
}

export interface GridBody {
  columns: Column[];
  rows: GridRow[];
  total: GridRow | null;
}

/**
 * Lines of the table that starts at `start`, in blocks. A line that runs across
 * the table, such as the policy period over a group of claims, ends a block and
 * is left out. `end` is the index of the first line below the table.
 */
export function collectLines(lines: PageLine[], start: number, columns: Column[]): { blocks: PageLine[][]; end: number } {
  const blocks: PageLine[][] = [[]];
  let end = start;
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (i > start && gapBetween(lines[i - 1]!, line) > LARGEST_ROW_GAP) break;
    if (startsAnotherTable(lines, i)) break;
    if (isMainLine(line, columns)) {
      if (!fitsColumns(line, columns)) break;
      blocks.at(-1)!.push(line);
      end = i + 1;
      continue;
    }
    const followsRow = i > start && i === end && gapBetween(lines[i - 1]!, line) <= WRAP_GAP;
    const leadsToRow = findRowBelow(lines, i, columns);
    if (staysInColumns(line, columns) && (followsRow || leadsToRow === 'attached')) {
      blocks.at(-1)!.push(line);
      if (followsRow) end = i + 1;
    } else if (leadsToRow) blocks.push([]);
    else break;
  }
  const isInside = (line: PageLine) => lines.indexOf(line) < end;
  return { blocks: blocks.map((block) => block.filter(isInside)).filter((block) => block.length > 0), end };
}

/** A line that carries a row of its own: it has values, or fills most columns. Wrapped text does neither. */
export function isMainLine(line: PageLine, columns: Column[]): boolean {
  return isValueLine(line) || line.pieces.length >= Math.max(2, columns.length / 2);
}

/** Label and value pairs under a table have other positions than its columns. */
export function fitsColumns(line: PageLine, columns: Column[]): boolean {
  if (isTotalLabel(line.pieces[0]!.text)) return true;
  const assigned = assignColumns(line.pieces, columns).filter((column) => column >= 0).length;
  return assigned >= line.pieces.length * 0.7 && line.pieces.length >= Math.min(3, columns.length / 3);
}

function startsAnotherTable(lines: PageLine[], i: number): boolean {
  const { pieces } = lines[i]!;
  return pieces.length >= MIN_COLUMNS && isTextOnly(lines[i]!) && headingShare(pieces.map((piece) => piece.text)) >= CLEAR_HEADINGS && lines.slice(i + 1, i + 3).some(isValueLine);
}

/** Looks for the row that a line without values introduces: as its first text line, or as a heading over it. */
function findRowBelow(lines: PageLine[], i: number, columns: Column[]): 'attached' | 'apart' | null {
  let isAttached = true;
  for (let j = i + 1; j < lines.length && j <= i + 4; j += 1) {
    const gap = gapBetween(lines[j - 1]!, lines[j]!);
    if (gap > LARGEST_ROW_GAP) return null;
    isAttached &&= gap <= WRAP_GAP;
    if (isMainLine(lines[j]!, columns)) return !fitsColumns(lines[j]!, columns) || startsAnotherTable(lines, j) ? null : isAttached ? 'attached' : 'apart';
  }
  return null;
}

export function readRows(blocks: PageLine[][], headingColumns: Column[]): GridBody {
  const columns = settleColumns(blocks.flat(), headingColumns);
  const rows: GridRow[] = [];
  const totals: Array<TotalRow<GridRow>> = [];
  for (const block of blocks) {
    const mains = block.flatMap((line, index) => (isMainLine(line, columns) ? [index] : []));
    let from = 0;
    mains.forEach((main, order) => {
      const nextMain = mains[order + 1];
      const to = nextMain === undefined ? block.length : cutBetween(block, main, nextMain);
      const row = toRow(block.slice(from, to), columns);
      const label = block[main]!.pieces.find((piece) => piece.type === 'text')?.text ?? '';
      if (isTotalLabel(label)) totals.push({ row, label, position: rows.length });
      else rows.push(row);
      from = to;
    });
  }
  return { columns, rows, total: tableTotal(totals, rows.length) };
}

/** Text between two rows goes to the closer one, and to the upper one when both are equally close. */
function cutBetween(block: PageLine[], main: number, nextMain: number): number {
  let cut = nextMain;
  let widest = gapBetween(block[nextMain - 1]!, block[nextMain]!);
  for (let i = nextMain - 1; i > main; i -= 1) {
    const gap = gapBetween(block[i - 1]!, block[i]!);
    if (gap > widest + 0.1) {
      widest = gap;
      cut = i;
    }
  }
  return cut;
}

/** Column positions from the heading and all rows. Values that no heading covers get a column of their own. */
function settleColumns(body: PageLine[], headingColumns: Column[]): Column[] {
  let columns = headingColumns.map((column) => ({ ...column }));
  for (let pass = 0; pass < 2; pass += 1) {
    const widened = columns.map((column) => ({ ...column }));
    const orphans: Column[] = [];
    for (const line of body) {
      if (isTotalLabel(line.pieces[0]!.text)) continue;
      assignColumns(line.pieces, columns).forEach((column, index) => {
        const piece = line.pieces[index]!;
        if (column < 0) orphans.push({ x0: piece.x0, x1: piece.x1 });
        else widened[column] = { x0: Math.min(widened[column]!.x0, piece.x0), x1: Math.max(widened[column]!.x1, piece.x1) };
      });
    }
    for (const orphan of orphans) {
      if (!widened.some((column) => overlap(column, orphan) > 0)) widened.push(orphan);
    }
    columns = widened.sort((a, b) => a.x0 - b.x0);
  }
  return columns;
}

function toRow(lines: PageLine[], columns: Column[]): GridRow {
  const cells: Piece[][] = columns.map(() => []);
  for (const line of lines) {
    assignColumns(line.pieces, columns).forEach((column, index) => {
      if (column >= 0) cells[column]!.push(line.pieces[index]!);
    });
  }
  return { cells, lines };
}
