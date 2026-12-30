import ExcelJS from 'exceljs';
import type { Alignment, Border, Cell, Fill, Font, Worksheet } from 'exceljs';
import { SYNTHETIC_NOTICE } from '../notice';
import { houseColorHex } from '../pdf/colors';
import { printedCell } from './columns';
import type { CellValue, ColumnKind, ScheduleColumn } from './columns';
import type { ScheduleSheet } from './sheet';
import { setZipTimestamps } from './zip-timestamps';

interface Theme {
  sheetName: string;
  font: Partial<Font>;
  money: string;
  /** Empty rows between the titles and the table. */
  gap: number;
  header: 'filled' | 'shaded' | 'underlined';
  rowTotal: (cells: string[]) => string;
}

const sumOfRange = (cells: string[]): string => `SUM(${cells[0]}:${cells[cells.length - 1]})`;

const THEMES: Record<ScheduleSheet['layout'], Theme> = {
  standard: { sheetName: 'Statement of Values', font: { name: 'Calibri', size: 10 }, money: '"$"#,##0', gap: 1, header: 'filled', rowTotal: sumOfRange },
  broker_columns: { sheetName: 'SOV', font: { name: 'Arial', size: 9 }, money: '#,##0', gap: 1, header: 'shaded', rowTotal: sumOfRange },
  compact: { sheetName: 'Locations', font: { name: 'Calibri', size: 11 }, money: '"$"#,##0', gap: 0, header: 'underlined', rowTotal: (cells) => cells.join('+') },
};

const ALIGNMENT: Record<ColumnKind, Alignment['horizontal']> = { text: 'left', money: 'right', count: 'center', year: 'center', miles: 'center' };
const THIN: Partial<Border> = { style: 'thin', color: { argb: 'FFC3CCD1' } };
const MEDIUM: Partial<Border> = { style: 'medium', color: { argb: 'FF1B2328' } };
/** In characters. Longer text wraps. */
const WIDEST_COLUMN = 60;

export async function renderWorkbook(sheet: ScheduleSheet): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const date = new Date(`${sheet.date}T15:00:00Z`);
  workbook.creator = sheet.broker;
  workbook.lastModifiedBy = sheet.broker;
  workbook.created = date;
  workbook.modified = date;

  addSchedule(workbook, sheet);
  if (sheet.notes.length > 0) addNotes(workbook, sheet.notes, THEMES[sheet.layout].font);
  return setZipTimestamps(new Uint8Array(await workbook.xlsx.writeBuffer()), date);
}

function addSchedule(workbook: ExcelJS.Workbook, sheet: ScheduleSheet): void {
  const theme = THEMES[sheet.layout];
  const headerRow = sheet.titles.length + theme.gap + 1;
  const firstRow = headerRow + 1;
  const totalRow = firstRow + sheet.rows.length;
  const worksheet = workbook.addWorksheet(theme.sheetName, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: headerRow }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${headerRow}:${headerRow}` },
    headerFooter: { oddFooter: `&L&8${SYNTHETIC_NOTICE}&R&8Page &P of &N` },
  });
  sheet.columns.forEach((column, index) => {
    worksheet.getColumn(index + 1).width = fittedWidth(column, [...sheet.rows, sheet.totals].map((row) => row[index] ?? null));
  });

  // Viewers differ on which of two neighbors draws the line between them, and some draw a black line on a side
  // that a border leaves out. So every cell names all four sides, and neighbors name the same line.
  const lineAbove = (row: number) => (row === totalRow || (row === firstRow && theme.header === 'underlined') ? MEDIUM : THIN);
  const borderIn = (row: number) => ({ left: THIN, right: THIN, top: lineAbove(row), bottom: lineAbove(row + 1) });

  sheet.titles.forEach((title, index) => {
    const cell = worksheet.getCell(index + 1, 1);
    cell.value = title;
    cell.font = { ...theme.font, size: index === 0 ? 14 : theme.font.size, bold: index < 2 };
  });

  sheet.columns.forEach((column, index) => {
    const cell = worksheet.getCell(headerRow, index + 1);
    cell.value = column.header;
    styleHeader(cell, theme, houseColorHex(sheet.broker));
    cell.border = borderIn(headerRow);
  });
  worksheet.getRow(headerRow).height = theme.header === 'underlined' ? 18 : 30;

  sheet.rows.forEach((values, rowIndex) => {
    values.forEach((value, index) => {
      const cell = worksheet.getCell(firstRow + rowIndex, index + 1);
      const column = sheet.columns[index]!;
      cell.value = column.sum
        ? { formula: theme.rowTotal(addressesInRow(worksheet, sheet, firstRow + rowIndex)), result: Number(value) }
        : value;
      styleBody(cell, column.kind, theme);
      if (column.sum) cell.font = { ...theme.font, bold: true };
      cell.border = borderIn(firstRow + rowIndex);
    });
  });

  sheet.totals.forEach((value, index) => {
    const cell = worksheet.getCell(totalRow, index + 1);
    const column = sheet.columns[index]!;
    const range = sumOfRange([worksheet.getCell(firstRow, index + 1).address, worksheet.getCell(totalRow - 1, index + 1).address]);
    const useFormula = (column.addend || (column.sum && !sheet.totalIsMisprinted)) && sheet.rows.length > 0;
    cell.value = useFormula ? { formula: range, result: Number(value) } : value;
    styleBody(cell, column.kind, theme);
    cell.font = { ...theme.font, bold: true };
    cell.border = borderIn(totalRow);
  });

  const notice = worksheet.getCell(totalRow + 2, 1);
  notice.value = SYNTHETIC_NOTICE;
  notice.font = { ...theme.font, size: 8, italic: true, color: { argb: 'FF7A868D' } };
}

/** Wide enough for every value, because a filled neighbor cuts off text that runs over. */
function fittedWidth({ width, kind }: ScheduleColumn, values: CellValue[]): number {
  const longest = Math.max(...values.map((value) => printedCell(value, kind).length));
  return Math.min(Math.max(width, longest + 2), WIDEST_COLUMN);
}

function addressesInRow(worksheet: Worksheet, sheet: ScheduleSheet, row: number): string[] {
  return sheet.columns.flatMap((column, index) => (column.addend ? [worksheet.getCell(row, index + 1).address] : []));
}

function styleHeader(cell: Cell, theme: Theme, houseColor: string): void {
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cell.font = { ...theme.font, bold: true };
  if (theme.header === 'filled') {
    cell.fill = solid(houseColor);
    cell.font = { ...cell.font, color: { argb: 'FFFFFFFF' } };
  } else if (theme.header === 'shaded') {
    cell.fill = solid('#DDE3E6');
  }
}

const solid = (color: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${color.slice(1)}` } });

function styleBody(cell: Cell, kind: ColumnKind, theme: Theme): void {
  cell.font = theme.font;
  cell.alignment = { horizontal: ALIGNMENT[kind], vertical: 'middle', wrapText: kind === 'text' };
  if (kind === 'money') cell.numFmt = theme.money;
  else if (kind === 'count') cell.numFmt = '#,##0';
}

function addNotes(workbook: ExcelJS.Workbook, notes: string[], font: Partial<Font>): void {
  const worksheet = workbook.addWorksheet('Notes');
  worksheet.getColumn(1).width = 110;
  ['Notes', ...notes, SYNTHETIC_NOTICE].forEach((note, index) => {
    const cell = worksheet.getCell(index + 1, 1);
    cell.value = note;
    cell.font = { ...font, bold: index === 0 };
    cell.alignment = { wrapText: true, vertical: 'top' };
  });
}
