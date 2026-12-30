import { SYNTHETIC_NOTICE } from '../notice';
import type { CellValue } from './columns';
import type { ScheduleSheet } from './sheet';

/** The same rows a spreadsheet would hold, saved as comma-separated values. */
export function renderCsv({ titles, columns, rows, totals }: ScheduleSheet): Uint8Array {
  const lines: CellValue[][] = [
    ...titles.map((title) => [title]),
    columns.map((column) => column.header),
    ...rows,
    totals,
    [],
    [SYNTHETIC_NOTICE],
  ];
  return new TextEncoder().encode(lines.map((line) => `${line.map(encodeCell).join(',')}\r\n`).join(''));
}

function encodeCell(value: CellValue): string {
  const text = value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
