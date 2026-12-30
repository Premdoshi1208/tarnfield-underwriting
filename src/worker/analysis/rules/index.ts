/** Checks a case file against the deterministic rules of one guide version. */
import type { GuideVersion, Issue, RuleFinding } from '../../../shared/domain';
import type { CaseFile } from '../../contracts';
import { uniqueRefs } from '../evidence';
import { alcoholReceipts, documentedProtection, liabilityLimits, newVenture, sizeAndTerritory } from './account-checks';
import { coastalWind, floodZones, roofAge } from './catastrophe-checks';
import type { Check } from './check';
import { undetermined } from './check';
import { claimFrequency, lossRunCurrency, lossSeverity, openReserves, waterDamage, yearsOfLossRuns } from './loss-checks';
import { combustibleConstruction, olderBuildings, singleLocation, sprinklerProtection, totalInsuredValue } from './property-checks';
import { brokerOfRecord, effectiveDateWindow, requiredDocuments, valuesReconcile } from './submission-checks';

const CHECKS: ReadonlyMap<string, Check> = new Map<string, Check>([
  ['revenue_outside', sizeAndTerritory],
  ['years_in_business_below', newVenture],
  ['tiv_over', totalInsuredValue],
  ['location_over', singleLocation],
  ['iso_class_location_over', combustibleConstruction],
  ['sprinklers_required_over', sprinklerProtection],
  ['built_before', olderBuildings],
  ['class_fact_required', documentedProtection],
  ['coast_within_miles', coastalWind],
  ['flood_zone_prefix', floodZones],
  ['roof_age_in_states', roofAge],
  ['gl_limits_over', liabilityLimits],
  ['liquor_receipts_over', alcoholReceipts],
  ['loss_years_below', yearsOfLossRuns],
  ['loss_valuation_older_than', lossRunCurrency],
  ['claim_count_over', claimFrequency],
  ['incurred_over', lossSeverity],
  ['open_reserve_at_least', openReserves],
  ['water_damage_without_remediation', waterDamage],
  ['required_documents', requiredDocuments],
  ['tiv_mismatch_over', valuesReconcile],
  ['effective_date_window', effectiveDateWindow],
  ['duplicate_other_broker', brokerOfRecord],
]);

/** A guide can name a check that this version of the software does not have. */
const unknownCheck: Check = () => undetermined('This rule has no automatic check, so a person needs to apply it.');

/**
 * One finding for every deterministic rule, in guide order. Judgement rules are answered elsewhere.
 * `issues` must come from `detectIssues` for the same file, because a few rules depend on what it settled.
 */
export function evaluateRules(guide: GuideVersion, file: CaseFile, issues: Issue[]): RuleFinding[] {
  return guide.rules.filter((rule) => rule.evaluation === 'deterministic').map((rule): RuleFinding => {
    const check = CHECKS.get(rule.check?.id ?? '') ?? unknownCheck;
    const { outcome, explanation, inputs, evidence = [], factIds = [] } = check({ rule, file, issues });
    return {
      ruleId: rule.id, guideVersion: guide.version, title: rule.title, section: rule.section, effect: rule.effect,
      outcome, explanation, method: 'deterministic',
      ...(inputs ? { inputs } : {}),
      evidence: uniqueRefs(evidence),
      factIds: [...new Set(factIds.filter((id): id is string => Boolean(id)))],
    };
  });
}
