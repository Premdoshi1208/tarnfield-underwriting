/** Turns a scenario into the email and files a broker would actually send. */
import type {
  GeneratedFile, GeneratedPackage, Scenario, ScenarioApplication, ScenarioLocation, ScenarioLossRun, ScenarioSchedule, ScenarioSupporting,
} from '../types';
import { renderApplication } from './application';
import { renderLossRun } from './loss-run';
import { renderSchedule } from './schedule';
import { renderSupporting } from './supporting';
import { addYears } from './values';

const SUBMISSIONS_MAILBOX = 'submissions@tarnfield.example';
const PDF = 'application/pdf';

interface Attachments {
  application: ScenarioApplication | null;
  schedule: ScenarioSchedule | null;
  lossRuns: ScenarioLossRun[];
  supporting: ScenarioSupporting[];
  locations: ScenarioLocation[];
  /** Documents of the same kind that were already sent. */
  replaces: { application: boolean; schedule: boolean };
}

/** The original submission. Files are ordered application, schedule, loss runs, supporting documents. */
export async function buildPackage(scenario: Scenario): Promise<GeneratedPackage> {
  const { application, schedule, lossRuns, supporting, locations, email } = scenario;
  const files = await renderFiles(scenario, { application, schedule, lossRuns, supporting, locations, replaces: { application: false, schedule: false } });
  return envelope(scenario, email.subject, email.body, files);
}

/** The broker's answer to an information request, or null when the scenario has none. */
export async function buildReply(scenario: Scenario): Promise<GeneratedPackage | null> {
  const { reply } = scenario;
  if (!reply) return null;
  const files = await renderFiles(scenario, {
    application: reply.application ?? null,
    schedule: reply.schedule ?? null,
    lossRuns: reply.lossRuns ?? [],
    supporting: reply.supporting ?? [],
    locations: reply.locations ?? scenario.locations,
    replaces: { application: scenario.application !== null, schedule: scenario.schedule !== null },
  });
  return envelope(scenario, `Re: ${scenario.email.subject}`, reply.body, files);
}

function envelope({ id, broker }: Scenario, subject: string, body: string, files: GeneratedFile[]): GeneratedPackage {
  return {
    scenarioId: id,
    email: { from: broker.email, fromName: broker.contact, company: broker.company, to: SUBMISSIONS_MAILBOX, subject, body },
    files,
  };
}

async function renderFiles(scenario: Scenario, attachments: Attachments): Promise<GeneratedFile[]> {
  const { application, schedule, lossRuns, supporting, locations, replaces } = attachments;
  const date = preparedOn(scenario, attachments);
  const files: GeneratedFile[] = [];
  if (application) {
    const bytes = await renderApplication(scenario, application, { locations, date: application.signedDate ?? date, revised: replaces.application });
    files.push({ filename: application.filename, mime: PDF, bytes, docClass: 'application' });
  }
  if (schedule) {
    const { mime, bytes } = await renderSchedule(scenario, schedule, { locations, date, revised: replaces.schedule });
    files.push({ filename: schedule.filename, mime, bytes, docClass: 'schedule_of_values' });
  }
  for (const lossRun of lossRuns) {
    const bytes = await renderLossRun(scenario.insured.legalName, lossRun);
    files.push({ filename: lossRun.filename, mime: PDF, bytes, docClass: 'loss_run', ...(lossRun.scanned ? { scanned: true } : {}) });
  }
  for (const document of supporting) {
    const bytes = await renderSupporting(scenario.insured, document);
    files.push({ filename: document.filename, mime: PDF, bytes, docClass: 'supporting' });
  }
  return files;
}

/** Date stored in files that carry none of their own: the latest date found elsewhere in the package. */
function preparedOn(scenario: Scenario, { application, lossRuns, supporting }: Attachments): string {
  const dates = [application?.signedDate, scenario.application?.signedDate, ...lossRuns.map((run) => run.valuation), ...supporting.map((document) => document.date)];
  const known = dates.filter((date): date is string => Boolean(date)).sort();
  return known[known.length - 1] ?? addYears(scenario.coverage.effective, -1);
}
