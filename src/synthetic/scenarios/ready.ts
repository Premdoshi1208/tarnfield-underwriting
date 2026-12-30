/** Prepared files that are waiting for an underwriter to read them. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** The smallest account in the workspace. Nothing is wrong with it except its size. */
const marrowStreetBindery = defineScenario({
  id: 'marrow-street-bindery',
  ref: 'SUB-10481',
  insured: {
    legalName: 'Marrow Street Bindery, Inc.', street: '212 Marrow Street', city: 'Burlington', state: 'VT', zip: '05401',
    entity: 'Corporation', yearEstablished: 1974, naics: '323120', industry: 'Bookbinding and print finishing',
    operations: 'Binds theses, short-run books and library volumes, and folds, stitches and trims printed sheets for commercial printers in the region. No printing presses.',
    revenue: 1_620_000, payroll: 690_000, employees: 14, contact: 'Abigail Stroud', contactTitle: 'Owner',
  },
  broker: BROKERS.harborQuill,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Harrowgate Mutual Insurance Company',
  },
  locations: [
    {
      name: 'Marrow Street bindery', street: '212 Marrow Street', city: 'Burlington', state: 'VT', zip: '05401',
      building: 980_000, contents: 410_000, businessIncome: 150_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1921, roofYear: 2016, stories: 2, squareFeet: 7_200,
      occupancy: 'Bookbinding workshop and office', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Marrow Street Bindery, Inc., Burlington VT',
    body: prose`
      Good morning,

      Marrow Street Bindery, Inc. Property and general liability, effective March 1, 2027. One building, fourteen people, $1.54M total insured value.

      I know this is small for you. I am sending it because the work is careful and there have been no losses.

      One point is not on the form. Ms. Stroud restores rare books for three university libraries, and about $200,000 of other people's books are on the premises at any one time. They are insured under a separate bailee policy and are not part of your contents figure.

      The building dates from 1921. The roof, wiring and heating were renewed in 2016. Some of the plumbing is original.

      Application, values and loss run attached.

      Eleanor Pryce
      Harbor & Quill Insurance Brokers, Boston
      617-555-0193
    `,
  },
  application: { layout: 'agency', filename: 'Marrow Street Bindery application.pdf', signedDate: '2026-12-21', signedBy: 'Abigail Stroud' },
  schedule: { format: 'pdf', layout: 'compact', filename: 'Marrow Street Bindery values.pdf' },
  lossRuns: [
    {
      carrier: 'Harrowgate Mutual Insurance Company', policyNumber: 'HMP 4519036', from: '2022-03-01', to: '2027-03-01', valuation: '2026-12-10',
      layout: 'ledger', filename: 'Marrow Street Bindery loss run.pdf', claims: [],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 2, time: '08:47' }, status: 'ready', assistantId: 'tom.alvarez', underwriterId: 'ben.hartley',
    firstResponseAfterHours: 7.6,
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['AE-04', 'PR-07'],
    tiv: 1_540_000,
    locationCount: 1,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** What a well-documented cold storage submission looks like. Compare it with Orrin. */
const tietonRidgeColdStorage = defineScenario({
  id: 'tieton-ridge-cold-storage',
  ref: 'SUB-10478',
  insured: {
    legalName: 'Tieton Ridge Cold Storage, LLC', street: '5500 Ahtanum Orchard Road', city: 'Yakima', state: 'WA', zip: '98903',
    entity: 'Limited liability company', yearEstablished: 2005, naics: '493120', industry: 'Fruit cold storage',
    operations: 'Refrigerated and controlled-atmosphere storage of apples, pears and cherries for independent growers. Packing is done by the growers at their own sites.',
    revenue: 13_100_000, payroll: 3_600_000, employees: 67, contact: 'Luis Barrera', contactTitle: 'General Manager',
  },
  broker: BROKERS.lindgren,
  coverage: {
    lines: ['Commercial Property', 'General Liability', 'Equipment Breakdown'], effective: '2027-04-15', expiration: '2028-04-15', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Larkmoor Casualty Company',
  },
  hazards: {
    refrigeration_protection: 'Fixed ammonia detectors in the engine rooms and cold rooms with automatic shut-off of the main liquid valve. Monthly service contract with Naches Refrigeration Contractors.',
    insulated_panels: 'Yes. FM Approved insulated metal panels with a PIR core in both buildings.',
  },
  locations: [
    {
      name: 'Yakima storage', street: '5500 Ahtanum Orchard Road', city: 'Yakima', state: 'WA', zip: '98903',
      building: 6_000_000, contents: 2_400_000, businessIncome: 1_500_000,
      construction: 'Non-combustible, insulated metal panels', isoClass: 3, yearBuilt: 2006, roofYear: 2019, stories: 1, squareFeet: 30_000,
      occupancy: 'Controlled-atmosphere fruit storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Hood River storage', street: '1200 Odell Station Road', city: 'Hood River', state: 'OR', zip: '97031',
      building: 3_900_000, contents: 1_600_000, businessIncome: 900_000,
      construction: 'Non-combustible, insulated metal panels', isoClass: 3, yearBuilt: 2014, roofYear: 2014, stories: 1, squareFeet: 19_800,
      occupancy: 'Refrigerated pear and cherry storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Tieton Ridge Cold Storage, Yakima and Hood River',
    body: prose`
      Hi folks,

      Tieton Ridge stores apples, pears and cherries for about forty growers. Two buildings, $16.3M, property, GL and equipment breakdown, effective April 15, 2027.

      I know cold storage makes people nervous, so let me answer the usual questions first.

      Panels: FM Approved with a PIR core in both buildings. No polystyrene.
      Ammonia: detectors tied to automatic shut-off, and a monthly service contract. The contractor's certificate is attached.
      Sprinklers: full coverage in both buildings.

      Two things you will not see on the forms. Luis Barrera runs a shut-down and evacuation drill every August before harvest, and the local fire department takes part. And the contents figure is the October peak, not the average. By spring the buildings are close to empty.

      The one claim is a fan motor that failed in the middle of the 2023 harvest. He keeps spares on the shelf now.

      Erik
      Lindgren Commercial Insurance, Sacramento
      916-555-0149
    `,
  },
  application: { layout: 'tarnfield', filename: 'Tieton Ridge application.pdf', signedDate: '2026-12-17', signedBy: 'Luis Barrera' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Tieton Ridge property schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Larkmoor Casualty Company', policyNumber: 'LCP-0121746', from: '2022-04-15', to: '2027-04-15', valuation: '2026-12-09',
      layout: 'statement', filename: 'Tieton Ridge loss run.pdf',
      claims: [
        { number: 'LC23-008841', date: '2023-10-26', line: 'Equipment', description: 'Evaporator fan motor failure, Yakima', paid: 26_400, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'refrigeration_certificate', filename: 'Tieton Ridge refrigeration certificate.pdf', title: 'Refrigeration service certificate', issuer: 'Naches Refrigeration Contractors', date: '2026-11-23',
      blocks: [
        { type: 'paragraph', text: 'We maintain the ammonia refrigeration systems at the Yakima and Hood River buildings operated by Tieton Ridge Cold Storage, LLC. Both were inspected in November 2026.' },
        {
          type: 'fields',
          rows: [
            ['Ammonia charge', '7,400 pounds at Yakima and 4,100 pounds at Hood River'],
            ['Leak detection', 'Fixed detectors in the engine rooms, cold rooms and valve stations, calibrated twice a year'],
            ['Automatic shut-off', 'Main liquid valve closes and compressors stop at the high alarm. Tested in November 2026'],
            ['Maintenance contract', 'Monthly service visits. The contract runs to December 2028'],
            ['Insulated panels', 'FM Approved, polyisocyanurate (PIR) core. Labels checked in both buildings'],
          ],
        },
        { type: 'paragraph', text: 'The Yakima evaporator that failed in October 2023 has new motors on all four fans.' },
      ],
    },
  ],
  history: { received: { daysAgo: 3, time: '08:39' }, status: 'ready', assistantId: 'owen.bradley', underwriterId: 'carla.mendes' },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: ['AE-02'],
    tiv: 16_300_000,
    locationCount: 2,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** Modest values, but the ground lease demands liability limits above standard authority. */
const whiteBirchLodge = defineScenario({
  id: 'white-birch-lodge',
  ref: 'SUB-10469',
  insured: {
    legalName: 'White Birch Lodge & Resort, Inc.', street: '77 Intervale Notch Road', city: 'North Conway', state: 'NH', zip: '03860',
    entity: 'Corporation', yearEstablished: 1962, naics: '721110', industry: 'Resort lodge',
    operations: 'Mountain lodge with 94 rooms in two buildings, a tavern, a dining room and an indoor pool, and a 38-room inn in Bethel, Maine. Guided hikes in summer. Skiing is off site and run by others.',
    revenue: 14_300_000, payroll: 4_900_000, employees: 168, contact: 'Nathaniel Frost', contactTitle: 'General Manager',
  },
  broker: BROKERS.harborQuill,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-05-01', expiration: '2028-05-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 2_000_000, glAggregate: 4_000_000, currentCarrier: 'Stonehollow Mutual Insurance Company',
  },
  hazards: {
    liquor_receipts_percent: '19%',
    swimming_pools: 'Yes. One indoor pool at the Main Lodge. Keyed entry, depth markers, no diving board.',
  },
  locations: [
    {
      name: 'Main Lodge', street: '77 Intervale Notch Road', city: 'North Conway', state: 'NH', zip: '03860',
      building: 4_900_000, contents: 750_000, businessIncome: 1_150_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1938, roofYear: 2017, stories: 3, squareFeet: 24_500,
      occupancy: 'Hotel with tavern, dining room and indoor pool', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 55, floodZone: 'X',
    },
    {
      name: 'Birch Annex', street: '79 Intervale Notch Road', city: 'North Conway', state: 'NH', zip: '03860',
      building: 2_900_000, contents: 400_000, businessIncome: 600_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1986, roofYear: 2015, stories: 2, squareFeet: 15_000,
      occupancy: 'Guest rooms', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 55, floodZone: 'X',
    },
    {
      name: 'Bethel Inn House', street: '14 Broad Common Street', city: 'Bethel', state: 'ME', zip: '04217',
      building: 3_400_000, contents: 500_000, businessIncome: 700_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1974, roofYear: 2018, stories: 2, squareFeet: 17_500,
      occupancy: 'Inn with breakfast room', sprinklers: 'Partial', alarm: 'Central station', coastMiles: 60, floodZone: 'X',
    },
  ],
  email: {
    subject: 'FW: White Birch Lodge, higher liability limits',
    body: prose`
      For your review. White Birch Lodge & Resort, Inc., three buildings in New Hampshire and Maine, $15.3M total insured value.

      Property, and general liability at $2M per occurrence and $4M aggregate, effective May 1, 2027. The reason for the limits is in the insured's note below. I have read the lease and he is right.

      Application, schedule and loss run attached.

      Eleanor Pryce
      Harbor & Quill Insurance Brokers, Boston
      617-555-0193

      ---------- Forwarded message ----------
      From: Nathaniel Frost
      To: Eleanor Pryce
      Subject: White Birch Lodge, higher liability limits

      Eleanor,

      The land trust that owns the ground under the Main Lodge wants two million per occurrence and four million aggregate in the new lease. They will not take an umbrella in place of it. So for us the higher limits are a need, not a wish.

      On the two claims: there is now a heated walkway from the parking lot to the front door, and all six chimneys were relined after the tavern fire. We have them swept every spring and fall.

      Bethel has sprinklers in the halls and the kitchen but not in the guest rooms. We have a price to finish the job and would rather do it between seasons.

      Nathaniel
    `,
  },
  application: { layout: 'questionnaire', filename: 'White Birch Lodge questionnaire.pdf', signedDate: '2026-12-11', signedBy: 'Nathaniel Frost' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'White Birch Lodge schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Stonehollow Mutual Insurance Company', policyNumber: 'SH-CPP-58846', from: '2022-05-01', to: '2027-05-01', valuation: '2026-11-25',
      layout: 'ledger', filename: 'White Birch Lodge loss run.pdf',
      claims: [
        { number: 'SH-23-01177', date: '2023-02-18', line: 'General Liability', description: 'Guest fall on icy walkway, Main Lodge', paid: 37_200, reserved: 0, status: 'Closed' },
        { number: 'SH-25-00263', date: '2025-01-05', line: 'Property', description: 'Chimney fire at tavern fireplace, Main Lodge', paid: 52_600, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 7, time: '11:16' }, status: 'ready', assistantId: 'mei.tanaka', underwriterId: 'robert.castellano',
    firstResponseAfterHours: 51.3,
    notes: [
      { by: 'mei.tanaka', afterHours: 51.3, text: 'Let Eleanor know the file is complete. The liability limits are above standard authority, so I have put it straight to Robert.' },
    ],
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['AE-02', 'PR-04', 'PR-07', 'GL-01'],
    tiv: 15_300_000,
    locationCount: 3,
    claimCount: 2,
    facts: { liquor_receipts_percent: 19 },
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

export const READY: Scenario[] = [marrowStreetBindery, tietonRidgeColdStorage, whiteBirchLodge];
