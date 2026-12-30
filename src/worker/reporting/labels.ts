/** Words used in exports for the codes in the domain model. */
import type { AuditEvent, DocClass, DocSource, IssueKind, IssueSeverity, LocationField, RuleEffect, RuleOutcome } from '../../shared/domain';
import { MONTH_NAMES } from '../../shared/format';
import { ROLE_LABEL } from '../../shared/people';

export const DOC_CLASS_LABEL: Record<DocClass, string> = {
  application: 'Application',
  schedule_of_values: 'Schedule of values',
  loss_run: 'Loss run',
  broker_correspondence: 'Broker email',
  supporting: 'Supporting document',
  unrelated: 'Unrelated',
};

export const DOC_SOURCE_LABEL: Record<DocSource, string> = {
  original: 'With the submission',
  broker_reply: 'With the broker reply',
  upload: 'Uploaded by staff',
};

export const SEVERITY_LABEL: Record<IssueSeverity, string> = { blocking: 'Blocking', material: 'Material', minor: 'Minor' };
export const ISSUE_KIND_LABEL: Record<IssueKind, string> = { missing: 'Missing', conflict: 'Conflict', uncertain: 'Uncertain', attention: 'Attention' };

export const RULE_EFFECT_LABEL: Record<RuleEffect, string> = {
  decline: 'Outside appetite',
  refer: 'Needs referral',
  information: 'Needs information',
  condition: 'Condition',
  eligible: 'In appetite',
};

export const RULE_OUTCOME_LABEL: Record<RuleOutcome, string> = {
  triggered: 'Applies',
  undetermined: 'Cannot confirm',
  satisfied: 'Satisfied',
  not_applicable: 'Not applicable',
};

/** Columns of the schedule of values. */
export const LOCATION_FIELD_LABEL: Record<string, string> = {
  name: 'Name',
  address: 'Address',
  building: 'Building value',
  contents: 'Contents value',
  businessIncome: 'Business income',
  statedTotal: 'Stated total',
  construction: 'Construction',
  yearBuilt: 'Year built',
  stories: 'Stories',
  squareFeet: 'Square feet',
  occupancy: 'Occupancy',
  sprinklers: 'Sprinklers',
  alarm: 'Alarm',
  coastMiles: 'Miles from the coast',
  floodZone: 'Flood zone',
  roofYear: 'Roof year',
} satisfies Record<LocationField, string>;

/** What a broker still has to send, by issue code. Codes that are not about missing material are absent. */
export const MISSING_ITEM_LABEL: Record<string, string> = {
  application_missing: 'Application',
  application_unsigned: 'Signed application',
  schedule_missing: 'Schedule of values',
  loss_runs_missing: 'Loss runs',
  loss_runs_incomplete: 'Five full years of loss runs',
  loss_run_outdated: 'Current loss runs',
  effective_date_missing: 'Effective date',
  sprinkler_status_missing: 'Sprinkler status',
  construction_missing: 'Construction type',
  occupancy_missing: 'Occupancy',
  location_value_missing: 'Values for every location',
  refrigeration_protection_missing: 'Refrigeration protection evidence',
  dust_collection_missing: 'Dust collection evidence',
  open_claim_narrative_missing: 'Status of open claims',
};

/** "Margaret Liang, Senior Underwriter", or the bare name for agents and the system. */
export function actorLabel(actor: AuditEvent['actor']): string {
  return actor.role ? `${actor.name}, ${ROLE_LABEL[actor.role]}` : actor.name;
}

/** "December 29, 2026 at 15:12 UTC". Exports are read in many places, so the zone is always stated. */
export function formatInstant(iso: string, style: 'long' | 'short' = 'long'): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const month = MONTH_NAMES[at.getUTCMonth()]!;
  const time = `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
  return style === 'long'
    ? `${month} ${at.getUTCDate()}, ${at.getUTCFullYear()} at ${time} UTC`
    : `${month.slice(0, 3)} ${at.getUTCDate()}, ${at.getUTCFullYear()} ${time}`;
}
