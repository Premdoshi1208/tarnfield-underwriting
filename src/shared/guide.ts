/**
 * Tarnfield Underwriting Appetite Guide (fictional).
 *
 * Every threshold here is an illustrative assumption written for this
 * demonstration. None of it is insurance regulation or real carrier guidance.
 *
 * `text` is what people read and what semantic retrieval searches.
 * `check` is what the rules engine evaluates. The two are kept side by side so
 * a published change to a threshold changes both.
 */
import type { GuideRule, GuideVersion, RuleSectionId } from './domain';

export const SECTION_LABEL: Record<RuleSectionId, string> = {
  eligibility: 'Eligibility and class of business',
  property: 'Property',
  catastrophe: 'Catastrophe exposure',
  liability: 'General liability',
  losses: 'Loss history',
  submission: 'Submission requirements',
  governance: 'Authority and governance',
};

export const SECTION_ORDER: RuleSectionId[] = ['eligibility', 'property', 'catastrophe', 'liability', 'losses', 'submission', 'governance'];

const RULES_2026_2: GuideRule[] = [
  // ---- Eligibility -------------------------------------------------------
  {
    id: 'AE-01', section: 'eligibility', title: 'Target classes', effect: 'eligible', evaluation: 'judgement',
    text: 'Tarnfield actively seeks established mid-sized US businesses in commercial printing, light manufacturing and assembly, wholesale distribution, dry warehousing, self storage, offices, medical offices and general retail. These classes may proceed to quote review when no other rule is triggered.',
    question: 'Is the insured primarily a commercial printer, light manufacturer or assembler, wholesale distributor, dry warehouse, self storage operator, office, medical office or general retailer?',
    keywords: ['printing', 'light manufacturing', 'wholesale', 'distribution', 'warehouse', 'self storage', 'office', 'retail', 'target class'],
  },
  {
    id: 'AE-02', section: 'eligibility', title: 'Conditional classes', effect: 'condition', evaluation: 'judgement',
    text: 'Cold storage, food processing, woodworking and furniture manufacturing, plastics manufacturing, breweries and distilleries, restaurants, and hotels are acceptable when their class-specific protections are documented. The underwriter should confirm each protection before quoting.',
    question: 'Is the insured primarily a cold storage operator, food processor, woodworking or furniture manufacturer, plastics manufacturer, brewery or distillery, restaurant, or hotel?',
    keywords: ['cold storage', 'food processing', 'woodworking', 'furniture', 'plastics', 'brewery', 'distillery', 'restaurant', 'hotel', 'conditional'],
  },
  {
    id: 'AE-03', section: 'eligibility', title: 'Excluded operations', effect: 'decline', evaluation: 'judgement',
    text: 'Outside appetite: manufacture or storage of explosives, fireworks, ammunition or firearms; cannabis cultivation or processing; foundries and smelting; bulk petroleum or chemical storage; sawmills; tire or scrap recycling; and underground mining. Consider declining when any of these is part of the insured operations, even as a minor share of revenue.',
    question: 'Do the insured operations include explosives, fireworks, ammunition, firearms, cannabis, a foundry or smelting, bulk petroleum or chemical storage, a sawmill, tire or scrap recycling, or mining?',
    keywords: ['excluded', 'prohibited', 'fireworks', 'ammunition', 'firearms', 'cannabis', 'foundry', 'sawmill', 'recycling', 'chemical storage', 'mining'],
  },
  {
    id: 'AE-04', section: 'eligibility', title: 'Size and territory', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'The guide is written for US businesses with annual revenue between $2 million and $250 million and every insured location inside the United States. Refer accounts outside that range.',
    check: { id: 'revenue_outside', params: { minimum: 2_000_000, maximum: 250_000_000 } },
    keywords: ['revenue', 'size', 'territory', 'mid-sized', 'domestic'],
  },
  {
    id: 'AE-05', section: 'eligibility', title: 'New ventures', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer any business operating for fewer than three years. New ventures lack the loss experience needed for standard authority.',
    check: { id: 'years_in_business_below', params: { years: 3 } },
    keywords: ['new venture', 'start-up', 'years in business', 'established'],
  },

  // ---- Property ----------------------------------------------------------
  {
    id: 'PR-01', section: 'property', title: 'Standard property authority', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'An underwriter may decide submissions with a total insured value up to and including $20 million across all locations. Above $20 million the submission must be referred to a senior underwriter.',
    check: { id: 'tiv_over', params: { limit: 20_000_000 } },
    keywords: ['authority', 'total insured value', 'TIV', 'twenty million', 'senior review'],
  },
  {
    id: 'PR-02', section: 'property', title: 'Maximum property capacity', effect: 'decline', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Tarnfield does not offer property capacity above $60 million total insured value. Consider declining, or ask the broker whether a layered program is being arranged.',
    check: { id: 'tiv_over', params: { limit: 60_000_000 } },
    keywords: ['capacity', 'maximum', 'sixty million', 'layered program', 'total insured value'],
  },
  {
    id: 'PR-03', section: 'property', title: 'Single location concentration', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when any one location carries more than $15 million in combined building, contents and business income values. A single fire area of that size exceeds standard authority.',
    check: { id: 'location_over', params: { limit: 15_000_000 } },
    keywords: ['single location', 'concentration', 'fire area', 'accumulation'],
  },
  {
    id: 'PR-04', section: 'property', title: 'Combustible construction', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer frame (ISO class 1) or joisted masonry (ISO class 2) buildings when the location value is above $5 million.',
    check: { id: 'iso_class_location_over', params: { classes: ['1', '2'], limit: 5_000_000 } },
    keywords: ['frame', 'joisted masonry', 'combustible', 'construction', 'ISO class'],
  },
  {
    id: 'PR-05', section: 'property', title: 'Insulated panel construction', effect: 'refer', authority: 'senior_underwriter', evaluation: 'judgement',
    text: 'Insulated metal panels with expanded polystyrene or unlisted foam cores spread fire inside the wall. Refer unless the panels carry an FM Approval, UL listing or equivalent fire rating and the evidence is in the file.',
    question: 'Do the documents describe foam-core insulated panels that have no stated FM Approval, UL listing or fire rating?',
    keywords: ['insulated panels', 'foam core', 'polystyrene', 'EPS', 'polyurethane', 'sandwich panel', 'cold storage'],
  },
  {
    id: 'PR-06', section: 'property', title: 'Sprinkler protection', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Any location with a value above $7.5 million must be fully sprinklered. Refer when protection is partial or absent. Request confirmation when the schedule does not say.',
    check: { id: 'sprinklers_required_over', params: { limit: 7_500_000 } },
    keywords: ['sprinkler', 'automatic sprinklers', 'protection', 'wet system', 'dry system'],
  },
  {
    id: 'PR-07', section: 'property', title: 'Older buildings', effect: 'condition', evaluation: 'deterministic',
    text: 'For buildings constructed before 1970, confirm the year of the last roof, wiring, heating and plumbing updates. Quote subject to a satisfactory survey when update years are not supplied.',
    check: { id: 'built_before', params: { year: 1970 } },
    keywords: ['year built', 'older building', 'updates', 'roof', 'wiring', 'plumbing', 'survey'],
  },
  {
    id: 'PR-08', section: 'property', title: 'Refrigerated occupancies', effect: 'information', evaluation: 'deterministic',
    text: 'Cold storage and refrigerated food occupancies must document ammonia or refrigerant leak detection, automatic shut-off and a current maintenance contract. Without that evidence the submission is incomplete.',
    check: { id: 'class_fact_required', params: { classes: ['cold_storage'], fact: 'refrigeration_protection' } },
    keywords: ['refrigeration', 'ammonia', 'leak detection', 'cold storage', 'freezer', 'maintenance contract'],
  },
  {
    id: 'PR-09', section: 'property', title: 'Woodworking dust control', effect: 'information', evaluation: 'deterministic',
    text: 'Woodworking and furniture manufacturers must document a dust collection system with spark detection and a cleaning schedule. Without that evidence the submission is incomplete.',
    check: { id: 'class_fact_required', params: { classes: ['woodworking'], fact: 'dust_collection' } },
    keywords: ['woodworking', 'furniture', 'dust collection', 'spark detection', 'combustible dust'],
  },

  // ---- Catastrophe -------------------------------------------------------
  {
    id: 'CT-01', section: 'catastrophe', title: 'Coastal wind', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when any location is within 25 miles of the Atlantic or Gulf coast. A named storm deductible of at least 2 percent of location value applies.',
    check: { id: 'coast_within_miles', params: { miles: 25 } },
    keywords: ['coastal', 'hurricane', 'named storm', 'wind', 'Atlantic', 'Gulf', 'distance to coast'],
  },
  {
    id: 'CT-02', section: 'catastrophe', title: 'Flood zones', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when any location is in a FEMA special flood hazard area (zones beginning with A or V). Flood is otherwise excluded.',
    check: { id: 'flood_zone_prefix', params: { prefixes: ['A', 'V'] } },
    keywords: ['flood', 'FEMA', 'flood zone', 'special flood hazard area'],
  },
  {
    id: 'CT-03', section: 'catastrophe', title: 'Convective storm and roof age', effect: 'condition', evaluation: 'deterministic',
    text: 'In Texas, Oklahoma, Kansas, Nebraska and Colorado, roofs older than 15 years are quoted on an actual cash value basis with a 2 percent wind and hail deductible.',
    check: { id: 'roof_age_in_states', params: { states: ['TX', 'OK', 'KS', 'NE', 'CO'], years: 15 } },
    keywords: ['hail', 'convective storm', 'tornado', 'roof age', 'actual cash value'],
  },

  // ---- General liability -------------------------------------------------
  {
    id: 'GL-01', section: 'liability', title: 'Standard liability limits', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Standard authority is $1 million each occurrence and $2 million general aggregate. Refer requests for higher primary limits.',
    check: { id: 'gl_limits_over', params: { occurrence: 1_000_000, aggregate: 2_000_000 } },
    keywords: ['general liability', 'each occurrence', 'aggregate', 'limits'],
  },
  {
    id: 'GL-02', section: 'liability', title: 'Hospitality and liquor exposure', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer hotels, restaurants and venues where alcohol is more than 25 percent of receipts at any location. Liquor liability must be written separately.',
    check: { id: 'liquor_receipts_over', params: { percent: 25 } },
    keywords: ['liquor', 'alcohol', 'bar', 'hotel', 'restaurant', 'hospitality'],
  },
  {
    id: 'GL-03', section: 'liability', title: 'Critical-use products', effect: 'decline', evaluation: 'judgement',
    text: 'Outside appetite: insureds that make or sell parts for aircraft or spacecraft, implantable medical devices, or vehicle brakes and steering. Product failure in these uses is catastrophic and is excluded from the liability treaty. Consider declining even when these parts are a minority of revenue.',
    question: 'Does the insured make or sell parts for aircraft, spacecraft, implantable medical devices, or vehicle brakes or steering?',
    keywords: ['aircraft', 'aerospace', 'landing gear', 'flight', 'medical implants', 'braking', 'steering', 'products liability', 'machining'],
  },

  // ---- Loss history ------------------------------------------------------
  {
    id: 'LH-01', section: 'losses', title: 'Five years of loss runs', effect: 'information', evaluation: 'deterministic',
    text: 'Carrier loss runs covering the last five years are required for property and general liability. Gaps must be filled or explained before review.',
    check: { id: 'loss_years_below', params: { years: 5 } },
    keywords: ['loss runs', 'five years', 'claims history', 'prior carrier', 'gap'],
  },
  {
    id: 'LH-02', section: 'losses', title: 'Loss run currency', effect: 'condition', evaluation: 'deterministic',
    text: 'The most recent loss run should be valued within 120 days of receipt. Older loss runs are accepted for review, but updated runs are needed before a quote is released.',
    check: { id: 'loss_valuation_older_than', params: { days: 120 } },
    keywords: ['valuation date', 'currently valued', 'loss run'],
  },
  {
    id: 'LH-03', section: 'losses', title: 'Loss frequency', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when there are more than three claims in the last five years, regardless of size.',
    check: { id: 'claim_count_over', params: { count: 3 } },
    keywords: ['frequency', 'number of claims', 'claim count'],
  },
  {
    id: 'LH-04', section: 'losses', title: 'Loss severity', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when total incurred losses over the last five years are above $250,000.',
    check: { id: 'incurred_over', params: { amount: 250_000 } },
    keywords: ['severity', 'incurred', 'large loss', 'total losses'],
  },
  {
    id: 'LH-05', section: 'losses', title: 'Open claims', effect: 'refer', authority: 'senior_underwriter', evaluation: 'deterministic',
    text: 'Refer when any open claim has a reserve of $50,000 or more. Every open claim needs a short status narrative from the broker or carrier.',
    check: { id: 'open_reserve_at_least', params: { amount: 50_000 } },
    keywords: ['open claim', 'reserve', 'litigation', 'status narrative'],
  },
  {
    id: 'LH-06', section: 'losses', title: 'Prior water damage', effect: 'condition', evaluation: 'deterministic',
    text: 'After a water damage loss in the last five years, confirm what was repaired and whether leak detection is in place. Apply a $25,000 water damage deductible when no remediation is documented.',
    check: { id: 'water_damage_without_remediation', params: { years: 5 } },
    keywords: ['water damage', 'leak', 'burst pipe', 'remediation', 'deductible'],
  },

  // ---- Submission requirements -------------------------------------------
  {
    id: 'SR-01', section: 'submission', title: 'Required documents', effect: 'information', evaluation: 'deterministic',
    text: 'A complete submission contains a signed application, a schedule of locations and insured values, and carrier loss runs. Request whatever is missing before underwriting review.',
    check: { id: 'required_documents', params: { documents: ['application', 'schedule_of_values', 'loss_run'] } },
    keywords: ['required documents', 'application', 'schedule of values', 'loss runs', 'complete submission'],
  },
  {
    id: 'SR-02', section: 'submission', title: 'Values must reconcile', effect: 'information', evaluation: 'deterministic',
    text: 'The total insured value on the application must match the schedule of values within 1 percent. No quote, referral or decline suggestion is made until a material difference is explained in writing.',
    check: { id: 'tiv_mismatch_over', params: { percent: 1 } },
    keywords: ['reconcile', 'mismatch', 'discrepancy', 'statement of values', 'total insured value'],
  },
  {
    id: 'SR-03', section: 'submission', title: 'Effective date window', effect: 'information', evaluation: 'deterministic',
    text: 'Requested effective dates must fall between 5 and 150 days after the submission is received. Backdated coverage is not offered.',
    check: { id: 'effective_date_window', params: { minimumDays: 5, maximumDays: 150 } },
    keywords: ['effective date', 'inception', 'backdated', 'proposed date'],
  },
  {
    id: 'SR-04', section: 'submission', title: 'Broker of record', effect: 'information', evaluation: 'deterministic',
    text: 'When two brokers submit the same insured, work stops on both files until a signed broker of record letter identifies who represents the client.',
    check: { id: 'duplicate_other_broker', params: {} },
    keywords: ['broker of record', 'duplicate', 'two brokers', 'same insured'],
  },

  // ---- Governance --------------------------------------------------------
  {
    id: 'GV-01', section: 'governance', title: 'Human decision required', effect: 'eligible', evaluation: 'reference',
    text: 'Only a named underwriter with sufficient authority may quote, decline or refer. Automated analysis may summarize evidence and suggest a next step. It may not make, record or communicate a decision. Every decision is stored with its reason, evidence and guide version, and departures from the suggestion are explained.',
    keywords: ['human', 'authority', 'decision', 'automated', 'AI', 'audit', 'override', 'record'],
  },
];

/** The earlier edition, kept because past decisions refer to it. */
const RULES_2026_1: GuideRule[] = RULES_2026_2.filter((r) => r.id !== 'PR-08').map((r) => {
  switch (r.id) {
    case 'PR-06':
      return { ...r, text: 'Any location with a value above $10 million must be fully sprinklered. Refer when protection is partial or absent. Request confirmation when the schedule does not say.', check: { id: 'sprinklers_required_over', params: { limit: 10_000_000 } } };
    case 'LH-04':
      return { ...r, text: 'Refer when total incurred losses over the last five years are above $350,000.', check: { id: 'incurred_over', params: { amount: 350_000 } } };
    case 'GL-02':
      return { ...r, text: 'Refer hotels, restaurants and venues where alcohol is more than 35 percent of receipts at any location. Liquor liability must be written separately.', check: { id: 'liquor_receipts_over', params: { percent: 35 } } };
    default:
      return r;
  }
});

export type GuideVersionSource = Omit<GuideVersion, 'contentHash'>;

/** Newest last. */
export const GUIDE_VERSIONS: GuideVersionSource[] = [
  {
    version: '2026.1',
    title: 'Commercial Property and General Liability Appetite Guide',
    effectiveFrom: '2026-01-15',
    publishedAt: '2026-01-12T15:00:00.000Z',
    publishedBy: 'margaret.liang',
    changeNote: 'Annual edition.',
    rules: RULES_2026_1,
  },
  {
    version: '2026.2',
    title: 'Commercial Property and General Liability Appetite Guide',
    effectiveFrom: '2026-10-01',
    publishedAt: '2026-09-24T14:30:00.000Z',
    publishedBy: 'margaret.liang',
    changeNote: 'Lowered the sprinkler threshold from $10M to $7.5M, the five-year incurred threshold from $350K to $250K and the liquor receipts threshold from 35% to 25%. Added PR-08 for refrigerated occupancies.',
    rules: RULES_2026_2,
  },
];

export const CURRENT_GUIDE = GUIDE_VERSIONS[GUIDE_VERSIONS.length - 1]!;

/** Classes of business the decision model chooses between. */
export const BUSINESS_CLASSES = {
  printing: 'Commercial printing and binding',
  light_manufacturing: 'Light manufacturing or assembly',
  metalworking: 'Metal fabrication or machining',
  woodworking: 'Woodworking or furniture manufacturing',
  plastics: 'Plastics or rubber manufacturing',
  food_processing: 'Food or beverage processing, including breweries and distilleries',
  cold_storage: 'Cold storage or refrigerated warehousing',
  warehouse_distribution: 'Dry warehousing or wholesale distribution',
  retail: 'Retail stores',
  office: 'Offices or professional services',
  medical_office: 'Medical, dental or veterinary offices',
  hospitality: 'Hotels, motels or resorts',
  restaurant: 'Restaurants, bars or event venues',
  self_storage: 'Self storage facilities',
  automotive: 'Vehicle dealers, body shops, repair or parts',
  other: 'Something else',
} as const;

export type BusinessClass = keyof typeof BUSINESS_CLASSES;
