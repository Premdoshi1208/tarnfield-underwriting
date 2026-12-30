/** 1 is A, 27 is AA. */
export function columnName(column: number): string {
  let name = '';
  for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

export function cellAddress(row: number, column: number): string {
  return `${columnName(column)}${row}`;
}

export interface CellRange {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** "B2:D4" or "B2". Returns null for anything else, such as whole columns. */
export function parseRange(range: string): CellRange | null {
  const match = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(range);
  if (!match) return null;
  const column = (name: string) => [...name].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
  const [, leftName, top, rightName, bottom] = match;
  return { top: Number(top), left: column(leftName!), bottom: Number(bottom ?? top), right: column(rightName ?? leftName!) };
}

/** "F7" for one cell, "A7:F7" for several. */
export function formatRange({ top, left, bottom, right }: CellRange): string {
  const first = cellAddress(top, left);
  const last = cellAddress(bottom, right);
  return first === last ? first : `${first}:${last}`;
}
