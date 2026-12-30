/**
 * One insured, two brokers. Each file describes the same two sites, written
 * down by different people. Great Lakes holds the broker of record letter and
 * Crestline does not, so the two replies agree with each other.
 */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

const lakefrontFromGreatLakes = defineScenario({
  id: 'lakefront-storage-a',
  ref: 'SUB-10465',
  featured: 'Possible duplicate',
  insured: {
    legalName: 'Lakefront Self Storage, LLC', street: '2210 Peninsula Point Drive', city: 'Erie', state: 'PA', zip: '16505',
    entity: 'Limited liability company', yearEstablished: 2009, naics: '531130', industry: 'Self storage',
    operations: 'Two self storage facilities with 1,090 units, including climate-controlled and drive-up units, and a small retail counter for locks and boxes. No vehicle storage inside the buildings.',
    revenue: 3_900_000, payroll: 540_000, employees: 11, contact: 'Monica Reyes', contactTitle: 'Operations Manager',
  },
  broker: BROKERS.greatLakes,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Quillstone Insurance Company',
  },
  locations: [
    {
      name: 'Erie facility', street: '2210 Peninsula Point Drive', city: 'Erie', state: 'PA', zip: '16505',
      building: 5_600_000, contents: 250_000, businessIncome: 1_050_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2010, roofYear: 2010, stories: 2, squareFeet: 62_000,
      occupancy: 'Self storage, climate controlled', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Ashtabula facility', street: '815 Harbor Ridge Road', city: 'Ashtabula', state: 'OH', zip: '44004',
      building: 4_000_000, contents: 150_000, businessIncome: 750_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2014, roofYear: 2014, stories: 1, squareFeet: 47_000,
      occupancy: 'Self storage, drive-up units', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Lakefront Self Storage, LLC - Property and General Liability',
    body: prose`
      To the underwriting department:

      Please find attached our submission on behalf of Lakefront Self Storage, LLC, a client of this office since the company was founded in 2009.

      Lakefront owns two self storage facilities, one in Erie, Pennsylvania and one in Ashtabula, Ohio. Both were built for the purpose, both are fenced and gated, and a manager is on site six days a week. Occupancy has run above 90 percent for the past three years. Total insured value is $11,800,000.

      We are requesting property and general liability coverage effective April 1, 2027. The present carrier is Quillstone Insurance Company. There has been one claim in the last five years, a vehicle that struck the gate at Erie.

      The signed application, schedule of values and loss runs are attached. Kindly confirm receipt.

      Respectfully,

      Patricia Kowalczyk
      Senior Vice President
      Great Lakes Assurance Brokers, Cleveland, OH
      216-555-0181
    `,
  },
  application: { layout: 'agency', filename: 'Lakefront Self Storage Application.pdf', signedDate: '2026-12-07', signedBy: 'Monica Reyes' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Lakefront Self Storage Schedule of Values.xlsx' },
  lossRuns: [
    {
      carrier: 'Quillstone Insurance Company', policyNumber: 'QS-SSF-30418', from: '2022-04-01', to: '2027-04-01', valuation: '2026-11-16',
      layout: 'statement', filename: 'Lakefront Self Storage Loss Runs.pdf',
      claims: [
        { number: 'QS-24-5518', date: '2024-02-10', line: 'Property', description: 'Vehicle impact to entry gate and unit wall, Erie', paid: 22_700, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Thank you for letting us know.

      I spoke with Ms. Reyes. Lakefront did take a meeting with another brokerage, but it has not changed representation. A signed broker of record letter naming Great Lakes Assurance Brokers is attached.

      Please continue with our submission as presented.

      Respectfully,

      Patricia Kowalczyk
    `,
    supporting: [
      {
        kind: 'broker_of_record_letter', filename: 'Lakefront broker of record letter.pdf', title: 'Broker of record', issuer: 'Lakefront Self Storage, LLC', date: '2026-12-28',
        blocks: [
          { type: 'paragraph', text: 'To Tarnfield Commercial Insurance:' },
          { type: 'paragraph', text: 'Lakefront Self Storage, LLC appoints Great Lakes Assurance Brokers as its exclusive broker of record for property and general liability insurance on our facilities in Erie, Pennsylvania and Ashtabula, Ohio.' },
          { type: 'paragraph', text: 'No other broker is authorized to request quotations or to represent us for this coverage. This letter replaces any earlier authorization, written or verbal, and stays in effect until we withdraw it in writing.' },
          { type: 'fields', rows: [['Signed by', 'Monica Reyes, Operations Manager'], ['Date signed', 'December 28, 2026']] },
        ],
      },
    ],
  },
  history: {
    received: { daysAgo: 8, time: '09:38' }, status: 'needs_info', assistantId: 'priya.raman', underwriterId: 'daniel.okafor',
    firstResponseAfterHours: 7.5,
    notes: [
      { by: 'priya.raman', afterHours: 7.5, text: 'Confirmed receipt with Patricia as she asked. No questions on the package at this point.' },
    ],
  },
  expected: {
    action: 'request_information',
    issueCodes: ['duplicate_submission'],
    rulesTriggered: ['SR-04'],
    tiv: 11_800_000,
    locationCount: 2,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: [], tiv: 11_800_000 },
  },
});

const lakefrontFromCrestline = defineScenario({
  id: 'lakefront-storage-b',
  ref: 'SUB-10484',
  featured: 'Possible duplicate',
  insured: {
    legalName: 'Lakefront Self-Storage LLC', street: '2210 Peninsula Pt. Dr.', city: 'Erie', state: 'PA', zip: '16505',
    entity: 'LLC', yearEstablished: 2009, naics: '531130', industry: 'Self storage',
    operations: 'Climate-controlled and drive-up self storage at two locations. Online rentals, gated access and a small shop selling locks and packing supplies.',
    revenue: 3_875_000, payroll: 535_000, employees: 12, contact: 'Monica Reyes', contactTitle: 'Operations Manager',
  },
  broker: BROKERS.crestlineNewBusiness,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-01', expiration: '2028-04-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Quillstone Insurance Company',
  },
  locations: [
    {
      name: 'Lakefront Erie', street: '2210 Peninsula Pt. Dr.', city: 'Erie', state: 'PA', zip: '16505',
      building: 5_600_000, contents: 225_000, businessIncome: 1_050_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2010, roofYear: 2010, stories: 2, squareFeet: 61_500,
      occupancy: 'Climate-controlled storage units', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Lakefront Ashtabula', street: '815 Harbor Ridge Rd', city: 'Ashtabula', state: 'OH', zip: '44004',
      building: 3_975_000, contents: 150_000, businessIncome: 750_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2014, roofYear: 2014, stories: 1, squareFeet: 47_000,
      occupancy: 'Drive-up storage units', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'New opportunity: Lakefront Self-Storage (PA/OH), $11.75M TIV',
    body: prose`
      Hi there,

      I have been working with Lakefront Self-Storage on a fresh look at their program and would love your best number. Two locations, Erie and Ashtabula, $11.75M TIV. Clean, modern buildings and only one small loss.

      Looking for:
      Property and GL, 1M/2M
      $10,000 deductible
      4/1/2027 effective

      They told me price matters but so does having someone who picks up the phone. If you can get me an indication quickly I think we can win this one.

      App, SOV and losses attached.

      Nadia Brandt
      New Business Producer
      Crestline Risk Partners
      704-555-0122
    `,
  },
  application: { layout: 'tarnfield', filename: 'Lakefront app.pdf', signedDate: '2026-12-21', signedBy: 'Monica Reyes' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Lakefront SOV.xlsx' },
  lossRuns: [
    {
      carrier: 'Quillstone Insurance Company', policyNumber: 'QS-SSF-30418', from: '2022-04-01', to: '2027-04-01', valuation: '2026-12-14',
      layout: 'statement', filename: 'Lakefront losses.pdf',
      claims: [
        { number: 'QS-24-5518', date: '2024-02-10', line: 'Property', description: 'Vehicle impact to entry gate and unit wall, Erie', paid: 22_700, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      Thanks for the heads up, I did not know another broker was already in with you.

      I checked with Monica Reyes. She is staying with Great Lakes Assurance Brokers, so we do not have a broker of record letter and will not be getting one. Please withdraw our submission and close the file on your side.

      Hope to bring you something cleaner next time.

      Nadia
    `,
  },
  history: { received: { daysAgo: 2, time: '14:36' }, status: 'needs_info', assistantId: 'priya.raman', underwriterId: 'margaret.liang' },
  expected: {
    action: 'request_information',
    issueCodes: ['duplicate_submission'],
    rulesTriggered: ['SR-04'],
    tiv: 11_750_000,
    locationCount: 2,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    // The question is answered, but against this file: another broker represents the insured, so work stays stopped until a person closes it.
    afterReply: { action: 'request_information', issueCodes: ['duplicate_submission'], rulesTriggered: ['SR-04'], tiv: 11_750_000 },
  },
});

export const FEATURED_DUPLICATE: Scenario[] = [lakefrontFromGreatLakes, lakefrontFromCrestline];
