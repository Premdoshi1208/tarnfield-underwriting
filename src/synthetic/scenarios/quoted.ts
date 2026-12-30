/** Files an underwriter took to quote within their own authority. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** Two small gaps that should not stop a good risk: a loss run valued in July and one empty sprinkler cell. */
const loessHillsSupply = defineScenario({
  id: 'loess-hills-restaurant-supply',
  ref: 'SUB-10463',
  insured: {
    legalName: 'Loess Hills Restaurant Supply Co.', street: '2950 River Bluff Avenue', city: 'Council Bluffs', state: 'IA', zip: '51501',
    entity: 'Corporation', yearEstablished: 1978, naics: '423440', industry: 'Restaurant supply distribution',
    operations: 'Wholesale distribution of cookware, tableware, shelving, small kitchen equipment and paper goods to restaurants and schools. No food, no installation and no gas connections.',
    revenue: 31_200_000, payroll: 4_600_000, employees: 74, contact: 'Greg Petersen', contactTitle: 'President',
  },
  broker: BROKERS.sandhill,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Northlight Casualty Company',
  },
  locations: [
    {
      name: 'Council Bluffs warehouse', street: '2950 River Bluff Avenue', city: 'Council Bluffs', state: 'IA', zip: '51501',
      building: 3_300_000, contents: 3_400_000, businessIncome: 700_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2013, roofYear: 2013, stories: 1, squareFeet: 32_000,
      occupancy: 'Distribution warehouse, showroom and offices', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Des Moines warehouse', street: '4415 Northeast Trade Court', city: 'Des Moines', state: 'IA', zip: '50313',
      building: 1_900_000, contents: 1_800_000, businessIncome: 400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2017, roofYear: 2017, stories: 1, squareFeet: 18_500,
      occupancy: 'Distribution warehouse', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Kansas City cross-dock', street: '1720 Guinotte Supply Road', city: 'Kansas City', state: 'MO', zip: '64120',
      building: 1_000_000, contents: 1_050_000, businessIncome: 150_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2006, roofYear: 2016, stories: 1, squareFeet: 10_000,
      occupancy: 'Cross-dock and small parts storage', sprinklers: null, alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Loess Hills Restaurant Supply - IA/MO, 2/15/2027',
    body: prose`
      Loess Hills Restaurant Supply. Council Bluffs, Des Moines, Kansas City. $13.7M. Property and GL, 2/15/2027.

      Pots, shelving, small equipment, disposables. No food. No installs. They have never sold used equipment and are not planning to.

      Loss run is from July. Northlight takes about three weeks to turn one around and I did not want to wait. Nothing on it, and Greg says nothing since.

      Values are a CSV out of their accounting system.

      Doug Vrbka
      Sandhill Commercial Agency, Omaha
      402-555-0111
    `,
  },
  application: { layout: 'questionnaire', filename: 'Loess Hills questionnaire.pdf', signedDate: '2026-12-14', signedBy: 'Greg Petersen' },
  schedule: { format: 'csv', layout: 'broker_columns', filename: 'loess_hills_values.csv' },
  lossRuns: [
    {
      carrier: 'Northlight Casualty Company', policyNumber: 'NLC-5528341', from: '2022-02-15', to: '2027-02-15', valuation: '2026-07-22',
      layout: 'compact', filename: 'Loess Hills loss run.pdf', claims: [],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 10, time: '13:40' }, status: 'quoted', assistantId: 'grace.kim', underwriterId: 'carla.mendes',
    firstResponseAfterHours: 69.4,
    decision: {
      type: 'quote', by: 'carla.mendes', afterHours: 115.8,
      reason: 'Restaurant wares and small equipment, no food and no installation. Both main buildings are sprinklered tilt-up less than fifteen years old, and there is nothing on the loss run. I would write this one all day. The loss run was valued in July, so the quote does not go out until we have a current one.',
      conditions: [
        'Loss run valued within 120 days before the quote is released (LH-02)',
        'Written confirmation of sprinkler status at the Kansas City cross-dock',
      ],
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: ['loss_run_outdated', 'sprinkler_status_missing'],
    rulesTriggered: ['LH-02'],
    tiv: 13_700_000,
    locationCount: 3,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** An old building with good records, apart from the plumbing. */
const alderQuayConsulting = defineScenario({
  id: 'alder-quay-consulting',
  ref: 'SUB-10461',
  insured: {
    legalName: 'Alder Quay Consulting Group, LLC', street: '16 South Calvert Landing', city: 'Baltimore', state: 'MD', zip: '21202',
    entity: 'Limited liability company', yearEstablished: 2003, naics: '541611', industry: 'Management consulting',
    operations: 'Management consulting for hospitals, universities and state agencies. Office work and client visits only.',
    revenue: 29_300_000, payroll: 16_800_000, employees: 147, contact: 'Theresa Boone', contactTitle: 'Chief Operating Officer',
  },
  broker: BROKERS.penroseLyle,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Quillstone Insurance Company',
  },
  locations: [
    {
      name: 'Baltimore office', street: '16 South Calvert Landing', city: 'Baltimore', state: 'MD', zip: '21202',
      building: 3_300_000, contents: 1_100_000, businessIncome: 500_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1928, roofYear: 2016, stories: 4, squareFeet: 15_500,
      occupancy: 'Professional offices', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 95, floodZone: 'X',
    },
    {
      name: 'Frederick office', street: '240 Monocacy Commerce Lane', city: 'Frederick', state: 'MD', zip: '21701',
      building: 1_150_000, contents: 550_000, businessIncome: 200_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1995, roofYear: 2015, stories: 1, squareFeet: 5_600,
      occupancy: 'Professional offices and records storage', sprinklers: 'No', alarm: 'Central station', coastMiles: 130, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Alder Quay Consulting Group, LLC - Property and General Liability',
    body: prose`
      Good afternoon,

      I am writing on behalf of Alder Quay Consulting Group, LLC, a management consulting firm with offices in Baltimore and Frederick. The firm requests property and general liability effective February 15, 2027. Total insured value is $6,800,000.

      The Baltimore office occupies a 1928 warehouse that the firm bought and renovated in 2016. The attached risk control letter lists what was replaced. It leaves one point open. The insured believes the plumbing risers were renewed with everything else but has not been able to find the invoice.

      There have been no losses. Professional and cyber liability are placed with other carriers and are not part of this request.

      The application, statement of values, loss run and risk control letter are attached.

      Kind regards,

      Cynthia Marsh
      Account Executive
      Penrose Lyle Associates, Baltimore, MD
      410-555-0134
    `,
  },
  application: { layout: 'agency', filename: 'Alder Quay application.pdf', signedDate: '2026-12-10', signedBy: 'Theresa Boone' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Alder Quay statement of values.xlsx' },
  lossRuns: [
    {
      carrier: 'Quillstone Insurance Company', policyNumber: 'QS-CMP-70983', from: '2022-02-15', to: '2027-02-15', valuation: '2026-11-30',
      layout: 'statement', filename: 'Alder Quay loss run.pdf', claims: [],
    },
  ],
  supporting: [
    {
      kind: 'risk_control_letter', filename: 'Alder Quay risk control letter.pdf', title: 'Building update review, 16 South Calvert Landing', issuer: 'Patapsco Property Surveys, Inc.', date: '2026-11-19',
      blocks: [
        { type: 'paragraph', text: 'We visited the Baltimore office to record the condition of the building and the age of its main systems. The building dates from 1928 and was converted from warehouse to office use in 2016.' },
        {
          type: 'fields',
          rows: [
            ['Roof', 'New membrane and insulation in 2016. Good condition'],
            ['Wiring', 'Fully rewired in 2016, breaker panels on each floor'],
            ['Heating', 'Rooftop units installed in 2016 and serviced twice a year'],
            ['Plumbing', 'Fixtures and branch lines new in 2016. Age of the risers could not be confirmed'],
            ['Sprinklers', 'Full coverage on all four floors, inspected every quarter'],
          ],
        },
        { type: 'paragraph', text: 'We recommend opening one riser chase on the second floor to settle the question of the plumbing.' },
      ],
    },
  ],
  history: {
    received: { daysAgo: 11, time: '13:15' }, status: 'quoted', assistantId: 'mei.tanaka', underwriterId: 'andrew.cho',
    firstResponseAfterHours: 93.2,
    decision: {
      type: 'quote', by: 'andrew.cho', afterHours: 122.6,
      reason: 'Clean office risk with no losses in five years. The Baltimore building is 1928 joisted masonry, but at $4.9M it sits under the construction referral, and the roof, wiring and heating were all replaced in 2016. Plumbing is the only open question and a survey will settle it.',
      conditions: ['Satisfactory survey of the Baltimore building within 60 days of binding, including the plumbing risers (PR-07)'],
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: ['PR-07'],
    tiv: 6_800_000,
    locationCount: 2,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** Exactly $20,000,000: the last dollar an underwriter may decide alone. */
const rosewoodLabel = defineScenario({
  id: 'rosewood-label-company',
  ref: 'SUB-10451',
  insured: {
    legalName: 'Rosewood Label Company, Inc.', street: '4025 Gratiot Press Street', city: 'St. Louis', state: 'MO', zip: '63110',
    entity: 'Corporation', yearEstablished: 1965, naics: '323111', industry: 'Label printing',
    operations: 'Prints pressure-sensitive labels and shrink sleeves for food, beverage and household brands. Flexographic and digital presses with UV and water-based inks. No solvent inks.',
    revenue: 36_900_000, payroll: 9_700_000, employees: 158, contact: 'Gail Rosewood', contactTitle: 'Treasurer',
  },
  broker: BROKERS.fenwick,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-01', expiration: '2028-02-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Northlight Casualty Company',
  },
  locations: [
    {
      name: 'St. Louis plant', street: '4025 Gratiot Press Street', city: 'St. Louis', state: 'MO', zip: '63110',
      building: 5_200_000, contents: 5_300_000, businessIncome: 1_900_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1983, roofYear: 2015, stories: 1, squareFeet: 47_000,
      occupancy: 'Label printing and roll stock storage', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Kansas City plant', street: '1360 Burlington Slitter Road', city: 'Kansas City', state: 'MO', zip: '64116',
      building: 3_300_000, contents: 3_100_000, businessIncome: 1_200_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1996, roofYear: 2017, stories: 1, squareFeet: 30_000,
      occupancy: 'Shrink sleeve printing and finishing', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Rosewood Label, St. Louis and Kansas City',
    body: prose`
      Tarnfield submissions,

      Rosewood Label Company. Two label plants in Missouri. Property and GL, 2/1/2027.

      TIV is $20,000,000 on the nose. Not a typo. I checked it twice.

      Two claims. A pipe let go over the St. Louis dock in January 2023 and soaked a few rolls of stock. Press drive in Kansas City in 2024. I do not know what they did about the pipe. Gail would.

      Application, schedule and loss runs attached.

      Joel Amundson
      Fenwick Insurance Group
      316-555-0103
    `,
  },
  application: { layout: 'agency', filename: 'Rosewood Label application.pdf', blank: ['water_damage_remediation'], signedDate: '2026-12-03', signedBy: 'Gail Rosewood' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Rosewood Label SOV.xlsx' },
  lossRuns: [
    {
      carrier: 'Northlight Casualty Company', policyNumber: 'NLC-5497260', from: '2022-02-01', to: '2027-02-01', valuation: '2026-11-24',
      layout: 'compact', filename: 'Rosewood Label loss runs.pdf',
      claims: [
        { number: 'NL-23-11047', date: '2023-01-09', line: 'Property', description: 'Water damage to label stock, burst pipe over dock, St. Louis', paid: 37_900, reserved: 0, status: 'Closed' },
        { number: 'NL-24-21530', date: '2024-08-05', line: 'Equipment', description: 'Press drive failure, Kansas City', paid: 54_200, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 16, time: '13:30' }, status: 'quoted', assistantId: 'sam.whitaker', underwriterId: 'ben.hartley',
    firstResponseAfterHours: 91.6,
    decision: {
      type: 'quote', by: 'ben.hartley', afterHours: 124,
      reason: 'Right at my limit at $20,000,000, and a class we want. Both plants are sprinklered, UV and water-based inks keep the fire load down, and losses run about $18,000 a year. Nobody has told us what was fixed after the 2023 pipe break, so the water damage deductible goes up until they do.',
      conditions: ['$25,000 water damage deductible until the St. Louis pipe repair and any leak detection are documented (LH-06)'],
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: ['LH-06'],
    tiv: 20_000_000,
    locationCount: 2,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** A large hail loss just outside the five-year window. What happened to the roof afterwards is only in the email. */
const loupRiverInstruments = defineScenario({
  id: 'loup-river-instruments',
  ref: 'SUB-10448',
  insured: {
    legalName: 'Loup River Instruments, Inc.', street: '6100 Arbor Rail Road', city: 'Lincoln', state: 'NE', zip: '68507',
    entity: 'Corporation', yearEstablished: 1993, naics: '334519', industry: 'Measuring instrument assembly',
    operations: 'Assembles and calibrates grain moisture meters, weigh scales and temperature probes from purchased circuit boards and machined parts. Bench work only.',
    revenue: 12_700_000, payroll: 3_700_000, employees: 61, contact: 'Kathy Novak', contactTitle: 'Vice President of Operations',
  },
  broker: BROKERS.sandhill,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Tamarack Rowe Insurance Company',
  },
  locations: [
    {
      name: 'Lincoln plant', street: '6100 Arbor Rail Road', city: 'Lincoln', state: 'NE', zip: '68507',
      building: 2_600_000, contents: 2_000_000, businessIncome: 800_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1998, roofYear: 2004, stories: 1, squareFeet: 22_500,
      occupancy: 'Instrument assembly and calibration', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Enid service center', street: '2208 North Elevator Row', city: 'Enid', state: 'OK', zip: '73701',
      building: 1_100_000, contents: 950_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2014, roofYear: 2020, stories: 1, squareFeet: 10_500,
      occupancy: 'Instrument service and parts storage', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Loup River Instruments, Lincoln NE',
    body: prose`
      Loup River Instruments, Lincoln. Second building in Enid, Oklahoma. $7.7M. Property and GL, 3/1/2027.

      They build moisture meters and scales for grain elevators. Boards come in finished. Bench assembly and calibration.

      You will see a $412,000 hail loss from June 2020 on the Ashgrove run. That is the Lincoln roof. Straight answer: it was overlaid, not torn off, so it is still a 2004 roof underneath. Kathy knows you will rate it that way.

      Two carriers, two loss runs. Values are a CSV.

      Doug Vrbka
      Sandhill Commercial Agency, Omaha
      402-555-0111
    `,
  },
  application: { layout: 'questionnaire', filename: 'Loup River questionnaire.pdf', signedDate: '2026-11-30', signedBy: 'Kathy Novak' },
  schedule: { format: 'csv', layout: 'compact', filename: 'loup_river_locations.csv' },
  lossRuns: [
    {
      carrier: 'Ashgrove Mutual Insurance Company', policyNumber: 'AGM-CP-196630', from: '2019-03-01', to: '2022-03-01', valuation: '2026-11-18',
      layout: 'compact', filename: 'Loup River Ashgrove loss run.pdf',
      claims: [
        { number: '20-0061147', date: '2020-06-21', line: 'Property', description: 'Hail damage to roof and rooftop units, Lincoln', paid: 412_000, reserved: 0, status: 'Closed' },
      ],
    },
    {
      carrier: 'Tamarack Rowe Insurance Company', policyNumber: 'TR-CMP-852266', from: '2022-03-01', to: '2027-03-01', valuation: '2026-11-20',
      layout: 'compact', filename: 'Loup River Tamarack Rowe loss run.pdf',
      claims: [
        { number: 'TRW-2404-0251', date: '2024-04-27', line: 'Property', description: 'Wind damage to loading dock canopy, Enid', paid: 18_700, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 19, time: '14:55' }, status: 'quoted', assistantId: 'hannah.cole', underwriterId: 'kevin.drummond',
    firstResponseAfterHours: 98.5,
    decision: {
      type: 'quote', by: 'kevin.drummond', afterHours: 140.3,
      reason: 'Light electronics assembly with bought-in components and one $18,700 loss in the last five years. The $412,000 hail loss is from 2020, so it is outside the window, but Doug confirms the Lincoln roof was overlaid rather than replaced. It is a 2004 roof and I am pricing it as one.',
      conditions: ['Lincoln roof on actual cash value with a 2 percent wind and hail deductible (CT-03)'],
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: ['CT-03'],
    tiv: 7_700_000,
    locationCount: 2,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'loss_run'],
  },
});

export const QUOTED: Scenario[] = [loessHillsSupply, alderQuayConsulting, rosewoodLabel, loupRiverInstruments];
