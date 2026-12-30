/** Files an underwriter has read and sent up to senior authority. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** Good dust control, a half-sprinklered plant and a small open claim that the broker explains in the email. */
const harrowFinchCabinetry = defineScenario({
  id: 'harrow-finch-cabinetry',
  ref: 'SUB-10467',
  insured: {
    legalName: 'Harrow & Finch Cabinetry, Inc.', street: '1500 Catawba Mill Parkway', city: 'Hickory', state: 'NC', zip: '28602',
    entity: 'Corporation', yearEstablished: 1969, naics: '337110', industry: 'Kitchen cabinet manufacturing',
    operations: 'Makes kitchen and bath cabinets for home builders and dealers. Panel cutting, edge banding, assembly and waterborne finishing at two plants, and a trade showroom. Installation is done by independent contractors.',
    revenue: 61_500_000, payroll: 17_300_000, employees: 342, contact: 'Denise Harrow', contactTitle: 'Chief Financial Officer',
  },
  broker: BROKERS.crestline,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 50_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Fairwick Fire & Marine Insurance Company',
  },
  hazards: {
    dust_collection: 'Central collectors outside both plants with spark detection, abort gates and explosion venting. Floors and ledges are cleaned every shift and ducts are inspected monthly.',
  },
  locations: [
    {
      name: 'Hickory plant', street: '1500 Catawba Mill Parkway', city: 'Hickory', state: 'NC', zip: '28602',
      building: 6_400_000, contents: 5_700_000, businessIncome: 2_500_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1999, roofYear: 2019, stories: 1, squareFeet: 56_000,
      occupancy: 'Cabinet manufacturing and finishing', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 215, floodZone: 'X',
    },
    {
      name: 'Galax plant', street: '220 Chestnut Creek Plant Road', city: 'Galax', state: 'VA', zip: '24333',
      building: 3_800_000, contents: 3_100_000, businessIncome: 1_400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1988, roofYear: 2012, stories: 1, squareFeet: 34_000,
      occupancy: 'Cabinet door and drawer manufacturing', sprinklers: 'Partial', alarm: 'Central station', coastMiles: 230, floodZone: 'X',
    },
    {
      name: 'High Point showroom', street: '915 Exhibitors Court', city: 'High Point', state: 'NC', zip: '27260',
      building: 2_900_000, contents: 1_200_000, businessIncome: 400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2004, roofYear: 2018, stories: 2, squareFeet: 19_000,
      occupancy: 'Trade showroom and sales offices', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 165, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Harrow & Finch Cabinetry, Inc. - new business submission',
    body: prose`
      Dear Tarnfield underwriting team,

      Crestline Risk Partners is pleased to submit Harrow & Finch Cabinetry, Inc. for property and general liability, effective April 1, 2027.

      The company has made kitchen and bath cabinets since 1969 and employs 342 people at plants in Hickory and Galax and a showroom in High Point. Total insured value is $27,400,000.

      Fire is the first question with any cabinet maker, so I will begin there. The 2023 loss at Hickory started in the exhaust of a finishing booth. The company has since moved entirely to waterborne finishes, replaced the exhaust on all six booths and rebuilt dust collection at both plants. The installer's report is attached. Hickory is fully sprinklered. Galax has sprinklers over the finishing area only.

      One claim is open. Under claim 26-C-61193, a wall cabinet came down in a home in March 2026 and injured the owner's shoulder. An independent installer had used the wrong fasteners. Fairwick has paid $3,200 in medical bills, holds $22,000 in reserve and expects to recover most of it from the installer's insurer.

      The application, schedule of values and loss runs complete the package. Ms. Harrow would welcome a visit to either plant.

      Sincerely,

      Graham Tillery
      Vice President
      Crestline Risk Partners, Charlotte, NC
      704-555-0117
    `,
  },
  application: { layout: 'agency', filename: 'Harrow and Finch - Application.pdf', signedDate: '2026-12-15', signedBy: 'Denise Harrow' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Harrow and Finch - Schedule of Values.xlsx' },
  lossRuns: [
    {
      carrier: 'Fairwick Fire & Marine Insurance Company', policyNumber: 'FFM-C-0084417', from: '2022-04-01', to: '2027-04-01', valuation: '2026-12-01',
      layout: 'statement', filename: 'Harrow and Finch - Loss Runs.pdf',
      claims: [
        { number: '23-C-38452', date: '2023-01-27', line: 'Property', description: 'Fire in finishing booth exhaust, Hickory', paid: 118_400, reserved: 0, status: 'Closed' },
        { number: '24-C-49860', date: '2024-07-15', line: 'Equipment', description: 'CNC router spindle failure, Galax', paid: 24_900, reserved: 0, status: 'Closed' },
        { number: '26-C-61193', date: '2026-03-09', line: 'General Liability', description: 'Wall cabinet detached in customer home, shoulder injury', paid: 3_200, reserved: 22_000, status: 'Open' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'dust_collection_report', filename: 'Harrow and Finch - Dust Collection Report.pdf', title: 'Dust collection inspection report', issuer: 'Catawba Air Handling, Inc.', date: '2026-11-10',
      blocks: [
        { type: 'paragraph', text: 'We installed the dust collection systems at the Hickory and Galax plants in 2024 and inspect them every six months. This report covers the visit in November 2026.' },
        {
          type: 'fields',
          rows: [
            ['Collectors', 'Two at Hickory and one at Galax, all outdoors with explosion venting'],
            ['Spark detection', 'Detectors with water-mist extinguishing and abort gates on every main duct. Tested and working'],
            ['Cleaning schedule', 'Floors and ledges every shift, overhead steel every month, ducts opened and inspected every month'],
            ['Dust depth', 'Less than one thirty-second of an inch at all twelve points measured'],
          ],
        },
        { type: 'heading', text: 'Recommendation' },
        { type: 'paragraph', text: 'Add a second access door in the Galax main duct, so that the bend behind the sanders can be inspected without a lift. The plant has ordered the part.' },
      ],
    },
  ],
  history: {
    received: { daysAgo: 8, time: '15:22' }, status: 'referred', assistantId: 'nia.thompson', underwriterId: 'marcus.bell',
    firstResponseAfterHours: 42.5,
    decision: {
      type: 'refer', by: 'marcus.bell', afterHours: 67.8,
      reason: 'Two reasons this goes up. TIV is $27.4M against my $20M, and Galax is $8.3M with sprinklers in the finishing area only. Dust control is well documented at both plants and I would like us to write it. I suggest we ask for a date for full sprinklers at Galax.',
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: ['open_claim'],
    rulesTriggered: ['AE-02', 'PR-01', 'PR-06'],
    tiv: 27_400_000,
    locationCount: 3,
    claimCount: 3,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** The property is fine. The bar is the question. */
const copperLanternRestaurants = defineScenario({
  id: 'copper-lantern-restaurants',
  ref: 'SUB-10464',
  insured: {
    legalName: 'Copper Lantern Restaurant Group, LLC', street: '2240 Desert Market Street', city: 'Las Vegas', state: 'NV', zip: '89102',
    entity: 'Limited liability company', yearEstablished: 2010, naics: '722511', industry: 'Restaurants and bars',
    operations: 'Five full-service restaurants with bars and patio seating. Live acoustic music on weekends at two locations. No dance floors, no gaming and no valet parking.',
    revenue: 27_400_000, payroll: 8_800_000, employees: 318, contact: 'Victor Salazar', contactTitle: 'Chief Operating Officer',
  },
  broker: BROKERS.ocotillo,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Pallister Indemnity Company',
  },
  hazards: { liquor_receipts_percent: '34%' },
  locations: [
    {
      name: 'Market Street', street: '2240 Desert Market Street', city: 'Las Vegas', state: 'NV', zip: '89102',
      building: 2_000_000, contents: 750_000, businessIncome: 850_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2003, roofYear: 2016, stories: 1, squareFeet: 6_200,
      occupancy: 'Restaurant and bar', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Summerlin', street: '10310 Red Mesa Terrace', city: 'Las Vegas', state: 'NV', zip: '89135',
      building: 1_600_000, contents: 600_000, businessIncome: 700_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2012, roofYear: 2012, stories: 1, squareFeet: 4_900,
      occupancy: 'Restaurant with patio', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Henderson', street: '85 Eldorado Hills Drive', city: 'Henderson', state: 'NV', zip: '89014',
      building: 1_300_000, contents: 450_000, businessIncome: 550_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2008, roofYear: 2008, stories: 1, squareFeet: 4_100,
      occupancy: 'Restaurant with patio', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Tempe', street: '412 South Ash Mill Avenue', city: 'Tempe', state: 'AZ', zip: '85281',
      building: 1_200_000, contents: 450_000, businessIncome: 550_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1981, roofYear: 2015, stories: 1, squareFeet: 3_900,
      occupancy: 'Restaurant with patio', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Scottsdale', street: '7033 East Stetson Lane', city: 'Scottsdale', state: 'AZ', zip: '85251',
      building: 1_050_000, contents: 400_000, businessIncome: 450_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1979, roofYear: 2019, stories: 1, squareFeet: 3_300,
      occupancy: 'Restaurant', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Copper Lantern Restaurant Group - five restaurants, NV and AZ',
    body: prose`
      Hello,

      Copper Lantern is five restaurants in Las Vegas, Henderson, Tempe and Scottsdale. Victor Salazar and his brother opened the first one in 2010 with a food truck budget and they have done very well since. $12.9M in values, property and general liability, effective March 1, 2027.

      I would rather you hear the hard part from me. In December 2025 two groups of guests got into a fight in the Market Street bar and one man was badly hurt. That claim is open and the letter from Pallister is attached. Since then Victor has changed security companies, added cameras and started closing the bar at midnight instead of two.

      The other four claims are the usual restaurant kind and they are all closed.

      Alcohol is 34 percent of receipts for the group. Market Street is the high one. Tempe and Scottsdale are mostly about the food. Liquor liability is with a specialty market, so I am not asking you for that part.

      The brothers would sit down with your underwriter in person if it helps. They know the bar is the question.

      Gracias,
      Ramon

      Ramon Escalante
      Ocotillo Risk Advisors, Phoenix, AZ
      602-555-0158
    `,
  },
  application: { layout: 'questionnaire', filename: 'Copper Lantern questionnaire.pdf', signedDate: '2026-12-14', signedBy: 'Victor Salazar' },
  schedule: { format: 'pdf', layout: 'broker_columns', filename: 'Copper Lantern property schedule.pdf' },
  lossRuns: [
    {
      carrier: 'Pallister Indemnity Company', policyNumber: 'PIC-GLP-266310', from: '2022-03-01', to: '2027-03-01', valuation: '2026-12-03',
      layout: 'statement', filename: 'Copper Lantern loss runs.pdf',
      claims: [
        { number: 'PI-22-51240', date: '2022-09-17', line: 'General Liability', description: 'Guest slip and fall at entrance, Henderson', paid: 22_400, reserved: 0, status: 'Closed' },
        { number: 'PI-23-55817', date: '2023-05-06', line: 'General Liability', description: 'Allergic reaction to undisclosed ingredient, Summerlin', paid: 9_850, reserved: 0, status: 'Closed' },
        { number: 'PI-24-61022', date: '2024-02-24', line: 'Property', description: 'Fire in kitchen exhaust hood, Tempe', paid: 31_200, reserved: 0, status: 'Closed' },
        { number: 'PI-25-70448', date: '2025-04-12', line: 'General Liability', description: 'Guest burned by patio heater, Summerlin', paid: 14_600, reserved: 0, status: 'Closed' },
        { number: 'PI-25-77031', date: '2025-12-20', line: 'General Liability', description: 'Assault between guests in bar, Market Street', paid: 18_500, reserved: 120_000, status: 'Open' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'claim_status_letter', filename: 'Pallister status letter PI-25-77031.pdf', title: 'Status of claim PI-25-77031', issuer: 'Pallister Indemnity Company', date: '2026-12-07',
      blocks: [
        {
          type: 'fields',
          rows: [
            ['Claim number', 'PI-25-77031'],
            ['Date of loss', 'December 20, 2025'],
            ['Paid to date', '$18,500'],
            ['Outstanding reserve', '$120,000'],
            ['Status', 'Open'],
          ],
        },
        { type: 'paragraph', text: 'A dispute between two parties of guests in the Market Street bar led to a fight shortly after midnight. One guest suffered a broken jaw and a concussion. He alleges that security was inadequate and that the other party had been served after becoming visibly intoxicated.' },
        { type: 'paragraph', text: 'Medical expenses have been paid. Discovery is under way and mediation is planned for the spring of 2027. The security contractor on duty that night has accepted our tender in part. We consider the reserve adequate.' },
      ],
    },
  ],
  history: {
    received: { daysAgo: 9, time: '11:25' }, status: 'referred', assistantId: 'luis.ferrer', underwriterId: 'julia.navarro',
    firstResponseAfterHours: 53.1,
    decision: {
      type: 'refer', by: 'julia.navarro', afterHours: 94.6,
      reason: 'Alcohol is 34 percent of receipts, there are five claims in five years, and the bar fight from December 2025 is still open with $120,000 reserved. Each of those needs senior sign-off. The property side is fine. The liability side depends on how much faith you have in the new security arrangements.',
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: ['open_claim'],
    rulesTriggered: ['AE-02', 'GL-02', 'LH-03', 'LH-05'],
    tiv: 12_900_000,
    locationCount: 5,
    claimCount: 5,
    facts: { liquor_receipts_percent: 34 },
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** A target class under $20M that still needs a senior, because of where two of the buildings stand. */
const palmettoKeyStorage = defineScenario({
  id: 'palmetto-key-storage',
  ref: 'SUB-10460',
  insured: {
    legalName: 'Palmetto Key Storage Partners, LP', street: '9100 Estero Commons Drive', city: 'Fort Myers', state: 'FL', zip: '33908',
    entity: 'Limited partnership', yearEstablished: 2011, naics: '531130', industry: 'Self storage',
    operations: 'Owns and manages four self storage facilities with 2,260 units, both climate-controlled and drive-up. No vehicle, boat or fuel storage inside the buildings.',
    revenue: 6_700_000, payroll: 890_000, employees: 19, contact: 'Jeanette Ruiz', contactTitle: 'Asset Manager',
  },
  broker: BROKERS.ternHarbor,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Merrow Specialty Insurance Company',
  },
  locations: [
    {
      name: 'Fort Myers', street: '9100 Estero Commons Drive', city: 'Fort Myers', state: 'FL', zip: '33908',
      building: 5_900_000, contents: 150_000, businessIncome: 1_050_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2012, roofYear: 2023, stories: 3, squareFeet: 64_000,
      occupancy: 'Self storage, climate controlled', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 4, floodZone: 'AE',
    },
    {
      name: 'Sarasota', street: '2475 Clark Preserve Road', city: 'Sarasota', state: 'FL', zip: '34231',
      building: 4_500_000, contents: 100_000, businessIncome: 800_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2015, roofYear: 2015, stories: 2, squareFeet: 49_000,
      occupancy: 'Self storage, climate controlled', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 5, floodZone: 'X',
    },
    {
      name: 'Lakeland', street: '3860 Drane Field Loop', city: 'Lakeland', state: 'FL', zip: '33811',
      building: 2_900_000, contents: 80_000, businessIncome: 520_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2009, roofYear: 2018, stories: 1, squareFeet: 33_000,
      occupancy: 'Self storage, drive-up units', sprinklers: 'No', alarm: 'Central station', coastMiles: 42, floodZone: 'X',
    },
    {
      name: 'Ocala', street: '1705 SW Shady Oak Court', city: 'Ocala', state: 'FL', zip: '34474',
      building: 2_650_000, contents: 70_000, businessIncome: 480_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2007, roofYear: 2020, stories: 1, squareFeet: 31_000,
      occupancy: 'Self storage, drive-up units', sprinklers: 'No', alarm: 'Central station', coastMiles: 34, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Palmetto Key Storage Partners, LP - four Florida self storage sites',
    body: prose`
      Good morning,

      I have a self storage partnership in Florida that I think belongs with a carrier willing to look at the buildings and not just the zip codes.

      Palmetto Key owns four facilities:

      Fort Myers, three stories, four miles from the Gulf, flood zone AE
      Sarasota, two stories, five miles from the Gulf
      Lakeland and Ocala, single story and well inland

      Total insured value is $19.2M. Property and general liability, effective March 1, 2027.

      The 2022 hurricane took roof panels and some doors at Fort Myers. The partnership replaced the entire roof in 2023 with a system designed for 170 mph and changed every roll-up door on the Gulf side. The wind inspection report is attached.

      They carry flood through the federal program and are not asking you for it. They also understand there will be a percentage deductible for named storm. Three percent is what they have now and what they expect.

      One more thing you will want to know. The partners voted in the fall to build a fifth site in Bradenton. Nothing has been bought yet, and it is not part of this request.

      Ruth Abernathy
      Tern Harbor Risk Advisors, Tampa, FL
      813-555-0176
    `,
  },
  application: { layout: 'tarnfield', filename: 'Palmetto Key application.pdf', signedDate: '2026-12-10', signedBy: 'Jeanette Ruiz' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Palmetto Key statement of values.xlsx' },
  lossRuns: [
    {
      carrier: 'Merrow Specialty Insurance Company', policyNumber: 'MSI-CP-0419655', from: '2022-03-01', to: '2027-03-01', valuation: '2026-11-30',
      layout: 'ledger', filename: 'Palmetto Key loss runs.pdf',
      claims: [
        { number: 'MSI-22-11803', date: '2022-09-29', line: 'Property', description: 'Hurricane wind damage to roof panels and unit doors, Fort Myers', paid: 212_000, reserved: 0, status: 'Closed' },
        { number: 'MSI-25-40177', date: '2025-05-11', line: 'General Liability', description: 'Tenant hand injury from roll-up door, Lakeland', paid: 23_500, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'protection_certificate', filename: 'Palmetto Key wind inspection.pdf', title: 'Wind protection inspection', issuer: 'Caloosa Building Inspections, LLC', date: '2026-11-13',
      blocks: [
        { type: 'paragraph', text: 'We inspected the roofs, doors and wall openings of the Fort Myers and Sarasota facilities owned by Palmetto Key Storage Partners, LP.' },
        {
          type: 'fields',
          rows: [
            ['Fort Myers roof', 'Standing seam metal, replaced in 2023, rated for 170 mph'],
            ['Fort Myers doors', '118 roll-up doors replaced in 2023 with wind-rated units'],
            ['Sarasota roof', 'Original 2015 membrane in fair condition, rated for 150 mph'],
            ['Sarasota doors', 'Original doors, wind-rated. Two bent tracks were repaired during the visit'],
            ['Finished floor', 'Fort Myers ground floor is 1.4 feet above base flood elevation'],
          ],
        },
        { type: 'paragraph', text: 'We recommend resealing the Sarasota roof edge before the 2027 storm season.' },
      ],
    },
  ],
  history: {
    received: { daysAgo: 11, time: '09:27' }, status: 'referred', assistantId: 'hannah.cole', underwriterId: 'aisha.rahman',
    firstResponseAfterHours: 47.9,
    decision: {
      type: 'refer', by: 'aisha.rahman', afterHours: 77.6,
      reason: 'Fort Myers is four miles from the Gulf in an AE flood zone, and Sarasota is five miles out. The total is under $20M, but CT-01 and CT-02 both call for a senior. The new roof and doors at Fort Myers help a lot. They already pay a 3 percent named storm deductible and expect the same from us.',
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['CT-01', 'CT-02'],
    tiv: 19_200_000,
    locationCount: 4,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

export const REFERRED: Scenario[] = [harrowFinchCabinetry, copperLanternRestaurants, palmettoKeyStorage];
