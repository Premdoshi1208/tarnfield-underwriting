/**
 * Fictional submissions on demand. The same seed, template and receipt date
 * always give the same scenario. Figures are drawn from ranges that keep each
 * template's story true, and `expected` is worked out from the finished
 * scenario with the thresholds of the current appetite guide.
 */
import type { SuggestedAction } from '../shared/domain';
import { daysBetween, formatMoney } from '../shared/format';
import { CURRENT_GUIDE } from '../shared/guide';
import type { BusinessClass } from '../shared/guide';
import { addressLine, addYears, claimTotals, locationTotal, totalInsuredValue } from './render/values';
import type {
  Scenario, ScenarioApplication, ScenarioClaim, ScenarioEmail, ScenarioExpectation, ScenarioLocation, ScenarioLossRun, ScenarioReply, ScenarioSchedule, ScenarioSupporting, TemplateId,
} from './types';

/** Receipt date used when the caller does not give one. Every date in the scenario is relative to it. */
export const DEFAULT_RECEIVED_ON = '2026-12-30';

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------

type Range = readonly [min: number, max: number];

interface Dice {
  /** Whole number, both ends included. */
  int(range: Range): number;
  /** Amount in dollars, rounded to `step`. */
  money(range: Range, step: number): number;
  /** A percentage of an amount, rounded to `step` dollars. */
  share(amount: number, percent: Range, step: number): number;
  pick<T>(items: readonly T[]): T;
  /** Different items, in random order. */
  draw<T>(items: readonly T[], count: number): T[];
  chance(probability: number): boolean;
}

/** Mulberry32, seeded with every bit of the number so that timestamps and fractions work as seeds too. */
function rollDice(seed: number): Dice {
  const [low = 0, high = 0] = new Uint32Array(new Float64Array([seed]).buffer);
  let state = (Math.imul(low ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(high, 0xc2b2ae35)) >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000;
  };
  const int = ([min, max]: Range) => min + Math.floor(next() * (max - min + 1));
  const money = ([min, max]: Range, step: number) => Math.round((min + next() * (max - min)) / step) * step;
  return {
    int,
    money,
    share: (amount, [min, max], step) => money([(amount * min) / 100, (amount * max) / 100], step),
    pick: (items) => items[int([0, items.length - 1])]!,
    draw: (items, count) => {
      const rest = [...items];
      return Array.from({ length: Math.min(count, rest.length) }, () => rest.splice(int([0, rest.length - 1]), 1)[0]!);
    },
    chance: (probability) => next() < probability,
  };
}

// ---------------------------------------------------------------------------
// Names and places
// ---------------------------------------------------------------------------

const NAME_FIRST = [
  'Amber', 'Ashford', 'Aspen', 'Birch', 'Blackwater', 'Bramble', 'Brightwater', 'Cedar', 'Cinder', 'Clearfork', 'Copper', 'Coral', 'Crescent',
  'Dunmore', 'Elkhorn', 'Fairmont', 'Falcon', 'Fieldstone', 'Flint', 'Foxglove', 'Garnet', 'Glenrock', 'Granite', 'Greystone', 'Hawthorn', 'Hazel',
  'Harrow', 'Heron', 'Ironwood', 'Kingfisher', 'Lantern', 'Larch', 'Linden', 'Longmeadow', 'Marlow', 'Millbrook', 'Osprey', 'Pinecrest', 'Quarry',
  'Redfern', 'Rowan', 'Sable', 'Sagebrush', 'Silverleaf', 'Stonebridge', 'Sycamore', 'Thornton', 'Trillium', 'Upland', 'Westbrook', 'Whitfield',
  'Willow', 'Winslow', 'Wren',
] as const;
const NAME_SECOND = ['Bend', 'Bluff', 'Creek', 'Crossing', 'Falls', 'Field', 'Gate', 'Grove', 'Harbor', 'Hill', 'Hollow', 'Landing', 'Park', 'Point', 'Ridge', 'Run', 'Spring', 'Valley'] as const;

const GIVEN_NAMES = [
  'Adaeze', 'Alan', 'Beatriz', 'Carolyn', 'Chidi', 'Devon', 'Elise', 'Farid', 'Gloria', 'Hiro', 'Imani', 'Jolene', 'Karim', 'Laurel', 'Mateo',
  'Noreen', 'Oscar', 'Paulette', 'Quentin', 'Rosalind', 'Soren', 'Tamika', 'Victor', 'Wendy', 'Yusuf',
] as const;
const FAMILY_NAMES = [
  'Abbott', 'Aguilar', 'Becker', 'Castellanos', 'Chowdhury', 'Dalton', 'Eriksen', 'Farrow', 'Gutierrez', 'Hadley', 'Ibarra', 'Jennings', 'Kowalski',
  'Lindholm', 'Mbeki', 'Nakamura', 'Odom', 'Prescott', 'Quigley', 'Rosen', 'Santoro', 'Tran', 'Underwood', 'Vance', 'Winfield', 'Zeller',
] as const;
const STREETS = [
  'Bellview Road', 'Canal Street', 'Commerce Drive', 'Corporate Parkway', 'Depot Street', 'Enterprise Way', 'Foundry Lane', 'Harrison Avenue', 'Industrial Boulevard',
  'Junction Road', 'Kelley Avenue', 'Lakeview Drive', 'Market Street', 'Mill Road', 'Northfield Road', 'Orchard Lane', 'Prospect Avenue', 'Railroad Avenue',
  'Sheridan Road', 'Trade Center Drive', 'Union Street', 'Vine Street', 'Washington Avenue', 'Weaver Road',
] as const;

interface City { city: string; state: string; zip: string; coastMiles?: number }

const place = (city: string, state: string, zip: string, coastMiles?: number): City => ({ city, state, zip, ...(coastMiles === undefined ? {} : { coastMiles }) });

/** Cities close enough together for one business to run several of them. States on the Atlantic or Gulf also give the distance to the coast. */
const INLAND_REGIONS: ReadonlyArray<readonly City[]> = [
  [place('Columbus', 'OH', '43207'), place('Cincinnati', 'OH', '45214'), place('Louisville', 'KY', '40203'), place('Lexington', 'KY', '40505'), place('Indianapolis', 'IN', '46218'), place('Fort Wayne', 'IN', '46803')],
  [place('Milwaukee', 'WI', '53207'), place('Madison', 'WI', '53713'), place('Minneapolis', 'MN', '55413'), place('Rochester', 'MN', '55904'), place('Des Moines', 'IA', '50313'), place('Cedar Rapids', 'IA', '52404')],
  [place('Grand Rapids', 'MI', '49503'), place('Lansing', 'MI', '48910'), place('Kalamazoo', 'MI', '49001'), place('South Bend', 'IN', '46601'), place('Canton', 'OH', '44707'), place('Youngstown', 'OH', '44505')],
  [place('Omaha', 'NE', '68107'), place('Lincoln', 'NE', '68502'), place('Topeka', 'KS', '66608'), place('Salina', 'KS', '67401'), place('Tulsa', 'OK', '74110'), place('Oklahoma City', 'OK', '73108')],
  [place('Fort Worth', 'TX', '76106', 270), place('Waco', 'TX', '76705', 185), place('Austin', 'TX', '78744', 150), place('San Antonio', 'TX', '78219', 130), place('Temple', 'TX', '76501', 165), place('Dallas', 'TX', '75212', 245)],
  [place('Denver', 'CO', '80216'), place('Colorado Springs', 'CO', '80907'), place('Pueblo', 'CO', '81003'), place('Salt Lake City', 'UT', '84104'), place('Boise', 'ID', '83705'), place('Ogden', 'UT', '84401')],
  [place('Allentown', 'PA', '18109', 80), place('Lancaster', 'PA', '17603', 95), place('York', 'PA', '17404', 115), place('Harrisburg', 'PA', '17110', 125), place('Scranton', 'PA', '18505', 105), place('Reading', 'PA', '19601', 90)],
  [place('Charlotte', 'NC', '28206', 160), place('Greensboro', 'NC', '27406', 175), place('Raleigh', 'NC', '27603', 115), place('Columbia', 'SC', '29201', 105), place('Greenville', 'SC', '29607', 205), place('Hickory', 'NC', '28602', 210)],
  [place('Nashville', 'TN', '37210'), place('Chattanooga', 'TN', '37408'), place('Knoxville', 'TN', '37917'), place('Atlanta', 'GA', '30318', 220), place('Macon', 'GA', '31201', 150), place('Huntsville', 'AL', '35801', 300)],
];
const COASTAL_REGION: readonly City[] = [
  place('Charleston', 'SC', '29405', 9), place('Savannah', 'GA', '31408', 16), place('Jacksonville', 'FL', '32218', 14), place('Wilmington', 'NC', '28405', 7), place('Brunswick', 'GA', '31520', 6), place('Norfolk', 'VA', '23502', 11),
];

/** The states where rule CT-03 looks at the age of the roof. */
const HAIL_STATES = ['TX', 'OK', 'KS', 'NE', 'CO'];

const BROKERAGES = [
  { company: 'Marlowe & Finch Insurance', domain: 'marlowefinch', city: 'Cleveland, OH' },
  { company: 'Bluestem Commercial Risk', domain: 'bluestemrisk', city: 'Kansas City, MO' },
  { company: 'Harbor Street Brokers', domain: 'harborstreetbrokers', city: 'Baltimore, MD' },
  { company: 'Ellery Insurance Partners', domain: 'ellerypartners', city: 'St. Louis, MO' },
  { company: 'Old Mill Insurance Services', domain: 'oldmillinsurance', city: 'Nashville, TN' },
  { company: 'Whitcomb Risk Advisors', domain: 'whitcombrisk', city: 'Pittsburgh, PA' },
  { company: 'Prairie Union Agency', domain: 'prairieunion', city: 'Omaha, NE' },
  { company: 'Lockhart & Voss', domain: 'lockhartvoss', city: 'Dallas, TX' },
  { company: 'Cedar Street Assurance', domain: 'cedarstreetassurance', city: 'Charlotte, NC' },
] as const;

const CARRIERS = ['Bellamy Casualty', 'Calloway Mutual', 'Corrigan Mutual', 'Fennimore Indemnity', 'Hollis Casualty', 'Pell & Carrow Indemnity', 'Quarry Hill Mutual', 'Stanmore Fire and Marine', 'Westering Insurance Company', 'Winterbourne Property and Casualty'] as const;

const CONTACT_TITLES = ['Chief Financial Officer', 'Controller', 'President', 'Vice President of Operations', 'Risk Manager', 'Managing Partner'] as const;

const ENTITIES = [
  { suffix: ', LLC', entity: 'Limited liability company' },
  { suffix: ', Inc.', entity: 'Corporation' },
  { suffix: ', LP', entity: 'Limited partnership' },
] as const;

/** Construction for a building, by how a broker writes it. */
const CONSTRUCTION = [
  { isoClass: 2, name: 'Joisted masonry' },
  { isoClass: 3, name: 'Non-combustible' },
  { isoClass: 3, name: 'Light non-combustible' },
  { isoClass: 4, name: 'Masonry non-combustible' },
  { isoClass: 5, name: 'Modified fire resistive' },
  { isoClass: 6, name: 'Fire resistive' },
] as const;

// ---------------------------------------------------------------------------
// Trades
// ---------------------------------------------------------------------------

type Hazards = NonNullable<Scenario['hazards']>;

interface LossKind { line: ScenarioClaim['line']; description: string; paid: Range }

interface Trade {
  businessClass: BusinessClass;
  industry: string;
  naics: string;
  /** Used in emails: "a commercial printer". */
  summary: string;
  names: readonly string[];
  /** Kinds of site and what happens there. The first is the main one. */
  sites: ReadonlyArray<readonly [noun: string, occupancy: string]>;
  /** The description of operations speaks of several sites, so there must be at least two. */
  severalSites?: true;
  operations: (dice: Dice, places: string) => string;
  figures: {
    /** Insured value of one site. */
    site: Range;
    /** Building and business income as percentages of that value. The rest is contents. */
    building: Range;
    income: Range;
    /** Replacement cost of the building per square foot. */
    squareFoot: Range;
    stories: Range;
    /** Annual revenue as a percentage of total insured value. */
    revenue: Range;
    /** Annual payroll as a percentage of revenue. */
    payroll: Range;
    /** Average pay for one employee. */
    wage: Range;
  };
  losses: readonly LossKind[];
  hazards?: (dice: Dice) => Hazards;
}

const NO_CRITICAL_PARTS = 'No. None of our products are used in aircraft, medical implants, or vehicle braking or steering.';

const TRADES = {
  printing: {
    businessClass: 'printing', industry: 'Commercial printing', naics: '323111', summary: 'a commercial printer', names: ['Graphics', 'Press', 'Printing'],
    sites: [['plant', 'Offset and digital printing'], ['bindery', 'Binding and mailing'], ['warehouse', 'Paper and finished goods storage']],
    operations: (dice, places) => `Commercial printer of ${dice.pick(['catalogs, brochures and direct mail', 'labels, folding cartons and store displays', 'business forms, manuals and short-run books'])} for ${dice.pick(['regional manufacturers and health systems', 'retail chains and universities', 'banks, utilities and local government'])}. Jobs run on ${dice.pick(['sheetfed offset and digital presses', 'digital presses with inline finishing'])} in ${places}. Solvents are kept in approved cabinets and waste is collected every week by a licensed contractor.`,
    figures: { site: [3_000_000, 12_000_000], building: [48, 58], income: [12, 18], squareFoot: [110, 165], stories: [1, 2], revenue: [110, 190], payroll: [22, 31], wage: [52_000, 68_000] },
    losses: [{ line: 'Equipment', description: 'Electrical arcing damaged the drive unit of a printing press.', paid: [18_000, 64_000] }],
  },
  lighting: {
    businessClass: 'light_manufacturing', industry: 'Lighting fixture assembly', naics: '335132', summary: 'a lighting fixture assembler', names: ['Lighting', 'Fixtures', 'Assembly'],
    sites: [['plant', 'Assembly of lighting fixtures'], ['distribution center', 'Finished goods storage']],
    operations: (dice, places) => `Assembles LED lighting fixtures for ${dice.pick(['offices, schools and warehouses', 'hospitals and public buildings', 'retail stores and parking structures'])}. Purchased housings, drivers and lenses are assembled, wired and tested in ${places}. There is no casting, plating or spray painting on site.`,
    figures: { site: [3_000_000, 11_000_000], building: [46, 56], income: [12, 18], squareFoot: [105, 160], stories: [1, 2], revenue: [120, 210], payroll: [18, 27], wage: [44_000, 58_000] },
    losses: [{ line: 'Products', description: 'Customer reported overheated drivers in one shipment. Fixtures replaced, no injury.', paid: [9_000, 38_000] }],
  },
  plumbing_supply: {
    businessClass: 'warehouse_distribution', industry: 'Plumbing and heating supplies wholesale', naics: '423720', summary: 'a wholesale distributor of plumbing and heating supplies', names: ['Supply', 'Distributors', 'Wholesale'],
    sites: [['distribution center', 'Wholesale warehouse, plumbing and heating supplies'], ['branch', 'Trade counter and storage'], ['warehouse', 'Rack storage of pipe and fittings']],
    operations: (dice, places) => `Wholesale distributor of plumbing, heating and air conditioning supplies to contractors. Stock is received, stored on racks up to ${dice.int([14, 22])} feet high and delivered from ${places} with company trucks. The business does not install, repair or manufacture anything.`,
    figures: { site: [2_500_000, 10_000_000], building: [44, 54], income: [8, 13], squareFoot: [85, 135], stories: [1, 1], revenue: [150, 260], payroll: [9, 15], wage: [48_000, 64_000] },
    losses: [{ line: 'Property', description: 'Forklift struck a storage rack. Rack section and boxed boilers damaged.', paid: [12_000, 52_000] }],
  },
  warehousing: {
    businessClass: 'warehouse_distribution', industry: 'General warehousing and storage', naics: '493110', summary: 'a dry warehouse operator', names: ['Warehousing', 'Logistics', 'Storage and Distribution'],
    sites: [['warehouse', 'Dry goods warehouse'], ['annex', 'Dry goods warehouse, overflow']],
    operations: (dice, places) => `Public warehouse for ${dice.pick(['packaged consumer goods and paper products', 'canned food, housewares and small appliances', 'office furniture and boxed records'])}. Goods belong to customers and are held under warehouse receipts in ${places}. There is no refrigerated storage and no repacking.`,
    figures: { site: [3_000_000, 12_000_000], building: [68, 78], income: [8, 13], squareFoot: [75, 115], stories: [1, 1], revenue: [45, 80], payroll: [28, 40], wage: [42_000, 55_000] },
    losses: [{ line: 'Property', description: 'Truck struck a dock door. Door, frame and leveler replaced.', paid: [7_000, 31_000] }],
  },
  self_storage: {
    businessClass: 'self_storage', industry: 'Self storage', naics: '531130', summary: 'a self storage operator', names: ['Self Storage', 'Mini Storage', 'Storage Centers'],
    sites: [['storage center', 'Self storage units']],
    severalSites: true,
    operations: (dice, places) => `Owns and operates self storage facilities in ${places}. Tenants rent units by the month under a lease that prohibits hazardous goods and living on the premises. Gates are controlled by keypad and ${dice.pick(['every drive aisle is covered by cameras', 'a manager is on site six days a week'])}.`,
    figures: { site: [2_500_000, 9_000_000], building: [80, 87], income: [8, 12], squareFoot: [70, 110], stories: [1, 3], revenue: [22, 34], payroll: [14, 22], wage: [38_000, 50_000] },
    losses: [{ line: 'Property', description: 'Break-in at eleven storage units. Locks and roll-up doors replaced.', paid: [5_000, 19_000] }],
  },
  engineering: {
    businessClass: 'office', industry: 'Engineering services', naics: '541330', summary: 'a civil engineering firm', names: ['Engineering', 'Engineers', 'Consulting Group'],
    sites: [['office', 'Professional office']],
    operations: (dice, places) => `Civil engineering and land surveying firm serving ${dice.pick(['cities, counties and water districts', 'private developers and school districts', 'transportation agencies and utilities'])}. The firm owns and occupies its offices in ${places}. Staff prepare designs and visit sites but do not build, supervise labor or operate heavy equipment.`,
    figures: { site: [2_000_000, 8_000_000], building: [66, 76], income: [8, 13], squareFoot: [190, 280], stories: [2, 4], revenue: [120, 200], payroll: [48, 60], wage: [78_000, 104_000] },
    losses: [{ line: 'Property', description: 'Electrical surge destroyed servers and workstations.', paid: [11_000, 36_000] }],
  },
  dental: {
    businessClass: 'medical_office', industry: 'Dental offices', naics: '621210', summary: 'a dental group', names: ['Dental Group', 'Dental Associates', 'Family Dentistry'],
    sites: [['clinic', 'Dental office']],
    severalSites: true,
    operations: (dice, places) => `General and pediatric dental practice with clinics in ${places}. Services include cleanings, fillings, crowns and ${dice.pick(['orthodontics', 'dentures'])}. Oral surgery under general anesthesia is referred to hospitals. Professional liability is insured separately.`,
    figures: { site: [1_500_000, 5_500_000], building: [50, 60], income: [14, 20], squareFoot: [230, 330], stories: [1, 2], revenue: [110, 180], payroll: [40, 52], wage: [62_000, 84_000] },
    losses: [{ line: 'General Liability', description: 'Patient tripped over a raised floor mat in the waiting room. Knee injury.', paid: [6_000, 29_000] }],
  },
  hardware: {
    businessClass: 'retail', industry: 'Hardware stores', naics: '444140', summary: 'a family-owned hardware retailer', names: ['Hardware', 'Home Center', 'Hardware and Garden'],
    sites: [['store', 'Hardware store']],
    severalSites: true,
    operations: (dice, places) => `Retail hardware stores in ${places} selling tools, paint, housewares, garden supplies and small appliances to homeowners. Each store has ${dice.pick(['key cutting and paint mixing', 'a small tool rental counter', 'an outdoor garden area in season'])}. There is no lumber yard.`,
    figures: { site: [2_000_000, 7_000_000], building: [46, 56], income: [8, 13], squareFoot: [105, 160], stories: [1, 1], revenue: [130, 220], payroll: [14, 21], wage: [34_000, 46_000] },
    losses: [{ line: 'General Liability', description: 'Customer struck by a box that fell from an upper shelf.', paid: [8_000, 44_000] }],
  },
  sheet_metal: {
    businessClass: 'metalworking', industry: 'Sheet metal fabrication', naics: '332322', summary: 'a sheet metal fabricator', names: ['Metalworks', 'Fabrication', 'Sheet Metal'],
    sites: [['fabrication shop', 'Cutting, bending and welding of sheet metal'], ['finishing shop', 'Assembly and powder coating'], ['warehouse', 'Steel storage and shipping']],
    operations: (dice, places) => `Fabricates ${dice.pick(['ductwork and equipment enclosures', 'shelving, counters and commercial kitchen hoods', 'agricultural bins, guards and brackets'])} from purchased steel and aluminum sheet in ${places}. Work includes laser cutting, bending, welding and powder coating. No forging or casting is done.`,
    figures: { site: [3_000_000, 11_000_000], building: [45, 55], income: [12, 17], squareFoot: [95, 145], stories: [1, 1], revenue: [120, 200], payroll: [24, 33], wage: [54_000, 70_000] },
    losses: [{ line: 'Property', description: 'Fire in the exhaust duct of a powder coating booth, put out by the booth system.', paid: [22_000, 88_000] }],
    hazards: () => ({ products_critical_use: NO_CRITICAL_PARTS }),
  },
  plastics: {
    businessClass: 'plastics', industry: 'Plastics product manufacturing', naics: '326199', summary: 'an injection molder', names: ['Plastics', 'Molding', 'Polymer Products'],
    sites: [['plant', 'Injection molding of plastic goods'], ['warehouse', 'Resin and finished goods storage']],
    operations: (dice, places) => `Injection molds ${dice.pick(['household containers and closet organizers', 'garden products and storage bins', 'packaging trays and point-of-sale displays'])} from purchased polypropylene and polyethylene pellets in ${places}. ${dice.int([14, 46])} presses run on two shifts. No foam is produced.`,
    figures: { site: [3_500_000, 12_000_000], building: [44, 54], income: [12, 18], squareFoot: [105, 155], stories: [1, 1], revenue: [120, 190], payroll: [18, 26], wage: [46_000, 60_000] },
    losses: [{ line: 'Equipment', description: 'Hydraulic hose failed on a molding press. Oil fire limited to one machine.', paid: [19_000, 76_000] }],
    hazards: () => ({ products_critical_use: NO_CRITICAL_PARTS }),
  },
  bakery: {
    businessClass: 'food_processing', industry: 'Commercial bakeries', naics: '311812', summary: 'a commercial bakery', names: ['Bakeries', 'Baking', 'Foods'],
    sites: [['bakery', 'Commercial bakery'], ['distribution center', 'Packaged goods storage and shipping']],
    operations: (dice, places) => `Bakes ${dice.pick(['sliced bread, buns and rolls', 'tortillas and flatbreads', 'cookies, crackers and snack bars'])} for grocery chains and food service distributors. Products are baked, cooled and packed in ${places}. The company follows a written allergen and recall plan that an outside firm audits every year.`,
    figures: { site: [3_500_000, 13_000_000], building: [44, 54], income: [13, 19], squareFoot: [150, 220], stories: [1, 2], revenue: [130, 210], payroll: [20, 28], wage: [40_000, 54_000] },
    losses: [{ line: 'Property', description: 'Fire in the exhaust stack of a tunnel oven, limited to the ductwork.', paid: [24_000, 92_000] }],
  },
  cold_storage: {
    businessClass: 'cold_storage', industry: 'Refrigerated warehousing', naics: '493120', summary: 'a public cold storage operator', names: ['Cold Storage', 'Refrigerated Logistics', 'Freezer Company'],
    sites: [['cold storage warehouse', 'Refrigerated warehouse']],
    operations: (dice, places) => `Public cold storage for ${dice.pick(['frozen vegetables, dairy and prepared meals', 'meat, poultry and frozen bakery products'])}. Palletized goods are held between -10 and 38 degrees Fahrenheit in ${places} for food manufacturers and grocery distributors. No food is processed or repacked.`,
    figures: { site: [5_000_000, 14_000_000], building: [66, 76], income: [10, 15], squareFoot: [165, 235], stories: [1, 1], revenue: [50, 85], payroll: [24, 33], wage: [48_000, 60_000] },
    losses: [{ line: 'Property', description: 'Compressor failure. Customer goods in one freezer room spoiled.', paid: [15_000, 58_000] }],
    hazards: (dice) => ({
      refrigeration_protection: `Ammonia detectors in the engine room and every cold room, automatic shut-off valves, and a maintenance contract with ${dice.int([2, 4])} visits a year.`,
      insulated_panels: 'Yes. FM Approved insulated metal panels with a PIR core in all cold rooms.',
    }),
  },
  cabinets: {
    businessClass: 'woodworking', industry: 'Wood kitchen cabinet manufacturing', naics: '337110', summary: 'a cabinet manufacturer', names: ['Cabinetry', 'Woodworks', 'Cabinet Makers'],
    sites: [['factory', 'Cabinet manufacturing'], ['showroom', 'Showroom and offices'], ['warehouse', 'Finished cabinet storage']],
    operations: (dice, places) => `Manufactures ${dice.pick(['kitchen and bath cabinets', 'office casework and store fixtures'])} from hardwood and plywood in ${places}. Panels are cut, edged, sanded and finished with water-based coatings. Installation is done by independent contractors with their own insurance.`,
    figures: { site: [2_500_000, 10_000_000], building: [46, 56], income: [11, 16], squareFoot: [90, 140], stories: [1, 2], revenue: [120, 190], payroll: [24, 33], wage: [46_000, 60_000] },
    losses: [{ line: 'Property', description: 'Motor fire on an edge banding machine, put out with extinguishers.', paid: [9_000, 41_000] }],
    hazards: (dice) => ({ dust_collection: `Dust collector outside the building with spark detection and an abort gate. Ducts are inspected monthly and cleaned every ${dice.pick(['quarter', 'two months'])}.` }),
  },
  hotels: {
    businessClass: 'hospitality', industry: 'Hotels', naics: '721110', summary: 'a hotel owner and operator', names: ['Hotels', 'Hospitality', 'Lodging'],
    sites: [['hotel', 'Hotel with restaurant']],
    severalSites: true,
    operations: (dice, places) => `Owns and operates mid-scale hotels in ${places} with ${dice.int([36, 72])} rooms on average. Each hotel serves breakfast and has a restaurant and bar. Banquets are limited to groups of ${dice.int([8, 16]) * 10}. Staff are trained in responsible alcohol service.`,
    figures: { site: [5_000_000, 14_000_000], building: [68, 76], income: [13, 18], squareFoot: [170, 250], stories: [3, 5], revenue: [35, 60], payroll: [28, 36], wage: [34_000, 44_000] },
    losses: [{ line: 'General Liability', description: 'Guest fell on the stairs near the lobby. Shoulder injury.', paid: [12_000, 58_000] }],
    hazards: (dice) => ({
      liquor_receipts_percent: `${dice.int([6, 19])} percent of receipts`,
      swimming_pools: dice.pick(['One indoor pool at each hotel. No diving boards, and doors lock outside posted hours.', 'None']),
    }),
  },
  restaurants: {
    businessClass: 'restaurant', industry: 'Full-service restaurants', naics: '722511', summary: 'a restaurant group', names: ['Restaurants', 'Kitchen Group', 'Dining Company'],
    sites: [['restaurant', 'Full-service restaurant']],
    severalSites: true,
    operations: (dice, places) => `Family restaurants in ${places} serving lunch and dinner, with ${dice.int([80, 140])} seats on average. Hoods and ducts are cleaned every quarter and have automatic extinguishing systems. There is no dance floor, live music or delivery with company vehicles.`,
    figures: { site: [1_500_000, 5_000_000], building: [50, 60], income: [18, 25], squareFoot: [280, 400], stories: [1, 2], revenue: [150, 240], payroll: [30, 37], wage: [28_000, 38_000] },
    losses: [{ line: 'Property', description: 'Grease fire on a cooking line, put out by the hood system.', paid: [14_000, 67_000] }],
    hazards: (dice) => ({ liquor_receipts_percent: `${dice.int([9, 22])} percent of receipts` }),
  },
} satisfies Record<string, Trade>;

/** The classes in rule AE-02. */
const CONDITIONAL_CLASSES: readonly BusinessClass[] = ['cold_storage', 'food_processing', 'woodworking', 'plastics', 'restaurant', 'hospitality'];

/** Dates are drawn from the whole year, so none of these depends on the season. */
const COMMON_LOSSES: readonly LossKind[] = [
  { line: 'General Liability', description: 'Visitor tripped on a broken curb in the parking lot. Ankle fracture.', paid: [9_000, 42_000] },
  { line: 'Property', description: 'Wind damage to rooftop units and roof covering.', paid: [14_000, 61_000] },
  { line: 'Property', description: 'Break-in after hours. Tools and laptops stolen.', paid: [4_000, 18_000] },
  { line: 'Property', description: 'Vehicle struck the front entrance. Glass and masonry repaired.', paid: [6_000, 28_000] },
  { line: 'Property', description: 'Water damage from a burst supply line above the ceiling. Floors and furnishings replaced.', paid: [18_000, 72_000] },
];

const OPEN_LOSSES: ReadonlyArray<LossKind & { status: string }> = [
  {
    line: 'General Liability', description: 'Delivery driver fell on the rear steps. Back injury, represented by an attorney.', paid: [8_000, 34_000],
    status: 'The claimant finished physical therapy and returned to light duty. His attorney sent a demand, and our defense counsel expects to settle within the current reserve at mediation.',
  },
  {
    line: 'Property', description: 'Fire in an electrical panel. Smoke damage to the building and contents.', paid: [45_000, 120_000],
    status: 'Cleaning and electrical repairs are finished and the site is back in full operation. The remaining reserve covers the last contractor invoices and the business income calculation.',
  },
  {
    line: 'General Liability', description: 'Visitor alleges a head injury from a falling sign.', paid: [5_000, 27_000],
    status: 'Medical records show no lasting injury. The sign was removed and the other signs on site were inspected and secured. We are negotiating with the claimant directly and no suit has been filed.',
  },
];

// ---------------------------------------------------------------------------
// Stories
// ---------------------------------------------------------------------------

/** Operations the guide treats as outside appetite, and the rule that says so. */
interface OutsideOperations { trade: keyof typeof TRADES; rule: 'AE-03' | 'GL-03'; text: string; hazards?: Hazards }

const OUTSIDE_OPERATIONS: readonly OutsideOperations[] = [
  { trade: 'sheet_metal', rule: 'GL-03', text: 'About 30 percent of revenue comes from machined hinge fittings and actuator brackets for regional aircraft manufacturers.', hazards: { products_critical_use: 'Yes. Hinge fittings and actuator brackets for aircraft, about 30 percent of revenue.' } },
  { trade: 'sheet_metal', rule: 'GL-03', text: 'A second line produces brake caliper brackets for a maker of heavy trucks, about one fifth of sales.', hazards: { products_critical_use: 'Yes. Brake caliper brackets for heavy trucks, about 20 percent of revenue.' } },
  { trade: 'plastics', rule: 'GL-03', text: 'Since last year the company also molds housings for implantable insulin pumps under contract to a medical device maker.', hazards: { products_critical_use: 'Yes. Molded housings for implantable insulin pumps.' } },
  { trade: 'warehousing', rule: 'AE-03', text: 'From April to July one building is used to store consumer fireworks for a national seasonal retailer.' },
  { trade: 'plastics', rule: 'AE-03', text: 'A separate line shreds scrap tires and sells the crumb rubber to playground builders.' },
  { trade: 'hardware', rule: 'AE-03', text: 'The largest store has a gunsmith who assembles and sells firearms and reloads ammunition for local clubs.' },
];

/** A scenario before its expected result is worked out. Every random submission has an application and a schedule. */
type Draft = Omit<Scenario, 'expected' | 'application' | 'schedule'> & { application: ScenarioApplication; schedule: ScenarioSchedule };

/** What the stories and the expected result need to know that the scenario itself does not record. */
interface Background { trade: Trade; outside: OutsideOperations | null; receivedOn: string }

interface Story {
  /** Total insured value, in dollars. */
  value: Range;
  locations: Range;
  /** Some of these businesses are near the coast, which is a second reason for referral. */
  coastal?: true;
  /** Changes a complete scenario into this story, including the broker's reply when something is missing or in conflict. */
  tell?: (scenario: Draft, dice: Dice, background: Background) => void;
}

const STORIES: Record<TemplateId, Story> = {
  complete: { value: [4_500_000, 18_500_000], locations: [1, 4] },
  missing_losses: { value: [4_500_000, 18_500_000], locations: [1, 4], tell: withholdLossRuns },
  value_mismatch: { value: [6_000_000, 26_000_000], locations: [2, 5], tell: misstateValues },
  senior_authority: { value: [22_000_000, 54_000_000], locations: [3, 6], coastal: true, tell: raiseAuthority },
  outside_appetite: { value: [6_000_000, 18_000_000], locations: [1, 3], tell: addOutsideOperations },
  open_claim: { value: [5_000_000, 18_000_000], locations: [1, 3], tell: addOpenClaim },
};

const TEMPLATES = Object.keys(STORIES) as TemplateId[];

export function randomScenario(seed: number, template?: TemplateId, receivedOn: string = DEFAULT_RECEIVED_ON): Scenario {
  const dice = rollDice(seed);
  const drawn = dice.pick(TEMPLATES);
  const templateId = template ?? drawn;
  const story = STORIES[templateId];
  const outside = templateId === 'outside_appetite' ? dice.pick(OUTSIDE_OPERATIONS) : null;
  const trade: Trade = outside ? TRADES[outside.trade] : dice.pick(Object.values<Trade>(TRADES));
  const background: Background = { trade, outside, receivedOn };

  const scenario = completeScenario(dice, story, background);
  story.tell?.(scenario, dice, background);
  return { ...scenario, expected: expectation(scenario, background) };
}

/** A submission with nothing missing, nothing in conflict and no reason for referral except the values and places the story asks for. */
function completeScenario(dice: Dice, story: Story, { trade, receivedOn }: Background): Draft {
  const { figures } = trade;
  const shortName = `${dice.pick(NAME_FIRST)} ${dice.pick(NAME_SECOND)} ${dice.pick(trade.names)}`;
  const { suffix, entity } = dice.pick(ENTITIES);
  const locations = drawLocations(dice, trade, story);
  const main = locations[0]!;
  const totalValue = totalInsuredValue(locations);
  // Rule AE-04 refers businesses with revenue below $2 million.
  const revenue = Math.max(dice.money([2_200_000, 2_900_000], 100_000), dice.share(totalValue, figures.revenue, 100_000));
  const payroll = dice.share(revenue, figures.payroll, 10_000);
  const [contact = '', brokerContact = ''] = dice.draw(GIVEN_NAMES, 2).map((given) => `${given} ${dice.pick(FAMILY_NAMES)}`);
  const brokerage = dice.pick(BROKERAGES);
  const effective = policyStart(dice, receivedOn);
  const currentCarrier = dice.pick(CARRIERS);
  const file = shortName.replace(/[^A-Za-z]+/g, '');
  const lossRuns = drawLossRuns(dice, trade, { currentCarrier, effective, receivedOn, file });
  const hazards: Hazards = {
    ...trade.hazards?.(dice),
    ...(lossRuns.some(({ claims }) => claims.some(isWaterDamage)) ? { water_damage_remediation: 'The supply line was replaced, and leak sensors with automatic shut-off now cover the building.' } : {}),
  };
  const reference = dice.int([20_000, 89_999]);

  const insured: Scenario['insured'] = {
    legalName: `${shortName}${suffix}`,
    street: main.street, city: main.city, state: main.state, zip: main.zip,
    entity,
    yearEstablished: dice.int([1961, 2016]),
    naics: trade.naics,
    industry: trade.industry,
    operations: trade.operations(dice, listed(locations.map(({ city }) => city))),
    revenue,
    payroll,
    employees: Math.round(payroll / dice.int(figures.wage)),
    contact,
    contactTitle: dice.pick(CONTACT_TITLES),
  };
  const broker: Scenario['broker'] = {
    company: brokerage.company,
    contact: brokerContact,
    email: `${brokerContact.toLowerCase().replace(' ', '.')}@${brokerage.domain}.example`,
    city: brokerage.city,
  };
  const supporting = dice.chance(0.35) ? [protectionCertificate(dice, main, receivedOn, file)] : [];

  return {
    id: `${shortName.toLowerCase().replace(/[^a-z]+/g, '-')}-${reference}`,
    ref: `SUB-${reference}`,
    insured,
    broker,
    coverage: {
      lines: ['Commercial Property', 'General Liability', ...(dice.chance(0.3) ? ['Equipment Breakdown'] : [])],
      effective,
      expiration: addYears(effective, 1),
      valuation: 'Replacement cost',
      deductible: dice.pick(totalValue > 12_000_000 ? [25_000, 50_000] : [5_000, 10_000, 25_000]),
      glOccurrence: 1_000_000,
      glAggregate: 2_000_000,
      currentCarrier,
    },
    hazards,
    locations,
    email: introduction(dice, insured, broker, trade, supporting),
    application: {
      layout: dice.pick(['tarnfield', 'agency', 'questionnaire']),
      filename: `${file}_Application.pdf`,
      signedDate: addDays(receivedOn, -dice.int([4, 16])),
      signedBy: contact,
    },
    schedule: drawSchedule(dice, file),
    lossRuns,
    supporting,
    history: { received: { daysAgo: 0, time: '09:00' }, status: 'received', assistantId: null, underwriterId: null },
  };
}

function drawSchedule(dice: Dice, file: string): ScenarioSchedule {
  const format = dice.pick(['xlsx', 'xlsx', 'xlsx', 'csv', 'pdf'] as const);
  return { format, layout: dice.pick(['standard', 'broker_columns', 'compact']), filename: `${file}_${dice.pick(['SOV', 'Schedule_of_Values', 'Locations'])}.${format}` };
}

/** The first or fifteenth of a month, 45 to 120 days after receipt. */
function policyStart(dice: Dice, receivedOn: string): string {
  const [year, month] = addDays(receivedOn, dice.int([45, 105])).split('-').map(Number) as [number, number];
  const candidates = [new Date(Date.UTC(year, month - 1, 15)), new Date(Date.UTC(year, month, 1))].map((date) => date.toISOString().slice(0, 10));
  return dice.pick(candidates.filter((date) => {
    const lead = daysBetween(receivedOn, date);
    return lead >= 45 && lead <= 120;
  }));
}

/** Decides how many sites there are, then values each one so that the total lands in the story's range. */
function drawLocations(dice: Dice, trade: Trade, story: Story): ScenarioLocation[] {
  const region = story.coastal && dice.chance(0.3) ? COASTAL_REGION : dice.pick(INLAND_REGIONS);
  const { count, value } = dice.pick(siteOptions(trade, story));
  const values = Array.from({ length: count }, () => dice.money(value, 10_000)).sort((a, b) => b - a);
  return dice.draw(region, count).map((city, index) => drawLocation(dice, trade, city, index === 0 ? trade.sites[0]! : dice.pick(trade.sites), values[index]!));
}

/** Numbers of sites that suit both the trade and the story, with the range each site's value may then have. */
function siteOptions({ figures: { site }, severalSites }: Trade, { value, locations: [fewest, most] }: Story): Array<{ count: number; value: Range }> {
  return Array.from({ length: most - fewest + 1 }, (_, index) => fewest + index)
    .filter((count) => count > 1 || !severalSites)
    .map((count) => ({ count, value: [Math.max(site[0], value[0] / count), Math.min(site[1], value[1] / count)] as const }))
    .filter(({ value: [least, highest] }) => highest > least * 1.1);
}

/** Keeps every single location inside the guide: sound construction, and sprinklers where the value calls for them. */
function drawLocation(dice: Dice, trade: Trade, { city, state, zip, coastMiles }: City, [noun, occupancy]: Trade['sites'][number], value: number): ScenarioLocation {
  const { figures } = trade;
  const building = dice.share(value, figures.building, 50_000);
  const businessIncome = dice.share(value, figures.income, 10_000);
  const stories = dice.int(figures.stories);
  const suitable = value > 4_800_000 ? (stories > 2 ? [4, 5, 6] : [3, 4]) : [2, 3, 4];
  const construction = dice.pick(CONSTRUCTION.filter(({ isoClass }) => suitable.includes(isoClass)));
  const inHailState = HAIL_STATES.includes(state);
  // Rule PR-07 asks about old buildings whose update years are not given. In hail states an unknown roof age would also leave CT-03 open.
  const old = !inHailState && dice.chance(0.08);
  const yearBuilt = old ? dice.int([1946, 1968]) : dice.int([1972, 2019]);
  const agedRoof = inHailState && yearBuilt < 1995 && dice.chance(0.3);
  const roofYear = agedRoof ? dice.int([2003, 2008]) : Math.max(yearBuilt, dice.int([2014, 2023]));
  return {
    name: `${city} ${noun}`,
    street: `${dice.int([100, 9_890])} ${dice.pick(STREETS)}`,
    city, state, zip,
    building,
    contents: Math.max(50_000, value - building - businessIncome),
    businessIncome,
    construction: construction.name,
    isoClass: construction.isoClass,
    yearBuilt,
    ...(old ? {} : { roofYear }),
    stories,
    squareFeet: Math.round(building / dice.int(figures.squareFoot) / 100) * 100,
    occupancy,
    sprinklers: value > 7_000_000 || dice.chance(0.7) ? 'Yes' : dice.pick(['No', 'No', 'Partial']),
    alarm: dice.pick(['Central station', 'Central station', 'Central station', 'Local']),
    ...(coastMiles === undefined ? {} : { coastMiles }),
    floodZone: 'X',
  };
}

/** Five years of loss runs from one or two carriers, with no more than three modest closed claims. */
function drawLossRuns(dice: Dice, trade: Trade, { currentCarrier, effective, receivedOn, file }: { currentCarrier: string; effective: string; receivedOn: string; file: string }): ScenarioLossRun[] {
  const start = addYears(effective, -5);
  const changeover = addYears(effective, -dice.int([1, 3]));
  const priorCarrier = dice.pick(CARRIERS.filter((carrier) => carrier !== currentCarrier));
  const terms = dice.chance(0.5)
    ? [{ carrier: priorCarrier, from: start, to: changeover }, { carrier: currentCarrier, from: changeover, to: effective }]
    : [{ carrier: currentCarrier, from: start, to: effective }];

  const lossRuns = terms.map(({ carrier, from, to }): ScenarioLossRun => ({
    carrier,
    policyNumber: `${initials(carrier)}-${dice.int([100_000, 999_999])}`,
    from, to,
    valuation: addDays(receivedOn, -dice.int([6, 34])),
    claims: [],
    layout: dice.pick(['ledger', 'statement', 'compact']),
    filename: `${file}_Loss_Run_${carrier.replace(/[^A-Za-z]+/g, '')}.pdf`,
  }));
  for (const kind of dice.draw([...trade.losses, ...COMMON_LOSSES], dice.pick([0, 1, 1, 2, 3]))) {
    const lossRun = dice.pick(lossRuns);
    const end = lossRun.valuation < lossRun.to ? lossRun.valuation : lossRun.to;
    lossRun.claims.push(drawClaim(dice, lossRun, kind, addDays(lossRun.from, dice.int([20, daysBetween(lossRun.from, end) - 30]))));
  }
  return lossRuns;
}

function drawClaim(dice: Dice, { carrier }: ScenarioLossRun, { line, description, paid }: LossKind, date: string): ScenarioClaim {
  return { number: `${initials(carrier)}${date.slice(2, 4)}-${dice.int([10_000, 99_999])}`, date, line, description, paid: dice.money(paid, 50), reserved: 0, status: 'Closed' };
}

// ---------------------------------------------------------------------------
// What each story changes
// ---------------------------------------------------------------------------

function withholdLossRuns(scenario: Draft, dice: Dice, { trade }: Background): void {
  const { insured, broker, lossRuns, supporting } = scenario;
  const attached = lossRuns.length > 1 ? dice.pick([lossRuns.slice(0, 1), lossRuns.slice(1), []]) : [];
  const withheld = lossRuns.filter((lossRun) => !attached.includes(lossRun));
  const carriers = listed(withheld.map(({ carrier }) => carrier));
  const [are, reports, them] = withheld.length === 1 ? ['is', 'the loss run', 'it'] : ['are', 'the loss runs', 'them'];
  scenario.lossRuns = attached;
  scenario.email.body = letter(dice, broker, [
    opening(dice, insured, trade),
    enclosures(attached.map(({ carrier }) => `the loss run from ${carrier}`), supporting),
    dice.pick([
      `We have asked ${carriers} for ${reports} and will forward ${them} as soon as we can.`,
      'Please let us know what else you need to start.',
    ]),
  ]);
  scenario.reply = {
    body: letter(dice, broker, [`Here ${are} ${reports} from ${carriers}. With ${them} you should have the full five years.`]),
    lossRuns: withheld,
  };
}

function misstateValues(scenario: Draft, dice: Dice, { receivedOn }: Background): void {
  const { application, schedule, locations, insured, broker } = scenario;
  const total = totalInsuredValue(locations);
  const last = locations[locations.length - 1]!;
  const withoutLast = total - locationTotal(last);
  const reply: ScenarioReply = { body: '', application: { ...application, filename: application.filename.replace('.pdf', '_Revised.pdf'), signedDate: receivedOn } };
  const explain = (explanation: string) => { reply.body = letter(dice, broker, [explanation, 'Sorry for the confusion.']); };

  const mistakes = ['stale_figure', 'short_total', 'location_added'] as const;
  switch (dice.pick(locations.length > 2 ? mistakes : mistakes.slice(0, 2))) {
    case 'stale_figure':
      application.printedTiv = dice.share(total, [84, 94], 100_000);
      explain('Good catch. The application still showed the total from the expiring policy. A revised application is attached and it matches the schedule of values.');
      break;
    case 'short_total':
      application.printedTiv = withoutLast;
      reply.schedule = { ...schedule, filename: schedule.filename.replace(/(\.\w+)$/, '_Corrected$1') };
      schedule.printedTotal = withoutLast;
      explain(`The total on our schedule left out the last row, the ${last.name}, and we copied that figure to the application. A corrected schedule and application are attached.`);
      break;
    case 'location_added': {
      const places = locations.map(({ city }) => city);
      insured.operations = insured.operations.replace(listed(places), listed(places.slice(0, -1)));
      application.printedTiv = withoutLast;
      application.printedLocationCount = locations.length - 1;
      explain(`You are right. The application was completed before the ${last.name} was added. A revised application is attached. The schedule of values is correct as sent.`);
      break;
    }
  }
  scenario.reply = reply;
}

/** The high total is already there. Some files also have a second reason for referral. */
function raiseAuthority({ hazards, coverage }: Draft, dice: Dice): void {
  if (hazards?.liquor_receipts_percent && dice.chance(0.6)) hazards.liquor_receipts_percent = `${dice.int([27, 38])} percent of receipts`;
  if (dice.chance(0.25)) Object.assign(coverage, { glOccurrence: 2_000_000, glAggregate: 4_000_000 });
}

function addOutsideOperations(scenario: Draft, _dice: Dice, { outside }: Background): void {
  if (!outside) return;
  scenario.insured.operations += ` ${outside.text}`;
  scenario.hazards = { ...scenario.hazards, ...outside.hazards };
}

function addOpenClaim(scenario: Draft, dice: Dice, { trade, receivedOn }: Background): void {
  const { insured, broker, lossRuns, supporting, application } = scenario;
  const { status, ...kind } = dice.pick(OPEN_LOSSES);
  const lossRun = lossRuns[lossRuns.length - 1]!;
  const recent = addDays(receivedOn, -dice.int([70, 300]));
  const earliest = addDays(lossRun.from, 15);
  const claim: ScenarioClaim = { ...drawClaim(dice, lossRun, kind, recent > earliest ? recent : earliest), reserved: dice.money([55_000, 165_000], 500), status: 'Open' };
  lossRun.claims.push(claim);

  const statusLetter = claimStatusLetter(claim, lossRun, status, receivedOn, application.filename.replace('_Application', '_Claim_Status'));
  const explained = dice.chance(0.4);
  if (explained) {
    supporting.push(statusLetter);
  } else {
    scenario.reply = {
      body: letter(dice, broker, [`${lossRun.carrier} sent us the attached status letter for claim ${claim.number}.`, 'Let us know if you have questions for the adjuster.']),
      supporting: [statusLetter],
    };
  }
  scenario.email.body = letter(dice, broker, [opening(dice, insured, trade), enclosures(['five years of loss runs'], supporting), 'You will see one open claim on the current policy.']);
}

// ---------------------------------------------------------------------------
// Emails and supporting documents
// ---------------------------------------------------------------------------

function introduction(dice: Dice, insured: Scenario['insured'], broker: Scenario['broker'], trade: Trade, supporting: readonly ScenarioSupporting[]): ScenarioEmail {
  const { legalName, city, state } = insured;
  return {
    subject: dice.pick([`New submission: ${legalName}`, `${legalName}, property and general liability`, `Submission for ${legalName}, ${city} ${state}`]),
    body: letter(dice, broker, [
      opening(dice, insured, trade),
      enclosures(['five years of loss runs'], supporting),
      dice.pick([
        'The current carrier has offered a renewal, but the client asked us for a second option.',
        'We have worked with this client for several years and know the sites well.',
        'The client is mainly interested in stable terms and a clear claims process.',
      ]),
    ]),
  };
}

const opening = (dice: Dice, { legalName, city, state }: Scenario['insured'], { summary }: Trade): string => dice.pick([
  `We would like to submit ${legalName} for property and general liability. The client is ${summary} based in ${city}, ${state}.`,
  `Here is a new submission for ${legalName}, ${summary} based in ${city}, ${state}. They need property and general liability coverage.`,
  `${legalName} is ${summary} based in ${city}, ${state}. They asked us to find property and general liability coverage.`,
]);

/** "Attached are the signed application, the schedule of values and five years of loss runs." */
function enclosures(lossRuns: readonly string[], supporting: readonly ScenarioSupporting[]): string {
  const others = supporting.map(({ kind }) => (kind === 'claim_status_letter' ? 'a status letter for the open claim' : 'the latest fire protection certificate'));
  return `Attached are ${listed(['the signed application', 'the schedule of values', ...lossRuns, ...others])}.`;
}

const letter = (dice: Dice, { company, contact, city }: Scenario['broker'], paragraphs: readonly string[]): string =>
  [dice.pick(['Hello,', 'Good morning,', 'Hi,']), ...paragraphs, `${dice.pick(['Thank you,', 'Best regards,', 'Thanks,'])}\n${contact}\n${company}, ${city}`].join('\n\n');

function protectionCertificate(dice: Dice, location: ScenarioLocation, receivedOn: string, file: string): ScenarioSupporting {
  const sprinklers = { Yes: 'Installed throughout the building', Partial: 'Installed in part of the building', No: 'None installed' }[location.sprinklers ?? 'No'];
  return {
    kind: 'protection_certificate',
    filename: `${file}_Fire_Protection.pdf`,
    title: location.sprinklers === 'Yes' ? 'Certificate of Sprinkler Inspection' : 'Certificate of Fire Alarm Inspection',
    issuer: dice.pick(['Halloran Fire Protection', 'Sentry Point Fire Systems', 'Brightline Sprinkler and Alarm']),
    date: addDays(receivedOn, -dice.int([40, 210])),
    blocks: [
      { type: 'paragraph', text: 'We inspected and tested the fire protection systems at the property below and found them in working order.' },
      {
        type: 'fields',
        rows: [
          ['Property', `${location.name}, ${addressLine(location)}`],
          ['Automatic sprinklers', sprinklers],
          ['Fire alarm', location.alarm === 'Central station' ? 'Monitored by a central station' : 'Sounds on site only'],
          ['Open deficiencies', 'None'],
        ],
      },
      { type: 'paragraph', text: 'The next inspection is due twelve months after the date of this certificate.' },
    ],
  };
}

function claimStatusLetter(claim: ScenarioClaim, { carrier, policyNumber }: ScenarioLossRun, status: string, date: string, filename: string): ScenarioSupporting {
  return {
    kind: 'claim_status_letter', filename, title: `Status of claim ${claim.number}`, issuer: carrier, date,
    blocks: [
      { type: 'paragraph', text: `You asked for the status of claim ${claim.number} under policy ${policyNumber}.` },
      { type: 'fields', rows: [['Loss', claim.description], ['Paid to date', formatMoney(claim.paid)], ['Reserve', formatMoney(claim.reserved)], ['Status', claim.status]] },
      { type: 'paragraph', text: status },
    ],
  };
}

// ---------------------------------------------------------------------------
// Expected result
// ---------------------------------------------------------------------------

type Assessment = Pick<ScenarioExpectation, 'action' | 'issueCodes' | 'rulesTriggered' | 'tiv'>;

/** The documents on file at one moment: as first sent, or with the broker's reply added. */
interface CaseFile {
  application: ScenarioApplication;
  schedule: ScenarioSchedule;
  lossRuns: ScenarioLossRun[];
  /** Text of the emails and letters, where an open claim may be explained. */
  correspondence: string;
}

function expectation(scenario: Draft, background: Background): ScenarioExpectation {
  const { application, schedule, locations, lossRuns, supporting, email, reply, insured, coverage, broker } = scenario;
  const sent: CaseFile = { application, schedule, lossRuns, correspondence: JSON.stringify([email, supporting]) };
  const answered: CaseFile | null = reply
    ? {
      application: reply.application ?? application,
      schedule: reply.schedule ?? schedule,
      lossRuns: [...lossRuns, ...(reply.lossRuns ?? [])],
      correspondence: sent.correspondence + JSON.stringify([reply.body, reply.supporting]),
    }
    : null;
  return {
    ...assess(scenario, sent, background),
    locationCount: locations.length,
    claimCount: lossRuns.flatMap(({ claims }) => claims).length,
    facts: {
      named_insured: insured.legalName,
      entity_type: insured.entity,
      year_established: insured.yearEstablished,
      naics: insured.naics,
      annual_revenue: insured.revenue,
      annual_payroll: insured.payroll,
      employees: insured.employees,
      broker_company: broker.company,
      broker_contact: broker.contact,
      broker_email: broker.email,
      effective_date: coverage.effective,
      expiration_date: coverage.expiration,
      property_valuation: coverage.valuation,
      property_deductible: coverage.deductible,
      gl_each_occurrence: coverage.glOccurrence,
      gl_general_aggregate: coverage.glAggregate,
      current_carrier: coverage.currentCarrier,
      declared_tiv: application.printedTiv ?? totalInsuredValue(locations),
      declared_location_count: application.printedLocationCount ?? locations.length,
      application_signed_date: application.signedDate,
    },
    docClasses: ['application', 'schedule_of_values', ...lossRuns.map(() => 'loss_run' as const), ...supporting.map(() => 'supporting' as const)],
    ...(answered ? { afterReply: assess(scenario, answered, background) } : {}),
  };
}

const RULES = new Map(CURRENT_GUIDE.rules.map((rule) => [rule.id, rule]));

/** A numeric threshold as published in the guide. */
function threshold(ruleId: string, param: string): number {
  const value = RULES.get(ruleId)?.check?.params[param];
  if (typeof value !== 'number') throw new Error(`Rule ${ruleId} has no numeric parameter "${param}".`);
  return value;
}

/** Applies the guide and the suggested action policy to a case whose true facts are known. */
function assess({ insured, coverage, locations, hazards = {} }: Draft, { application, schedule, lossRuns, correspondence }: CaseFile, { trade, outside }: Background): Assessment {
  const total = totalInsuredValue(locations);
  const claims = lossRuns.flatMap((lossRun) => lossRun.claims);
  const openClaims = claims.filter(({ status }) => status === 'Open');
  const valuesDisagree = Math.abs((application.printedTiv ?? total) - total) / total > threshold('SR-02', 'percent') / 100;
  const noLossRuns = lossRuns.length === 0;
  const lossYearsMissing = noLossRuns || hasLossGap(lossRuns, coverage.effective);
  const policyYear = Number(coverage.effective.slice(0, 4));

  const issueCodes = namesOfTrue({
    tiv_mismatch: valuesDisagree,
    location_count_mismatch: (application.printedLocationCount ?? locations.length) !== locations.length,
    schedule_total_error: (schedule.printedTotal ?? total) !== total,
    loss_runs_missing: noLossRuns,
    loss_runs_incomplete: lossYearsMissing && !noLossRuns,
    open_claim: openClaims.length > 0,
    open_claim_narrative_missing: openClaims.some(({ number }) => !correspondence.includes(number)),
  });
  const rulesTriggered = namesOfTrue({
    'AE-02': CONDITIONAL_CLASSES.includes(trade.businessClass),
    'AE-03': outside?.rule === 'AE-03',
    'AE-04': insured.revenue < threshold('AE-04', 'minimum') || insured.revenue > threshold('AE-04', 'maximum'),
    'PR-01': total > threshold('PR-01', 'limit'),
    'PR-02': total > threshold('PR-02', 'limit'),
    'PR-03': locations.some((location) => locationTotal(location) > threshold('PR-03', 'limit')),
    'PR-04': locations.some((location) => location.isoClass <= 2 && locationTotal(location) > threshold('PR-04', 'limit')),
    'PR-06': locations.some((location) => location.sprinklers !== 'Yes' && locationTotal(location) > threshold('PR-06', 'limit')),
    'PR-07': locations.some(({ yearBuilt }) => yearBuilt < threshold('PR-07', 'year')),
    'PR-08': trade.businessClass === 'cold_storage' && !hazards.refrigeration_protection,
    'PR-09': trade.businessClass === 'woodworking' && !hazards.dust_collection,
    'CT-01': locations.some(({ coastMiles = Infinity }) => coastMiles <= threshold('CT-01', 'miles')),
    'CT-02': locations.some(({ floodZone = 'X' }) => /^[AV]/.test(floodZone)),
    'CT-03': locations.some(({ state, roofYear = policyYear }) => HAIL_STATES.includes(state) && policyYear - roofYear > threshold('CT-03', 'years')),
    'GL-01': coverage.glOccurrence > threshold('GL-01', 'occurrence') || coverage.glAggregate > threshold('GL-01', 'aggregate'),
    'GL-02': Number.parseInt(hazards.liquor_receipts_percent ?? '0', 10) > threshold('GL-02', 'percent'),
    'GL-03': outside?.rule === 'GL-03',
    'LH-01': lossYearsMissing,
    'LH-03': claims.length > threshold('LH-03', 'count'),
    'LH-04': claimTotals(claims).incurred > threshold('LH-04', 'amount'),
    'LH-05': openClaims.some(({ reserved }) => reserved >= threshold('LH-05', 'amount')),
    'LH-06': claims.some(isWaterDamage) && !hazards.water_damage_remediation,
    'SR-01': noLossRuns,
    'SR-02': valuesDisagree,
  });
  return { action: suggestedAction(valuesDisagree, lossYearsMissing, rulesTriggered), issueCodes, rulesTriggered, tiv: total };
}

/** The order of the suggested action policy: conflicting values, decline rules, missing documents, then referral rules. */
function suggestedAction(valuesDisagree: boolean, lossYearsMissing: boolean, rulesTriggered: readonly string[]): SuggestedAction {
  const effects = new Set(rulesTriggered.map((id) => RULES.get(id)?.effect));
  if (valuesDisagree) return 'request_information';
  if (effects.has('decline')) return 'consider_decline';
  if (lossYearsMissing) return 'request_information';
  return effects.has('refer') ? 'consider_referral' : 'quote_review';
}

/** True when more than 60 days of the look-back have no loss run. Time after the latest valuation does not count. */
function hasLossGap(lossRuns: readonly ScenarioLossRun[], effective: string): boolean {
  const latestValuation = lossRuns.map(({ valuation }) => valuation).sort().at(-1)!;
  let coveredTo = addYears(effective, -5);
  for (const { from, to } of [...lossRuns].sort((a, b) => a.from.localeCompare(b.from))) {
    if (daysBetween(coveredTo, from) > 60) return true;
    if (to > coveredTo) coveredTo = to;
  }
  return daysBetween(coveredTo, latestValuation) > 60;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const isWaterDamage = ({ description }: ScenarioClaim): boolean => /water damage/i.test(description);

const namesOfTrue = (flags: Record<string, boolean>): string[] => Object.keys(flags).filter((name) => flags[name]);

function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Omaha", "Omaha and Tulsa" or "Omaha, Tulsa and Salina". */
function listed(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function initials(company: string): string {
  return company.split(' ').filter((word) => /^[A-Z]/.test(word)).map((word) => word[0]).join('');
}
