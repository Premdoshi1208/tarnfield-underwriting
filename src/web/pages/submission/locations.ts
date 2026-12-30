import type { LocationRow } from '../../../shared/domain';

export const locationName = (row: LocationRow): string => row.name ?? `Location ${row.number}`;

/** What a location adds to the schedule total: the sum of its values, or else the total printed on its row. Null when the schedule states neither. */
export const locationValue = (row: LocationRow): number | null => [row.computedTotal, row.statedTotal].find((amount) => amount !== null && amount > 0) ?? null;

/** The total printed on a row, when it is not the sum of the values next to it. One of them was then misread or misprinted. */
export const misprintedTotal = (row: LocationRow): number | null =>
  row.statedTotal !== null && row.computedTotal > 0 && Math.abs(row.statedTotal - row.computedTotal) > 1 ? row.statedTotal : null;
