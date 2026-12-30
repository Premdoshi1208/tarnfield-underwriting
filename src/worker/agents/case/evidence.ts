/** Everything a generated sentence may cite, each with an id and the words it can rely on. */
import type { CiteId, ClaimRow, Fact, GuideRule, GuideVersion, Issue, LocationRow, RuleFinding, SourceRef } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { claimIncurred, ISO_CLASS_LABEL, locationName, locationValue, SPRINKLER_LABEL } from '../../analysis';
import type { CaseFile } from '../../contracts';
import { oneLine, shorten } from '../run/prompt';

export interface EvidenceItem {
  id: CiteId;
  /** The id as models see it. It differs from the real one where that holds the id of a document or of another submission. */
  alias: string;
  /** For people, for example "Annual revenue" or "PR-01 Standard property authority". */
  label: string;
  text: string;
  refs: SourceRef[];
  ruleId?: string;
}

export interface CaseConclusions {
  file: Pick<CaseFile, 'facts' | 'locations' | 'losses' | 'totals'>;
  issues: Issue[];
  rules: RuleFinding[];
  guide: GuideVersion;
}

/** Ids of other submissions are only known in one workspace. */
const withoutSubmissionIds = (text: string): string => text.replace(/\bSUB-\d+\b/g, 'another submission').replace(/\bas another submission\b/g, 'in another submission');

export function evidenceItems({ file, issues, rules, guide }: CaseConclusions): EvidenceItem[] {
  return [
    ...file.facts.filter((fact) => fact.value !== null).map(factItem),
    ...totalItems(file),
    ...file.locations.map(locationItem),
    ...file.losses.claims.map(claimItem),
    ...issueItems(issues),
    ...rules.map((finding) => ruleItem(finding, guide)),
  ];
}

const FACT_NOTE: Partial<Record<Fact['status'], string>> = { uncertain: ' (uncertain)', conflict: ' (documents disagree)', corrected: ' (corrected by a person)' };

const factItem = ({ id, label, display, status, sources }: Fact): EvidenceItem =>
  ({ id: `F:${id}`, alias: `F:${id}`, label, text: `${label}: ${oneLine(display)}${FACT_NOTE[status] ?? ''}`, refs: sources });

function totalItems({ totals, losses }: CaseConclusions['file']): EvidenceItem[] {
  const parts = ([['buildings', totals.building], ['contents', totals.contents], ['business income', totals.businessIncome]] as const).flatMap(([name, amount]) => (amount === null ? [] : [`${name} ${formatMoney(amount)}`]));
  const origin = totals.scheduleTiv === null ? 'as declared' : 'added up from the schedule';
  const tiv = totals.tiv === null ? 'Total insured value: not known' : [
    `Total insured value: ${formatMoney(totals.tiv)}, ${origin}`,
    totals.locationCount > 0 ? plural(totals.locationCount, 'location') : null,
    totals.states.length > 0 ? `states ${totals.states.join(', ')}` : null,
    ...parts,
    totals.largestLocation && totals.locationCount > 1 ? `largest location ${totals.largestLocation.name} ${formatMoney(totals.largestLocation.total)}` : null,
  ].filter(Boolean).join('; ');
  const { stats, periods } = losses;
  const claims = [
    `${stats.fiveYearCount === 0 ? 'no claims' : plural(stats.fiveYearCount, 'claim')} in the last five years, ${formatMoney(stats.fiveYearIncurred)} incurred`,
    stats.openCount === 0 ? 'no open claims' : `${plural(stats.openCount, 'open claim')} with ${formatMoney(stats.openReserve)} in reserve`,
  ].join('; ');
  const history = periods.length === 0 ? 'Loss history: not known, because there are no readable loss runs'
    : stats.gaps.length === 0 ? `Loss history: ${claims}; no gaps in the loss runs`
      : `Loss history: incomplete, because no loss runs cover ${stats.gaps.map((gap) => gap.label).join(' and ')}. The loss runs on file show ${claims}`;
  return [
    { id: 'T:tiv', alias: 'T:tiv', label: 'Total insured value', text: tiv, refs: totals.tivSource },
    { id: 'T:losses', alias: 'T:losses', label: 'Loss history', text: history, refs: periods.map((period) => period.source) },
  ];
}

export function describeLocation(row: LocationRow): string {
  const value = locationValue(row);
  const details = [
    row.occupancy && oneLine(row.occupancy),
    row.construction && `${oneLine(row.construction)}${row.isoClass === null ? '' : ` (ISO ${row.isoClass}, ${ISO_CLASS_LABEL[row.isoClass]})`}`,
    row.yearBuilt && `built ${row.yearBuilt}`,
    row.roofYear && `roof ${row.roofYear}`,
    row.sprinklers === null ? 'sprinklers not stated' : SPRINKLER_LABEL[row.sprinklers].toLowerCase(),
    row.alarm && `alarm: ${oneLine(row.alarm).toLowerCase()}`,
    row.coastMiles !== null && `${row.coastMiles} miles to the coast`,
    row.floodZone && `flood zone ${row.floodZone}`,
  ].filter(Boolean);
  const place = [row.city, row.state].filter(Boolean).join(', ');
  return `${locationName(row)}${place ? ` in ${place}` : ''}: ${value === null ? 'value not stated' : `insured for ${formatMoney(value)} in total`}; ${details.join('; ')}`;
}

const locationItem = (row: LocationRow): EvidenceItem => ({ id: `L:${row.id}`, alias: `L:${row.id}`, label: locationName(row), text: describeLocation(row), refs: Object.values(row.sources) });

function claimItem(claim: ClaimRow): EvidenceItem {
  const incurred = claimIncurred(claim);
  const text = [
    `Claim ${claim.claimNumber ?? 'without a number'}`, claim.line, claim.dateOfLoss && formatDate(claim.dateOfLoss), claim.description && oneLine(claim.description),
    claim.paid === null ? null : `paid ${formatMoney(claim.paid)}`, claim.reserved ? `reserve ${formatMoney(claim.reserved)}` : null,
    incurred === null ? null : `incurred ${formatMoney(incurred)}`, claim.status,
  ].filter(Boolean).join('; ');
  return { id: `C:${claim.id}`, alias: `C:${claim.id}`, label: `Claim ${claim.claimNumber ?? claim.id}`, text, refs: [claim.source] };
}

/** Their details count days from the arrival of the submission, which is another day in every workspace. */
const DATED_ISSUES: ReadonlySet<string> = new Set(['effective_date_window', 'loss_run_outdated']);
const DATED_CHECKS: ReadonlySet<string> = new Set(['effective_date_window', 'loss_valuation_older_than', 'duplicate_other_broker']);

function issueItems(issues: Issue[]): EvidenceItem[] {
  const seen = new Map<string, number>();
  return issues.map((issue) => {
    const count = (seen.get(issue.code) ?? 0) + 1;
    seen.set(issue.code, count);
    const detail = DATED_ISSUES.has(issue.code) ? '' : ` ${oneLine(withoutSubmissionIds(issue.detail))}`;
    const state = issue.status === 'open' ? `Open item, ${issue.severity}` : issue.status === 'accepted' ? 'Item accepted by a person' : 'Item settled';
    return {
      id: `I:${issue.id}`, alias: `I:${issue.code}${count > 1 ? `-${count}` : ''}`, label: issue.title,
      text: `${state}: ${withoutSubmissionIds(issue.title)}.${detail}`, refs: issue.evidence,
    };
  });
}

const EFFECT: Record<RuleFinding['effect'], string> = {
  decline: 'outside appetite', refer: 'needs a senior underwriter', information: 'more information is required', condition: 'a condition applies', eligible: 'inside appetite',
};
const OUTCOME: Record<RuleFinding['outcome'], string> = { triggered: 'applies', satisfied: 'satisfied', undetermined: 'not settled', not_applicable: 'does not apply' };

const RULE_LENGTH = 260;
const QUOTE_LENGTH = 140;

/** For a rule that was judged, what it asks for and the passage say more than the probability. */
function reasonFor({ outcome, explanation, evidence, method }: RuleFinding, rule: GuideRule | undefined): string {
  if (method === 'deterministic' || !rule || (outcome !== 'triggered' && outcome !== 'undetermined')) return oneLine(withoutSubmissionIds(explanation));
  return [shorten(rule.text, RULE_LENGTH), evidence[0] ? `The file says "${shorten(oneLine(evidence[0].quote), QUOTE_LENGTH)}"` : null].filter(Boolean).join(' ');
}

function ruleItem(finding: RuleFinding, guide: GuideVersion): EvidenceItem {
  const { ruleId, title, outcome, effect, evidence } = finding;
  const rule = guide.rules.find(({ id }) => id === ruleId);
  const why = DATED_CHECKS.has(rule?.check?.id ?? '') ? '' : ` ${reasonFor(finding, rule)}`;
  return {
    id: `R:${ruleId}`, alias: `R:${ruleId}`, label: `${ruleId} ${title}`, ruleId, refs: evidence,
    text: `Rule ${ruleId} ${title}, ${outcome === 'triggered' ? `${OUTCOME[outcome]}, ${EFFECT[effect]}` : OUTCOME[outcome]}:${why || ` ${title}`}`,
  };
}
