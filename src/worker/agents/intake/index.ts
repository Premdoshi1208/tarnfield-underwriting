/** Agent 1: what arrived, from whom, and whether Tarnfield has seen it before. */
import type { DocClassification, DuplicateCandidate, PolicyMatch, SourceRef } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import type { IssueContext } from '../../analysis';
import { joinNames } from '../../analysis/text';
import type { CaseDocument } from '../case/case-documents';
import { DOC_CLASS_NAME } from '../case/case-documents';
import type { Reading } from '../extraction/statement';
import type { StepContext } from '../run/step-context';
import type { StepReport } from '../run/tracker';
import type { Screening } from './classify-documents';
import { guessClass, locateOrders, screenDocument, settleApplications } from './classify-documents';
import { readEmail } from './read-email';

export interface IntakeReport extends StepReport {
  /** The documents, now with their class. */
  documents: CaseDocument[];
  classifications: Record<string, DocClassification>;
  /** Some classes come from the file name and heading, because no model looked at the document. */
  hasGuessedClasses: boolean;
  embeddedInstructions: NonNullable<IssueContext['embeddedInstructions']>;
  /** What the broker says in messages. */
  readings: Reading[];
  duplicates: DuplicateCandidate[];
  policyMatches: PolicyMatch[];
}

export async function runIntake(received: CaseDocument[], { models, tools, attempt }: StepContext): Promise<IntakeReport> {
  const looked = await Promise.all(received.map(async (document) => {
    const { classification, ordersProbability } = await attempt((): Promise<Screening> => screenDocument(document, models), () => ({ classification: guessClass(document), ordersProbability: null }));
    const passage = await attempt((): Promise<SourceRef | null> => locateOrders(document, ordersProbability, models), () => null);
    return { document, classification, ordersProbability, passage };
  }));
  const settled = settleApplications(looked.map(({ classification }) => classification));
  const screened = looked.map((each, index) => ({ ...each, classification: settled[index]!, document: { ...each.document, docClass: settled[index]!.docClass } }));

  const documents = screened.map(({ document }) => document);
  const messages = documents.filter(({ docClass }) => docClass === 'broker_correspondence');
  const readings = await Promise.all(messages.map(async (document): Promise<Reading> => ({ document, statements: await attempt(() => readEmail(document, models), () => []) })));

  const statements = readings.flatMap((reading) => reading.statements);
  const insured = statements.find(({ key }) => key === 'named_insured')?.value;
  const effectiveDate = statements.find(({ key }) => key === 'effective_date')?.value;
  const [duplicates, existing] = insured === undefined ? [[], []] : await Promise.all([
    tools.use('find_similar_submissions', { insured: String(insured), ...(effectiveDate === undefined ? {} : { effective_date: String(effectiveDate) }) }),
    tools.use('lookup_existing_policy', { insured: String(insured) }),
  ]);

  const policyMatches = existing ?? [];

  const passages = screened.flatMap(({ passage }) => passage ?? []);
  return {
    documents,
    classifications: Object.fromEntries(screened.map(({ document, classification }) => [document.record.id, classification])),
    hasGuessedClasses: screened.some(({ ordersProbability, classification }) => ordersProbability === null && classification.probability < 1),
    embeddedInstructions: screened.flatMap(({ document, ordersProbability, passage }) => (ordersProbability === null ? [] : [{ docId: document.record.id, probability: ordersProbability, ref: passage }])),
    readings, duplicates, policyMatches,
    summary: [
      `${describeContents(documents)}.`,
      duplicates.length > 0 ? `Another submission looks like the same risk: ${duplicates.map(({ insured: name, broker }) => `${name} from ${broker}`).join(', ')}.` : '',
      policyMatches.length > 0 ? `Tarnfield knows this insured: ${policyMatches.map(({ insured: name, status }) => `${name}, ${status.toLowerCase()}`).join('; ')}.` : '',
      passages.length > 0 ? `${passages[0]!.filename} contains text that addresses an automated reader.` : '',
    ].filter(Boolean).join(' '),
    handoff: `${plural(documents.length, 'classified document')} and ${plural(statements.length, 'value')} from ${messages.length === 1 ? 'the email' : `${messages.length} messages`}`,
    evidenceCount: statements.length + passages.length,
  };
}

/** "5 documents: broker email, application, schedule of values and 2 loss runs" */
function describeContents(documents: CaseDocument[]): string {
  const counts = new Map<string, number>();
  for (const { docClass } of documents) counts.set(DOC_CLASS_NAME[docClass ?? 'supporting'], (counts.get(DOC_CLASS_NAME[docClass ?? 'supporting']) ?? 0) + 1);
  const names = [...counts].map(([name, count]) => (count === 1 ? name : `${count} ${name === 'schedule of values' ? 'schedules of values' : `${name}s`}`));
  return `${plural(documents.length, 'document')}: ${joinNames(names)}`;
}
