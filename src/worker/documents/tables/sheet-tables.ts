import type { SheetCell, SheetData, SourceRef } from '../../../shared/domain';
import type { ExtractedTable, LoadedDocument, TableCell } from '../../contracts';
import { refForSpan } from '../grounding/source-ref';
import { parseRange } from '../sheet/cell-address';
import { readTypedValue, type TypedValue } from '../sheet/cell-value';
import { rowsOf } from '../sheet/sheet-text';
import { headingShare, isTotalLabel, tableTotal, type TotalRow } from './headings';

interface Row {
  row: number;
  cells: SheetCell[];
  texts: SheetCell[];
  /** Cells with a number or date. */
  values: SheetCell[];
}

const MIN_COLUMNS = 3;
const CLEAR_HEADINGS = 0.6;
/** Rows above a table to search for its title. */
const TITLE_REACH = 6;

export function extractSheetTables(doc: LoadedDocument, sheet: SheetData): ExtractedTable[] {
  const rows = rowsOf(sheet).map(({ row, cells }) => describeRow(row, cells.filter((cell) => cell.w)));
  const mergedCells = verticalMerges(sheet);
  const tables: ExtractedTable[] = [];
  let next = 0;
  for (let i = 0; i < rows.length; i += 1) {
    if (i < next || !isHeaderRow(rows, i)) continue;
    const body = collectBody(rows, i);
    if (body.data.length === 0) continue;
    tables.push(buildTable(doc, sheet, rows, { header: i, previousEnd: next, ...body }, mergedCells));
    next = body.end;
  }
  return tables;
}

/** The stored value decides, because a date may be displayed as "Mar-27". */
function typedCell(cell: SheetCell): TypedValue {
  if (typeof cell.v === 'number') return { type: 'number', value: cell.v };
  return readTypedValue(typeof cell.v === 'string' ? cell.v : cell.w);
}

function describeRow(row: number, cells: SheetCell[]): Row {
  const holdsValue = (cell: SheetCell) => typedCell(cell).type !== 'text';
  return { row, cells, texts: cells.filter((cell) => !holdsValue(cell)), values: cells.filter(holdsValue) };
}

// ---- Finding the header --------------------------------------------------------

/**
 * The first row of several headings with values below it. Label and value pairs
 * above a schedule ("Insured | Delmar | Broker | Halden") also have several
 * texts, but only half of them read like headings.
 */
function isHeaderRow(rows: Row[], i: number): boolean {
  const row = rows[i]!;
  if (row.texts.length < 2 || row.values.length > row.texts.length / 3) return false;
  if (row.texts.some((cell) => cell.w.endsWith(':')) || row.texts.some((cell) => isTotalLabel(cell.w) && row.values.length > 0)) return false;

  const share = headingShare(row.texts.map((cell) => cell.w));
  const following = rows.slice(i + 1, i + 4).filter((other) => other.row - row.row <= 4);
  const below = following[0];
  if (!below) return false;
  // Two header rows: the one next to the values names the columns.
  if (below.values.length === 0 && below.texts.length >= row.texts.length && headingShare(below.texts.map((cell) => cell.w)) >= share) return false;

  const columns = new Set(row.cells.map((cell) => cell.c));
  const fits = (other: Row) => other.values.some((cell) => columns.has(cell.c)) && other.cells.filter((cell) => columns.has(cell.c)).length >= columns.size / 3;
  const valueRows = following.filter(fits).length;
  if (row.texts.length < MIN_COLUMNS) return share === 1 && valueRows >= 2 && following.every((other) => other.values.length > 0);
  if (share >= CLEAR_HEADINGS) return valueRows >= 1 || (share >= 0.8 && below.cells.length >= MIN_COLUMNS);
  // Unknown vocabulary: rely on a regular block of at least two rows with numbers.
  return valueRows >= 2 && following.slice(0, 2).every((other) => other.cells.filter((cell) => columns.has(cell.c)).length >= columns.size * 0.7);
}

// ---- Collecting rows -------------------------------------------------------------

interface Body {
  data: Row[];
  total: Row | null;
  /** Index of the first row after the table. */
  end: number;
}

function collectBody(rows: Row[], header: number): Body {
  const data: Row[] = [];
  const totals: Array<TotalRow<Row>> = [];
  /** Sums of the data rows so far, by column. */
  const sums = new Map<number, number>();
  let end = header + 1;
  for (let i = header + 1; i < rows.length; i += 1) {
    const row = rows[i]!;
    const gap = row.row - rows[i - 1]!.row;
    const isTotal = isTotalRow(row, data.length, sums);
    if (gap > 2 || (gap === 2 && data.length > 0 && !isTotal)) break;
    if (isTotal) {
      totals.push({ row, label: row.texts.find((cell) => isTotalLabel(cell.w))?.w ?? '', position: data.length });
      end = i + 1;
      continue;
    }
    if (row.values.length === 0 && isHeaderRow(rows, i)) break;
    if (row.cells.length < 2) {
      // A lone text is a group heading when more data follows, otherwise a note.
      const following = rows[i + 1];
      if (!following || following.row - row.row > 1 || following.cells.length < 2) break;
      continue;
    }
    if (totals.length > 0 && row.texts.length === 0) break;
    if (/^(?:average|count|minimum|maximum|mean)\b/i.test(row.cells[0]!.w)) break;
    data.push(row);
    for (const { c, v } of row.values) if (typeof v === 'number') sums.set(c, (sums.get(c) ?? 0) + v);
    end = i + 1;
  }
  return { data, total: tableTotal(totals, data.length), end };
}

function isTotalRow(row: Row, dataRows: number, sums: Map<number, number>): boolean {
  if (row.values.length === 0) return false;
  if (row.texts.length > 0) return row.texts.length <= 2 && row.texts.some((cell) => isTotalLabel(cell.w));
  // Many schedules end with an unlabeled sum.
  const amounts = row.values.filter((cell) => typeof cell.v === 'number');
  const isSum = (cell: SheetCell) => /^(?:SUM|SUBTOTAL)\(/i.test(cell.f ?? '') || Math.abs((sums.get(cell.c) ?? 0) - Number(cell.v)) < 1;
  return dataRows > 1 && amounts.length > 0 && amounts.every(isSum);
}

// ---- Building the table ------------------------------------------------------------

function buildTable(
  doc: LoadedDocument,
  sheet: SheetData,
  rows: Row[],
  { header, previousEnd, data, total }: Body & { header: number; previousEnd: number },
  mergedCells: Map<string, SheetCell>,
): ExtractedTable {
  const headerRow = rows[header]!;
  const used = new Set([headerRow, ...data, ...(total ? [total] : [])].flatMap((row) => row.cells.map((cell) => cell.c)));
  const columns = [...used].sort((a, b) => a - b);
  const headers = headerTexts(rows, header, columns);

  const toCells = (row: Row) =>
    columns.map((column) => {
      const cell = row.cells.find((other) => other.c === column) ?? mergedCells.get(`${row.row}:${column}`);
      return cell ? toTableCell(doc, cell) : null;
    });
  const toRow = (row: Row) => ({ cells: toCells(row), ref: rowRef(doc, row) });

  const first = data[0]!.row;
  const last = data.at(-1)!.row;
  return {
    docId: doc.record.id,
    title: titleAbove(rows, header, previousEnd),
    where: `Sheet '${sheet.name}', ${first === last ? `row ${first}` : `rows ${first} to ${last}`}`,
    columns: headers.map((text, index) => ({ index, header: text })),
    rows: data.map(toRow),
    totals: total ? toRow(total) : null,
  };
}

/** Headings, completed by the row above when a heading runs over two rows or appears twice. */
function headerTexts(rows: Row[], header: number, columns: number[]): string[] {
  const own = rows[header]!;
  const above = rows[header - 1];
  const headings = columns.map((column) => own.cells.find((cell) => cell.c === column)?.w ?? '');
  if (!above || own.row - above.row !== 1 || above.values.length > 0 || above.texts.length < 2 || above.texts.some((cell) => cell.w.includes(':'))) return headings;

  const isRepeated = (heading: string) => headings.filter((other) => other === heading).length > 1;
  return headings.map((heading, index) => {
    const column = columns[index]!;
    const directlyAbove = above.cells.find((cell) => cell.c === column)?.w;
    const groupLabel = above.cells.findLast((cell) => cell.c <= column)?.w;
    if (!heading) return directlyAbove ?? '';
    return isRepeated(heading) && groupLabel ? `${groupLabel} ${heading}` : heading;
  });
}

function titleAbove(rows: Row[], header: number, previousEnd: number): string | null {
  const candidates = rows
    .slice(previousEnd, header)
    .filter((row) => rows[header]!.row - row.row <= TITLE_REACH && row.cells.length === 1 && row.texts.length === 1)
    .map((row) => row.texts[0]!.w)
    .toReversed();
  return candidates.find((text) => !text.includes(':')) ?? candidates[0] ?? null;
}

function toTableCell(doc: LoadedDocument, cell: SheetCell): TableCell {
  const { type, value } = typedCell(cell);
  return { text: cell.w, value: type === 'text' ? cell.w : value, ref: refForSpan(doc, cell.start!, cell.end!) };
}

/** The whole printed row, including its row number, so that it can be read on its own. */
function rowRef(doc: LoadedDocument, row: Row): SourceRef {
  const lineStart = doc.parsed.text.lastIndexOf('\n', row.cells[0]!.start!) + 1;
  return refForSpan(doc, lineStart, row.cells.at(-1)!.end!);
}

/** A location name merged over several rows belongs to each of them. Maps "row:column" to the cell that holds the value. */
function verticalMerges(sheet: SheetData): Map<string, SheetCell> {
  const covered = new Map<string, SheetCell>();
  for (const merge of sheet.merges ?? []) {
    const range = parseRange(merge);
    if (!range || range.bottom === range.top || range.bottom > sheet.rowCount) continue;
    const master = sheet.cells.find((cell) => cell.r === range.top && cell.c === range.left && cell.w);
    if (!master) continue;
    for (let row = range.top + 1; row <= range.bottom; row += 1) covered.set(`${row}:${range.left}`, master);
  }
  return covered;
}
