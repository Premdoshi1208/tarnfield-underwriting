/** Files where the request has gone to the broker and the answer has not come back. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** No application. When it arrives it shows a company founded in 2025, which the email never mentions. */
const mesaRojaTortilla = defineScenario({
  id: 'mesa-roja-tortilla',
  ref: 'SUB-10475',
  insured: {
    legalName: 'Mesa Roja Tortilla Company, LLC', street: '4700 Coors Vista Road SW', city: 'Albuquerque', state: 'NM', zip: '87105',
    entity: 'Limited liability company', yearEstablished: 2025, naics: '311830', industry: 'Tortilla manufacturing',
    operations: 'Makes corn and flour tortillas and tortilla chips for grocery and restaurant customers. Gas-fired ovens and one chip fryer with automatic fire suppression. The company was formed in 2025 to buy the tortilla business of the Duran family.',
    revenue: 12_900_000, payroll: 3_400_000, employees: 79, contact: 'Elisa Duran', contactTitle: 'Chief Executive Officer',
  },
  broker: BROKERS.ocotillo,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-15', expiration: '2028-03-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Cobalt Ridge Insurance Company',
  },
  locations: [
    {
      name: 'Albuquerque plant', street: '4700 Coors Vista Road SW', city: 'Albuquerque', state: 'NM', zip: '87105',
      building: 2_000_000, contents: 1_550_000, businessIncome: 600_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1989, roofYear: 2017, stories: 1, squareFeet: 17_000,
      occupancy: 'Tortilla and chip production', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'El Paso warehouse', street: '11820 Rojas Loop Drive', city: 'El Paso', state: 'TX', zip: '79936',
      building: 1_050_000, contents: 850_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2003, roofYear: 2019, stories: 1, squareFeet: 9_800,
      occupancy: 'Finished goods distribution warehouse', sprinklers: 'No', alarm: 'Central station', coastMiles: 650, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Mesa Roja Tortilla Company, LLC - Albuquerque and El Paso',
    body: prose`
      Hello,

      I want to get Mesa Roja Tortilla Company in front of you early. They make corn and flour tortillas and chips in Albuquerque and ship out of a small warehouse in El Paso. If you have eaten at a decent restaurant in New Mexico you have probably had their product.

      Elisa Duran runs the business. She put a new suppression system over the chip fryer and has the ducts cleaned every month, which is more than I can say for some of my other food accounts.

      We are looking for property and general liability, $1M per occurrence and $2M aggregate, with an effective date of March 15, 2027. Values are $6.3M.

      The schedule and loss runs are attached. The application is with Elisa for signature and I will send it over when she gets it back to me. I did not want to hold up the rest.

      Gracias,
      Ramon

      Ramon Escalante
      Ocotillo Risk Advisors, Phoenix, AZ
      602-555-0158
    `,
  },
  application: null,
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Mesa Roja locations.xlsx' },
  lossRuns: [
    {
      carrier: 'Cobalt Ridge Insurance Company', policyNumber: 'CR-CPP-150932', from: '2021-03-15', to: '2027-03-15', valuation: '2026-12-08',
      layout: 'ledger', filename: 'Mesa Roja loss run.pdf',
      claims: [
        { number: 'CR-240612-03', date: '2024-06-12', line: 'Equipment', description: 'Oven conveyor motor burnout, Albuquerque', paid: 13_850, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Here is the signed application. Thank you for being patient.

      One thing to flag, since you will see it on page one. The company was formed in 2025 when Elisa bought the business from her uncle. The plant, the recipes and most of the crew go back to 1989, and the loss run covers the plant under both owners. I should have said so in my first note.

      Ramon
    `,
    application: { layout: 'agency', filename: 'Mesa Roja application signed.pdf', signedDate: '2026-12-28', signedBy: 'Elisa Duran' },
  },
  history: {
    received: { daysAgo: 5, time: '15:18' }, status: 'awaiting_broker', assistantId: 'luis.ferrer', underwriterId: 'julia.navarro',
    firstResponseAfterHours: 18.7, brokerRequestApprovedAfterHours: 18.7,
  },
  expected: {
    action: 'request_information',
    issueCodes: ['application_missing'],
    rulesTriggered: ['AE-02', 'SR-01'],
    tiv: 6_300_000,
    locationCount: 2,
    claimCount: 1,
    facts: { named_insured: 'Mesa Roja Tortilla Company, LLC', effective_date: '2027-03-15' },
    docClasses: ['schedule_of_values', 'loss_run'],
    afterReply: { action: 'consider_referral', issueCodes: [], rulesTriggered: ['AE-02', 'AE-05'], tiv: 6_300_000 },
  },
});

/** Three carriers in five years, and the middle one never sent a loss run. */
const garrityPaper = defineScenario({
  id: 'garrity-paper-packaging',
  ref: 'SUB-10472',
  insured: {
    legalName: 'Garrity Paper & Packaging, Inc.', street: '75 Raritan Commerce Way', city: 'Edison', state: 'NJ', zip: '08837',
    entity: 'Corporation', yearEstablished: 1974, naics: '424130', industry: 'Paper and packaging distribution',
    operations: 'Wholesale distribution of paper goods, corrugated boxes, tape and janitorial paper products to offices, schools and restaurants. No manufacturing and no printing.',
    revenue: 52_600_000, payroll: 7_800_000, employees: 109, contact: 'Brendan Garrity', contactTitle: 'President',
  },
  broker: BROKERS.nutmeg,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Cobalt Ridge Insurance Company',
  },
  locations: [
    {
      name: 'Edison warehouse', street: '75 Raritan Commerce Way', city: 'Edison', state: 'NJ', zip: '08837',
      building: 3_900_000, contents: 4_100_000, businessIncome: 900_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1987, roofYear: 2012, stories: 1, squareFeet: 38_000,
      occupancy: 'Paper goods warehouse and offices', sprinklers: null, alarm: 'Central station', coastMiles: 16, floodZone: 'X',
    },
    {
      name: 'Allentown warehouse', street: '1620 Union Boulevard Spur', city: 'Allentown', state: 'PA', zip: '18109',
      building: 1_950_000, contents: 1_950_000, businessIncome: 400_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2001, roofYear: 2016, stories: 1, squareFeet: 19_500,
      occupancy: 'Paper goods warehouse', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 78, floodZone: 'X',
    },
    {
      name: 'Newark warehouse', street: '410 Pencader Trade Drive', city: 'Newark', state: 'DE', zip: '19702',
      building: 1_700_000, contents: 1_600_000, businessIncome: 300_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2010, roofYear: 2010, stories: 1, squareFeet: 16_500,
      occupancy: 'Paper goods warehouse', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 52, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Garrity Paper & Packaging, Inc. - NJ, PA and DE',
    body: prose`
      Hi team,

      Garrity Paper & Packaging for your review:

      - Family-owned wholesaler of paper goods and boxes, started in 1974
      - Three warehouses: Edison NJ, Allentown PA and Newark, Delaware (not the New Jersey one)
      - $16.8M total insured value, $52.6M in sales
      - Property and general liability, effective April 1, 2027
      - $25,000 property deductible

      They have moved carriers more often than I would like. Each time it was the broker before me chasing a few points of premium, not a claims problem. Brendan Garrity wants to settle with one company and stay.

      Attached are the application, the schedule and the loss runs I have.

      Steve Marchetti
      Account Manager
      Nutmeg Commercial Brokers, Hartford, CT
      860-555-0126
    `,
  },
  application: { layout: 'questionnaire', filename: 'Garrity Paper questionnaire.pdf', signedDate: '2026-12-15', signedBy: 'Brendan Garrity' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Garrity Paper SOV.xlsx' },
  lossRuns: [
    {
      carrier: 'Fairwick Fire & Marine Insurance Company', policyNumber: 'FFM-C-0071553', from: '2021-04-01', to: '2024-04-01', valuation: '2026-12-02',
      layout: 'statement', filename: 'Garrity loss run Fairwick 2021-2024.pdf',
      claims: [
        { number: '22-C-31907', date: '2022-10-03', line: 'Property', description: 'Forklift collision with storage rack, stock damaged, Edison', paid: 17_600, reserved: 0, status: 'Closed' },
      ],
    },
    {
      carrier: 'Cobalt Ridge Insurance Company', policyNumber: 'CR-CPP-162075', from: '2025-04-01', to: '2027-04-01', valuation: '2026-12-04',
      layout: 'ledger', filename: 'Garrity loss run Cobalt Ridge 2025-2027.pdf', claims: [],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Both answers below.

      - The missing year was with Wrenfield Mutual, April 2024 to April 2025. Their loss run is attached. One closed claim, a pallet that tipped onto a customer at the Allentown dock
      - Edison is fully sprinklered. The certificate from their sprinkler contractor is attached

      Brendan says he forgot about Wrenfield altogether. He was only with them for the one year.

      Steve
    `,
    lossRuns: [
      {
        carrier: 'Wrenfield Mutual Insurance Company', policyNumber: 'WM 55 104418', from: '2024-04-01', to: '2025-04-01', valuation: '2026-12-22',
        layout: 'statement', filename: 'Garrity loss run Wrenfield 2024-2025.pdf',
        claims: [
          { number: 'WM-2412-0219', date: '2024-12-19', line: 'General Liability', description: 'Pallet tipped onto customer at loading dock, Allentown', paid: 28_300, reserved: 0, status: 'Closed' },
        ],
      },
    ],
    supporting: [
      {
        kind: 'protection_certificate', filename: 'Garrity Edison sprinkler certificate.pdf', title: 'Sprinkler system certificate', issuer: 'Middlesex Fire Sprinkler Co.', date: '2026-12-21',
        blocks: [
          { type: 'paragraph', text: 'This certificate covers the warehouse and offices of Garrity Paper & Packaging, Inc. at 75 Raritan Commerce Way, Edison, New Jersey.' },
          {
            type: 'fields',
            rows: [
              ['Automatic sprinklers', 'Edison warehouse fully sprinklered, including offices and loading dock'],
              ['System type', 'Wet pipe with early suppression heads over the storage racks'],
              ['Design basis', 'Rolled and boxed paper goods stored to 22 feet'],
              ['Last main drain test', 'November 2026, passed'],
              ['Impairments', 'None'],
            ],
          },
        ],
      },
    ],
  },
  history: {
    received: { daysAgo: 6, time: '13:44' }, status: 'awaiting_broker', assistantId: 'hannah.cole', underwriterId: 'peter.lindqvist',
    firstResponseAfterHours: 43.5, brokerRequestApprovedAfterHours: 43.5,
  },
  expected: {
    action: 'request_information',
    issueCodes: ['loss_runs_incomplete', 'sprinkler_status_missing'],
    rulesTriggered: ['CT-01', 'LH-01'],
    tiv: 16_800_000,
    locationCount: 3,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'loss_run'],
    afterReply: { action: 'consider_referral', issueCodes: [], rulesTriggered: ['CT-01'], tiv: 16_800_000 },
  },
});

/** A half-finished application: no date, no signature, and two digits of the total swapped. */
const juniperRye = defineScenario({
  id: 'juniper-rye-restaurants',
  ref: 'SUB-10470',
  insured: {
    legalName: 'Juniper & Rye Restaurant Group, LLC', street: '318 East Market Crossing', city: 'Louisville', state: 'KY', zip: '40202',
    entity: 'Limited liability company', yearEstablished: 2012, naics: '722511', industry: 'Full-service restaurants',
    operations: 'Four full-service restaurants open for lunch and dinner, with private dining rooms. Table service only. No live music, dance floor or late-night bar.',
    revenue: 15_900_000, payroll: 5_600_000, employees: 204, contact: 'Naomi Prather', contactTitle: 'Managing Partner',
  },
  broker: BROKERS.summitRidge,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-15', expiration: '2028-04-15', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Brantley Union Insurance Company',
  },
  hazards: { liquor_receipts_percent: '22%' },
  locations: [
    {
      name: 'Market Street', street: '318 East Market Crossing', city: 'Louisville', state: 'KY', zip: '40202',
      building: 1_750_000, contents: 590_000, businessIncome: 600_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1978, roofYear: 2014, stories: 2, squareFeet: 5_200,
      occupancy: 'Restaurant with private dining', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'East End', street: '12904 Shelbyville Commons', city: 'Louisville', state: 'KY', zip: '40243',
      building: 1_350_000, contents: 450_000, businessIncome: 480_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2009, roofYear: 2009, stories: 1, squareFeet: 4_100,
      occupancy: 'Restaurant', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Lexington', street: '225 West Short Mews', city: 'Lexington', state: 'KY', zip: '40507',
      building: 1_100_000, contents: 380_000, businessIncome: 380_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1984, roofYear: 2016, stories: 1, squareFeet: 3_500,
      occupancy: 'Restaurant', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Frankfort', street: '61 Broadway Depot Street', city: 'Frankfort', state: 'KY', zip: '40601',
      building: 920_000, contents: 330_000, businessIncome: 310_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1972, roofYear: 2011, stories: 1, squareFeet: 2_900,
      occupancy: 'Restaurant', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Juniper & Rye Restaurant Group',
    body: prose`
      Hi all,

      Sending you Juniper & Rye, four restaurants around Louisville, Lexington and Frankfort. If you are ever in town, go to the one on Market Street and order the burgoo.

      Naomi Prather started with one location in 2012 and has opened the others one at a time, paying cash. Alcohol is about 22 percent of receipts and they stop serving at ten.

      I put the application together with her over the phone, so give me a shout if something looks off. We want property and general liability, the usual limits.

      Application, schedule and loss runs attached.

      Renee Stallworth
      Commercial Account Manager
      Summit Ridge Insurance, Louisville, KY
      502-555-0155
    `,
  },
  application: {
    layout: 'tarnfield', filename: 'Juniper and Rye application draft.pdf', printedTiv: 6_840_000, blank: ['effective_date', 'expiration_date'], signedDate: null, signedBy: 'Naomi Prather',
  },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Juniper and Rye schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Brantley Union Insurance Company', policyNumber: 'BU-6618452', from: '2021-04-15', to: '2027-04-15', valuation: '2026-12-05',
      layout: 'ledger', filename: 'Juniper and Rye loss runs.pdf',
      claims: [
        { number: 'BU22-0039506', date: '2022-12-08', line: 'General Liability', description: 'Guest slip and fall near host stand, Market Street', paid: 21_400, reserved: 0, status: 'Closed' },
        { number: 'BU24-0044213', date: '2024-03-16', line: 'Property', description: 'Grease fire on cook line, Lexington', paid: 33_900, reserved: 0, status: 'Closed' },
        { number: 'BU25-0048871', date: '2025-08-23', line: 'General Liability', description: 'Guest burned by hot plate, Frankfort', paid: 4_650, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      That is what I get for doing an application over the phone.

      The schedule is right. Total insured value is $8,640,000, not $6,840,000. I swapped two digits. Naomi has now read the whole thing, filled in the April 15, 2027 effective date and signed it. The finished application is attached.

      Renee
    `,
    application: { layout: 'tarnfield', filename: 'Juniper and Rye application signed.pdf', signedDate: '2026-12-28', signedBy: 'Naomi Prather' },
  },
  history: {
    received: { daysAgo: 7, time: '14:31' }, status: 'awaiting_broker', assistantId: 'sam.whitaker', underwriterId: 'fiona.gallagher',
    firstResponseAfterHours: 45.2, brokerRequestApprovedAfterHours: 66.8,
    notes: [
      { by: 'sam.whitaker', afterHours: 45.2, text: 'Told Renee we have the package and that a list of open items is coming. The application is a draft, so I want one request that covers everything.' },
    ],
  },
  expected: {
    action: 'request_information',
    issueCodes: ['tiv_mismatch', 'effective_date_missing', 'application_unsigned'],
    rulesTriggered: ['AE-02', 'SR-01', 'SR-02'],
    tiv: 8_640_000,
    locationCount: 4,
    claimCount: 3,
    facts: { liquor_receipts_percent: 22 },
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: ['AE-02'], tiv: 8_640_000 },
  },
});

export const AWAITING_BROKER: Scenario[] = [mesaRojaTortilla, garrityPaper, juniperRye];
