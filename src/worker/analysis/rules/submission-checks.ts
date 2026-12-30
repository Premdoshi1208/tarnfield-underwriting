/** Is the submission complete, consistent and ours to work on? */
import { daysBetween, formatDate, plural } from '../../../shared/format';
import { printDay } from '../calendar';
import { hasDocument } from '../case-review';
import { dayFact, factOf, hasAnswer } from '../facts';
import { listParam } from '../guide-params';
import { isSameInsuredName } from '../names';
import { compareTiv, exceedsTolerance } from '../reconcile';
import { formatPercent, joinNames } from '../text';
import type { Check, CheckResult } from './check';
import { amountInput, money, undetermined, withNumbers } from './check';

const nameOf = (docClass: string): string => docClass.replace(/_/g, ' ');
/** "application, schedule of values or loss run" */
const anyOf = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);

export const requiredDocuments: Check = ({ rule, file, issues }) => {
  const required = listParam(rule, 'documents');
  if (required.length === 0) return undetermined('The guide does not name any documents for this rule.');
  const missing = required.filter((docClass) => !hasDocument(file, docClass));
  const unreadable = issues.filter((issue) => issue.code === 'unreadable_document' && issue.severity === 'blocking')
    .map((issue) => file.documents.find((document) => issue.id.endsWith(`:${document.id}`))?.filename ?? 'A document');
  const signature = factOf(file, 'application_signed_date');
  const signed = hasAnswer(signature) ? printDay(String(signature!.value)) : null;

  const problems = [
    missing.length > 0 ? `No ${anyOf(missing.map(nameOf))} is on file.` : '',
    unreadable.length > 0 ? `${joinNames(unreadable)} cannot be read.` : '',
    required.includes('application') && hasDocument(file, 'application') && signed === null ? 'The application shows no signature date.' : '',
  ].filter(Boolean);
  const found = {
    inputs: { Required: joinNames(required.map(nameOf)), 'On file': joinNames(required.filter((docClass) => !missing.includes(docClass)).map(nameOf)) || 'None' },
    factIds: required.includes('application') ? [signature?.id] : [], evidence: signature?.sources ?? [],
  };
  return problems.length > 0
    ? { ...found, outcome: 'triggered', explanation: problems.join(' ') }
    : { ...found, outcome: 'satisfied', explanation: `The ${joinNames(required.map(nameOf))} are on file${required.includes('application') ? ` and the application was signed on ${signed}` : ''}.` };
};

export const valuesReconcile = withNumbers(['percent'], ({ percent }, { file }): CheckResult => {
  const comparison = compareTiv(file.totals);
  const declared = factOf(file, 'declared_tiv');
  const found = {
    inputs: { Application: amountInput(file.totals.declaredTiv), Schedule: amountInput(file.totals.scheduleTiv), Tolerance: formatPercent(percent) },
    evidence: [declared?.sources[0], ...file.totals.tivSource], factIds: [declared?.id],
  };
  if (comparison === null) {
    const missing = [file.totals.declaredTiv === null ? 'the application' : null, file.totals.scheduleTiv === null ? 'a schedule of values' : null].filter((name): name is string => name !== null);
    return undetermined(`No total is available from ${joinNames(missing)}, so there is nothing to compare.`, found);
  }
  const { declared: stated, schedule, difference } = comparison;
  const totals = `The application declares ${money(stated)} and the schedule adds up to ${money(schedule)}`;
  if (difference === 0) return { ...found, outcome: 'satisfied', explanation: `The application and the schedule both come to ${money(schedule)}.` };
  const size = `a difference of ${money(Math.abs(difference))} or ${formatPercent(comparison.percent)}`;
  return exceedsTolerance(comparison, percent)
    ? { ...found, outcome: 'triggered', explanation: `${totals}, ${size}. The guide accepts ${formatPercent(percent)}.` }
    : { ...found, outcome: 'satisfied', explanation: `${totals}, ${size}. That is within the ${formatPercent(percent)} the guide accepts.` };
});

export const effectiveDateWindow = withNumbers(['minimumDays', 'maximumDays'], ({ minimumDays, maximumDays }, { file }): CheckResult => {
  const fact = factOf(file, 'effective_date');
  const effective = dayFact(file, 'effective_date');
  const window = `The guide accepts ${minimumDays} to ${plural(maximumDays, 'day')} after receipt.`;
  const found = { evidence: fact?.sources ?? [], factIds: [fact?.id] };
  if (effective === null) return undetermined(`No effective date is stated. ${window}`, found);
  const lead = daysBetween(file.receivedAt, effective);
  const when = lead < 0 ? `${plural(-lead, 'day')} before the submission arrived` : lead === 0 ? 'the day the submission arrived' : `${plural(lead, 'day')} after the submission arrived`;
  return {
    ...found, outcome: lead < minimumDays || lead > maximumDays ? 'triggered' : 'satisfied',
    inputs: { 'Effective date': formatDate(effective, 'short'), 'Days after receipt': String(lead), Accepted: `${minimumDays} to ${maximumDays}` },
    explanation: `The requested effective date, ${formatDate(effective)}, is ${when}. ${window}`,
  };
});

export const brokerOfRecord: Check = ({ file, issues }) => {
  const rivals = file.duplicates.filter((candidate) => !isSameInsuredName(candidate.broker, file.broker));
  if (rivals.length === 0) return { outcome: 'satisfied', explanation: 'No other broker has submitted this insured.' };
  const inputs = { 'This broker': file.broker, 'Other submissions': rivals.map((rival) => `${rival.submissionId}, ${rival.broker}`).join('; ') };
  const issueFor = (submissionId: string) => issues.find((issue) => issue.code === 'duplicate_submission' && issue.id.endsWith(`:${submissionId}`));
  const evidence = rivals.flatMap((rival) => issueFor(rival.submissionId)?.evidence ?? []);
  const factIds = [factOf(file, 'named_insured')?.id];
  const listed = `${joinNames(rivals.map((rival) => `${rival.broker} (${rival.submissionId})`))} also submitted this insured.`;

  // Only a signed letter in favour of this broker resolves the issue. Without that answer the rule stands.
  const answers = rivals.map((rival) => issueFor(rival.submissionId));
  if (answers.every((issue) => issue?.status === 'resolved')) return { outcome: 'satisfied', inputs, evidence, factIds, explanation: `${listed} ${answers[0]!.resolution!.note}` };
  return { outcome: 'triggered', inputs, evidence, factIds, explanation: `${listed} No signed letter on file names ${file.broker} as broker of record.` };
};
