import ExcelJS from 'exceljs';
import type { ParsedDocument, SheetCell, SheetData } from '../../../shared/domain';
import { ParseFailure } from '../parse-failure';
import { TextMeter } from '../text-meter';
import { cellAddress, columnName } from './cell-address';
import { displayDate, displayNumber, isDateFormat, serialFromDate, showsTimeOnly } from './number-format';
import { renderSheets } from './sheet-text';
import { openWorkbookArchive, type SheetEntry } from './workbook-archive';

/** Excel's default width, in characters. */
const DEFAULT_COLUMN_WIDTH = 8.43;

export async function parseXlsx(bytes: Uint8Array): Promise<ParsedDocument> {
  const { slim, sheets: entries } = openWorkbookArchive(bytes);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(slim.buffer as ArrayBuffer);
  } catch {
    throw new ParseFailure('malformed', 'The workbook is damaged and cannot be opened. Ask for a new copy.');
  }

  const warnings: string[] = [];
  const meter = new TextMeter();
  const sheets = entries.map((entry) => {
    const worksheet = workbook.getWorksheet(entry.id);
    const sheet = worksheet ? readSheet(worksheet, entry, meter) : { name: entry.name, rowCount: 0, colCount: 0, cells: [] };
    if (worksheet) warnings.push(...warningsFor(worksheet, entry, sheet));
    return sheet;
  });
  const text = renderSheets(sheets);
  if (!sheets.some((sheet) => sheet.cells.length > 0)) throw new ParseFailure('empty', 'The workbook has no filled cells.');
  return { text, quality: 'native', sheets, warnings };
}

function readSheet(worksheet: ExcelJS.Worksheet, entry: SheetEntry, meter: TextMeter): SheetData {
  const cells: SheetCell[] = [];
  worksheet.eachRow((row, r) => {
    row.eachCell((cell, c) => {
      const content = readContent(cell);
      if (!content) return;
      meter.add(content.w);
      const formula = cell.formula as string | undefined;
      cells.push({ a: cellAddress(r, c), r, c, ...content, ...(formula ? { f: formula } : {}), ...(cell.font?.bold ? { bold: true } : {}) });
    });
  });
  const colCount = cells.reduce((max, cell) => Math.max(max, cell.c), 0);
  const defaultWidth = worksheet.properties.defaultColWidth ?? DEFAULT_COLUMN_WIDTH;
  return {
    name: entry.name,
    rowCount: cells.reduce((max, cell) => Math.max(max, cell.r), 0),
    colCount,
    cells,
    ...(entry.merges.length > 0 ? { merges: entry.merges } : {}),
    colWidths: Array.from({ length: colCount }, (_, index) => Math.round((worksheet.getColumn(index + 1).width ?? defaultWidth) * 100) / 100),
  };
}

// ---- Cell contents -----------------------------------------------------------

type Scalar = string | number | boolean | Date | { error: string } | null;

function readContent(cell: ExcelJS.Cell): Pick<SheetCell, 'v' | 'w'> | null {
  const { value } = cell;
  if (value === null || value === undefined) return null;
  const isFormula = typeof value === 'object' && ('formula' in value || 'sharedFormula' in value);
  const scalar = isFormula ? toScalar(cell.result) : toScalar(value);
  const format = cell.numFmt ?? 'General';

  if (scalar === null) return isFormula ? { v: null, w: '' } : null;
  if (scalar === '') return null;
  if (typeof scalar === 'number') return { v: scalar, w: displayNumber(scalar, format) };
  if (typeof scalar === 'boolean') return { v: scalar, w: scalar ? 'TRUE' : 'FALSE' };
  if (typeof scalar === 'string') {
    const text = singleLine(scalar);
    return text || isFormula ? { v: scalar, w: text } : null;
  }
  if (scalar instanceof Date) return dateContent(scalar, format);
  return { v: null, w: scalar.error };
}

function toScalar(value: ExcelJS.CellValue | object | undefined): Scalar {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || value instanceof Date) return value;
  if ('error' in value) return { error: String(value.error) };
  if ('richText' in value) return (value.richText as ExcelJS.RichText[]).map((part) => part.text).join('');
  return 'text' in value ? toScalar(value.text as ExcelJS.CellValue) : null;
}

function dateContent(date: Date, format: string): Pick<SheetCell, 'v' | 'w'> | null {
  if (Number.isNaN(date.getTime())) return { v: null, w: '' };
  // ExcelJS takes formats such as 0.0,,\M for dates because of the letter.
  if (!isDateFormat(format)) {
    const number = Number(serialFromDate(date).toPrecision(12));
    return { v: number, w: displayNumber(number, format) };
  }
  const shown = displayDate(date, format);
  if (showsTimeOnly(format)) return { v: shown, w: shown };
  const iso = date.toISOString();
  const showsTime = /h/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, ''));
  return { v: showsTime ? iso.slice(0, 19) : iso.slice(0, 10), w: shown };
}

/** Cells may hold line breaks, which would tear the row apart in canonical text. Excel stores some as _x000D_. */
function singleLine(text: string): string {
  return text.replace(/_x([0-9A-F]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16))).replace(/\s+/g, ' ').trim();
}

// ---- Warnings -----------------------------------------------------------------

function warningsFor(worksheet: ExcelJS.Worksheet, entry: SheetEntry, sheet: SheetData): string[] {
  const warnings: string[] = [];
  const name = `Sheet '${entry.name}'`;
  if (entry.hidden) warnings.push(`${name} is hidden in the workbook. Its values were read.`);

  const hiddenRows = [...new Set(sheet.cells.map((cell) => cell.r))].filter((row) => worksheet.getRow(row).hidden);
  if (hiddenRows.length > 0) warnings.push(`${name} has hidden rows: ${listRuns(hiddenRows, String)}. Their values were read.`);
  const hiddenColumns = [...new Set(sheet.cells.map((cell) => cell.c))].sort((a, b) => a - b).filter((column) => worksheet.getColumn(column).hidden);
  if (hiddenColumns.length > 0) warnings.push(`${name} has hidden columns: ${listRuns(hiddenColumns, columnName)}. Their values were read.`);

  const broken = sheet.cells.filter((cell) => cell.v === null && cell.w).map((cell) => cell.a);
  if (broken.length > 0) warnings.push(`${name} shows an error instead of a value in ${listSome(broken)}.`);
  const uncalculated = sheet.cells.filter((cell) => cell.v === null && !cell.w).map((cell) => cell.a);
  if (uncalculated.length > 0) warnings.push(`${name} has formulas without a saved result in ${listSome(uncalculated)}. Open the workbook in Excel, save it and send it again.`);
  return warnings;
}

function listSome(addresses: string[]): string {
  const shown = addresses.slice(0, 5).join(', ');
  return addresses.length > 5 ? `${shown} and ${addresses.length - 5} more cells` : shown;
}

/** "3, 7 to 9" for [3, 7, 8, 9]. */
function listRuns(numbers: number[], label: (value: number) => string): string {
  const runs: Array<[number, number]> = [];
  for (const number of numbers) {
    const last = runs.at(-1);
    if (last && number === last[1] + 1) last[1] = number;
    else runs.push([number, number]);
  }
  return runs.map(([from, to]) => (from === to ? label(from) : `${label(from)} to ${label(to)}`)).join(', ');
}
