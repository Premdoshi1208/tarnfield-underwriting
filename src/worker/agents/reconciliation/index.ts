/** Agent 3: whether the documents agree and what is missing. */
import type { Fact, FactKey, Issue, LocationRow } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import type { CaseDocument } from '../case/case-documents';
import type { CaseState } from '../case/case-state';
import { findIssues } from '../case/find-issues';
import { occupancies } from '../case/operations';
import type { StepContext } from '../run/step-context';
import type { StepReport } from '../run/tracker';
import { judgeNames, judgeOccupancies } from './judgements';

const fullAddress = ({ address, city, state, zip }: LocationRow): string => [address, city, state, zip].filter(Boolean).join(', ');

export async function runReconciliation(state: CaseState, documents: CaseDocument[], { models, tools, attempt, attemptExtra }: StepContext): Promise<StepReport> {
  state.file = { ...state.file, totals: await tools.use('calculate_total_insured_value', {}) };
  state.file = { ...state.file, losses: { ...state.file.losses, stats: await tools.use('calculate_loss_statistics', {}) } };
  const isPolicySystemDown = !(await lookForTheInsured(state, tools));

  const mismatch = findIssues(state).find(({ code, status }) => code === 'insured_name_mismatch' && status === 'open');
  if (mismatch) {
    const nameJudgement = await attempt(() => judgeNames(mismatch, documents, models), () => undefined);
    state.context = { ...state.context, ...(nameJudgement ? { nameJudgement } : {}) };
  }
  const hasBothSides = valueOf(state, 'business_description') !== null && occupancies(state.file.locations).length > 0;
  state.occupancyDoubt = hasBothSides ? await attemptExtra(() => judgeOccupancies(state, documents, models), () => null) : null;

  await tools.use('check_required_documents', {});
  await tools.use('compare_cross_document_facts', {});
  state.issues = findIssues(state);
  state.file = { ...state.file, facts: withConflicts(state.file.facts, state.issues) };

  const open = state.issues.filter(({ status }) => status === 'open');
  const { tiv, locationCount } = state.file.totals;
  return {
    summary: `${tiv === null ? 'The total insured value is not known.' : `${formatMoney(tiv)} in total${locationCount > 0 ? ` across ${plural(locationCount, 'location')}` : ''}.`} ${open.length === 0 ? 'The documents agree and nothing is missing.' : `${plural(open.length, 'open item')}: ${open.map(({ title }) => title).join('; ')}.`}${isPolicySystemDown ? ' The policy system did not answer, so existing policies were not looked up.' : ''}`,
    handoff: `The reconciled file with ${plural(open.length, 'open item')}`,
    evidenceCount: state.issues.reduce((count, issue) => count + issue.evidence.length, 0) + state.file.totals.tivSource.length,
  };
}

const valueOf = ({ file }: CaseState, key: FactKey): string | null => {
  const value = file.facts.find((fact) => fact.key === key)?.value ?? null;
  return value === null ? null : String(value);
};

/** Intake only knew the name from the email. Now the legal name and the addresses are known as well. False when the policy system did not answer. */
async function lookForTheInsured(state: CaseState, tools: StepContext['tools']): Promise<boolean> {
  const insured = valueOf(state, 'named_insured');
  if (insured === null) return true;
  const addresses = state.file.locations.filter(({ address }) => address !== null).map(fullAddress);
  const effectiveDate = valueOf(state, 'effective_date');
  const address = valueOf(state, 'mailing_address') ?? addresses[0];
  const duplicates = await tools.use('find_similar_submissions', { insured, addresses, ...(effectiveDate ? { effective_date: effectiveDate } : {}) });
  const policyMatches = await tools.use('lookup_existing_policy', { insured, ...(address ? { address } : {}) });
  state.file = { ...state.file, duplicates, policyMatches: policyMatches ?? state.file.policyMatches };
  return policyMatches !== null;
}

/** The fact that two documents state differently, for each kind of difference. */
const DISPUTED: Record<string, FactKey> = {
  insured_name_mismatch: 'named_insured',
  effective_date_mismatch: 'effective_date',
  tiv_mismatch: 'declared_tiv',
  location_count_mismatch: 'declared_location_count',
  loss_declaration_mismatch: 'declared_losses',
};

function withConflicts(facts: Fact[], issues: Issue[]): Fact[] {
  const disputed = new Set(issues.filter(({ status }) => status === 'open').map(({ code }) => DISPUTED[code]));
  return facts.map((fact) => (disputed.has(fact.key) && fact.status !== 'corrected' ? { ...fact, status: 'conflict' } : fact));
}
