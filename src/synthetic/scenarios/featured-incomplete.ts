/** Featured cases that cannot move until the broker answers. Each has a prepared reply. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

const orrinColdStorage = defineScenario({
  id: 'orrin-cold-storage',
  ref: 'SUB-10479',
  featured: 'Missing information',
  insured: {
    legalName: 'Orrin Cold Storage, Inc.', street: '4120 Kishwaukee Dock Road', city: 'Rockford', state: 'IL', zip: '61109',
    entity: 'Corporation', yearEstablished: 1968, naics: '493120', industry: 'Refrigerated warehousing',
    operations: 'Public refrigerated and frozen warehousing for regional food producers, mainly cheese, butter and frozen vegetables. Blast freezing and cross-docking. No food processing.',
    revenue: 9_800_000, payroll: 3_200_000, employees: 58, contact: 'Peter Orrin', contactTitle: 'President',
  },
  broker: BROKERS.pikeAlder,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Northlight Casualty Company',
  },
  hazards: {
    insulated_panels: 'Yes. Insulated metal panels with a foam core in the freezers and coolers. Core material and fire rating not stated.',
  },
  locations: [
    {
      name: 'Rockford', street: '4120 Kishwaukee Dock Road', city: 'Rockford', state: 'IL', zip: '61109',
      building: 5_200_000, contents: 2_100_000, businessIncome: 1_300_000,
      construction: 'Non-combustible, insulated metal panels', isoClass: 3, yearBuilt: 1989, roofYear: 2016, stories: 1, squareFeet: 27_500,
      occupancy: 'Frozen and refrigerated food storage', sprinklers: null, alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Green Bay', street: '1865 Ashland Freight Avenue', city: 'Green Bay', state: 'WI', zip: '54304',
      building: 3_400_000, contents: 1_350_000, businessIncome: 850_000,
      construction: 'Non-combustible, insulated metal panels', isoClass: 3, yearBuilt: 1997, roofYear: 2019, stories: 1, squareFeet: 18_000,
      occupancy: 'Refrigerated cheese and butter storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Orrin Cold Storage - refrigerated warehouses, 4/1/2027',
    body: prose`
      Hello Tarnfield team,

      I have a good one for you. Orrin Cold Storage runs two public refrigerated warehouses, Rockford and Green Bay, and stores mostly cheese, butter and frozen vegetables for food companies around the region. Third generation, very hands on, and the kind of people who still answer their own phone.

      They have been with Northlight since 2024 and the relationship is fine, but Northlight is pulling back from cold storage in the Midwest. So this one is really going to move. Peter Orrin would like everything in place for April 1, 2027.

      Attached are the application, the statement of values and the loss runs. Values are $14.2 million across the two buildings.

      If Rockford looks expensive for a 1989 building, that is because of the dock and office section they added in 2016.

      I think you have everything, but shout if not.

      Marisol

      Marisol Vega
      Commercial Lines Producer
      Pike & Alder Insurance Services, Chicago, IL
      312-555-0164
    `,
  },
  application: { layout: 'tarnfield', filename: 'Orrin Cold Storage application.pdf', blank: ['refrigeration_protection'], signedDate: '2026-12-14', signedBy: 'Peter Orrin' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Orrin statement of values.xlsx' },
  lossRuns: [
    {
      carrier: 'Larkmoor Casualty Company', policyNumber: 'LCP-0093318', from: '2021-04-01', to: '2024-04-01', valuation: '2026-11-19',
      layout: 'statement', filename: 'Orrin loss runs.pdf', claims: [],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Hi again,

      Sorry about the gaps. Here is everything you asked for.

      1. Loss run from Northlight Casualty, who has had the account since April 2024. One small spoilage claim, closed.
      2. Refrigeration certificate from the contractor that looks after both buildings. It covers ammonia detection, automatic shut-off, the maintenance contract and the panels, which are FM Approved with a PIR core.
      3. Sprinklers. Rockford is fully sprinklered, freezers and dock included. The blank cell on the schedule was my mistake.

      Let me know if anything else is open.

      Marisol
    `,
    lossRuns: [
      {
        carrier: 'Northlight Casualty Company', policyNumber: 'NLC-5520817', from: '2024-04-01', to: '2026-12-05', valuation: '2026-12-05',
        layout: 'compact', filename: 'Orrin Northlight loss run.pdf',
        claims: [
          { number: 'NL-25-30762', date: '2025-07-22', line: 'Property', description: 'Product spoilage after compressor failure, Green Bay', paid: 18_400, reserved: 0, status: 'Closed' },
        ],
      },
    ],
    supporting: [
      {
        kind: 'refrigeration_certificate', filename: 'Orrin refrigeration certificate.pdf', title: 'Refrigeration system certificate', issuer: 'Kettle Moraine Refrigeration Service, Inc.', date: '2026-12-17',
        blocks: [
          { type: 'paragraph', text: 'This certificate covers the refrigerated warehouses operated by Orrin Cold Storage, Inc. in Rockford, Illinois and Green Bay, Wisconsin.' },
          {
            type: 'fields',
            rows: [
              ['Refrigerant', 'Ammonia, 6,200 pounds at Rockford and 3,900 pounds at Green Bay'],
              ['Leak detection', 'Fixed ammonia detectors in engine rooms, freezers and docks, tested twice a year'],
              ['Automatic shut-off', 'Yes. Detectors close the main liquid valve and stop the compressors'],
              ['Maintenance contract', 'In force with Kettle Moraine Refrigeration Service, monthly visits'],
              ['Insulated panels', 'FM Approved panels with polyisocyanurate (PIR) core in both buildings'],
              ['Automatic sprinklers', 'Rockford fully sprinklered. Green Bay fully sprinklered. Dry-pipe systems'],
            ],
          },
          { type: 'paragraph', text: 'Both systems were in good working order at our last visit and no repairs are outstanding.' },
        ],
      },
    ],
  },
  history: { received: { daysAgo: 3, time: '10:47' }, status: 'needs_info', assistantId: 'priya.raman', underwriterId: 'daniel.okafor' },
  expected: {
    action: 'request_information',
    issueCodes: ['loss_runs_incomplete', 'refrigeration_protection_missing', 'sprinkler_status_missing'],
    rulesTriggered: ['AE-02', 'PR-05', 'PR-08', 'LH-01'],
    tiv: 14_200_000,
    locationCount: 2,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: ['AE-02'], tiv: 14_200_000 },
  },
});

const ridgewayFoods = defineScenario({
  id: 'ridgeway-foods',
  ref: 'SUB-10476',
  featured: 'Conflicting values',
  insured: {
    legalName: 'Ridgeway Foods, Inc.', street: '2900 Crows Landing Court', city: 'Modesto', state: 'CA', zip: '95358',
    entity: 'Corporation', yearEstablished: 1991, naics: '311941', industry: 'Sauce and dressing manufacturing',
    operations: 'Makes and bottles sauces, salad dressings and marinades for grocery and food service customers, under its own label and for private label. Cold-fill and hot-fill lines, no frying.',
    revenue: 47_500_000, payroll: 11_800_000, employees: 214, contact: 'Linda Carrasco', contactTitle: 'Vice President of Finance',
  },
  broker: BROKERS.lindgren,
  coverage: {
    lines: ['Commercial Property', 'General Liability', 'Equipment Breakdown'], effective: '2027-04-15', expiration: '2028-04-15', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Cobalt Ridge Insurance Company',
  },
  locations: [
    {
      name: 'Modesto plant', street: '2900 Crows Landing Court', city: 'Modesto', state: 'CA', zip: '95358',
      building: 4_300_000, contents: 3_400_000, businessIncome: 1_400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1998, roofYear: 2018, stories: 1, squareFeet: 36_000,
      occupancy: 'Sauce production and bottling', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Stockton plant', street: '1455 Navy Drive Annex', city: 'Stockton', state: 'CA', zip: '95206',
      building: 2_700_000, contents: 2_050_000, businessIncome: 850_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2004, roofYear: 2020, stories: 1, squareFeet: 23_000,
      occupancy: 'Salad dressing production', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Fresno warehouse', street: '3710 South Cedar Loop', city: 'Fresno', state: 'CA', zip: '93725',
      building: 1_900_000, contents: 1_700_000, businessIncome: 600_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2009, roofYear: 2009, stories: 1, squareFeet: 18_500,
      occupancy: 'Dry ingredient and finished goods storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Turlock cold annex', street: '620 Tully Spur Road', city: 'Turlock', state: 'CA', zip: '95380',
      building: 1_650_000, contents: 1_350_000, businessIncome: 300_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2012, roofYear: 2012, stories: 1, squareFeet: 9_000,
      occupancy: 'Refrigerated finished goods storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Ridgeway Foods, sauces and dressings, 4/15',
    body: prose`
      Hi folks,

      Erik here from Lindgren. Ridgeway Foods is a good family-run food account out of Modesto. Sauces, dressings, marinades. About half goes out under their own label and half is private label for grocery chains you would recognize.

      Three locations in the Central Valley, $18.9M total insured value. Property, GL and equipment breakdown, effective April 15, 2027.

      A few things you will not find on the forms:

      They passed their last third-party food safety audit with a 97.
      The gearbox on Modesto line 2 was replaced, not rebuilt, after the 2025 breakdown.
      They are growing. Sales are up about 12 percent and they plan to add a night shift at Stockton.

      Application, schedule and loss runs are attached. Call me any time.

      Erik
      Lindgren Commercial Insurance, Sacramento
      916-555-0149
    `,
  },
  application: { layout: 'questionnaire', filename: 'Ridgeway application.pdf', printedTiv: 18_900_000, printedLocationCount: 3, signedDate: '2026-12-11', signedBy: 'Linda Carrasco' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Ridgeway property schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Cobalt Ridge Insurance Company', policyNumber: 'CR-CPP-118204', from: '2022-04-15', to: '2027-04-15', valuation: '2026-12-10',
      layout: 'ledger', filename: 'Ridgeway loss runs.pdf',
      claims: [
        { number: 'CR-230314-07', date: '2023-03-14', line: 'Products', description: 'Glass fragment complaint, one consumer, dressing bottle', paid: 12_600, reserved: 0, status: 'Closed' },
        { number: 'CR-250206-11', date: '2025-02-06', line: 'Equipment', description: 'Gearbox failure on bottling line 2, Modesto', paid: 41_300, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Good catch, and sorry for the trouble.

      The schedule is right and the application was not. Ridgeway leased a cold annex in Turlock in October to hold finished goods. It went onto the schedule, but the application was drafted before the lease was signed and nobody went back to update it.

      The correct figures are four locations and a total insured value of $22,200,000. A revised application signed by Linda is attached. The annex runs on a packaged cooling system with no ammonia.

      Erik
    `,
    application: { layout: 'questionnaire', filename: 'Ridgeway application revised.pdf', signedDate: '2026-12-28', signedBy: 'Linda Carrasco' },
  },
  history: { received: { daysAgo: 4, time: '10:05' }, status: 'needs_info', assistantId: 'priya.raman', underwriterId: 'daniel.okafor' },
  expected: {
    action: 'request_information',
    issueCodes: ['tiv_mismatch', 'location_count_mismatch'],
    rulesTriggered: ['AE-02', 'PR-01', 'SR-02'],
    tiv: 22_200_000,
    locationCount: 4,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'consider_referral', issueCodes: [], rulesTriggered: ['AE-02', 'PR-01'], tiv: 22_200_000 },
  },
});

const tollandFurniture = defineScenario({
  id: 'tolland-furniture',
  ref: 'SUB-10474',
  featured: 'Open claim',
  insured: {
    legalName: 'Tolland Furniture Company', street: '45 Skungamaug Mill Road', city: 'Tolland', state: 'CT', zip: '06084',
    entity: 'Corporation', yearEstablished: 1958, naics: '337122', industry: 'Wood furniture manufacturing',
    operations: 'Makes solid wood dining and bedroom furniture. Milling, assembly and water-based finishing at the Tolland factory, and a retail showroom in Manchester.',
    revenue: 13_600_000, payroll: 4_700_000, employees: 84, contact: 'Everett Lyman', contactTitle: 'General Manager',
  },
  broker: BROKERS.nutmeg,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Stonehollow Mutual Insurance Company',
  },
  locations: [
    {
      name: 'Tolland factory', street: '45 Skungamaug Mill Road', city: 'Tolland', state: 'CT', zip: '06084',
      building: 3_150_000, contents: 2_250_000, businessIncome: 1_000_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1974, roofYear: 2013, stories: 2, squareFeet: 28_000,
      occupancy: 'Furniture milling, assembly and finishing', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 41, floodZone: 'X',
    },
    {
      name: 'Manchester showroom', street: '310 Buckland Hills Turn', city: 'Manchester', state: 'CT', zip: '06042',
      building: 1_350_000, contents: 750_000, businessIncome: 200_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1999, roofYear: 2017, stories: 1, squareFeet: 11_000,
      occupancy: 'Furniture showroom', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 38, floodZone: 'X',
    },
  ],
  email: {
    subject: 'New submission: Tolland Furniture Company',
    body: prose`
      Good morning,

      New submission for Tolland Furniture Company. The short version:

      - Solid wood dining and bedroom furniture, made in Tolland since 1958
      - Factory in Tolland and a retail showroom in Manchester, $8,700,000 total insured value
      - 84 employees, $13.6M in sales
      - Water-based finishes only. They stopped spraying lacquer in 2021
      - Property and general liability, effective April 1, 2027
      - Stonehollow has offered renewal with a $100,000 fire deductible, which is why they are looking

      Attached:
      - Application
      - Schedule of values
      - Loss run. Sorry for the scan, it is the only copy Stonehollow would send

      You will see an open fire claim on the loss run. Ask me if you need more on it.

      Steve Marchetti
      Account Manager
      Nutmeg Commercial Brokers, Hartford, CT
      860-555-0126
    `,
  },
  application: { layout: 'agency', filename: 'Tolland Furniture application.pdf', blank: ['dust_collection'], signedDate: '2026-12-10', signedBy: 'Everett Lyman' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Tolland Furniture schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Stonehollow Mutual Insurance Company', policyNumber: 'SH-CPP-61120', from: '2022-04-01', to: '2027-04-01', valuation: '2026-11-30',
      layout: 'ledger', scanned: true, filename: 'Tolland loss run scan.pdf',
      claims: [
        { number: 'SH-23-04402', date: '2023-11-05', line: 'Property', description: 'Theft of hand tools from loading dock, Tolland', paid: 7_800, reserved: 0, status: 'Closed' },
        { number: 'SH-25-09917', date: '2025-09-16', line: 'Property', description: 'Fire in dust collector and ductwork, Tolland factory', paid: 92_400, reserved: 185_000, status: 'Open' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Both items are attached:

      - Status letter from the Stonehollow adjuster on claim SH-25-09917
      - Dust collection report from the contractor that rebuilt the system after the fire

      Short version: a spark from the wide belt sander reached the old collector. They replaced the whole system, added spark detection and an abort gate, and now follow a written cleaning schedule. The money still in reserve is for the business income piece, which is being argued over.

      Steve
    `,
    supporting: [
      {
        kind: 'claim_status_letter', filename: 'Stonehollow status letter SH-25-09917.pdf', title: 'Status of claim SH-25-09917', issuer: 'Stonehollow Mutual Insurance Company', date: '2026-12-18',
        blocks: [
          {
            type: 'fields',
            rows: [
              ['Claim number', 'SH-25-09917'],
              ['Date of loss', 'September 16, 2025'],
              ['Paid to date', '$92,400'],
              ['Outstanding reserve', '$185,000'],
              ['Status', 'Open'],
            ],
          },
          { type: 'paragraph', text: 'A spark from a wide belt sander entered the dust collection ductwork and ignited material in the collector outside the factory. Two sprinkler heads opened over the sander and held the fire until the fire department arrived. There were no injuries.' },
          { type: 'paragraph', text: 'Building and equipment damage has been repaired and paid. The remaining reserve is for the business income claim, where the parties disagree on the length of the shutdown. An independent accountant has been appointed. We expect to close the claim at or below the current reserve.' },
        ],
      },
      {
        kind: 'dust_collection_report', filename: 'Tolland dust collection report.pdf', title: 'Dust collection system report', issuer: 'Quinebaug Air Systems, LLC', date: '2026-12-11',
        blocks: [
          { type: 'paragraph', text: 'We designed and installed the replacement dust collection system at the Tolland factory. It went into service in January 2026 and was inspected again for this report.' },
          {
            type: 'fields',
            rows: [
              ['System', 'Central collector located outdoors with explosion venting, serving all milling and sanding stations'],
              ['Spark detection', 'Infrared detectors with water-mist extinguishing and an abort gate, tested monthly'],
              ['Cleaning schedule', 'Floors and ledges daily, ducts inspected weekly, full clean every quarter'],
              ['Interlocks', 'Sanders and saws cannot run unless the collector is running'],
              ['Open items', 'None'],
            ],
          },
        ],
      },
    ],
  },
  history: { received: { daysAgo: 5, time: '11:27' }, status: 'needs_info', assistantId: 'priya.raman', underwriterId: 'margaret.liang' },
  expected: {
    action: 'request_information',
    issueCodes: ['dust_collection_missing', 'open_claim', 'open_claim_narrative_missing'],
    rulesTriggered: ['AE-02', 'PR-04', 'PR-09', 'LH-04', 'LH-05'],
    tiv: 8_700_000,
    locationCount: 2,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'consider_referral', issueCodes: ['open_claim'], rulesTriggered: ['AE-02', 'PR-04', 'LH-04', 'LH-05'], tiv: 8_700_000 },
  },
});

export const FEATURED_INCOMPLETE: Scenario[] = [orrinColdStorage, ridgewayFoods, tollandFurniture];
