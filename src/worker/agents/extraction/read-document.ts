/** Reads one document in the way that suits its class. */
import type { CaseDocument } from '../case/case-documents';
import type { StepContext } from '../run/step-context';
import type { FieldGroup } from './application-groups';
import { APPLICATION_GROUPS } from './application-groups';
import { checkValues } from './check-values';
import { FACTS } from './fact-catalog';
import type { LossRunReading } from './loss-runs/read-loss-run';
import { readLossRun } from './loss-runs/read-loss-run';
import { completeStatements, mostProbable, readPrintedValues } from './printed-values';
import { joinParts, readProtections } from './protections';
import { readFields } from './read-fields';
import { relevantText } from './relevant-text';
import type { Schedule } from './schedule/read-schedule';
import { readSchedule } from './schedule/read-schedule';
import type { Reading } from './statement';

export interface DocumentContents extends Reading {
  schedule: Schedule | null;
  losses: Pick<LossRunReading, 'claims' | 'periods'>;
  /** False when a model did not answer or the file has no readable text. What is not here can then still be in the document. */
  isComplete: boolean;
}

const labelsOf = ({ properties }: FieldGroup): string[][] => Object.values(properties).map((key) => FACTS[key].printedAs);

export async function readDocument(document: CaseDocument, context: StepContext): Promise<DocumentContents> {
  const { models, tools } = context;
  let isComplete = true;
  const attempt = <T>(work: () => Promise<T>, instead: T): Promise<T> => context.attempt(work, () => {
    isComplete = false;
    return instead;
  });
  const contents = (found: Partial<DocumentContents>): DocumentContents => ({ document, statements: [], schedule: null, losses: { claims: [], periods: [] }, ...found, isComplete });

  const { text } = document.parsed;
  if (text.trim() === '') return { ...contents({}), isComplete: false };
  switch (document.docClass) {
    case 'application': {
      const printed = readPrintedValues(document);
      const [protections, ...groups] = await Promise.all([
        attempt(() => readProtections(document, models), { statements: [], passages: '' }),
        ...APPLICATION_GROUPS.map((group) => attempt(() => readFields(document, group, relevantText(text, labelsOf(group)), models), printed.filter(({ key }) => Object.values(group.properties).includes(key)))),
      ]);
      const statements = completeStatements([...groups.flat(), ...protections.statements], printed);
      return contents({ statements: joinParts(mostProbable(await context.attempt(() => checkValues(document, statements, models), () => statements))) });
    }
    case 'supporting':
    case 'broker_correspondence': {
      const { statements, passages } = await attempt(() => readProtections(document, models), { statements: [], passages: '' });
      return contents({ statements: joinParts(await context.attempt(() => checkValues(document, statements, models, passages), () => statements)) });
    }
    case 'schedule_of_values': {
      const tables = await tools.use('extract_spreadsheet_rows', { document: document.alias });
      const schedule = await context.attempt(() => readSchedule(document, tables, models), () => readSchedule(document, tables, null));
      isComplete = schedule.rows.length > 0;
      return contents({ schedule, statements: schedule.insured ? [schedule.insured] : [] });
    }
    case 'loss_run': {
      const { claims, periods, insured } = await attempt(() => readLossRun(document, context), { claims: [], periods: [], insured: null });
      return contents({ losses: { claims, periods }, statements: insured ? [insured] : [] });
    }
    default:
      return contents({});
  }
}
