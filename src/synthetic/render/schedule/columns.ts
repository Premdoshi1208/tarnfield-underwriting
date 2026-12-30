/**
 * Column sets for schedules of values. A layout is a list of columns, and the
 * spreadsheet, CSV and PDF writers all work from the same list.
 */
import { formatMoney } from '../../../shared/format';
import type { ScenarioLocation, ScenarioSchedule } from '../../types';
import { addressLine, locationTotal } from '../values';

export type CellValue = string | number | null;

export type ColumnKind = 'text' | 'money' | 'count' | 'year' | 'miles';

export interface ScheduleColumn {
  header: string;
  kind: ColumnKind;
  /** Least width in characters, for spreadsheets. */
  width: number;
  value: (location: ScenarioLocation, index: number) => CellValue;
  /** Insured values that add up to the location total. */
  addend?: boolean;
  /** The location total itself. */
  sum?: boolean;
}

/** A cell the way a reader sees it. */
export function printedCell(value: CellValue, kind: ColumnKind): string {
  if (typeof value !== 'number') return value ?? '';
  if (kind === 'money') return formatMoney(value);
  return kind === 'year' ? String(value) : value.toLocaleString('en-US');
}

const YES_NO_INITIAL = { Yes: 'Y', No: 'N', Partial: 'Partial' } as const;

const STANDARD: ScheduleColumn[] = [
  { header: 'Loc #', kind: 'count', width: 6, value: (_, index) => index + 1 },
  { header: 'Location Name', kind: 'text', width: 24, value: (l) => l.name },
  { header: 'Street Address', kind: 'text', width: 27, value: (l) => l.street },
  { header: 'City', kind: 'text', width: 15, value: (l) => l.city },
  { header: 'State', kind: 'text', width: 7, value: (l) => l.state },
  { header: 'ZIP', kind: 'text', width: 8, value: (l) => l.zip },
  { header: 'Building Value', kind: 'money', width: 15, value: (l) => l.building, addend: true },
  { header: 'Contents Value', kind: 'money', width: 15, value: (l) => l.contents, addend: true },
  { header: 'Business Income', kind: 'money', width: 15, value: (l) => l.businessIncome, addend: true },
  { header: 'Total Insured Value', kind: 'money', width: 18, value: locationTotal, sum: true },
  { header: 'Construction', kind: 'text', width: 26, value: (l) => l.construction },
  { header: 'ISO Class', kind: 'count', width: 9, value: (l) => l.isoClass },
  { header: 'Year Built', kind: 'year', width: 9, value: (l) => l.yearBuilt },
  { header: 'Roof Year', kind: 'year', width: 9, value: (l) => l.roofYear ?? null },
  { header: 'Stories', kind: 'count', width: 8, value: (l) => l.stories },
  { header: 'Square Feet', kind: 'count', width: 11, value: (l) => l.squareFeet },
  { header: 'Occupancy', kind: 'text', width: 34, value: (l) => l.occupancy },
  { header: 'Sprinklered', kind: 'text', width: 11, value: (l) => l.sprinklers },
  { header: 'Alarm', kind: 'text', width: 15, value: (l) => l.alarm },
  { header: 'Miles to Coast', kind: 'miles', width: 9, value: (l) => l.coastMiles ?? null },
  { header: 'Flood Zone', kind: 'text', width: 8, value: (l) => l.floodZone ?? null },
];

/** The printed version of the standard schedule keeps each address in one cell to fit the page. */
const STANDARD_PRINTED: ScheduleColumn[] = [
  ...STANDARD.slice(0, 2),
  { header: 'Address', kind: 'text', width: 44, value: addressLine },
  ...STANDARD.slice(6),
];

const BROKER_COLUMNS: ScheduleColumn[] = [
  { header: 'Loc', kind: 'count', width: 5, value: (_, index) => index + 1 },
  { header: 'Property Address', kind: 'text', width: 44, value: addressLine },
  { header: 'Bldg / Site', kind: 'text', width: 24, value: (l) => l.name },
  { header: 'Use', kind: 'text', width: 34, value: (l) => l.occupancy },
  { header: 'Const.', kind: 'text', width: 32, value: (l) => `${l.construction} (ISO ${l.isoClass})` },
  { header: 'Yr Blt', kind: 'year', width: 7, value: (l) => l.yearBuilt },
  { header: 'Roof', kind: 'year', width: 7, value: (l) => l.roofYear ?? null },
  { header: '# Sty', kind: 'count', width: 6, value: (l) => l.stories },
  { header: 'Area (SF)', kind: 'count', width: 10, value: (l) => l.squareFeet },
  { header: 'Sprk', kind: 'text', width: 7, value: (l) => l.sprinklers && YES_NO_INITIAL[l.sprinklers] },
  { header: 'Alarm', kind: 'text', width: 15, value: (l) => l.alarm },
  { header: 'Dist. to coast (mi)', kind: 'miles', width: 10, value: (l) => l.coastMiles ?? null },
  { header: 'FEMA Zone', kind: 'text', width: 8, value: (l) => l.floodZone ?? null },
  { header: 'Bldg RCV', kind: 'money', width: 14, value: (l) => l.building, addend: true },
  { header: 'BPP / Contents', kind: 'money', width: 14, value: (l) => l.contents, addend: true },
  { header: 'BI & EE', kind: 'money', width: 13, value: (l) => l.businessIncome, addend: true },
  { header: 'TIV', kind: 'money', width: 15, value: locationTotal, sum: true },
];

const COMPACT: ScheduleColumn[] = [
  { header: 'No.', kind: 'count', width: 5, value: (_, index) => index + 1 },
  { header: 'Premises', kind: 'text', width: 24, value: (l) => l.name },
  { header: 'Street', kind: 'text', width: 27, value: (l) => l.street },
  { header: 'City, State', kind: 'text', width: 20, value: (l) => `${l.city}, ${l.state}` },
  { header: 'Building', kind: 'money', width: 13, value: (l) => l.building, addend: true },
  { header: 'Contents', kind: 'money', width: 13, value: (l) => l.contents, addend: true },
  { header: 'Bus. Income', kind: 'money', width: 13, value: (l) => l.businessIncome, addend: true },
  { header: 'Total Value', kind: 'money', width: 14, value: locationTotal, sum: true },
  { header: 'Construction', kind: 'text', width: 26, value: (l) => l.construction },
  { header: 'Built', kind: 'year', width: 7, value: (l) => l.yearBuilt },
  { header: 'Occupancy', kind: 'text', width: 34, value: (l) => l.occupancy },
  { header: 'Sprinklers', kind: 'text', width: 10, value: (l) => l.sprinklers },
];

/** Exposure columns that a short schedule only includes when there is something to say. */
const COMPACT_OPTIONAL: ScheduleColumn[] = [
  { header: 'Roof Yr', kind: 'year', width: 8, value: (l) => l.roofYear ?? null },
  { header: 'Coast (mi)', kind: 'miles', width: 10, value: (l) => l.coastMiles ?? null },
  { header: 'Flood', kind: 'text', width: 7, value: (l) => l.floodZone ?? null },
];

export function scheduleColumns({ layout, format }: ScenarioSchedule, locations: readonly ScenarioLocation[]): ScheduleColumn[] {
  switch (layout) {
    case 'standard': return format === 'pdf' ? STANDARD_PRINTED : STANDARD;
    case 'broker_columns': return BROKER_COLUMNS;
    case 'compact': return [...COMPACT, ...COMPACT_OPTIONAL.filter((column) => locations.some((location, index) => column.value(location, index) !== null))];
  }
}

