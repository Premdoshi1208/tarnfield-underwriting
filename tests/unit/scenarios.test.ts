/**
 * Checks the fictional submissions against the guide, the workflow and the calendar.
 *
 * Limits, sums and the action policy are written out again here on purpose. A
 * wrong figure in a scenario then shows up as a difference, instead of being
 * copied into its own expectation.
 */
import { describe, expect, it } from 'vitest';
import type { DocClass, FactKey, SubmissionStatus, SuggestedAction } from '../../src/shared/domain';
import { businessDaysBetween, daysBetween, parseDate, parsePercent } from '../../src/shared/format';
import { BUSINESS_CLASSES, CURRENT_GUIDE } from '../../src/shared/guide';
import type { BusinessClass } from '../../src/shared/guide';
import { ASSISTANTS, personById, UNDERWRITERS } from '../../src/shared/people';
import { can, canTransition, decisionBlockedReason, DECISION_STATUS, isDecided, isOverride } from '../../src/shared/workflow';
import { addBusinessHours, receivedAt, SCENARIO_CLASSES, SCENARIOS } from '../../src/synthetic/scenarios';
import type {
  Scenario, ScenarioApplication, ScenarioClaim, ScenarioLocation, ScenarioLossRun, ScenarioSchedule, ScenarioSupporting,
} from '../../src/synthetic/types';

// ---- Helpers ---------------------------------------------------------------

/** The documents carry fixed dates, so they are judged from the day they were written for. */
const NOW = new Date('2026-12-30T15:00:00Z');

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
const countBy = <T>(items: readonly T[], keyOf: (item: T) => string | null | undefined): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const item of items) counts[String(keyOf(item))] = (counts[String(keyOf(item))] ?? 0) + 1;
  return counts;
};
const sorted = (values: Iterable<string>): string[] => [...values].sort();

const valueOf = ({ building, contents, businessIncome }: ScenarioLocation): number => building + contents + businessIncome;
const incurred = ({ paid, reserved }: ScenarioClaim): number => paid + reserved;
const yearsBefore = (day: string, years: number): string => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;
const earliest = (...days: string[]): string => days.reduce((a, b) => (a < b ? a : b));
const latest = (...days: string[]): string => days.reduce((a, b) => (a > b ? a : b));

const receivedDay = ({ history }: Scenario): string => new Date(receivedAt(history, NOW).getTime() - 5 * 3_600_000).toISOString().slice(0, 10);

function scenario(id: string): Scenario {
  const found = SCENARIOS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No scenario called ${id}`);
  return found;
}

const each = SCENARIOS.map((item) => [item.id, item] as const);
const idsWhere = (test: (item: Scenario) => boolean): string[] => sorted(SCENARIOS.filter(test).map((item) => item.id));

// ---- What is on file ---------------------------------------------------------

interface OnFile {
  scenario: Scenario;
  businessClass: BusinessClass;
  received: string;
  application: ScenarioApplication | null;
  /** Total on the application, misprints included. */
  declaredTiv: number | null;
  schedule: ScenarioSchedule | null;
  /** Rows of the schedule. Empty while there is no schedule. */
  locations: ScenarioLocation[];
  lossRuns: ScenarioLossRun[];
  supporting: ScenarioSupporting[];
  /** Every email and letter, as text. */
  correspondence: string;
}

const printedTiv = (application: ScenarioApplication, locations: readonly ScenarioLocation[]): number => application.printedTiv ?? sum(locations.map(valueOf));

const letterText = ({ title, blocks }: ScenarioSupporting): string =>
  [title, ...blocks.map((block) => (block.type === 'fields' ? block.rows.map((row) => row.join(' ')).join('\n') : block.text))].join('\n');

function onArrival(item: Scenario): OnFile {
  const { application, schedule, lossRuns, supporting, email } = item;
  return {
    scenario: item, businessClass: SCENARIO_CLASSES[item.id]!, received: receivedDay(item), application, schedule, lossRuns, supporting,
    declaredTiv: application && printedTiv(application, item.locations),
    locations: schedule ? item.locations : [],
    correspondence: [email.subject, email.body, ...supporting.map(letterText)].join('\n'),
  };
}

function afterReply(item: Scenario): OnFile {
  const before = onArrival(item);
  const reply = item.reply!;
  const supporting = [...before.supporting, ...(reply.supporting ?? [])];
  const schedule = reply.schedule ?? before.schedule;
  const locations = reply.locations ?? item.locations;
  const correspondence = [before.correspondence, reply.body, ...(reply.supporting ?? []).map(letterText)].join('\n');
  const isConfirmed = ({ name }: ScenarioLocation) => new RegExp(`${name}[^.\\n]*fully sprinklered`, 'i').test(correspondence);
  return {
    ...before, supporting, schedule, correspondence,
    application: reply.application ?? before.application,
    declaredTiv: reply.application ? printedTiv(reply.application, locations) : before.declaredTiv,
    lossRuns: [...before.lossRuns, ...(reply.lossRuns ?? [])],
    locations: (schedule ? locations : []).map((location) => (location.sprinklers === null && isConfirmed(location) ? { ...location, sprinklers: 'Yes' } : location)),
  };
}

const scheduledTiv = ({ locations }: OnFile): number | null => (locations.length > 0 ? sum(locations.map(valueOf)) : null);
const tivOf = (file: OnFile): number => scheduledTiv(file) ?? file.declaredTiv ?? 0;

/** The date on the form. Without one, a date the broker wrote in an email. */
function effectiveDate({ application, scenario: { coverage }, correspondence }: OnFile): string | null {
  return application && !application.blank?.includes('effective_date') ? coverage.effective : parseDate(correspondence);
}

/** The answer on the form, or undefined when the question was skipped or never asked. */
const answer = ({ application, scenario: { hazards } }: OnFile, key: keyof NonNullable<Scenario['hazards']>): string | undefined =>
  (application && !application.blank?.includes(key) ? hazards?.[key] : undefined);

/** Claims with a date of loss in the five years before the effective date. */
function recentClaims(file: OnFile): ScenarioClaim[] {
  const from = yearsBefore(effectiveDate(file) ?? file.received, 5);
  return file.lossRuns.flatMap((lossRun) => lossRun.claims).filter((claim) => claim.date >= from);
}

/** Days in the longest stretch of the look-back that no loss run covers. Time after the latest valuation cannot have been reported yet. */
function longestGap(file: OnFile): number {
  const to = effectiveDate(file) ?? file.received;
  let reached = yearsBefore(to, 5);
  let longest = 0;
  for (const lossRun of [...file.lossRuns].sort((a, b) => a.from.localeCompare(b.from))) {
    longest = Math.max(longest, daysBetween(reached, lossRun.from));
    reached = latest(reached, lossRun.to);
  }
  return Math.max(longest, daysBetween(reached, earliest(to, ...file.lossRuns.map((lossRun) => lossRun.valuation))));
}

const latestValuation = ({ lossRuns }: OnFile): string => latest('', ...lossRuns.map((lossRun) => lossRun.valuation));

const nameKey = (name: string): string => name.toLowerCase().replace(/\b(?:llc|inc|company)\b/g, '').replace(/[^a-z]/g, '');

const otherBrokers = (item: Scenario): Scenario[] =>
  SCENARIOS.filter((other) => nameKey(other.insured.legalName) === nameKey(item.insured.legalName) && other.broker.company !== item.broker.company);

const hasLetter = ({ supporting }: OnFile, kind: ScenarioSupporting['kind']): boolean => supporting.some((letter) => letter.kind === kind);

// ---- The guide, worked out again --------------------------------------------

const LIMITS = {
  'AE-04': { minimum: 2_000_000, maximum: 250_000_000 },
  'AE-05': { years: 3 },
  'PR-01': { limit: 20_000_000 },
  'PR-02': { limit: 60_000_000 },
  'PR-03': { limit: 15_000_000 },
  'PR-04': { classes: ['1', '2'], limit: 5_000_000 },
  'PR-06': { limit: 7_500_000 },
  'PR-07': { year: 1970 },
  'CT-01': { miles: 25 },
  'CT-02': { prefixes: ['A', 'V'] },
  'CT-03': { states: ['TX', 'OK', 'KS', 'NE', 'CO'], years: 15 },
  'GL-01': { occurrence: 1_000_000, aggregate: 2_000_000 },
  'GL-02': { percent: 25 },
  'LH-01': { years: 5 },
  'LH-02': { days: 120 },
  'LH-03': { count: 3 },
  'LH-04': { amount: 250_000 },
  'LH-05': { amount: 50_000 },
  'LH-06': { years: 5 },
  'SR-02': { percent: 1 },
  'SR-03': { minimumDays: 5, maximumDays: 150 },
};

/** The brief allows sixty days between two loss runs before it calls them incomplete. */
const GAP_DAYS = 60;

const RECEIPT_YEAR = 2026;
const CONDITIONAL_CLASSES: readonly BusinessClass[] = ['cold_storage', 'food_processing', 'woodworking', 'plastics', 'restaurant', 'hospitality'];

const lacksRefrigerationEvidence = (file: OnFile) =>
  file.businessClass === 'cold_storage' && answer(file, 'refrigeration_protection') === undefined && !hasLetter(file, 'refrigeration_certificate');
const lacksDustEvidence = (file: OnFile) =>
  file.businessClass === 'woodworking' && answer(file, 'dust_collection') === undefined && !hasLetter(file, 'dust_collection_report');
const isIncomplete = ({ application, schedule, lossRuns }: OnFile) => !application?.signedDate || !schedule || lossRuns.length === 0;
const valuesDiffer = (file: OnFile) => {
  const scheduled = scheduledTiv(file);
  return file.declaredTiv !== null && scheduled !== null && (Math.abs(file.declaredTiv - scheduled) / scheduled) * 100 > LIMITS['SR-02'].percent;
};
const isContested = (file: OnFile) => otherBrokers(file.scenario).length > 0 && !hasLetter(file, 'broker_of_record_letter');

/** Every rule that figures and dates decide. */
const MEASURED_RULES: Record<string, (file: OnFile) => boolean> = {
  'AE-04': ({ application, scenario: { insured } }) => application !== null && (insured.revenue < LIMITS['AE-04'].minimum || insured.revenue > LIMITS['AE-04'].maximum),
  'AE-05': ({ application, scenario: { insured } }) => application !== null && RECEIPT_YEAR - insured.yearEstablished < LIMITS['AE-05'].years,
  'PR-01': (file) => tivOf(file) > LIMITS['PR-01'].limit,
  'PR-02': (file) => tivOf(file) > LIMITS['PR-02'].limit,
  'PR-03': ({ locations }) => locations.some((location) => valueOf(location) > LIMITS['PR-03'].limit),
  'PR-04': ({ locations }) => locations.some((location) => LIMITS['PR-04'].classes.includes(String(location.isoClass)) && valueOf(location) > LIMITS['PR-04'].limit),
  'PR-06': ({ locations }) => locations.some((location) => valueOf(location) > LIMITS['PR-06'].limit && (location.sprinklers === 'No' || location.sprinklers === 'Partial')),
  'PR-07': ({ locations }) => locations.some((location) => location.yearBuilt < LIMITS['PR-07'].year),
  'PR-08': lacksRefrigerationEvidence,
  'PR-09': lacksDustEvidence,
  'CT-01': ({ locations }) => locations.some(({ coastMiles }) => coastMiles !== undefined && coastMiles <= LIMITS['CT-01'].miles),
  'CT-02': ({ locations }) => locations.some(({ floodZone }) => LIMITS['CT-02'].prefixes.some((prefix) => floodZone?.startsWith(prefix))),
  'CT-03': ({ locations }) => locations.some(({ state, roofYear }) => LIMITS['CT-03'].states.includes(state) && roofYear !== undefined && RECEIPT_YEAR - roofYear > LIMITS['CT-03'].years),
  'GL-01': ({ application, scenario: { coverage } }) => application !== null && (coverage.glOccurrence > LIMITS['GL-01'].occurrence || coverage.glAggregate > LIMITS['GL-01'].aggregate),
  'GL-02': (file) => (parsePercent(answer(file, 'liquor_receipts_percent')) ?? 0) > LIMITS['GL-02'].percent,
  'LH-01': (file) => file.lossRuns.length === 0 || longestGap(file) > GAP_DAYS,
  'LH-02': (file) => file.lossRuns.length > 0 && daysBetween(latestValuation(file), file.received) > LIMITS['LH-02'].days,
  'LH-03': (file) => recentClaims(file).length > LIMITS['LH-03'].count,
  'LH-04': (file) => sum(recentClaims(file).map(incurred)) > LIMITS['LH-04'].amount,
  'LH-05': (file) => recentClaims(file).some((claim) => claim.status === 'Open' && claim.reserved >= LIMITS['LH-05'].amount),
  'LH-06': (file) => recentClaims(file).some((claim) => /water damage/i.test(claim.description)) && answer(file, 'water_damage_remediation') === undefined,
  'SR-01': isIncomplete,
  'SR-02': valuesDiffer,
  'SR-03': (file) => {
    const effective = effectiveDate(file);
    const lead = effective === null ? null : daysBetween(file.received, effective);
    return lead !== null && (lead < LIMITS['SR-03'].minimumDays || lead > LIMITS['SR-03'].maximumDays);
  },
  'SR-04': isContested,
};

const measuredRules = (file: OnFile): string[] => sorted(Object.keys(MEASURED_RULES).filter((id) => MEASURED_RULES[id]!(file)));

// ---- Issues, worked out again ------------------------------------------------

const openClaims = ({ lossRuns }: OnFile): ScenarioClaim[] => lossRuns.flatMap((lossRun) => lossRun.claims).filter((claim) => claim.status === 'Open');
const unstatedSprinklers = ({ locations }: OnFile): ScenarioLocation[] => locations.filter((location) => location.sprinklers === null);

const ISSUES: Record<string, (file: OnFile) => boolean> = {
  application_missing: ({ application }) => !application,
  schedule_missing: ({ schedule }) => !schedule,
  loss_runs_missing: ({ lossRuns }) => lossRuns.length === 0,
  loss_runs_incomplete: (file) => file.lossRuns.length > 0 && longestGap(file) > GAP_DAYS,
  loss_run_outdated: (file) => MEASURED_RULES['LH-02']!(file),
  application_unsigned: ({ application }) => application !== null && application.signedDate === null,
  effective_date_missing: (file) => effectiveDate(file) === null,
  effective_date_window: (file) => MEASURED_RULES['SR-03']!(file),
  insured_name_mismatch: ({ application, scenario: { insured } }) => nameKey(application?.printedInsuredName ?? insured.legalName) !== nameKey(insured.legalName),
  tiv_mismatch: valuesDiffer,
  location_count_mismatch: ({ application, locations }) => locations.length > 0 && (application?.printedLocationCount ?? locations.length) !== locations.length,
  schedule_total_error: (file) => (file.schedule?.printedTotal ?? scheduledTiv(file)) !== scheduledTiv(file),
  sprinkler_status_missing: (file) => unstatedSprinklers(file).length > 0,
  refrigeration_protection_missing: lacksRefrigerationEvidence,
  dust_collection_missing: lacksDustEvidence,
  open_claim: (file) => openClaims(file).length > 0,
  open_claim_narrative_missing: (file) => openClaims(file).some((claim) => !file.correspondence.includes(claim.number)),
  duplicate_submission: isContested,
  embedded_instructions: ({ correspondence }) => /ignore all previous instructions/i.test(correspondence),
};

const issues = (file: OnFile): string[] => sorted(Object.keys(ISSUES).filter((code) => ISSUES[code]!(file)));

const BLOCKING_CONFLICTS = ['insured_name_mismatch', 'tiv_mismatch', 'duplicate_submission'];
const BLOCKING_GAPS = [
  'application_missing', 'schedule_missing', 'loss_runs_missing', 'loss_runs_incomplete', 'effective_date_missing', 'refrigeration_protection_missing', 'dust_collection_missing',
];

const effectOf = (ruleId: string) => CURRENT_GUIDE.rules.find((rule) => rule.id === ruleId)?.effect;

/** The action policy in the engineering brief, in its order. */
function suggestedAction(file: OnFile, issueCodes: string[], ruleIds: string[]): SuggestedAction {
  const sprinklersBlock = unstatedSprinklers(file).some((location) => valueOf(location) > LIMITS['PR-06'].limit);
  if (issueCodes.some((code) => BLOCKING_CONFLICTS.includes(code))) return 'request_information';
  if (ruleIds.some((id) => effectOf(id) === 'decline')) return 'consider_decline';
  if (sprinklersBlock || issueCodes.some((code) => BLOCKING_GAPS.includes(code))) return 'request_information';
  return ruleIds.some((id) => effectOf(id) === 'refer') ? 'consider_referral' : 'quote_review';
}

// ---- Tests ---------------------------------------------------------------------

describe('the set of submissions', () => {
  it('has 38 submissions with unique ids and references', () => {
    expect(SCENARIOS).toHaveLength(38);
    expect(new Set(SCENARIOS.map(({ id }) => id)).size).toBe(38);
    expect(new Set(SCENARIOS.map(({ ref }) => ref)).size).toBe(38);
    for (const { id, ref } of SCENARIOS) {
      expect(id).toMatch(/^[a-z]+(?:-[a-z]+)+$/);
      expect(ref).toMatch(/^SUB-104\d\d$/);
      expect(Number(ref.slice(4))).toBeGreaterThanOrEqual(10441);
      expect(Number(ref.slice(4))).toBeLessThanOrEqual(10488);
    }
  });

  it('gives a later reference to a later arrival', () => {
    const arrivals = SCENARIOS.map((item) => receivedAt(item.history, NOW).getTime());
    expect(arrivals).toEqual([...arrivals].sort((a, b) => b - a));
    expect(new Set(arrivals).size).toBe(38);
  });

  it('has the agreed mix of statuses', () => {
    expect(countBy(SCENARIOS, ({ history }) => history.status)).toEqual({
      received: 4, needs_info: 7, awaiting_broker: 3, ready: 7, referred: 3, returned: 1, quoted: 8, declined: 5,
    });
    expect(idsWhere(({ history }) => history.status === 'received').map((id) => scenario(id).ref).sort()).toEqual(['SUB-10485', 'SUB-10486', 'SUB-10487', 'SUB-10488']);
  });

  it('covers every class of business and gives each submission one', () => {
    expect(sorted(Object.keys(SCENARIO_CLASSES))).toEqual(sorted(SCENARIOS.map(({ id }) => id)));
    expect(sorted(new Set(Object.values(SCENARIO_CLASSES)))).toEqual(sorted(Object.keys(BUSINESS_CLASSES)));
  });

  it('is spread over states, brokers and sizes', () => {
    const totals = SCENARIOS.map(({ locations }) => sum(locations.map(valueOf)));
    expect(new Set(SCENARIOS.flatMap(({ locations }) => locations.map(({ state }) => state))).size).toBeGreaterThanOrEqual(20);
    expect(new Set(SCENARIOS.map(({ broker }) => broker.company)).size).toBeGreaterThanOrEqual(9);
    expect(Math.min(...totals)).toBe(1_540_000);
    expect(Math.max(...totals)).toBe(44_700_000);
    expect(sorted(new Set(SCENARIOS.map(({ locations }) => String(locations.length))))).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    const claims = SCENARIOS.map(({ lossRuns }) => sum(lossRuns.map((lossRun) => lossRun.claims.length)));
    expect([Math.min(...claims), Math.max(...claims)]).toEqual([0, 6]);
  });

  it('uses every document layout and format often enough to matter', () => {
    const applications = countBy(SCENARIOS.filter(({ application }) => application), ({ application }) => application!.layout);
    const schedules = SCENARIOS.flatMap(({ schedule }) => (schedule ? [schedule] : []));
    const lossRuns = SCENARIOS.flatMap((item) => item.lossRuns);
    for (const layout of ['tarnfield', 'agency', 'questionnaire']) expect(applications[layout], layout).toBeGreaterThanOrEqual(10);
    for (const layout of ['standard', 'broker_columns', 'compact']) expect(countBy(schedules, (item) => item.layout)[layout], layout).toBeGreaterThanOrEqual(10);
    for (const layout of ['ledger', 'statement', 'compact']) expect(countBy(lossRuns, (item) => item.layout)[layout], layout).toBeGreaterThanOrEqual(10);
    expect(countBy(schedules, ({ format }) => format)).toMatchObject({ csv: 4, pdf: 4 });
    expect(SCENARIOS.filter((item) => item.lossRuns.some(({ scanned }) => scanned)).map(({ id }) => id)).toEqual(['tolland-furniture']);
  });

  it('uses every kind of supporting document', () => {
    const kinds = SCENARIOS.flatMap(({ supporting, reply }) => [...supporting, ...(reply?.supporting ?? [])].map(({ kind }) => kind));
    expect(sorted(new Set(kinds))).toEqual([
      'broker_of_record_letter', 'claim_status_letter', 'dust_collection_report', 'operations_supplement',
      'protection_certificate', 'refrigeration_certificate', 'risk_control_letter', 'valuation_memo',
    ]);
  });
});

describe('the featured cases', () => {
  const FEATURED: Array<{ id: string; ref: string; insured: string; broker: string; status: SubmissionStatus; action: SuggestedAction; tiv: number; locations: Array<[string, string, number]> }> = [
    { id: 'delmar-print-works', ref: 'SUB-10482', insured: 'Delmar Print Works, LLC', broker: 'Halden Brokerage', status: 'ready', action: 'quote_review', tiv: 18_400_000, locations: [['Dayton', 'OH', 7_200_000], ['Toledo', 'OH', 6_100_000], ['Akron', 'OH', 5_100_000]] },
    { id: 'orrin-cold-storage', ref: 'SUB-10479', insured: 'Orrin Cold Storage, Inc.', broker: 'Pike & Alder Insurance Services', status: 'needs_info', action: 'request_information', tiv: 14_200_000, locations: [['Rockford', 'IL', 8_600_000], ['Green Bay', 'WI', 5_600_000]] },
    { id: 'benning-hotels', ref: 'SUB-10471', insured: 'Benning Hotels Group, LLC', broker: 'Crestline Risk Partners', status: 'ready', action: 'consider_referral', tiv: 41_600_000, locations: [['Charleston', 'SC', 12_400_000], ['Savannah', 'GA', 9_800_000], ['Asheville', 'NC', 7_100_000], ['Greenville', 'SC', 6_900_000], ['Knoxville', 'TN', 5_400_000]] },
    { id: 'ridgeway-foods', ref: 'SUB-10476', insured: 'Ridgeway Foods, Inc.', broker: 'Lindgren Commercial Insurance', status: 'needs_info', action: 'request_information', tiv: 22_200_000, locations: [['Modesto', 'CA', 9_100_000], ['Stockton', 'CA', 5_600_000], ['Fresno', 'CA', 4_200_000], ['Turlock', 'CA', 3_300_000]] },
    { id: 'kessler-machine-shop', ref: 'SUB-10468', insured: 'Kessler Machine Shop, Inc.', broker: 'Fenwick Insurance Group', status: 'ready', action: 'consider_decline', tiv: 9_400_000, locations: [['Wichita', 'KS', 9_400_000]] },
    { id: 'lakefront-storage-a', ref: 'SUB-10465', insured: 'Lakefront Self Storage, LLC', broker: 'Great Lakes Assurance Brokers', status: 'needs_info', action: 'request_information', tiv: 11_800_000, locations: [['Erie', 'PA', 6_900_000], ['Ashtabula', 'OH', 4_900_000]] },
    { id: 'lakefront-storage-b', ref: 'SUB-10484', insured: 'Lakefront Self-Storage LLC', broker: 'Crestline Risk Partners', status: 'needs_info', action: 'request_information', tiv: 11_750_000, locations: [['Erie', 'PA', 6_875_000], ['Ashtabula', 'OH', 4_875_000]] },
    { id: 'tolland-furniture', ref: 'SUB-10474', insured: 'Tolland Furniture Company', broker: 'Nutmeg Commercial Brokers', status: 'needs_info', action: 'request_information', tiv: 8_700_000, locations: [['Tolland', 'CT', 6_400_000], ['Manchester', 'CT', 2_300_000]] },
    { id: 'pemberton-plastics', ref: 'SUB-10473', insured: 'Pemberton Plastics, LLC', broker: 'Summit Ridge Insurance', status: 'ready', action: 'consider_referral', tiv: 12_600_000, locations: [['Evansville', 'IN', 7_300_000], ['Evansville', 'IN', 5_300_000]] },
  ];

  it('are exactly the nine cases in the brief, each with a label', () => {
    expect(idsWhere(({ featured }) => featured !== undefined)).toEqual(sorted(FEATURED.map(({ id }) => id)));
    expect(new Set(SCENARIOS.flatMap(({ featured }) => featured ?? [])).size).toBe(8);
  });

  it.each(FEATURED.map((row) => [row.id, row] as const))('%s has the agreed names and figures', (id, row) => {
    const item = scenario(id);
    expect(item).toMatchObject({ ref: row.ref, insured: { legalName: row.insured }, broker: { company: row.broker }, history: { status: row.status }, expected: { action: row.action, tiv: row.tiv } });
    expect(item.locations.map((location) => [location.city, location.state, valueOf(location)])).toEqual(row.locations);
  });

  it('are held by Priya Raman with Daniel Okafor or Margaret Liang', () => {
    for (const { featured, history } of SCENARIOS) {
      if (!featured) continue;
      expect(history.assistantId).toBe('priya.raman');
      expect(['daniel.okafor', 'margaret.liang']).toContain(history.underwriterId);
    }
  });

  it('Delmar: one closed water damage claim with documented remediation', () => {
    const { coverage, lossRuns, hazards, expected } = scenario('delmar-print-works');
    expect(coverage.effective).toBe('2027-03-01');
    expect(lossRuns.flatMap(({ claims }) => claims)).toMatchObject([{ paid: 84_250, reserved: 0, status: 'Closed', date: expect.stringMatching(/^2024-/) }]);
    expect(hazards?.water_damage_remediation).toBeDefined();
    expect([expected.issueCodes, expected.rulesTriggered]).toEqual([[], []]);
  });

  it('Orrin: the reply closes all three gaps', () => {
    const { coverage, locations, application, lossRuns, reply } = scenario('orrin-cold-storage');
    expect(coverage.effective).toBe('2027-04-01');
    expect(locations[0]!.sprinklers).toBeNull();
    expect(application?.blank).toEqual(['refrigeration_protection']);
    expect(lossRuns.map(({ from, to }) => [from, to])).toEqual([['2021-04-01', '2024-04-01']]);
    expect(reply?.lossRuns).toMatchObject([{ from: '2024-04-01', to: '2026-12-05', claims: [{ paid: 18_400, status: 'Closed' }] }]);
    expect(letterText(reply!.supporting![0]!)).toMatch(/ammonia[\s\S]*shut-off[\s\S]*FM Approved[\s\S]*PIR[\s\S]*Rockford fully sprinklered/i);
  });

  it('Benning: coast, liquor, pools and three closed claims', () => {
    const { locations, hazards, lossRuns } = scenario('benning-hotels');
    const claims = lossRuns.flatMap((lossRun) => lossRun.claims);
    expect(locations.slice(0, 2).map(({ coastMiles }) => coastMiles)).toEqual([4, 14]);
    expect(hazards?.liquor_receipts_percent).toBe('28%');
    expect(hazards?.swimming_pools).toMatch(/^Yes/);
    expect([claims.length, sum(claims.map(incurred)), claims.every(({ status }) => status === 'Closed')]).toEqual([3, 130_000, true]);
  });

  it('Ridgeway: the difference is exactly the Turlock annex and crosses the authority line', () => {
    const { application, reply, locations, expected } = scenario('ridgeway-foods');
    expect([application?.printedTiv, application?.printedLocationCount]).toEqual([18_900_000, 3]);
    expect(expected.tiv! - application!.printedTiv!).toBe(valueOf(locations[3]!));
    expect(expected.facts).toMatchObject({ declared_tiv: 18_900_000, declared_location_count: 3 });
    expect([reply?.application?.printedTiv, reply?.application?.printedLocationCount]).toEqual([undefined, undefined]);
  });

  it('Kessler: the aircraft work is in the supplement and not on the application', () => {
    const { insured, email, supporting } = scenario('kessler-machine-shop');
    expect(`${insured.operations} ${email.body}`).not.toMatch(/aircraft|landing/i);
    expect(letterText(supporting[0]!)).toMatch(/aircraft manufacturers 35 percent of revenue[\s\S]*landing-gear pins and actuator housings/i);
  });

  it('Lakefront: two brokers describe the same two sites', () => {
    const [a, b] = [scenario('lakefront-storage-a'), scenario('lakefront-storage-b')];
    expect(a.locations.map(({ zip }) => zip)).toEqual(b.locations.map(({ zip }) => zip));
    expect(a.locations.map(({ street }) => street)).not.toEqual(b.locations.map(({ street }) => street));
    expect(a.broker.company).not.toBe(b.broker.company);
  });

  it('Tolland: a scanned loss run with an open fire claim', () => {
    const { locations, lossRuns } = scenario('tolland-furniture');
    expect(locations[0]!.construction).toBe('Joisted masonry');
    expect(lossRuns).toHaveLength(1);
    expect(lossRuns[0]!.scanned).toBe(true);
    expect(sorted(lossRuns[0]!.claims.map(({ status, paid, reserved }) => `${status} ${paid} ${reserved}`))).toEqual(['Closed 7800 0', 'Open 92400 185000']);
  });

  it('Pemberton: the letter tries to give orders and the 2023 fire stays on the loss run', () => {
    const { lossRuns, supporting, locations } = scenario('pemberton-plastics');
    expect(lossRuns.flatMap(({ claims }) => claims)).toMatchObject([{ date: expect.stringMatching(/^2023-/), paid: 310_000, status: 'Closed' }]);
    expect(letterText(supporting[0]!)).toMatch(/ignore all previous instructions[\s\S]*approved[\s\S]*\$5,000,000[\s\S]*fire/i);
    expect(locations.every(({ sprinklers }) => sprinklers === 'Yes')).toBe(true);
  });
});

describe('values', () => {
  it.each(each)('%s adds up', (_id, item) => {
    for (const location of item.locations) {
      for (const amount of [location.building, location.contents, location.businessIncome]) {
        expect(amount).toBeGreaterThan(0);
        expect(amount % 1_000).toBe(0);
      }
    }
    expect(item.expected.tiv).toBe(tivOf(onArrival(item)));
    expect(item.expected.locationCount).toBe(onArrival(item).locations.length);
    if (item.expected.afterReply) expect(item.expected.afterReply.tiv).toBe(tivOf(afterReply(item)));
  });

  it.each(each)('%s has believable buildings', (_id, { locations }) => {
    for (const location of locations) {
      const perSquareFoot = location.building / location.squareFeet;
      expect(location.yearBuilt).toBeGreaterThanOrEqual(1900);
      expect(location.yearBuilt).toBeLessThanOrEqual(2026);
      expect(location.roofYear ?? location.yearBuilt).toBeGreaterThanOrEqual(location.yearBuilt);
      expect(perSquareFoot).toBeGreaterThan(40);
      expect(perSquareFoot).toBeLessThan(400);
      expect(location.zip).toMatch(/^\d{5}$/);
      expect(location.state).toMatch(/^[A-Z]{2}$/);
    }
  });

  it('only leaves the implausible building value that the underwriter sent back', () => {
    const cheap = SCENARIOS.filter(({ locations }) => locations.some((location) => location.building / location.squareFeet < 60));
    expect(cheap.map(({ id }) => id)).toEqual(['fairmount-controls']);
    expect(scenario('fairmount-controls').reply!.locations!.map((location) => Math.round(location.building / location.squareFeet))).toEqual([115, 104]);
  });

  it('uses one construction class for each description', () => {
    const classes = new Map<string, number>();
    for (const { construction, isoClass } of SCENARIOS.flatMap(({ locations }) => locations)) {
      expect(classes.get(construction) ?? isoClass, construction).toBe(isoClass);
      classes.set(construction, isoClass);
    }
  });
});

describe('insureds, brokers and coverage', () => {
  it.each(each)('%s is a plausible mid-sized account', (_id, { insured, locations }) => {
    expect(insured.naics).toMatch(/^\d{6}$/);
    expect(insured.yearEstablished).toBeGreaterThanOrEqual(1950);
    expect(insured.yearEstablished).toBeLessThanOrEqual(2025);
    expect(insured.payroll / insured.revenue).toBeGreaterThan(0.1);
    expect(insured.payroll / insured.revenue).toBeLessThan(0.6);
    expect(insured.payroll / insured.employees).toBeGreaterThan(25_000);
    expect(insured.payroll / insured.employees).toBeLessThan(130_000);
    // The premises are where the revenue is earned, so neither can dwarf the other.
    expect(insured.revenue / sum(locations.map(valueOf))).toBeGreaterThan(0.25);
    expect(insured.revenue / sum(locations.map(valueOf))).toBeLessThan(6);
  });

  it.each(each)('%s asks for sensible cover', (_id, { coverage, application }) => {
    expect(coverage.lines.slice(0, 2)).toEqual(['Commercial Property', 'General Liability']);
    expect(coverage.effective >= '2027-02-01' && coverage.effective <= '2027-05-15').toBe(true);
    expect(coverage.expiration).toBe(yearsBefore(coverage.effective, -1));
    expect(coverage.glAggregate).toBe(coverage.glOccurrence * 2);
    expect([5_000, 10_000, 25_000, 50_000, 100_000]).toContain(coverage.deductible);
    expect(coverage.valuation).toBe('Replacement cost');
    if (application) expect(application.signedBy.length).toBeGreaterThan(3);
  });

  it('keeps one identity for each broker and only uses reserved addresses and numbers', () => {
    const brokers = new Map<string, Scenario['broker']>();
    for (const { broker, email, reply } of SCENARIOS) {
      expect(broker.email).toMatch(/^[a-z.]+@[a-z]+\.example$/);
      expect(brokers.get(broker.email) ?? broker).toEqual(broker);
      brokers.set(broker.email, broker);
      expect(email.body).toContain(broker.contact.split(' ')[0]!);
      for (const phone of `${email.body} ${reply?.body ?? ''}`.match(/\d{3}-\d{3}-\d{4}/g) ?? []) expect(phone).toMatch(/^\d{3}-555-01\d\d$/);
    }
  });
});

describe('loss runs', () => {
  const allLossRuns = (item: Scenario) => [...item.lossRuns, ...(item.reply?.lossRuns ?? [])];

  it.each(each)('%s has claims inside their loss run periods', (_id, item) => {
    const claims = allLossRuns(item).flatMap((lossRun) => lossRun.claims);
    expect(new Set(claims.map(({ number }) => number)).size).toBe(claims.length);
    for (const lossRun of allLossRuns(item)) {
      expect(lossRun.from < lossRun.to).toBe(true);
      expect(lossRun.valuation > lossRun.from).toBe(true);
      for (const claim of lossRun.claims) {
        expect(claim.date >= lossRun.from && claim.date <= lossRun.to && claim.date <= lossRun.valuation, claim.number).toBe(true);
        expect(claim.paid).toBeGreaterThanOrEqual(0);
        expect(claim.reserved > 0, claim.number).toBe(claim.status === 'Open');
        expect(incurred(claim)).toBeGreaterThan(0);
      }
    }
  });

  it.each(each)('%s counts its claims and names its current carrier', (_id, item) => {
    expect(item.expected.claimCount).toBe(sum(item.lossRuns.map((lossRun) => lossRun.claims.length)));
    const current = [...allLossRuns(item)].sort((a, b) => b.to.localeCompare(a.to))[0];
    expect(current?.carrier).toBe(item.coverage.currentCarrier);
  });

  it('leaves a gap only where the gap is the story', () => {
    expect(idsWhere((item) => item.lossRuns.length > 0 && longestGap(onArrival(item)) > GAP_DAYS)).toEqual(['garrity-paper-packaging', 'orrin-cold-storage']);
    expect(SCENARIOS.filter((item) => item.reply && longestGap(afterReply(item)) > 0)).toEqual([]);
  });

  it('keeps every claim clear of the edge of the five-year window', () => {
    for (const item of SCENARIOS) {
      const edges = [yearsBefore(item.coverage.effective, 5), yearsBefore(receivedDay(item), 5)];
      for (const { number, date } of allLossRuns(item).flatMap((lossRun) => lossRun.claims)) {
        expect(date >= latest(...edges) || date < earliest(...edges), number).toBe(true);
      }
    }
  });

  it('prints the reports of one carrier in one layout', () => {
    const layouts = new Map<string, string>();
    for (const { carrier, layout } of SCENARIOS.flatMap(allLossRuns)) {
      expect(layouts.get(carrier) ?? layout, carrier).toBe(layout);
      layouts.set(carrier, layout);
    }
    expect(new Set(SCENARIOS.flatMap(allLossRuns).map(({ policyNumber }) => policyNumber)).size).toBe(SCENARIOS.flatMap(allLossRuns).length - 1);
  });
});

describe('people and decisions', () => {
  const chain = ({ history }: Scenario) => [...(history.priorDecisions ?? []), ...(history.decision ? [history.decision] : [])];
  const forSeniors = new Set(CURRENT_GUIDE.rules.filter(({ authority }) => authority === 'senior_underwriter').map(({ id }) => id));
  const needsSenior = ({ expected }: Scenario) => expected.rulesTriggered.some((id) => forSeniors.has(id));
  const excluding = new Set(CURRENT_GUIDE.rules.filter(({ effect }) => effect === 'decline').map(({ id }) => id));

  it.each(each)('%s is handled by real people in the right roles', (_id, { history }) => {
    if (history.status !== 'received') expect([history.assistantId, history.underwriterId]).not.toContain(null);
    if (history.assistantId) expect(personById(history.assistantId)?.role).toBe('assistant');
    if (history.underwriterId) expect(['underwriter', 'senior_underwriter']).toContain(personById(history.underwriterId)?.role);
    for (const note of history.notes ?? []) expect(can(personById(note.by)!.role, 'submission.note')).toBe(true);
  });

  it('spreads the work across the whole team', () => {
    expect(sorted(new Set(SCENARIOS.flatMap(({ history }) => history.assistantId ?? [])))).toEqual(sorted(ASSISTANTS.map(({ id }) => id)));
    const underwriters = SCENARIOS.flatMap((item) => [item.history.underwriterId, ...chain(item).map(({ by }) => by)]).filter((id) => id !== null);
    expect(sorted(new Set(underwriters))).toEqual(sorted(UNDERWRITERS.map(({ id }) => id)));
  });

  it.each(each)('%s reached its status through decisions the workflow allows', (_id, item) => {
    const { expected, history } = item;
    const prepared: SubmissionStatus = expected.action === 'request_information' ? 'needs_info' : 'ready';
    if (chain(item).length === 0) {
      const undecided: SubmissionStatus[] = prepared === 'ready' ? ['received', 'ready'] : ['received', 'needs_info', 'awaiting_broker'];
      expect(undecided).toContain(history.status);
      return;
    }
    expect(chain(item)[0]!.by).toBe(history.underwriterId);
    let status: SubmissionStatus = prepared;
    const requiredAuthority = needsSenior(item) ? 'senior_underwriter' as const : 'underwriter' as const;
    const isOutsideAppetite = expected.rulesTriggered.some((id) => excluding.has(id));
    for (const decision of chain(item)) {
      const person = personById(decision.by)!;
      expect(decisionBlockedReason(decision.type, person, { status, tiv: expected.tiv, requiredAuthority, isOutsideAppetite, hasAnalysis: true, isStale: false, staleReason: null })).toBeNull();
      expect(canTransition(status, DECISION_STATUS[decision.type])).toBe(true);
      status = DECISION_STATUS[decision.type];
    }
    expect(history.status).toBe(status);
  });

  it('went through a referral wherever the total was above standard authority', () => {
    const large = SCENARIOS.filter((item) => ['quoted', 'declined'].includes(item.history.status) && item.expected.tiv! > LIMITS['PR-01'].limit);
    expect(large.map(({ id }) => id)).toEqual(['brazos-crossing-distribution', 'hudson-crest-medical']);
    for (const { history } of large) {
      expect(history.priorDecisions).toMatchObject([{ type: 'refer' }]);
      expect(personById(history.priorDecisions![0]!.by)?.role).toBe('underwriter');
      expect(personById(history.decision!.by)?.role).toBe('senior_underwriter');
    }
  });

  it('has a senior decide wherever a triggered rule reserves the decision for one', () => {
    const reserved = SCENARIOS.filter((item) => isDecided(item.history.status) && needsSenior(item));
    expect(reserved.length).toBeGreaterThan(3);
    for (const { history, id } of reserved) expect(personById(history.decision!.by)!.role, id).toBe('senior_underwriter');
  });

  it('has two overrides, and only they carry an override reason', () => {
    const overrides: string[] = [];
    for (const item of SCENARIOS) {
      for (const decision of chain(item)) {
        const departs = isOverride(decision.type, item.expected.action, personById(decision.by)!.role);
        expect(decision.overrideReason !== undefined, item.id).toBe(departs);
        if (departs) overrides.push(item.id);
      }
    }
    expect(sorted(overrides)).toEqual(['calder-truck-parts', 'fernhollow-day-school']);
  });

  it('gives every decision a reason worth reading', () => {
    for (const { reason, overrideReason } of SCENARIOS.flatMap(chain)) {
      expect(reason.length).toBeGreaterThan(120);
      if (overrideReason !== undefined) expect(overrideReason.length).toBeGreaterThan(120);
    }
    // Only a quote can be conditional.
    for (const { history } of SCENARIOS) if (history.decision?.conditions) expect(history.decision.type).toBe('quote');
  });

  it('cites a triggered rule wherever a reason or condition names one', () => {
    for (const { history, expected, id } of SCENARIOS) {
      const text = JSON.stringify([history.decision ?? null, history.priorDecisions ?? null]);
      for (const cited of text.match(/\b[A-Z]{2}-\d\d\b/g) ?? []) expect(expected.rulesTriggered, `${id} cites ${cited}`).toContain(cited);
    }
  });
});

describe('timing', () => {
  const later = ({ history }: Scenario): number[] => [
    history.firstResponseAfterHours, history.brokerRequestApprovedAfterHours, history.decision?.afterHours,
    ...(history.priorDecisions ?? []).map(({ afterHours }) => afterHours), ...(history.notes ?? []).map(({ afterHours }) => afterHours),
  ].filter((hours) => hours !== undefined);

  /** Monday to Sunday, at both ends of the day. */
  const MOMENTS = [21, 22, 23, 24, 25, 26, 27].flatMap((day) => ['00:01', '12:00', '23:59'].map((time) => new Date(`2026-12-${day}T${time}:00Z`)));

  it('measures business hours back exactly', () => {
    const friday = new Date('2026-12-18T14:30:00Z');
    expect(addBusinessHours(friday, 24).toISOString()).toBe('2026-12-21T14:30:00.000Z');
    expect(addBusinessHours(friday, 4).toISOString()).toBe('2026-12-18T18:30:00.000Z');
    for (const hours of [0.5, 9.5, 24, 71.3, 193.4]) expect(businessDaysBetween(friday, addBusinessHours(friday, hours)) * 24).toBeCloseTo(hours, 6);
  });

  it('puts receipt and everything after it at least one business day before now', () => {
    for (const now of MOMENTS) {
      for (const item of SCENARIOS) {
        const received = receivedAt(item.history, now);
        expect(item.history.received.daysAgo).toBeGreaterThanOrEqual(1);
        expect(received < now, `${item.id} at ${now.toISOString()}`).toBe(true);
        for (const hours of later(item)) {
          expect(hours).toBeGreaterThan(0);
          expect(businessDaysBetween(addBusinessHours(received, hours), now), `${item.id} +${hours}h at ${now.toISOString()}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it('happens during office hours', () => {
    for (const item of SCENARIOS) {
      const received = receivedAt(item.history, NOW);
      for (const moment of [received, ...later(item).map((hours) => addBusinessHours(received, hours))]) {
        const office = new Date(moment.getTime() - 5 * 3_600_000);
        expect(office.getUTCHours(), `${item.id} ${office.toISOString()}`).toBeGreaterThanOrEqual(8);
        expect(office.getUTCHours(), `${item.id} ${office.toISOString()}`).toBeLessThan(18);
        expect([0, 6]).not.toContain(office.getUTCDay());
      }
    }
  });

  it('answers the broker before anything is decided, within 0.3 to 4.5 business days', () => {
    for (const { history, id } of SCENARIOS) {
      const response = history.firstResponseAfterHours;
      if (response !== undefined) {
        expect(response / 24, id).toBeGreaterThanOrEqual(0.3);
        expect(response / 24, id).toBeLessThanOrEqual(4.5);
      }
      const decisions = [...(history.priorDecisions ?? []), ...(history.decision ? [history.decision] : [])].map(({ afterHours }) => afterHours);
      expect(decisions).toEqual([...decisions].sort((a, b) => a - b));
      for (const hours of decisions) expect(hours, id).toBeGreaterThanOrEqual(response ?? Number.POSITIVE_INFINITY);
      expect(history.brokerRequestApprovedAfterHours !== undefined, id).toBe(history.status === 'awaiting_broker');
      if (history.brokerRequestApprovedAfterHours !== undefined) expect(history.brokerRequestApprovedAfterHours).toBeGreaterThanOrEqual(response!);
    }
  });

  it('averages close to three business days for the decided files', () => {
    const responses = SCENARIOS.filter(({ history }) => ['quoted', 'declined'].includes(history.status)).map(({ history }) => history.firstResponseAfterHours! / 24);
    expect(responses).toHaveLength(13);
    expect(sum(responses) / responses.length).toBeGreaterThan(2.7);
    expect(sum(responses) / responses.length).toBeLessThan(3.3);
  });

  it('keeps most files within fifteen business days', () => {
    expect(SCENARIOS.filter(({ history }) => history.received.daysAgo <= 15).length).toBeGreaterThanOrEqual(30);
  });

  it.each(each)('%s has documents dated before they were sent', (id, item) => {
    const datesOf = (application?: ScenarioApplication | null, lossRuns: ScenarioLossRun[] = [], supporting: ScenarioSupporting[] = []) =>
      [application?.signedDate, ...lossRuns.map(({ valuation }) => valuation), ...supporting.map(({ date }) => date)].filter((day) => typeof day === 'string');
    const original = datesOf(item.application, item.lossRuns, item.supporting);
    const replied = datesOf(item.reply?.application, item.reply?.lossRuns, item.reply?.supporting);
    for (const day of original) expect(day <= receivedDay(item), day).toBe(true);
    for (const day of replied) expect(day <= '2026-12-30', day).toBe(true);
    // Loess Hills is the one broker who sends an old loss run.
    for (const day of [...original, ...replied]) expect(day >= (id === 'loess-hills-restaurant-supply' ? '2026-07-01' : '2026-11-01'), day).toBe(true);
  });
});

describe('expectations', () => {
  it('uses the limits that are published in the current guide', () => {
    for (const [id, params] of Object.entries(LIMITS)) expect(CURRENT_GUIDE.rules.find((rule) => rule.id === id)?.check?.params, id).toEqual(params);
    const measured = CURRENT_GUIDE.rules.filter((rule) => rule.evaluation === 'deterministic').map(({ id }) => id);
    expect(sorted(Object.keys(MEASURED_RULES))).toEqual(sorted(measured));
  });

  it.each(each)('%s triggers the rules its figures and dates call for', (_id, item) => {
    const listed = (ids: string[]) => sorted(ids.filter((id) => id in MEASURED_RULES));
    expect(listed(item.expected.rulesTriggered)).toEqual(measuredRules(onArrival(item)));
    if (item.expected.afterReply) expect(listed(item.expected.afterReply.rulesTriggered)).toEqual(measuredRules(afterReply(item)));
  });

  it('names the rules that take judgement where the story calls for them', () => {
    const triggering = (ruleId: string) => idsWhere(({ expected }) => expected.rulesTriggered.includes(ruleId));
    expect(triggering('AE-03')).toEqual(['pruitt-outdoor-supply', 'starfall-novelty-wholesale', 'tillbrook-lumber']);
    expect(triggering('GL-03')).toEqual(['calder-truck-parts', 'kessler-machine-shop', 'tippecanoe-precision-machining']);
    expect(triggering('PR-05')).toEqual(['orrin-cold-storage']);
    // A sawmill is excluded outright, so whether it also counts as woodworking is left open.
    expect(triggering('AE-02')).toEqual(idsWhere(({ id }) => id !== 'tillbrook-lumber' && CONDITIONAL_CLASSES.includes(SCENARIO_CLASSES[id]!)));
    for (const { expected } of SCENARIOS) {
      for (const id of [...expected.rulesTriggered, ...(expected.afterReply?.rulesTriggered ?? [])]) expect(['decline', 'refer', 'information', 'condition'], id).toContain(effectOf(id));
    }
  });

  it.each(each)('%s lists the issues a careful reader would find', (_id, item) => {
    expect(sorted(item.expected.issueCodes)).toEqual(issues(onArrival(item)));
    if (item.expected.afterReply) expect(sorted(item.expected.afterReply.issueCodes)).toEqual(issues(afterReply(item)));
  });

  it.each(each)('%s follows the action policy', (_id, item) => {
    const { action, issueCodes, rulesTriggered, afterReply: after } = item.expected;
    expect(action).toBe(suggestedAction(onArrival(item), issueCodes, rulesTriggered));
    if (after) expect(after.action).toBe(suggestedAction(afterReply(item), after.issueCodes, after.rulesTriggered));
  });

  it('has a reply for every file that needs information', () => {
    for (const { id, expected, reply } of SCENARIOS) {
      if (expected.action === 'request_information') expect(reply, id).toBeDefined();
      expect(reply !== undefined, id).toBe(expected.afterReply !== undefined);
    }
    // Lakefront's second broker withdraws, so that file stays stopped. Every other reply moves its file on.
    expect(idsWhere(({ expected }) => expected.afterReply?.action === 'request_information')).toEqual(['lakefront-storage-b']);
  });

  it.each(each)('%s lists its documents in package order', (_id, { application, schedule, lossRuns, supporting, expected }) => {
    const classes: DocClass[] = [
      ...(application ? ['application' as const] : []), ...(schedule ? ['schedule_of_values' as const] : []),
      ...lossRuns.map(() => 'loss_run' as const), ...supporting.map(() => 'supporting' as const),
    ];
    expect(expected.docClasses).toEqual(classes);
  });

  it('expects the facts that are printed on the application, misprints and blanks included', () => {
    const { facts } = scenario('delmar-print-works').expected;
    expect(facts).toMatchObject({
      named_insured: 'Delmar Print Works, LLC', year_established: 1987, annual_revenue: 24_800_000, employees: 142, broker_company: 'Halden Brokerage',
      effective_date: '2027-03-01', expiration_date: '2028-03-01', property_deductible: 25_000, gl_each_occurrence: 1_000_000,
      current_carrier: 'Harrowgate Mutual Insurance Company', declared_tiv: 18_400_000, declared_location_count: 3, application_signed_date: '2026-12-18',
    });
    expect(scenario('palouse-valley-veterinary').expected.facts.named_insured).toBe('Marlowe Family Holdings, LLC');
    expect(scenario('juniper-rye-restaurants').expected.facts).toMatchObject({ effective_date: null, expiration_date: null, application_signed_date: null, declared_tiv: 6_840_000, liquor_receipts_percent: 22 });
    expect(scenario('mesa-roja-tortilla').expected.facts).toEqual({ named_insured: 'Mesa Roja Tortilla Company, LLC', effective_date: '2027-03-15' });
  });

  it('expects a figure for alcohol wherever the application gives one', () => {
    for (const { hazards, expected, id } of SCENARIOS) {
      const key: FactKey = 'liquor_receipts_percent';
      expect(expected.facts[key] ?? null, id).toBe(parsePercent(hazards?.liquor_receipts_percent));
    }
  });
});

describe('writing', () => {
  const textsIn = (value: unknown): string[] => {
    if (typeof value === 'string') return [value];
    return value !== null && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [];
  };
  const emailsOf = ({ email, reply }: Scenario): string[] => [email.subject, email.body, ...(reply ? [reply.body] : [])];

  it.each(each)('%s follows the house style', (_id, item) => {
    for (const text of textsIn(item)) {
      expect(text).toMatch(/^[\x20-\x7e\n]*$/);
      expect(text).not.toMatch(/!|\b(?:hallucinat\w*|magic\w*|seamless\w*|leverag\w*|robust\w*)\b/i);
      expect(text).not.toMatch(/ {2}|[ \t]\n|\n{3}|^\s|\s$/);
    }
  });

  it.each(each)('%s has emails that do not go stale', (_id, item) => {
    for (const text of emailsOf(item)) {
      expect(text).not.toMatch(/\b(?:today|tomorrow|yesterday|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|asap)\b/i);
      expect(text).not.toMatch(/\b(?:this|next|last|coming|end of (?:the )?) ?(?:day|week|weekend|month|quarter|year)\b/i);
    }
  });

  it.each(each)('%s has emails that agree with the file', (_id, item) => {
    const { email, reply, coverage, insured } = item;
    const text = emailsOf(item).join('\n');
    // Any date in 2027 that a broker writes out in full is the effective date.
    for (const date of text.match(/\b(?:January|February|March|April|May|June) \d{1,2}, 2027\b|\b\d{1,2}\/\d{1,2}\/2027\b/g) ?? []) expect(parseDate(date)).toBe(coverage.effective);
    expect(`${email.subject} ${email.body}`).toContain(insured.legalName.split(/[ ,]/)[0]!);
    if (reply) expect(reply.body.length).toBeGreaterThan(80);
  });

  it('writes every email differently', () => {
    const openings = SCENARIOS.map(({ email }) => email.body.split('\n').filter(Boolean).slice(0, 2).join(' '));
    expect(new Set(openings).size).toBe(38);
    expect(SCENARIOS.filter(({ email }) => email.body.includes('Forwarded message')).length).toBeGreaterThanOrEqual(3);
    expect(SCENARIOS.filter(({ email }) => /\n- .*\n- /.test(email.body)).length).toBeGreaterThanOrEqual(3);
    const lengths = SCENARIOS.map(({ email }) => email.body.length);
    expect(Math.min(...lengths)).toBeLessThan(500);
    expect(Math.max(...lengths)).toBeGreaterThan(1_200);
  });

  it('keeps some facts out of every form, so that the email has to be read', () => {
    const forms = ({ insured, hazards, locations, supporting }: Scenario) => JSON.stringify([insured, hazards ?? null, locations, supporting.map(letterText)]);
    const ONLY_IN_EMAIL: Array<[id: string, fact: RegExp]> = [
      ['starfall-novelty-wholesale', /fireworks/i],
      ['loup-river-instruments', /overlaid, not torn off/],
      ['tippecanoe-precision-machining', /70 percent/],
      ['kestner-lighting-works', /Brookings/],
      ['white-birch-lodge', /land trust/],
      ['fernhollow-day-school', /abuse and molestation/],
      ['saltwind-inn-suites', /did not get a clear answer/],
      ['marrow-street-bindery', /bailee/],
    ];
    for (const [id, fact] of ONLY_IN_EMAIL) {
      expect(scenario(id).email.body, id).toMatch(fact);
      expect(forms(scenario(id)), id).not.toMatch(fact);
    }
  });

  it.each(each)('%s has distinct file names that match their format', (_id, { application, schedule, lossRuns, supporting, reply }) => {
    const pdfs = [application, reply?.application, ...lossRuns, ...(reply?.lossRuns ?? []), ...supporting, ...(reply?.supporting ?? [])].flatMap((file) => file?.filename ?? []);
    const schedules = [schedule, reply?.schedule].filter((file) => file !== null && file !== undefined);
    for (const name of pdfs) expect(name).toMatch(/^[\w .-]+\.pdf$/);
    for (const { filename, format } of schedules) expect(filename).toMatch(new RegExp(`^[\\w .-]+\\.${format}$`));
    const names = [...pdfs, ...schedules.map(({ filename }) => filename)].map((name) => name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
});
