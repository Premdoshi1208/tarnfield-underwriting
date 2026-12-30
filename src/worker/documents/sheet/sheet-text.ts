import type { SheetCell, SheetData } from '../../../shared/domain';
import { columnName } from './cell-address';

/** Cells of a sheet by row, top to bottom and left to right. */
export function rowsOf(sheet: SheetData): Array<{ row: number; cells: SheetCell[] }> {
  const rows = new Map<number, SheetCell[]>();
  for (const cell of sheet.cells) {
    const cells = rows.get(cell.r);
    if (cells) cells.push(cell);
    else rows.set(cell.r, [cell]);
  }
  return [...rows].sort(([a], [b]) => a - b).map(([row, cells]) => ({ row, cells: cells.sort((a, b) => a.c - b.c) }));
}

/**
 * Canonical text of a workbook, one line per row:
 *
 *   Sheet: SOV
 *   Row 5 | A: Dayton | B: 1180 Webster Street | F: $4,100,000
 *
 * Records on every cell where its displayed text sits.
 */
export function renderSheets(sheets: SheetData[]): string {
  let text = '';
  for (const sheet of sheets) {
    text += `${text ? '\n\n' : ''}Sheet: ${sheet.name}`;
    for (const { row, cells } of rowsOf(sheet)) {
      const shown = cells.filter((cell) => cell.w);
      if (shown.length === 0) continue;
      text += `\nRow ${row}`;
      for (const cell of shown) {
        text += ` | ${columnName(cell.c)}: `;
        cell.start = text.length;
        text += cell.w;
        cell.end = text.length;
      }
    }
  }
  return text;
}
