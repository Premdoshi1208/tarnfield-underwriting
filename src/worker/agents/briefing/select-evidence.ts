/** Chooses what the briefing can be about. Everything else would only make the question longer. */
import type { Fact, FactKey } from '../../../shared/domain';
import { claimIncurred, locationValue } from '../../analysis';
import type { CaseState } from '../case/case-state';
import type { EvidenceItem } from '../case/evidence';

const FACTS_TOLD: ReadonlySet<FactKey> = new Set<FactKey>([
  'named_insured', 'business_description', 'year_established', 'annual_revenue', 'employees', 'coverage_lines', 'effective_date', 'gl_each_occurrence', 'gl_general_aggregate', 'current_carrier',
]);
const LOCATIONS_TOLD = 8;
const CLAIMS_TOLD = 6;
/** Rules that are met are strengths of the file when they are about the risk itself. */
const STRENGTHS: ReadonlySet<string> = new Set(['property', 'losses']);

export function selectEvidence({ file, issues, rules }: CaseState, all: EvidenceItem[]): EvidenceItem[] {
  // What the applicant says about losses only matters while the loss runs do not show all of them.
  const isHistoryOpen = file.losses.periods.length === 0 || file.losses.stats.gaps.length > 0;
  const isTold = ({ key, group }: Fact) => FACTS_TOLD.has(key) || group === 'hazards' || (key === 'declared_losses' && isHistoryOpen);
  const facts = file.facts.filter(isTold).map(({ id }) => `F:${id}`);
  const locations = [...file.locations].sort((a, b) => (locationValue(b) ?? 0) - (locationValue(a) ?? 0)).slice(0, LOCATIONS_TOLD).map(({ id }) => `L:${id}`);
  const claims = [...file.losses.claims]
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || (claimIncurred(b) ?? 0) - (claimIncurred(a) ?? 0))
    .slice(0, CLAIMS_TOLD).map(({ id }) => `C:${id}`);
  const open = issues.filter(({ status }) => status === 'open').map(({ id }) => `I:${id}`);
  const relevant = rules
    .filter(({ outcome, section }) => outcome === 'triggered' || outcome === 'undetermined' || (outcome === 'satisfied' && STRENGTHS.has(section)))
    .map(({ ruleId }) => `R:${ruleId}`);
  const wanted = new Set([...facts, 'T:tiv', 'T:losses', ...locations, ...claims, ...open, ...relevant]);
  return all.filter(({ id }) => wanted.has(id));
}
