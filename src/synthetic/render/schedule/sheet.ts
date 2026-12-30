/** The content of a schedule of values, independent of the file format that carries it. */
import type { Scenario, ScenarioLocation, ScenarioSchedule } from '../../types';
import { totalInsuredValue } from '../values';
import { scheduleColumns } from './columns';
import type { CellValue, ScheduleColumn } from './columns';

export interface ScheduleSheet {
  layout: ScenarioSchedule['layout'];
  broker: string;
  /** Lines printed above the table. */
  titles: string[];
  columns: ScheduleColumn[];
  rows: CellValue[][];
  /** One label, a sum under each value column and the grand total. */
  totals: CellValue[];
  /** True when the scenario misprints the grand total, which rules out a formula for it. */
  totalIsMisprinted: boolean;
  /** Remarks the broker adds next to the table. */
  notes: string[];
  /** ISO date stored in the file properties. */
  date: string;
}

export function buildSheet(
  scenario: Scenario,
  schedule: ScenarioSchedule,
  options: { locations: readonly ScenarioLocation[]; date: string; revised: boolean },
): ScheduleSheet {
  const { locations, date, revised } = options;
  const columns = scheduleColumns(schedule, locations);
  const rows = locations.map((location, index) => columns.map((column) => column.value(location, index)));
  const labelColumn = columns.findIndex((column) => column.kind === 'text');
  const totals = columns.map((column, position): CellValue => {
    if (position === labelColumn) return 'Total';
    if (column.sum) return schedule.printedTotal ?? totalInsuredValue(locations);
    if (column.addend) return rows.reduce((total, row) => total + Number(row[position]), 0);
    return null;
  });
  return {
    layout: schedule.layout,
    broker: scenario.broker.company,
    titles: titles(scenario, schedule.layout, revised),
    columns,
    rows,
    totals,
    totalIsMisprinted: schedule.printedTotal !== undefined && schedule.printedTotal !== totalInsuredValue(locations),
    notes: schedule.layout === 'broker_columns' ? notes(scenario, rows) : [],
    date,
  };
}

function notes({ coverage }: Scenario, rows: readonly CellValue[][]): string[] {
  const remarks = [
    `Valuation basis: ${coverage.valuation}. All amounts are in US dollars.`,
    'Bldg RCV is the building value. BPP / Contents includes stock and equipment. BI & EE is twelve months of business income and extra expense.',
    'TIV is the sum of the three values for each location.',
  ];
  if (rows.some((row) => row.includes(null))) remarks.push('Cells left blank were not confirmed when this schedule was prepared.');
  return remarks;
}

function titles({ insured, broker, coverage }: Scenario, layout: ScenarioSchedule['layout'], revised: boolean): string[] {
  switch (layout) {
    case 'standard':
      return [
        revised ? 'Statement of Values (revised)' : 'Statement of Values',
        insured.legalName,
        `Prepared by ${broker.company}. Valuation basis: ${coverage.valuation}.`,
      ];
    case 'broker_columns': return [`${insured.legalName}: ${revised ? 'revised property schedule' : 'property schedule'}`];
    case 'compact': return [`${insured.legalName}, ${revised ? 'updated locations and values' : 'locations and values'}`];
  }
}
