/** Files that ended in a decline. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** An excluded operation that nobody tried to hide. */
const tillbrookLumber = defineScenario({
  id: 'tillbrook-lumber',
  ref: 'SUB-10462',
  insured: {
    legalName: 'Tillbrook Lumber Company', street: '900 Winchester Creek Road', city: 'Roseburg', state: 'OR', zip: '97471',
    entity: 'Corporation', yearEstablished: 1954, naics: '321113', industry: 'Sawmill and planer mill',
    operations: 'Saws, kiln dries and planes Douglas fir into framing lumber for lumber yards and wholesalers on the West Coast. Logs are bought from independent loggers.',
    revenue: 28_700_000, payroll: 5_900_000, employees: 96, contact: 'Dean Tillbrook', contactTitle: 'Mill Manager',
  },
  broker: BROKERS.lindgren,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 50_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Northlight Casualty Company',
  },
  hazards: {
    dust_collection: 'Cyclone collector outside the planer mill with spark detection. Floors, beams and ledges are blown down every shift.',
  },
  locations: [
    {
      name: 'Sawmill', street: '900 Winchester Creek Road', city: 'Roseburg', state: 'OR', zip: '97471',
      building: 3_300_000, contents: 2_900_000, businessIncome: 1_100_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 1981, roofYear: 2009, stories: 1, squareFeet: 52_000,
      occupancy: 'Sawmill and planer mill', sprinklers: 'Partial', alarm: 'Local', floodZone: 'X',
    },
    {
      name: 'Kilns and lumber sheds', street: '980 Winchester Creek Road', city: 'Roseburg', state: 'OR', zip: '97471',
      building: 1_700_000, contents: 2_300_000, businessIncome: 700_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 1996, roofYear: 1996, stories: 1, squareFeet: 28_000,
      occupancy: 'Dry kilns and finished lumber storage', sprinklers: 'No', alarm: 'None', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Tillbrook Lumber, Roseburg OR',
    body: prose`
      Hi folks,

      Long shot, but I would rather ask than guess. Tillbrook Lumber in Roseburg, Oregon. Family mill since 1954. They saw Douglas fir, dry it in their own kilns, plane it and sell framing lumber up and down the West Coast.

      $12.0M in values, property and GL, effective March 1, 2027.

      What is good about it:

      The dust goes to a cyclone with spark detection, and the crew blows down the mill every shift.
      Dean Tillbrook rebuilt both electrical rooms in 2023.
      The yard is fenced, lit and patrolled at night.

      What is not:

      Three losses in five years, two of them fires.
      There are sprinklers over the planers but not over the saws.

      Northlight is getting out of lumber, so this one needs a home. If it is a no, a quick no is fine.

      Erik
      Lindgren Commercial Insurance, Sacramento
      916-555-0149
    `,
  },
  application: { layout: 'agency', filename: 'Tillbrook Lumber application.pdf', signedDate: '2026-12-11', signedBy: 'Dean Tillbrook' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Tillbrook Lumber schedule.xlsx' },
  lossRuns: [
    {
      carrier: 'Northlight Casualty Company', policyNumber: 'NLC-5503914', from: '2022-03-01', to: '2027-03-01', valuation: '2026-12-07',
      layout: 'compact', filename: 'Tillbrook Lumber loss runs.pdf',
      claims: [
        { number: 'NL-22-08316', date: '2022-08-11', line: 'Property', description: 'Bearing fire on planer infeed', paid: 41_700, reserved: 0, status: 'Closed' },
        { number: 'NL-24-21477', date: '2024-07-30', line: 'Property', description: 'Fire in kiln fan housing', paid: 96_300, reserved: 0, status: 'Closed' },
        { number: 'NL-25-33905', date: '2025-10-02', line: 'Equipment', description: 'Debarker gearbox failure', paid: 38_900, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 10, time: '08:52' }, status: 'declined', assistantId: 'owen.bradley', underwriterId: 'rachel.stein',
    firstResponseAfterHours: 76.5,
    decision: {
      type: 'decline', by: 'rachel.stein', afterHours: 76.5,
      reason: 'This is a sawmill with dry kilns. Sawmills are outside the guide (AE-03) and nothing in the file gets around that. Two fires in five years and no sprinklers over the saws do not help. Told Erik we would look at his other lumber accounts if they are yards without milling.',
    },
  },
  expected: {
    action: 'consider_decline',
    issueCodes: [],
    rulesTriggered: ['AE-03'],
    tiv: 12_000_000,
    locationCount: 2,
    claimCount: 3,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** The application says seasonal products. Only the forwarded email says what they are. */
const starfallNovelty = defineScenario({
  id: 'starfall-novelty-wholesale',
  ref: 'SUB-10458',
  insured: {
    legalName: 'Starfall Novelty Wholesale, Inc.', street: '3301 Nash Road Extension', city: 'Cape Girardeau', state: 'MO', zip: '63701',
    entity: 'Corporation', yearEstablished: 2002, naics: '423920', industry: 'Novelty and seasonal wholesale',
    operations: 'Wholesale distribution of party goods, novelties and seasonal products to retail stores and event organizers in nine states.',
    revenue: 8_200_000, payroll: 1_100_000, employees: 24, contact: 'Rick Stallard', contactTitle: 'Owner',
  },
  broker: BROKERS.summitRidge,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Pallister Indemnity Company',
  },
  locations: [
    {
      name: 'Cape Girardeau warehouse', street: '3301 Nash Road Extension', city: 'Cape Girardeau', state: 'MO', zip: '63701',
      building: 1_500_000, contents: 1_650_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2004, roofYear: 2004, stories: 1, squareFeet: 15_500,
      occupancy: 'Seasonal goods warehouse and office', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Jackson warehouse', street: '128 Airways Supply Lane', city: 'Jackson', state: 'TN', zip: '38301',
      building: 550_000, contents: 650_000, businessIncome: 100_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2010, roofYear: 2010, stories: 1, squareFeet: 5_800,
      occupancy: 'Seasonal goods warehouse', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'FW: Starfall application',
    body: prose`
      Hi all,

      Here is a seasonal goods wholesaler in Cape Girardeau with a second warehouse in Jackson, Tennessee. $4.7M in values, property and GL, effective February 15, 2027. No losses.

      I asked Rick what "seasonal products" means on the application, because I knew you would ask me. His answer is below, so please read it before you spend time on the rest.

      Renee Stallworth
      Commercial Account Manager
      Summit Ridge Insurance, Louisville, KY
      502-555-0155

      ---------- Forwarded message ----------
      From: Rick Stallard
      To: Renee Stallworth
      Subject: Re: Starfall application

      Renee,

      Seasonal is mostly consumer fireworks, the 1.4G kind you see in the roadside tents. About 60 percent of sales. The rest is party goods, costumes and glow sticks.

      We keep fireworks in both warehouses from March through early July and a smaller amount in December. No display shells and nothing professional. The fire marshal has walked both buildings and we passed.

      Rick
    `,
  },
  application: { layout: 'tarnfield', filename: 'Starfall application.pdf', signedDate: '2026-12-09', signedBy: 'Rick Stallard' },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Starfall locations.xlsx' },
  lossRuns: [
    {
      carrier: 'Pallister Indemnity Company', policyNumber: 'PIC-CMP-274418', from: '2022-02-15', to: '2027-02-15', valuation: '2026-11-16',
      layout: 'statement', filename: 'Starfall loss run.pdf', claims: [],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 12, time: '10:11' }, status: 'declined', assistantId: 'tom.alvarez', underwriterId: 'marcus.bell',
    firstResponseAfterHours: 52.6,
    decision: {
      type: 'decline', by: 'marcus.bell', afterHours: 52.6,
      reason: "The application says seasonal products. Renee's email says consumer fireworks, about 60 percent of sales, stored in both warehouses. Fireworks storage is excluded under AE-03 whatever the share. Declined and suggested she try a specialty market.",
    },
    notes: [
      { by: 'tom.alvarez', afterHours: 28.4, text: 'Nothing on the forms mentions fireworks. The insured explains it in the message Renee forwarded, so read the email before the application.' },
    ],
  },
  expected: {
    action: 'consider_decline',
    issueCodes: [],
    rulesTriggered: ['AE-03'],
    tiv: 4_700_000,
    locationCount: 2,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** Nothing in the guide speaks to schools, so nothing is triggered. The underwriter declines anyway and says why. */
const fernhollowDaySchool = defineScenario({
  id: 'fernhollow-day-school',
  ref: 'SUB-10454',
  insured: {
    legalName: 'Fernhollow Day School, Inc.', street: '1200 Poudre Meadow Lane', city: 'Fort Collins', state: 'CO', zip: '80524',
    entity: 'Nonprofit corporation', yearEstablished: 1985, naics: '611110', industry: 'Independent school',
    operations: 'Independent day school for 410 students in kindergarten through eighth grade, with after-school care and summer day camps. No boarding and no student transportation.',
    revenue: 13_800_000, payroll: 7_600_000, employees: 124, contact: 'Meredith Shaw', contactTitle: 'Director of Finance',
  },
  broker: BROKERS.larkspurDunn,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Wrenfield Mutual Insurance Company',
  },
  locations: [
    {
      name: 'Main school', street: '1200 Poudre Meadow Lane', city: 'Fort Collins', state: 'CO', zip: '80524',
      building: 8_100_000, contents: 900_000, businessIncome: 800_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1996, roofYear: 2019, stories: 2, squareFeet: 30_000,
      occupancy: 'Classrooms, library and offices', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Gymnasium and arts center', street: '1210 Poudre Meadow Lane', city: 'Fort Collins', state: 'CO', zip: '80524',
      building: 4_500_000, contents: 400_000, businessIncome: 200_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2008, roofYear: 2019, stories: 1, squareFeet: 17_500,
      occupancy: 'Gymnasium, stage and art rooms', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Early childhood center', street: '1230 Poudre Meadow Lane', city: 'Fort Collins', state: 'CO', zip: '80524',
      building: 2_950_000, contents: 250_000, businessIncome: 200_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 2014, roofYear: 2014, stories: 1, squareFeet: 11_000,
      occupancy: 'Kindergarten classrooms and after-school care', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Fernhollow Day School, Fort Collins CO',
    body: prose`
      Morning,

      Fernhollow Day School in Fort Collins, Colorado. Independent school, 410 students, kindergarten through eighth grade. Three buildings on one campus, $18.3M. Property and GL at February 15, 2027.

      They run after-school care and eight weeks of summer day camp. No dormitories, no buses, no football.

      Meredith Shaw runs the money side and she is as organized as they come. The roofs on the school and the gym were both replaced in 2019 after a hail storm. That was before the period on the loss run, so you will not see it there.

      They need abuse and molestation included in the liability. If that is a problem, tell me early and I will not waste your time.

      Colleen Dunn
      Larkspur & Dunn Insurance
      Billings, Montana
      406-555-0161
    `,
  },
  application: { layout: 'questionnaire', filename: 'Fernhollow questionnaire signed.pdf', signedDate: '2026-12-04', signedBy: 'Meredith Shaw' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Fernhollow campus values.xlsx' },
  lossRuns: [
    {
      carrier: 'Wrenfield Mutual Insurance Company', policyNumber: 'WM 55 092257', from: '2022-02-15', to: '2027-02-15', valuation: '2026-11-19',
      layout: 'statement', filename: 'Fernhollow loss runs.pdf',
      claims: [
        { number: 'WM-2409-0166', date: '2024-09-25', line: 'General Liability', description: 'Student fall from playground equipment', paid: 15_300, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 15, time: '15:10' }, status: 'declined', assistantId: 'mei.tanaka', underwriterId: 'julia.navarro',
    firstResponseAfterHours: 66.7,
    decision: {
      type: 'decline', by: 'julia.navarro', afterHours: 97.5,
      reason: 'Declining. A school for 410 children brings abuse and molestation exposure that our general liability form was never priced for, and Colleen needs it included. The summer camps add to it. Meredith Shaw runs a good school and the property is fine, but we cannot offer one without the other.',
      overrideReason: 'No rule in the guide was triggered, so the suggestion was to go to quote review. The guide does not mention schools at all. That is a gap in the guide, not a sign that we want the class. I have asked Margaret Liang to add it.',
    },
  },
  expected: {
    action: 'quote_review',
    issueCodes: [],
    rulesTriggered: [],
    tiv: 18_300_000,
    locationCount: 3,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** Eight rules at once. No single one says decline, but a senior does. */
const saltwindInn = defineScenario({
  id: 'saltwind-inn-suites',
  ref: 'SUB-10450',
  insured: {
    legalName: 'Saltwind Inn & Suites, LLC', street: '1450 Gulf Pier Road', city: 'Gulf Shores', state: 'AL', zip: '36542',
    entity: 'Limited liability company', yearEstablished: 2001, naics: '721110', industry: 'Beachfront hotels',
    operations: 'Two beachfront hotels with 131 rooms, outdoor pools, pool bars and breakfast service. Beach chairs are rented to guests. No restaurants, boats or water sports.',
    revenue: 10_900_000, payroll: 2_900_000, employees: 97, contact: 'Dwight Colburn', contactTitle: 'Owner',
  },
  broker: BROKERS.pelicanRow,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Merrow Specialty Insurance Company',
  },
  hazards: {
    liquor_receipts_percent: '18%',
    swimming_pools: 'Yes. One outdoor pool at each hotel, fenced, with posted hours. No lifeguard.',
  },
  locations: [
    {
      name: 'Gulf Shores hotel', street: '1450 Gulf Pier Road', city: 'Gulf Shores', state: 'AL', zip: '36542',
      building: 6_500_000, contents: 900_000, businessIncome: 1_300_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1992, roofYear: 2009, stories: 3, squareFeet: 31_000,
      occupancy: 'Hotel with pool and pool bar', sprinklers: 'Partial', alarm: 'Central station', coastMiles: 0.2, floodZone: 'VE',
    },
    {
      name: 'Destin hotel', street: '2310 Dune Crest Drive', city: 'Destin', state: 'FL', zip: '32541',
      building: 4_700_000, contents: 600_000, businessIncome: 900_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1997, roofYear: 2012, stories: 3, squareFeet: 22_000,
      occupancy: 'Hotel with pool and pool bar', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 0.3, floodZone: 'AE',
    },
  ],
  email: {
    subject: 'Saltwind Inn & Suites, LLC: Gulf Shores and Destin, March 1, 2027',
    body: prose`
      Good afternoon,

      I will not pretend this is an easy one. Saltwind owns two beachfront hotels, one in Gulf Shores and one in Destin. $14.9M in values, property and general liability, effective March 1, 2027.

      What you will see in the file: frame buildings, flood zones VE and AE, and six claims in five years.

      What you will not see: Dwight Colburn has run both hotels for 25 years and has signed a contract to replace the Gulf Shores roof before the 2027 storm season. He would accept a 5 percent named storm deductible.

      I asked him twice what was repaired after the two water losses and did not get a clear answer. I would rather tell you that than leave it for you to find.

      Flood is with the federal program and is not part of this request.

      With thanks,

      Andre Thibodeaux
      Senior Partner
      Pelican Row Insurance Group, New Orleans, LA
      504-555-0140
    `,
  },
  application: { layout: 'agency', filename: 'Saltwind Application 2027.pdf', blank: ['water_damage_remediation'], signedDate: '2026-12-02', signedBy: 'Dwight Colburn' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Saltwind Statement of Values.xlsx' },
  lossRuns: [
    {
      carrier: 'Merrow Specialty Insurance Company', policyNumber: 'MSI-CP-0436081', from: '2022-03-01', to: '2027-03-01', valuation: '2026-11-12',
      layout: 'ledger', filename: 'Saltwind Loss Runs.pdf',
      claims: [
        { number: 'MSI-23-15520', date: '2023-01-14', line: 'General Liability', description: 'Guest fall on pool stairs, Destin', paid: 28_900, reserved: 0, status: 'Closed' },
        { number: 'MSI-23-21894', date: '2023-08-19', line: 'General Liability', description: 'Guest injured by broken beach chair, Gulf Shores', paid: 7_400, reserved: 0, status: 'Closed' },
        { number: 'MSI-24-27310', date: '2024-03-03', line: 'Property', description: 'Water damage to guest rooms, burst pipe, Gulf Shores', paid: 66_200, reserved: 0, status: 'Closed' },
        { number: 'MSI-24-32046', date: '2024-09-16', line: 'Property', description: 'Wind damage to roof and balcony rails, Gulf Shores', paid: 158_000, reserved: 0, status: 'Closed' },
        { number: 'MSI-25-40912', date: '2025-05-25', line: 'General Liability', description: 'Guest fall in lobby, Destin', paid: 19_800, reserved: 0, status: 'Closed' },
        { number: 'MSI-26-45208', date: '2026-02-08', line: 'Property', description: 'Water damage to lobby ceiling, blocked roof drain, Destin', paid: 41_500, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 17, time: '09:18' }, status: 'declined', assistantId: 'luis.ferrer', underwriterId: 'aisha.rahman',
    firstResponseAfterHours: 54.3,
    priorDecisions: [
      {
        type: 'refer', by: 'aisha.rahman', afterHours: 101.8,
        reason: 'Referring because of wind, flood and construction. Both hotels are frame, on the beach, in special flood hazard zones. Six claims in five years come to $321,800. I do not see a version of this I would want to write, but it needs a senior to say so.',
      },
    ],
    decision: {
      type: 'decline', by: 'margaret.liang', afterHours: 150.4,
      reason: 'Declined. Frame construction within half a mile of the Gulf, a VE flood zone, partial sprinklers on an $8.7M building and two water losses with no record of repairs. Price does not fix that combination. I called Andre so he could move on quickly.',
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['AE-02', 'PR-04', 'PR-06', 'CT-01', 'CT-02', 'LH-03', 'LH-04', 'LH-06'],
    tiv: 14_900_000,
    locationCount: 2,
    claimCount: 6,
    facts: { liquor_receipts_percent: 18 },
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** A clean shop whose main product is excluded by the liability treaty. */
const tippecanoeMachining = defineScenario({
  id: 'tippecanoe-precision-machining',
  ref: 'SUB-10441',
  insured: {
    legalName: 'Tippecanoe Precision Machining, Inc.', street: '2145 Husky Trail Court', city: 'Warsaw', state: 'IN', zip: '46582',
    entity: 'Corporation', yearEstablished: 1999, naics: '339113', industry: 'Contract machining',
    operations: 'Contract machining of titanium and stainless steel screws, plates and instruments for orthopedic device companies. Parts are made to customer drawings and shipped non-sterile.',
    revenue: 9_600_000, payroll: 3_300_000, employees: 47, contact: 'Brian Oberholtzer', contactTitle: 'President',
  },
  broker: BROKERS.halden,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Ashgrove Mutual Insurance Company',
  },
  hazards: { products_critical_use: 'Yes. Bone screws and plates for orthopedic implants.' },
  locations: [
    {
      name: 'Warsaw shop', street: '2145 Husky Trail Court', city: 'Warsaw', state: 'IN', zip: '46582',
      building: 2_600_000, contents: 3_200_000, businessIncome: 800_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2003, roofYear: 2018, stories: 1, squareFeet: 22_500,
      occupancy: 'CNC machining, polishing and inspection', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Tippecanoe Precision Machining, Inc.: property and GL, effective 2/15/2027',
    body: prose`
      Hi team,

      Tippecanoe Precision Machining makes small titanium and stainless parts for the orthopedic companies around Warsaw, Indiana. One building, 47 people, $6,600,000 total insured value. They would like property and general liability from February 15, 2027.

      I know medical parts can be difficult for you, so here is the split Brian gave me. About 70 percent of sales are bone screws and plates that go into a patient. The other 30 percent is instruments and trays. Products liability is with a life sciences market, and Brian would accept a products exclusion on your policy.

      You have the signed application, the schedule and five years of loss runs. The one claim is a lathe crash.

      If this is outside what you can do, no hard feelings. A quick answer would help Brian most.

      Thanks,
      Dana

      Dana Whitlock
      Senior Account Executive
      Halden Brokerage, Columbus, OH
      614-555-0138
    `,
  },
  application: { layout: 'tarnfield', filename: 'Tippecanoe application signed.pdf', signedDate: '2026-11-24', signedBy: 'Brian Oberholtzer' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Tippecanoe SOV.xlsx' },
  lossRuns: [
    {
      carrier: 'Ashgrove Mutual Insurance Company', policyNumber: 'AGM-CP-301128', from: '2022-02-15', to: '2027-02-15', valuation: '2026-11-10',
      layout: 'compact', filename: 'Tippecanoe loss runs.pdf',
      claims: [
        { number: '25-0108866', date: '2025-03-11', line: 'Equipment', description: 'Swiss lathe crash, spindle replaced', paid: 29_600, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 21, time: '10:30' }, status: 'declined', assistantId: 'tom.alvarez', underwriterId: 'andrew.cho',
    firstResponseAfterHours: 71.2,
    decision: {
      type: 'decline', by: 'andrew.cho', afterHours: 100.5,
      reason: 'About 70 percent of what they make ends up inside a patient. Implant components are excluded from our liability treaty (GL-03), and here they are the core of the business. The products exclusion Dana offered does not change that. Nice shop and a clean loss record, but not one we can write.',
    },
  },
  expected: {
    action: 'consider_decline',
    issueCodes: [],
    rulesTriggered: ['GL-03'],
    tiv: 6_600_000,
    locationCount: 1,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

export const DECLINED: Scenario[] = [tillbrookLumber, starfallNovelty, fernhollowDaySchool, saltwindInn, tippecanoeMachining];
