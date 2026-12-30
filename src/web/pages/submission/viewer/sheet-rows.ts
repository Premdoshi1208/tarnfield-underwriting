/** Which rows of a sheet are drawn. A sheet can reach down to row 1,048,576, so they never are all drawn at once. */
export const ROWS_AT_A_TIME = 400;
const ROWS_AROUND = 20;

export interface RowBlock { from: number; to: number }

/** The first rows up to the limit, and the surroundings of the marked row when that one is further down. */
export function rowBlocks(total: number, limit: number, marked: number | null): RowBlock[] {
  const start: RowBlock = { from: 1, to: Math.min(total, limit) };
  if (marked === null || marked <= start.to || marked > total) return [start];
  const around: RowBlock = { from: marked - ROWS_AROUND, to: Math.min(total, marked + ROWS_AROUND) };
  return around.from <= start.to + 1 ? [{ from: 1, to: around.to }] : [start, around];
}

export const rowsIn = (blocks: readonly RowBlock[]): number => blocks.reduce((sum, { from, to }) => sum + to - from + 1, 0);
