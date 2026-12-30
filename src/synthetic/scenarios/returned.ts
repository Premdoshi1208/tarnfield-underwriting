/** A file the underwriter sent back. No rule was broken: the numbers were simply not believable. */
import type { Scenario, ScenarioLocation } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

const ogden: ScenarioLocation = {
  name: 'Ogden plant', street: '1640 Pennington Loop', city: 'Ogden', state: 'UT', zip: '84404',
  building: 2_150_000, contents: 1_500_000, businessIncome: 550_000,
  construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1997, roofYear: 2011, stories: 1, squareFeet: 41_000,
  occupancy: 'Control panel assembly, testing and offices', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
};

const nampa: ScenarioLocation = {
  name: 'Nampa warehouse', street: '3022 Indian Creek Rail Spur', city: 'Nampa', state: 'ID', zip: '83687',
  building: 1_000_000, contents: 750_000, businessIncome: 150_000,
  construction: 'Non-combustible', isoClass: 3, yearBuilt: 2013, roofYear: 2013, stories: 1, squareFeet: 9_600,
  occupancy: 'Finished goods warehouse and will-call', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
};

const fairmountControls = defineScenario({
  id: 'fairmount-controls',
  ref: 'SUB-10466',
  insured: {
    legalName: 'Fairmount Controls, Inc.', street: '1640 Pennington Loop', city: 'Ogden', state: 'UT', zip: '84404',
    entity: 'Corporation', yearEstablished: 2007, naics: '334512', industry: 'Building controls assembly',
    operations: 'Assembles control panels and thermostats for commercial heating and cooling systems from purchased boards, relays and enclosures. Wiring, testing and packing only. No installation work.',
    revenue: 14_600_000, payroll: 4_400_000, employees: 72, contact: 'Shauna Bingham', contactTitle: 'Controller',
  },
  broker: BROKERS.kestrelBasin,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-15', expiration: '2028-03-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Tamarack Rowe Insurance Company',
  },
  locations: [ogden, nampa],
  email: {
    subject: 'Fairmount Controls, Ogden and Nampa',
    body: prose`
      Good morning,

      Fairmount Controls puts together thermostats and control panels for heating and cooling contractors. Main plant in Ogden, small warehouse in Nampa. $6.1 million in total values, property and general liability, March 15, 2027.

      It is light work. Wiring, testing, boxing. They buy the circuit boards and the enclosures and do not do any soldering beyond the odd repair. Everything they ship is UL listed.

      One small claim. A contractor cut his hand on a panel edge while picking up an order. They put a rubber guard on every shelf after that.

      The values came over from the Tamarack Rowe policy. I did not change them.

      Wade Hollister
      Kestrel Basin Insurance, Boise
      208-555-0119
    `,
  },
  application: { layout: 'questionnaire', filename: 'Fairmount Controls questionnaire.pdf', signedDate: '2026-12-14', signedBy: 'Shauna Bingham' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Fairmount Controls values.xlsx' },
  lossRuns: [
    {
      carrier: 'Tamarack Rowe Insurance Company', policyNumber: 'TR-CMP-861907', from: '2022-03-15', to: '2027-03-15', valuation: '2026-11-27',
      layout: 'compact', filename: 'Fairmount Controls loss run.pdf',
      claims: [
        { number: 'TRW-2410-0388', date: '2024-10-08', line: 'General Liability', description: 'Contractor cut hand on panel edge at will-call counter, Ogden', paid: 6_300, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      You were right to send it back.

      Shauna had the Ogden building appraised. Replacement cost is $4,715,000, not $2,150,000. The old number was a book value that got carried forward from one policy to the next. Nampa was checked at the same time and is fine as it stands.

      That brings the total to $8,665,000. The appraisal, a revised schedule and a revised application are attached.

      Wade
    `,
    application: { layout: 'questionnaire', filename: 'Fairmount Controls questionnaire revised.pdf', signedDate: '2026-12-29', signedBy: 'Shauna Bingham' },
    schedule: { format: 'xlsx', layout: 'compact', filename: 'Fairmount Controls values revised.xlsx' },
    supporting: [
      {
        kind: 'valuation_memo', filename: 'Fairmount Controls appraisal.pdf', title: 'Replacement cost appraisal', issuer: 'Wasatch Front Appraisal Services', date: '2026-12-28',
        blocks: [
          { type: 'paragraph', text: 'We estimated the cost to rebuild both buildings used by Fairmount Controls, Inc. at current local prices, with materials of like kind and quality. Land, paving and foundations below grade are excluded.' },
          {
            type: 'fields',
            rows: [
              ['Ogden, UT', '$4,715,000 for 41,000 square feet, or $115 a square foot'],
              ['Nampa, ID', '$1,000,000 for 9,600 square feet, or $104 a square foot'],
            ],
          },
          { type: 'paragraph', text: 'The Ogden figure on the current policy matches the depreciated value in the company accounts. It is not an estimate of replacement cost.' },
        ],
      },
    ],
    locations: [{ ...ogden, building: 4_715_000 }, nampa],
  },
  history: {
    received: { daysAgo: 8, time: '11:03' }, status: 'returned', assistantId: 'tom.alvarez', underwriterId: 'kevin.drummond',
    firstResponseAfterHours: 50.4,
    decision: {
      type: 'return_to_assistant', by: 'kevin.drummond', afterHours: 74.1,
      reason: 'Ogden is scheduled at $2,150,000 for 41,000 square feet, about $52 a foot. Nobody rebuilds a masonry assembly plant for that. Please go back to the broker for a replacement cost valuation and a corrected schedule before I price it.',
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: [],
    tiv: 6_100_000,
    locationCount: 2,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: [], tiv: 8_665_000 },
  },
});

export const RETURNED: Scenario[] = [fairmountControls];
