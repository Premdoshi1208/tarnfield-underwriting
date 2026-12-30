/** Turns the rows of a schedule into locations. Every value comes from one cell. */
import type { LocationField, LocationRow, SourceRef } from '../../../../shared/domain';
import { parseCount, parseMoney } from '../../../../shared/format';
import { deriveIsoClass, parseAlarm, parseSprinklers, stateCode } from '../../../analysis';
import { foldWords, isBlank } from '../../../analysis/text';
import type { ExtractedTable, TableCell } from '../../../contracts';
import { oneLine } from '../../run/prompt';
import type { Column, ColumnMap } from './columns';

const VALUES = ['building', 'contents', 'businessIncome', 'total'] as const;

/** A table of locations says where something is and what it is worth. Notes and summaries do not. */
export const isLocationTable = ({ columns }: ColumnMap): boolean => Boolean(columns.address ?? columns.name ?? columns.city) && VALUES.some((column) => columns[column] !== undefined);

/** Without ids and numbers, which depend on the other tables. */
export type LocationDraft = Omit<LocationRow, 'id' | 'number'>;

export function readRows(table: ExtractedTable, map: ColumnMap): LocationDraft[] {
  const rows = table.rows.flatMap(({ cells }) => readRow(cells, map) ?? []);
  // Parts that add up to the printed total in every row prove which columns they are. No opinion of a model is needed then.
  const isProven = rows.length > 0 && rows.every((row) => row.statedTotal !== null && row.statedTotal === row.computedTotal);
  const confidence = isProven ? null : Math.min(...VALUES.flatMap((column) => map.columns[column]?.probability ?? []));
  return rows.map((row) => ({ ...row, confidence }));
}

function readRow(cells: Array<TableCell | null>, { columns }: ColumnMap): LocationDraft | null {
  const cell = (column: Column): TableCell | null => {
    const found = columns[column] ? cells[columns[column].index] : null;
    return found && !isBlank(found.text) ? found : null;
  };
  const text = (column: Column): string | null => {
    const found = cell(column);
    return found && oneLine(found.text);
  };
  const number = (column: Column, parse: (input: string) => number | null = parseMoney): number | null => {
    const found = cell(column);
    return found === null ? null : typeof found.value === 'number' ? found.value : parse(found.text);
  };
  const within = (value: number | null, least: number, most: number): number | null => (value !== null && value >= least && value <= most ? value : null);

  const place = splitPlace(text('address'), text('city'), text('state'), text('zip'));
  const [building, contents, businessIncome, statedTotal] = [number('building'), number('contents'), number('businessIncome'), number('total')];
  const parts = [building, contents, businessIncome].filter((part) => part !== null);
  if (place.address === null && text('name') === null && place.city === null) return null;
  if (parts.length === 0 && statedTotal === null && place.address === null) return null;

  const construction = text('construction');
  const printedClass = number('isoClass', parseCount);
  const refs: Partial<Record<LocationField, SourceRef | undefined>> = {
    name: cell('name')?.ref, address: (cell('address') ?? cell('city'))?.ref, building: cell('building')?.ref, contents: cell('contents')?.ref, businessIncome: cell('businessIncome')?.ref,
    statedTotal: cell('total')?.ref, construction: (cell('construction') ?? cell('isoClass'))?.ref, yearBuilt: cell('yearBuilt')?.ref, stories: cell('stories')?.ref, squareFeet: cell('squareFeet')?.ref,
    occupancy: cell('occupancy')?.ref, sprinklers: cell('sprinklers')?.ref, alarm: cell('alarm')?.ref, coastMiles: cell('coastMiles')?.ref, floodZone: cell('floodZone')?.ref, roofYear: cell('roofYear')?.ref,
  };
  const year = (column: Column) => within(number(column, parseCount), 1700, 2100);
  return {
    name: text('name'), ...place, building, contents, businessIncome, statedTotal,
    computedTotal: parts.reduce((sum, part) => sum + part, 0),
    construction,
    isoClass: (within(printedClass, 1, 6) as LocationRow['isoClass']) ?? deriveIsoClass(construction),
    yearBuilt: year('yearBuilt'), stories: number('stories'), squareFeet: number('squareFeet', parseCount), occupancy: text('occupancy'),
    sprinklers: parseSprinklers(text('sprinklers')), alarm: parseAlarm(text('alarm')) ?? text('alarm'), coastMiles: number('coastMiles'), floodZone: text('floodZone'), roofYear: year('roofYear'),
    sources: Object.fromEntries(Object.entries(refs).filter(([, ref]) => ref !== undefined)),
    confidence: null,
  };
}

/** Schedules print the place in one column, two or four, or repeat the city next to the full address. "88 Cumberland Wharf Street, Charleston, SC 29401" becomes its parts. */
export function splitPlace(address: string | null, city: string | null, state: string | null, zip: string | null): Pick<LocationRow, 'address' | 'city' | 'state' | 'zip'> {
  const own = { address, city, state: stateCode(state) ?? state, zip };
  if (city !== null && state === null) {
    const [, town, code] = /^(.+?),?\s+([A-Za-z.]{2,})$/.exec(city) ?? [];
    if (town && stateCode(code)) return { ...own, city: town, state: stateCode(code) };
  }
  if (address === null || (city !== null && own.state !== null)) return own;
  const [, street, town, code, digits] = /^(.+),\s*([^,]+),\s*([A-Za-z. ]+?)\.?(?:\s+(\d{5}(?:-\d{4})?))?$/.exec(address) ?? [];
  const found = stateCode(code);
  if (!street || !town || !found) return own;
  const isRepeated = city === null || foldWords(city) === foldWords(town);
  return { address: isRepeated ? street : address, city: city ?? town, state: found, zip: zip ?? digits ?? null };
}
