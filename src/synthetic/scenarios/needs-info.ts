/** Prepared files with a required document missing. The request to the broker has not been approved yet. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

const dellwoodEngineering = defineScenario({
  id: 'dellwood-engineering',
  ref: 'SUB-10480',
  insured: {
    legalName: 'Dellwood Engineering Associates, P.C.', street: '1900 East Cary Crossing, Suite 400', city: 'Richmond', state: 'VA', zip: '23223',
    entity: 'Professional corporation', yearEstablished: 1983, naics: '541330', industry: 'Engineering consulting',
    operations: 'Civil and structural engineering design, surveying and permit services for municipal and commercial clients. No construction work and no equipment rental.',
    revenue: 22_700_000, payroll: 12_400_000, employees: 131, contact: 'Joan Whitcomb', contactTitle: 'Director of Administration',
  },
  broker: BROKERS.penroseLyle,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Quillstone Insurance Company',
  },
  locations: [
    {
      name: 'Richmond headquarters', street: '1900 East Cary Crossing, Suite 400', city: 'Richmond', state: 'VA', zip: '23223',
      building: 1_900_000, contents: 1_050_000, businessIncome: 400_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1912, roofYear: 2015, stories: 3, squareFeet: 9_200,
      occupancy: 'Engineering offices', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 95, floodZone: 'X',
    },
    {
      name: 'Roanoke office', street: '418 Campbell Exchange SW', city: 'Roanoke', state: 'VA', zip: '24016',
      building: 850_000, contents: 480_000, businessIncome: 150_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1986, roofYear: 2014, stories: 2, squareFeet: 4_300,
      occupancy: 'Engineering offices and survey crew base', sprinklers: 'No', alarm: 'Central station', coastMiles: 225, floodZone: 'X',
    },
    {
      name: 'Charleston office', street: '77 Kanawha Terrace', city: 'Charleston', state: 'WV', zip: '25301',
      building: 600_000, contents: 400_000, businessIncome: 120_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1991, roofYear: 2009, stories: 1, squareFeet: 3_100,
      occupancy: 'Engineering offices', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Dellwood Engineering Associates, P.C. - Property and General Liability',
    body: prose`
      Good afternoon,

      Please see the attached application and statement of values for Dellwood Engineering Associates, P.C. The main points are below.

      1. Operations: civil and structural design, surveying and permits. Desk work, plus survey crews in the field.
      2. Lines requested: property and general liability. Professional liability is placed elsewhere and is not part of this request.
      3. Effective date: April 1, 2027.
      4. Current carrier: Quillstone Insurance Company.
      5. Total insured value: $5,950,000 across Richmond, Roanoke and Charleston, West Virginia.

      The loss runs are on order from Quillstone and I will forward them as soon as they reach me. The insured tells me there has been one small theft and nothing else.

      A word on the Richmond office. It is a converted tobacco warehouse from 1912. The owners took it back to the brick in 2015 and replaced the roof, wiring, plumbing and heating. They kept the permits if you would like to see them.

      Kind regards,

      Cynthia Marsh
      Account Executive
      Penrose Lyle Associates, Baltimore, MD
      410-555-0134
    `,
  },
  application: { layout: 'tarnfield', filename: 'Dellwood Engineering application.pdf', signedDate: '2026-12-16', signedBy: 'Joan Whitcomb' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Dellwood statement of values.xlsx' },
  lossRuns: [],
  supporting: [],
  reply: {
    body: prose`
      Good afternoon,

      The Quillstone loss run has arrived and is attached. It covers April 1, 2022 to date and shows the one theft I mentioned, survey equipment taken from a locked truck in Roanoke.

      Please let me know if you need anything further to release a quotation.

      Kind regards,

      Cynthia Marsh
    `,
    lossRuns: [
      {
        carrier: 'Quillstone Insurance Company', policyNumber: 'QS-CMP-77240', from: '2022-04-01', to: '2027-04-01', valuation: '2026-12-28',
        layout: 'statement', filename: 'Dellwood Quillstone loss run.pdf',
        claims: [
          { number: 'QS-24-6127', date: '2024-05-21', line: 'Property', description: 'Theft of survey equipment from locked truck, Roanoke', paid: 9_400, reserved: 0, status: 'Closed' },
        ],
      },
    ],
  },
  history: { received: { daysAgo: 3, time: '15:20' }, status: 'needs_info', assistantId: 'grace.kim', underwriterId: 'andrew.cho' },
  expected: {
    action: 'request_information',
    issueCodes: ['loss_runs_missing'],
    rulesTriggered: ['PR-07', 'LH-01', 'SR-01'],
    tiv: 5_950_000,
    locationCount: 3,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: ['PR-07'], tiv: 5_950_000 },
  },
});

/** The email says the schedule is attached. It is not. */
const hensleyCollision = defineScenario({
  id: 'hensley-collision-centers',
  ref: 'SUB-10477',
  insured: {
    legalName: 'Hensley Collision Centers, Inc.', street: '3800 Razor Ridge Boulevard', city: 'Fayetteville', state: 'AR', zip: '72704',
    entity: 'Corporation', yearEstablished: 1996, naics: '811121', industry: 'Auto body repair',
    operations: 'Auto body repair, painting and glass replacement at six shops for insurance company and fleet customers. No mechanical work, towing or vehicle sales.',
    revenue: 26_300_000, payroll: 8_900_000, employees: 148, contact: 'Travis Hensley', contactTitle: 'President',
  },
  broker: BROKERS.fenwick,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-15', expiration: '2028-03-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Ashgrove Mutual Insurance Company',
  },
  locations: [
    {
      name: 'Fayetteville shop', street: '3800 Razor Ridge Boulevard', city: 'Fayetteville', state: 'AR', zip: '72704',
      building: 2_300_000, contents: 1_100_000, businessIncome: 700_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2004, roofYear: 2018, stories: 1, squareFeet: 17_500,
      occupancy: 'Auto body repair, spray booths and head office', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Springfield shop', street: '2240 West Chestnut Bypass Road', city: 'Springfield', state: 'MO', zip: '65803',
      building: 1_850_000, contents: 800_000, businessIncome: 550_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2009, roofYear: 2009, stories: 1, squareFeet: 14_500,
      occupancy: 'Auto body repair and spray booths', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Tulsa shop', street: '6915 East Mingo Trade Street', city: 'Tulsa', state: 'OK', zip: '74146',
      building: 1_500_000, contents: 650_000, businessIncome: 450_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1999, roofYear: 2007, stories: 1, squareFeet: 12_000,
      occupancy: 'Auto body repair and spray booths', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Joplin shop', street: '1108 South Range Line Court', city: 'Joplin', state: 'MO', zip: '64801',
      building: 1_350_000, contents: 550_000, businessIncome: 400_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2012, roofYear: 2012, stories: 1, squareFeet: 10_800,
      occupancy: 'Auto body repair and spray booths', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Fort Smith shop', street: '5020 Phoenix Service Road', city: 'Fort Smith', state: 'AR', zip: '72903',
      building: 850_000, contents: 400_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2001, roofYear: 2016, stories: 1, squareFeet: 7_000,
      occupancy: 'Auto body repair', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
    {
      name: 'Bentonville shop', street: '915 Water Tower Loop', city: 'Bentonville', state: 'AR', zip: '72712',
      building: 700_000, contents: 300_000, businessIncome: 200_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2015, roofYear: 2015, stories: 1, squareFeet: 5_600,
      occupancy: 'Glass replacement and estimating', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Hensley Collision Centers, 6 locations AR MO OK',
    body: prose`
      Tarnfield submissions,

      Hensley Collision Centers. Six body shops, $14.9M TIV. Property and GL, 3/15/2027.

      SOV, application and loss runs attached.

      Paint booths at the four larger shops, all with their own suppression. Garagekeepers and auto are staying with the current carrier.

      Need a number I can take to a meeting with the owner.

      Joel Amundson
      Fenwick Insurance Group
      316-555-0103
    `,
  },
  application: { layout: 'agency', filename: 'Hensley application.pdf', signedDate: '2026-12-11', signedBy: 'Travis Hensley' },
  schedule: null,
  lossRuns: [
    {
      carrier: 'Ashgrove Mutual Insurance Company', policyNumber: 'AGM-CP-311460', from: '2022-03-15', to: '2027-03-15', valuation: '2026-12-01',
      layout: 'compact', filename: 'Hensley loss runs.pdf',
      claims: [
        { number: '23-0093344', date: '2023-08-30', line: 'Property', description: 'Hail damage to skylights and paint booth stacks, Joplin', paid: 63_800, reserved: 0, status: 'Closed' },
        { number: '25-0117820', date: '2025-10-17', line: 'General Liability', description: 'Paint overspray on neighboring vehicles, Tulsa', paid: 7_250, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Schedule attached. Thought I sent it the first time.

      Tulsa roof is the oldest, 2007. Owner knows.

      Joel
    `,
    schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Hensley SOV.xlsx' },
  },
  history: {
    received: { daysAgo: 4, time: '14:33' }, status: 'needs_info', assistantId: 'nia.thompson', underwriterId: 'kevin.drummond',
    firstResponseAfterHours: 20.2,
    notes: [
      { by: 'nia.thompson', afterHours: 20.2, text: 'Called Joel. He was sure the schedule was attached. Nothing came through, so I am asking for it in writing.' },
    ],
  },
  expected: {
    action: 'request_information',
    issueCodes: ['schedule_missing'],
    rulesTriggered: ['SR-01'],
    // Without a schedule the declared total stands and there are no location rows to read.
    tiv: 14_900_000,
    locationCount: 0,
    claimCount: 2,
    docClasses: ['application', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: ['CT-03'], tiv: 14_900_000 },
  },
});

export const NEEDS_INFO: Scenario[] = [dellwoodEngineering, hensleyCollision];
