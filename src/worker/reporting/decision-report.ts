/** The decision report: everything a compliance reviewer needs to follow one submission, on paper. */
import { PDFDocument } from 'pdf-lib';
import { Flow } from './pdf/flow';
import { decisionSection, issuesSection, rulesSection, suggestionSection } from './report/assessment';
import type { DecisionReportInput } from './report/context';
import { paintCover } from './report/cover';
import { activitySection, evidenceSection, integritySection, limitationsSection } from './report/record';
import { exposureSection, lossesSection, submissionSection } from './report/submission';

export type { DecisionReportInput } from './report/context';

const TITLE = 'Underwriting decision report';
const LETTERHEAD_TOP = 40;

/** The same input always gives the same bytes, so an export can be fingerprinted. */
export async function buildDecisionReport(input: DecisionReportInput): Promise<Uint8Array> {
  const { summary } = input.detail;
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.setTitle(`${TITLE}: ${summary.id}, ${summary.insured}`, { showInWindowTitleBar: true });
  pdf.setSubject('Demonstration with synthetic data. Not a certified record.');
  pdf.setAuthor(`${input.generatedBy.name}, ${input.generatedBy.title}`);
  pdf.setCreator('Tarnfield Underwriting Intelligence');
  pdf.setProducer('Tarnfield Underwriting Intelligence');
  pdf.setLanguage('en-US');
  pdf.setCreationDate(new Date(input.generatedAt));
  pdf.setModificationDate(new Date(input.generatedAt));

  const flow = await Flow.create(pdf, { title: TITLE, reference: `${summary.id}, ${summary.insured}`, footer: 'Synthetic demonstration data. Not a certified record.' }, LETTERHEAD_TOP);
  paintCover(flow, input);
  submissionSection(flow, input);
  exposureSection(flow, input);
  lossesSection(flow, input);
  issuesSection(flow, input);
  rulesSection(flow, input);
  suggestionSection(flow, input);
  decisionSection(flow, input);
  evidenceSection(flow, input);
  activitySection(flow, input);
  integritySection(flow, input);
  limitationsSection(flow);
  return flow.finish();
}
