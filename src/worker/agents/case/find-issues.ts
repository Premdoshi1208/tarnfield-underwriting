/** All open questions of a case: what the checks in code find, and what only the decision model could judge. */
import type { DocClass, GuideVersion, Issue, IssueSeverity, RuleFinding } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import type { IssueContext } from '../../analysis';
import { detectIssues } from '../../analysis';
import { createIssue, issueValue } from '../../analysis/issues/issue';
import { formatPercent, joinNames } from '../../analysis/text';
import { DOC_CLASS_NAME } from './case-documents';
import type { CaseState } from './case-state';
import { occupancies, occupancyRefs } from './operations';

const LETTERS: DocClass[] = ['application', 'supporting', 'broker_correspondence'];

/** Where the answer to a missing item could be. When one of these was not read, nobody knows whether it is missing. */
const COULD_BE_IN: Record<string, DocClass[]> = {
  application_unsigned: ['application'],
  effective_date_missing: ['application', 'broker_correspondence'],
  loss_runs_incomplete: ['loss_run'],
  loss_run_outdated: ['loss_run'],
  loss_declaration_mismatch: ['loss_run'],
  loss_total_mismatch: ['loss_run'],
  sprinkler_status_missing: ['schedule_of_values', 'supporting', 'broker_correspondence'],
};
const PROTECTION_MISSING = /^(?:refrigeration_protection|dust_collection|insulated_panels|swimming_pools|products_critical_use|water_damage_remediation|liquor_receipts_percent)_missing$/;

/** Whether a kind of document is there is only certain once all of them were looked at. */
const DOCUMENT_MISSING: ReadonlySet<string> = new Set(['application_missing', 'schedule_missing', 'loss_runs_missing']);

function isCertain({ code }: Issue, unread: ReadonlySet<DocClass>): boolean {
  if (DOCUMENT_MISSING.has(code)) return !unread.has('unrelated');
  const places = COULD_BE_IN[code] ?? (PROTECTION_MISSING.test(code) ? LETTERS : []);
  return !places.some((docClass) => unread.has(docClass));
}

const SEVERITY_ORDER: IssueSeverity[] = ['blocking', 'material', 'minor'];

export function findIssues(state: CaseState): Issue[] {
  const found = detectIssues(state.file, state.context).filter((issue) => isCertain(issue, state.unread));
  const judged = found.some(({ code }) => code === 'ambiguous_occupancy') ? [] : judgedOccupancy(state);
  return [...found, ...judged, ...uncheckedRules(state)].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
}

/** The checks in code only know occupancies that name one kind of business. A lower probability is not worth a question to the broker. */
const CLEAR_CONTRADICTION = 0.85;

function judgedOccupancy({ file, context, occupancyDoubt }: CaseState): Issue[] {
  const description = file.facts.find(({ key }) => key === 'business_description');
  if (!occupancyDoubt || occupancyDoubt.probability < CLEAR_CONTRADICTION || !description) return [];
  const uses = occupancies(file.locations);
  const issue = createIssue({
    code: 'ambiguous_occupancy', kind: 'uncertain', severity: 'material', title: 'The buildings do not fit the described operations',
    detail: `The schedule lists ${joinNames(uses)}. The description of operations tells of another business. The two were judged to contradict each other with a probability of ${formatPercent(occupancyDoubt.probability * 100)}.`,
    values: [issueValue('Description of operations', description.display, description.value, description.sources[0]), issueValue('Schedule of values', uses.join('; '), uses.join('; '), occupancyRefs(file.locations)[0])],
    evidence: [...description.sources, ...occupancyRefs(file.locations)],
    ruleIds: [],
    brokerAsk: 'Please describe the main operations at each location and the share of revenue from each activity.',
    ...occupancyDoubt,
  });
  return [unlessAccepted(issue, context)];
}

function unlessAccepted(issue: Issue, { accepted }: IssueContext): Issue {
  const resolution = accepted[issue.id];
  return resolution ? { ...issue, status: 'accepted', resolution } : issue;
}

/** One of these rules could exclude the file or ask for a senior. Whoever decides has to know that nobody has looked. */
function uncheckedRules({ rules, context }: CaseState): Issue[] {
  const unchecked = rules.filter(({ isUnchecked, effect }) => isUnchecked && effect !== 'eligible');
  if (unchecked.length === 0) return [];
  const reasons = [...new Set(unchecked.map(({ explanation }) => explanation))];
  const isOne = unchecked.length === 1;
  return [unlessAccepted(createIssue({
    code: 'rules_not_checked', kind: 'uncertain', severity: 'blocking', title: `${plural(unchecked.length, 'rule')} of the guide ${isOne ? 'has' : 'have'} not been checked`,
    detail: `${reasons.map((reason) => `${joinNames(unchecked.filter(({ explanation }) => explanation === reason).map(({ ruleId }) => ruleId))}: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`).join(' ')} Run the analysis again, or apply ${isOne ? 'it' : 'them'} by hand and accept this item with a note.`,
    ruleIds: unchecked.map(({ ruleId }) => ruleId), brokerAsk: null,
  }), context)];
}

const PROPERTY: DocClass[] = ['schedule_of_values'];
const LOSSES: DocClass[] = ['loss_run'];
const CHECK_READS: Record<string, DocClass[]> = {
  revenue_outside: ['application'], years_in_business_below: ['application'], gl_limits_over: ['application'], required_documents: ['application', 'unrelated'],
  effective_date_window: ['application', 'broker_correspondence'], tiv_mismatch_over: ['application', ...PROPERTY],
  tiv_over: PROPERTY, location_over: PROPERTY, iso_class_location_over: PROPERTY, sprinklers_required_over: PROPERTY, built_before: PROPERTY, coast_within_miles: PROPERTY, flood_zone_prefix: PROPERTY, roof_age_in_states: PROPERTY,
  class_fact_required: LETTERS, liquor_receipts_over: LETTERS, water_damage_without_remediation: [...LETTERS, ...LOSSES],
  loss_years_below: LOSSES, loss_valuation_older_than: LOSSES, claim_count_over: LOSSES, incurred_over: LOSSES, open_reserve_at_least: LOSSES,
};

/** These also apply because something was not found. All others apply to a value that is on file, whatever else is still to be read. */
const APPLIES_TO_GAPS: ReadonlySet<string> = new Set(['required_documents', 'loss_years_below', 'loss_valuation_older_than', 'class_fact_required', 'water_damage_without_remediation']);

/** A rule is not settled while a document that it depends on was not read completely. */
export function settleRules(findings: RuleFinding[], guide: GuideVersion, unread: ReadonlySet<DocClass>): RuleFinding[] {
  return findings.map((finding) => {
    const check = guide.rules.find(({ id }) => id === finding.ruleId)?.check?.id;
    const missing = (check ? CHECK_READS[check] ?? [] : []).filter((docClass) => unread.has(docClass) && docClass !== 'unrelated');
    if (missing.length === 0 || finding.outcome === 'not_applicable' || (finding.outcome === 'triggered' && !APPLIES_TO_GAPS.has(check!))) return finding;
    return { ...finding, outcome: 'undetermined', isUnchecked: true, explanation: `Not checked, because the ${joinNames(missing.map((docClass) => DOC_CLASS_NAME[docClass]))} ${missing.length === 1 ? 'was' : 'were'} not read completely.`, inputs: {}, evidence: [], factIds: [] };
  });
}
