import type { SourceRef } from '../../../shared/domain';
import type { ExtractedTable, LoadedDocument, TableCell } from '../../contracts';
import { refForPieces, refForSpan } from '../grounding/source-ref';
import { readTypedValue } from '../sheet/cell-value';
import { headingShare, isHeading } from './headings';
import { gapBetween, isValueLine, toPageLines, type PageLine, type Piece } from './page-grid';
import { CLEAR_HEADINGS, MIN_COLUMNS, readHeading } from './page-heading';
import { collectLines, fitsColumns, readRows, type GridBody, type GridRow } from './page-rows';
import { separateTightCells } from './tight-cells';

interface Grid extends GridBody {
  pages: number[];
  title: string | null;
  headings: string[];
  /** Index of the first line below the table. */
  end: number;
  /** True when nothing but a footer follows on the page, so the table may go on overleaf. */
  reachesPageEnd: boolean;
}

/** Largest gap between a title and its table, in line heights. */
const TITLE_REACH = 3.5;
/** A table on the next page without its own heading starts within this many lines. */
const CONTINUATION_REACH = 6;
const FOOTER_LINES = 2;

export function extractPageTables(doc: LoadedDocument): ExtractedTable[] {
  const grids: Grid[] = [];
  for (const page of doc.parsed.pages ?? []) {
    const lines = toPageLines((doc.parsed.lines ?? []).filter((line) => line.page === page.page), page);
    const previous = grids.at(-1);
    const isOpen = previous?.reachesPageEnd && !previous.total && previous.pages.at(-1) === page.page - 1;
    grids.push(...readPage(lines, page.page, isOpen ? previous : null));
  }
  return grids.map((grid) => toTable(doc, grid));
}

/** Finds the tables of a page. Rows that continue `open` are added to it directly. */
function readPage(lines: PageLine[], page: number, open: Grid | null): Grid[] {
  const grids: Grid[] = [];
  let next = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (i < next) continue;
    const canContinue = open !== null && grids.length === 0;
    let grid = readTable(lines, i, next, page);
    if (!grid && canContinue && i < CONTINUATION_REACH && isValueLine(lines[i]!) && fitsColumns(lines[i]!, open.columns)) {
      const { blocks, end } = collectLines(lines, i, open.columns);
      grid = { ...open, ...readRows(blocks, open.columns), end, reachesPageEnd: isNearEnd(lines, end) };
    }
    if (!grid) continue;
    if (canContinue && open.headings.join('|') === grid.headings.join('|')) {
      open.rows.push(...grid.rows);
      open.total = grid.total;
      open.reachesPageEnd = grid.reachesPageEnd;
      open.pages.push(page);
    } else grids.push(grid);
    next = grid.end;
  }
  return grids;
}

function readTable(lines: PageLine[], i: number, firstFree: number, page: number): Grid | null {
  const found = readHeading(lines, i, firstFree);
  if (!found) return null;
  const { blocks, end } = collectLines(lines, found.bodyStart, found.columns);

  const tight = separateTightCells(lines.slice(found.firstLine, found.bodyStart), blocks.flat());
  const separated = new Map([...lines.slice(found.firstLine, found.bodyStart), ...blocks.flat()].map((line, index) => [line, [...tight.heading, ...tight.body][index]!]));
  const lineOf = (line: PageLine) => separated.get(line) ?? line;
  const heading = readHeading(lines.map(lineOf), i, firstFree) ?? found;

  const body = readRows(blocks.map((block) => block.map(lineOf)), heading.columns);
  const grid: Grid = { ...body, pages: [page], title: titleAbove(lines, found.firstLine, firstFree), headings: heading.texts, end, reachesPageEnd: isNearEnd(lines, end) };
  return isConvincing(grid) ? grid : null;
}

/**
 * Forms also have lines with several labels above several values. A table has
 * clear headings and more than one row, or clear headings and many columns.
 */
function isConvincing({ headings, rows, total }: Grid): boolean {
  if (rows.length === 0) return false;
  const share = headingShare(headings);
  const texts = rows.map((row) => row.cells.map((cell) => cell.map((piece) => piece.text).join(' ')));
  // A second line of labels under the first line of values.
  if (texts.some((cells, index) => !rows[index]!.lines.some(isValueLine) && cells.filter(Boolean).length > 1 && headingShare(cells.filter(Boolean)) >= 0.5)) return false;
  const startsWithLabels = texts.filter(([first]) => isHeading(first!)).length >= rows.length / 2;
  if (share < CLEAR_HEADINGS) return !startsWithLabels && rows.length >= 2 && texts.every((cells) => cells.filter(Boolean).length >= headings.length * 0.7);
  if (share < 0.8 && startsWithLabels) return false;
  return rows.length >= 2 || total !== null || headings.length >= 5;
}

function isNearEnd(lines: PageLine[], end: number): boolean {
  const rest = lines.slice(end);
  return rest.length <= FOOTER_LINES && rest.every((line) => line.pieces.length <= MIN_COLUMNS);
}

function titleAbove(lines: PageLine[], firstLine: number, firstFree: number): string | null {
  for (let i = firstLine - 1; i >= firstFree; i -= 1) {
    const { line, pieces } = lines[i]!;
    if (gapBetween(lines[i]!, lines[i + 1]!) > TITLE_REACH) return null;
    if (pieces.length === 1 && line.text.length <= 100 && !line.text.endsWith('.')) return line.text;
  }
  return null;
}

// ---- Result ------------------------------------------------------------------------

function toTable(doc: LoadedDocument, { pages, title, headings, rows, total }: Grid): ExtractedTable {
  // Rows can have more columns than the heading.
  const count = Math.max(headings.length, ...rows.map((row) => row.cells.length));
  const convert = (row: GridRow) => ({ cells: Array.from({ length: count }, (_, column) => toCell(doc, row.cells[column] ?? [])), ref: rowRef(doc, row) });
  return {
    docId: doc.record.id,
    title,
    where: pages.length === 1 ? `Page ${pages[0]}` : `Pages ${pages[0]} to ${pages.at(-1)}`,
    columns: Array.from({ length: count }, (_, index) => ({ index, header: headings[index] ?? '' })),
    rows: rows.map(convert),
    totals: total && convert(total),
  };
}

function toCell(doc: LoadedDocument, pieces: Piece[]): TableCell | null {
  if (pieces.length === 0) return null;
  const text = pieces.map((piece) => piece.text).join(' ');
  return { text, value: readTypedValue(text).value, ref: refForPieces(doc, pieces.map(({ start, end }) => ({ start, end }))) };
}

/** One box around the whole row. Lines of a row follow each other, so its text is a single span. */
function rowRef(doc: LoadedDocument, row: GridRow): SourceRef {
  const ref = refForSpan(doc, row.lines[0]!.line.start, row.lines.at(-1)!.line.end);
  const boxes = ref.bboxes ?? [];
  if (boxes.length < 2) return ref;
  const edge = (side: 0 | 1 | 2 | 3, pick: (...values: number[]) => number) => pick(...boxes.map((box) => box[side]));
  return { ...ref, bboxes: [[edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)]] };
}
