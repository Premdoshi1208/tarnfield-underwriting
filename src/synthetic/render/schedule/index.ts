import type { Scenario, ScenarioLocation, ScenarioSchedule } from '../../types';
import { renderCsv } from './csv';
import { renderSchedulePdf } from './pdf';
import { buildSheet } from './sheet';
import type { ScheduleSheet } from './sheet';
import { renderWorkbook } from './workbook';

const FORMATS: Record<ScenarioSchedule['format'], { mime: string; render: (sheet: ScheduleSheet) => Uint8Array | Promise<Uint8Array> }> = {
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', render: renderWorkbook },
  csv: { mime: 'text/csv', render: renderCsv },
  pdf: { mime: 'application/pdf', render: renderSchedulePdf },
};

export async function renderSchedule(
  scenario: Scenario,
  schedule: ScenarioSchedule,
  options: { locations: readonly ScenarioLocation[]; date: string; revised: boolean },
): Promise<{ mime: string; bytes: Uint8Array }> {
  const { mime, render } = FORMATS[schedule.format];
  return { mime, bytes: await render(buildSheet(scenario, schedule, options)) };
}
