/** Tools that calculate and compare. All of them run the same deterministic checks as the rest of the app. */
import { formatMoney, plural } from '../../../shared/format';
import type { Issue } from '../../../shared/domain';
import { computeLossStats, computeTotals } from '../../analysis';
import type { CaseState } from '../case/case-state';
import { findIssues } from '../case/find-issues';
import type { Nothing, Tool, ToolEnvironment, ToolTypes } from './tool';
import { NO_INPUT, ToolInputError } from './tool';

type CaseTool<Name extends keyof ToolTypes> = Tool<Nothing, ToolTypes[Name]['output']>;

const ALWAYS_THE_CURRENT_CASE = () => '';

function caseOf({ state }: ToolEnvironment): CaseState {
  if (!state) throw new ToolInputError('There is no case in preparation here.');
  return state;
}

const calculateTotalInsuredValue: CaseTool<'calculate_total_insured_value'> = {
  description: 'Adds up the insured values of all locations.',
  effect: 'read',
  allowedFor: ['reconciliation', 'appetite'],
  input: NO_INPUT,
  run: (_input, environment) => {
    const { facts, locations, totals } = caseOf(environment).file;
    const declared = facts.find((fact) => fact.key === 'declared_tiv');
    return computeTotals({ locations, scheduleStatedTiv: totals.scheduleStatedTiv, declaredTiv: typeof declared?.value === 'number' ? declared.value : null, declaredSource: declared?.sources[0] });
  },
  answer: ({ tiv, locationCount, largestLocation }) => (tiv === null ? 'The total insured value is not known.'
    : `The total insured value is ${formatMoney(tiv)} across ${plural(locationCount, 'location')}.${largestLocation ? ` The largest location is ${largestLocation.name} with ${formatMoney(largestLocation.total)}.` : ''}`),
  describe: ALWAYS_THE_CURRENT_CASE,
  summarize: ({ tiv, locationCount }) => (tiv === null ? 'total not known' : `${formatMoney(tiv)} across ${plural(locationCount, 'location')}`),
};

const calculateLossStatistics: CaseTool<'calculate_loss_statistics'> = {
  description: 'Counts the claims of the last five years, adds up what they cost and finds gaps in the loss runs.',
  effect: 'read',
  allowedFor: ['reconciliation', 'appetite'],
  input: NO_INPUT,
  run: (_input, environment) => {
    const { facts, losses, receivedAt } = caseOf(environment).file;
    const valueOf = (key: string) => facts.find((fact) => fact.key === key)?.value;
    const [effective, established] = [valueOf('effective_date'), valueOf('year_established')];
    return computeLossStats(losses.claims, losses.periods, { receivedAt, effectiveDate: typeof effective === 'string' ? effective : null, establishedYear: typeof established === 'number' ? established : null });
  },
  answer: ({ fiveYearCount, fiveYearIncurred, openCount, openReserve, gaps }) => [
    `${plural(fiveYearCount, 'claim')} in the last five years, ${formatMoney(fiveYearIncurred)} incurred.`,
    openCount === 0 ? 'No claim is open.' : `${plural(openCount, 'claim')} open, ${formatMoney(openReserve)} in reserve.`,
    gaps.length === 0 ? 'The loss runs have no gaps.' : `No loss runs for ${gaps.map((gap) => gap.label).join(' and ')}.`,
  ].join(' '),
  describe: ALWAYS_THE_CURRENT_CASE,
  summarize: ({ fiveYearCount, fiveYearIncurred, openCount, gaps }) => `${plural(fiveYearCount, 'claim')} in five years, ${formatMoney(fiveYearIncurred)} incurred, ${openCount} open, ${plural(gaps.length, 'gap')}`,
};

const titles = (issues: Issue[]): string => issues.map((issue) => issue.title).join('; ');

/** Issues of one kind from the full check, so a tool can never report something that the file does not show. */
const openIssues = (environment: ToolEnvironment, isWanted: (issue: Issue) => boolean): Issue[] =>
  findIssues(caseOf(environment)).filter((issue) => issue.status === 'open' && isWanted(issue));

const checkRequiredDocuments: CaseTool<'check_required_documents'> = {
  description: 'Lists required documents and details that are missing.',
  effect: 'read',
  allowedFor: ['reconciliation'],
  input: NO_INPUT,
  run: (_input, environment) => openIssues(environment, (issue) => issue.kind === 'missing'),
  answer: (issues) => (issues.length === 0 ? 'Nothing that is required is missing.' : `Missing: ${titles(issues)}.`),
  describe: ALWAYS_THE_CURRENT_CASE,
  summarize: (issues) => (issues.length === 0 ? 'nothing missing' : titles(issues)),
};

const compareCrossDocumentFacts: CaseTool<'compare_cross_document_facts'> = {
  description: 'Compares names, dates, totals and counts between documents.',
  effect: 'read',
  allowedFor: ['reconciliation'],
  input: NO_INPUT,
  run: (_input, environment) => openIssues(environment, (issue) => issue.kind === 'conflict'),
  answer: (issues) => (issues.length === 0 ? 'The documents agree.' : `Differences: ${titles(issues)}.`),
  describe: ALWAYS_THE_CURRENT_CASE,
  summarize: (issues) => (issues.length === 0 ? 'the documents agree' : titles(issues)),
};

export const caseTools = {
  calculate_total_insured_value: calculateTotalInsuredValue,
  calculate_loss_statistics: calculateLossStatistics,
  check_required_documents: checkRequiredDocuments,
  compare_cross_document_facts: compareCrossDocumentFacts,
};
