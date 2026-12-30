/** What an application prints, as text. The three layouts share these answers and differ in how they ask. */
import type { FactKey } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import type { Scenario, ScenarioApplication, ScenarioClaim, ScenarioLocation } from '../../types';
import { addressLine, addYears, claimTotals, totalInsuredValue } from '../values';

export type HazardKey = keyof NonNullable<Scenario['hazards']>;

/** Order in which class-specific questions appear. */
const HAZARD_KEYS: readonly HazardKey[] = [
  'refrigeration_protection', 'insulated_panels', 'dust_collection', 'liquor_receipts_percent',
  'swimming_pools', 'products_critical_use', 'water_damage_remediation',
];

export interface ApplicationAnswers {
  /** Text for each field. Empty when the applicant left the field blank. */
  field: Record<FactKey, string>;
  /** Class-specific questions on this form. Empty text means the question was not answered. */
  hazards: Array<{ key: HazardKey; answer: string }>;
  industry: string;
  brokerCity: string;
  /** Name under the signature line, printed whether or not the form was signed. */
  signer: string;
  signed: boolean;
}

export function applicationAnswers(
  scenario: Scenario,
  application: ScenarioApplication,
  locations: readonly ScenarioLocation[],
  formatDate: (isoDate: string) => string,
): ApplicationAnswers {
  const { insured, broker, coverage, hazards = {} } = scenario;
  const blank = new Set<FactKey>(application.blank);
  // An application that declares fewer locations was completed before the last ones were added.
  const described = locations.slice(0, application.printedLocationCount ?? locations.length);
  const claims = declaredClaims(scenario);
  const totals = claimTotals(claims);

  const answers: Record<FactKey, string> = {
    named_insured: application.printedInsuredName ?? insured.legalName,
    mailing_address: addressLine(insured),
    entity_type: insured.entity,
    year_established: String(insured.yearEstablished),
    business_description: insured.operations,
    naics: insured.naics,
    annual_revenue: formatMoney(insured.revenue),
    annual_payroll: formatMoney(insured.payroll),
    employees: insured.employees.toLocaleString('en-US'),
    insured_contact: `${insured.contact}, ${insured.contactTitle}`,
    broker_company: broker.company,
    broker_contact: broker.contact,
    broker_email: broker.email,
    coverage_lines: coverage.lines.join(', '),
    effective_date: formatDate(coverage.effective),
    expiration_date: formatDate(coverage.expiration),
    property_valuation: coverage.valuation,
    property_deductible: formatMoney(coverage.deductible),
    gl_each_occurrence: formatMoney(coverage.glOccurrence),
    gl_general_aggregate: formatMoney(coverage.glAggregate),
    current_carrier: coverage.currentCarrier,
    declared_tiv: formatMoney(application.printedTiv ?? totalInsuredValue(locations)),
    declared_location_count: String(application.printedLocationCount ?? locations.length),
    declared_sprinklers: describeByLocation(described, (location) => location.sprinklers, SPRINKLER_PHRASE),
    declared_alarm: describeByLocation(described, (location) => location.alarm, ALARM_PHRASE),
    declared_losses: totals.count === 0 ? 'No' : `Yes. ${plural(totals.count, 'loss', 'losses')}, ${formatMoney(totals.incurred)} total incurred`,
    declared_open_claims: totals.open === 0 ? 'No' : `Yes. ${plural(totals.open, 'open claim')}`,
    application_signed_date: application.signedDate ? formatDate(application.signedDate) : '',
    refrigeration_protection: hazards.refrigeration_protection ?? '',
    insulated_panels: hazards.insulated_panels ?? '',
    dust_collection: hazards.dust_collection ?? '',
    liquor_receipts_percent: hazards.liquor_receipts_percent ?? '',
    swimming_pools: hazards.swimming_pools ?? '',
    products_critical_use: hazards.products_critical_use ?? '',
    water_damage_remediation: hazards.water_damage_remediation ?? '',
  };
  for (const key of blank) answers[key] = '';

  return {
    field: answers,
    hazards: HAZARD_KEYS.filter((key) => hazards[key] !== undefined || blank.has(key)).map((key) => ({ key, answer: answers[key] })),
    industry: insured.industry,
    brokerCity: broker.city,
    signer: application.signedBy,
    signed: application.signedDate !== null,
  };
}

/** The applicant knows about every loss, including those on a loss run that was not attached. */
function declaredClaims(scenario: Scenario): ScenarioClaim[] {
  const since = addYears(scenario.coverage.effective, -5);
  const claims = [...scenario.lossRuns, ...(scenario.reply?.lossRuns ?? [])].flatMap((lossRun) => lossRun.claims);
  return [...new Map(claims.map((claim) => [claim.number, claim])).values()].filter((claim) => claim.date >= since);
}

interface Phrase { status: string; everywhere: string }

const SPRINKLER_PHRASE: Record<'Yes' | 'Partial' | 'No', Phrase> = {
  Yes: { status: 'Fully sprinklered', everywhere: 'Fully sprinklered at every location' },
  Partial: { status: 'Partly sprinklered', everywhere: 'Partly sprinklered at every location' },
  No: { status: 'Not sprinklered', everywhere: 'No sprinklers at any location' },
};

const ALARM_PHRASE: Record<'Central station' | 'Local' | 'None', Phrase> = {
  'Central station': { status: 'Central station alarm', everywhere: 'Central station alarm at every location' },
  Local: { status: 'Local alarm only', everywhere: 'Local alarm only at every location' },
  None: { status: 'No alarm', everywhere: 'No alarm at any location' },
};

/** "Fully sprinklered: Dayton, Toledo. Not sprinklered: Akron." Locations without an answer point to the schedule. */
function describeByLocation<Status extends string>(
  locations: readonly ScenarioLocation[],
  statusOf: (location: ScenarioLocation) => Status | null,
  phrases: Record<Status, Phrase>,
): string {
  const present = (Object.keys(phrases) as Status[]).filter((status) => locations.some((location) => statusOf(location) === status));
  const unstated = locations.filter((location) => statusOf(location) === null);
  if (present.length === 0) return 'See schedule of values';
  if (present.length === 1 && unstated.length === 0) {
    const phrase = phrases[present[0]!];
    return locations.length === 1 ? phrase.status : phrase.everywhere;
  }
  const names = (group: readonly ScenarioLocation[]) => group.map((location) => location.name).join(', ');
  const groups = present.map((status) => `${phrases[status].status}: ${names(locations.filter((location) => statusOf(location) === status))}.`);
  if (unstated.length > 0) groups.push(`See schedule of values: ${names(unstated)}.`);
  return groups.join(' ');
}
