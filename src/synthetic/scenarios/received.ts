/**
 * New arrivals that nobody has prepared yet. All four packages have every
 * required document, and each one leads to a different suggestion.
 */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** Clean risk. The spreadsheet total has two digits swapped, and two useful facts are only in the email. */
const kestnerLighting = defineScenario({
  id: 'kestner-lighting-works',
  ref: 'SUB-10488',
  insured: {
    legalName: 'Kestner Lighting Works, Inc.', street: '1150 Quarry Park Avenue', city: 'St. Cloud', state: 'MN', zip: '56301',
    entity: 'Corporation', yearEstablished: 2001, naics: '335132', industry: 'Lighting fixture assembly',
    operations: 'Assembles LED light fixtures for schools, offices and warehouses from purchased housings, drivers and circuit boards. UL listed products sold under its own brand. No glass work, plating or battery manufacturing.',
    revenue: 17_200_000, payroll: 5_100_000, employees: 88, contact: 'Paul Kestner', contactTitle: 'President',
  },
  broker: BROKERS.bramwellOake,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-05-01', expiration: '2028-05-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Tamarack Rowe Insurance Company',
  },
  locations: [
    {
      name: 'St. Cloud assembly plant', street: '1150 Quarry Park Avenue', city: 'St. Cloud', state: 'MN', zip: '56301',
      building: 3_050_000, contents: 2_400_000, businessIncome: 1_000_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2005, roofYear: 2021, stories: 1, squareFeet: 26_500,
      occupancy: 'LED fixture assembly and testing', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Sioux Falls distribution building', street: '4400 North Westport Place', city: 'Sioux Falls', state: 'SD', zip: '57107',
      building: 1_650_000, contents: 1_130_000, businessIncome: 400_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2016, roofYear: 2016, stories: 1, squareFeet: 15_500,
      occupancy: 'Finished goods warehouse', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Kestner Lighting Works, submission for 5/1/2027',
    body: prose`
      Hi Tarnfield team,

      Kestner Lighting is one of my favorite accounts and I hope it becomes one of yours. They assemble LED fixtures for schools and offices in St. Cloud, with a finished goods building in Sioux Falls. No losses in five years.

      The application, schedule and loss runs are attached. The schedule is a CSV because it comes straight out of their asset system. Total insured value is $9.63M.

      Two things that are not on the forms:

      - They have signed a lease on a 14,000 square foot overflow warehouse in Brookings, South Dakota. It is empty for now and not part of this request. We would add it by endorsement once stock moves in, probably about $400,000 of contents.
      - They stopped selling battery backup units in 2025 after a supplier change. A few hundred are still out in the field.

      Paul Kestner is easy to reach if you would like to talk to him directly.

      Thanks so much,
      Tessa

      Tessa Lindahl
      Bramwell & Oake Insurance, Minneapolis, MN
      612-555-0172
    `,
  },
  application: { layout: 'tarnfield', filename: 'Kestner application.pdf', signedDate: '2026-12-17', signedBy: 'Paul Kestner' },
  schedule: { format: 'csv', layout: 'compact', filename: 'kestner_locations_export.csv', printedTotal: 9_360_000 },
  lossRuns: [
    {
      carrier: 'Tamarack Rowe Insurance Company', policyNumber: 'TR-CMP-884120', from: '2022-05-01', to: '2027-05-01', valuation: '2026-12-11',
      layout: 'compact', filename: 'Kestner loss run.pdf', claims: [],
    },
  ],
  supporting: [],
  history: { received: { daysAgo: 1, time: '15:42' }, status: 'received', assistantId: 'priya.raman', underwriterId: null },
  expected: {
    action: 'quote_review',
    issueCodes: ['schedule_total_error'],
    rulesTriggered: [],
    tiv: 9_630_000,
    locationCount: 2,
    claimCount: 0,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** Seven Gulf states locations: authority, sprinklers, coastal wind, flood and roof age all at once. */
const fontenotHaleSupply = defineScenario({
  id: 'fontenot-hale-supply',
  ref: 'SUB-10487',
  insured: {
    legalName: 'Fontenot & Hale Industrial Supply, LLC', street: '600 Port Commerce Parkway', city: 'New Iberia', state: 'LA', zip: '70560',
    entity: 'Limited liability company', yearEstablished: 1983, naics: '423840', industry: 'Industrial supply distribution',
    operations: 'Wholesale distribution of marine hardware, rope, pumps, valves, hand tools and safety gear to shipyards, contractors and ports. Counter sales at every branch. No fuel, gas or chemical storage.',
    revenue: 68_400_000, payroll: 14_200_000, employees: 236, contact: 'Celeste Hale', contactTitle: 'Chief Operating Officer',
  },
  broker: BROKERS.pelicanRow,
  coverage: {
    lines: ['Commercial Property', 'General Liability', 'Inland Marine'], effective: '2027-05-01', expiration: '2028-05-01', valuation: 'Replacement cost',
    deductible: 50_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Merrow Specialty Insurance Company',
  },
  locations: [
    {
      name: 'New Iberia distribution center', street: '600 Port Commerce Parkway', city: 'New Iberia', state: 'LA', zip: '70560',
      building: 4_200_000, contents: 3_500_000, businessIncome: 900_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 1994, roofYear: 2024, stories: 1, squareFeet: 44_000,
      occupancy: 'Distribution center and offices', sprinklers: 'No', alarm: 'Central station', coastMiles: 18, floodZone: 'AE',
    },
    {
      name: 'Baton Rouge branch', street: '9250 Airline Trade Court', city: 'Baton Rouge', state: 'LA', zip: '70809',
      building: 2_900_000, contents: 2_700_000, businessIncome: 600_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2003, roofYear: 2019, stories: 1, squareFeet: 27_000,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 74, floodZone: 'X',
    },
    {
      name: 'Lake Charles branch', street: '3105 Opelousas Yard Street', city: 'Lake Charles', state: 'LA', zip: '70615',
      building: 2_300_000, contents: 2_100_000, businessIncome: 500_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2007, roofYear: 2021, stories: 1, squareFeet: 22_500,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'No', alarm: 'Central station', coastMiles: 31, floodZone: 'X',
    },
    {
      name: 'Beaumont branch', street: '7745 Cardinal Freight Road', city: 'Beaumont', state: 'TX', zip: '77705',
      building: 1_850_000, contents: 1_650_000, businessIncome: 400_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2001, roofYear: 2006, stories: 1, squareFeet: 18_500,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'No', alarm: 'Central station', coastMiles: 29, floodZone: 'X',
    },
    {
      name: 'Gulfport branch', street: '1512 Seaway Annex Road', city: 'Gulfport', state: 'MS', zip: '39503',
      building: 1_500_000, contents: 1_300_000, businessIncome: 300_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2008, roofYear: 2021, stories: 1, squareFeet: 14_000,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 2, floodZone: 'X',
    },
    {
      name: 'Mobile branch', street: '5480 Rangeline Supply Drive', city: 'Mobile', state: 'AL', zip: '36619',
      building: 1_350_000, contents: 1_200_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 1998, roofYear: 2018, stories: 1, squareFeet: 13_500,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'No', alarm: 'Central station', coastMiles: 28, floodZone: 'X',
    },
    {
      name: 'Jackson branch', street: '260 Pearl Industrial Loop', city: 'Jackson', state: 'MS', zip: '39209',
      building: 900_000, contents: 850_000, businessIncome: 150_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2011, roofYear: 2011, stories: 1, squareFeet: 9_500,
      occupancy: 'Branch warehouse and counter sales', sprinklers: 'No', alarm: 'Local', coastMiles: 155, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Fontenot & Hale Industrial Supply, LLC: property, GL and inland marine, May 1, 2027',
    body: prose`
      Good afternoon,

      We are pleased to offer Fontenot & Hale Industrial Supply for your consideration. The company distributes marine hardware, rope, pumps and safety gear from seven branches between Beaumont and Mobile. It has been with our agency for 22 years.

      I will be direct about what you are going to find.

      New Iberia is the largest building, it is in flood zone AE, and it is not sprinklered. The insured buys flood through the federal program with a private excess policy on top, so we are not asking you for flood. They have a contractor's quote of about $310,000 to sprinkler the building and would commit to doing it within twelve months of binding if that is what it takes.

      Gulfport is two miles from the water. That roof was replaced in 2021 with a system rated for 140 mph.

      The 2024 wind claim at New Iberia was handled well. They moved stock ahead of the storm, put on a new roof and were shipping again in three days.

      Total insured value is $31,400,000. The building values come from the attached appraisal memo, not from a rule of thumb.

      We are looking for a $50,000 property deductible and are open to a percentage deductible for named storm.

      With thanks,

      Andre Thibodeaux
      Senior Partner
      Pelican Row Insurance Group, New Orleans, LA
      504-555-0140
    `,
  },
  application: { layout: 'agency', filename: 'Fontenot Hale Application 2027.pdf', signedDate: '2026-12-16', signedBy: 'Celeste Hale' },
  schedule: { format: 'pdf', layout: 'standard', filename: 'Fontenot Hale Statement of Values.pdf' },
  lossRuns: [
    {
      carrier: 'Merrow Specialty Insurance Company', policyNumber: 'MSI-CP-0457712', from: '2022-05-01', to: '2027-05-01', valuation: '2026-12-09',
      layout: 'ledger', filename: 'Fontenot Hale Loss Runs.pdf',
      claims: [
        { number: 'MSI-23-20466', date: '2023-06-27', line: 'General Liability', description: 'Customer trip and fall at will-call counter, Mobile', paid: 19_300, reserved: 0, status: 'Closed' },
        { number: 'MSI-24-31985', date: '2024-09-12', line: 'Property', description: 'Named storm wind damage to roof and dock doors, New Iberia', paid: 148_600, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'valuation_memo', filename: 'Fontenot Hale Appraisal Memo.pdf', title: 'Building replacement cost memo', issuer: 'Tideline Appraisal Group', date: '2026-11-09',
      blocks: [
        { type: 'paragraph', text: 'We estimated replacement cost for the seven buildings occupied by Fontenot & Hale Industrial Supply, LLC. Figures use local labor and material costs for the third quarter of 2026 and exclude land, foundations and paving.' },
        {
          type: 'fields',
          rows: [
            ['New Iberia, LA', '$4,200,000 for 44,000 square feet'],
            ['Baton Rouge, LA', '$2,900,000 for 27,000 square feet'],
            ['Lake Charles, LA', '$2,300,000 for 22,500 square feet'],
            ['Beaumont, TX', '$1,850,000 for 18,500 square feet'],
            ['Gulfport, MS', '$1,500,000 for 14,000 square feet'],
            ['Mobile, AL', '$1,350,000 for 13,500 square feet'],
            ['Jackson, MS', '$900,000 for 9,500 square feet'],
          ],
        },
        { type: 'paragraph', text: 'The Beaumont roof is original to a 2006 reroofing and shows granule loss and minor hail bruising. We recommend replacement within three years.' },
      ],
    },
  ],
  history: { received: { daysAgo: 1, time: '13:08' }, status: 'received', assistantId: null, underwriterId: null },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['PR-01', 'PR-06', 'CT-01', 'CT-02', 'CT-03'],
    tiv: 31_400_000,
    locationCount: 7,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** A retailer in a target class, until you read the supplement on the gun counter. */
const pruittOutdoorSupply = defineScenario({
  id: 'pruitt-outdoor-supply',
  ref: 'SUB-10486',
  insured: {
    legalName: 'Pruitt & Sons Outdoor Supply, Inc.', street: '2700 Rimrock Trade Center Road', city: 'Billings', state: 'MT', zip: '59102',
    entity: 'Corporation', yearEstablished: 1986, naics: '459110', industry: 'Outdoor and sporting goods retail',
    operations: 'Four retail stores selling outdoor clothing, footwear, camping, fishing and hunting equipment, with a small online store shipped from Billings.',
    revenue: 19_800_000, payroll: 3_900_000, employees: 112, contact: 'Cole Pruitt', contactTitle: 'Vice President',
  },
  broker: BROKERS.larkspurDunn,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-15', expiration: '2028-04-15', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Wrenfield Mutual Insurance Company',
  },
  locations: [
    {
      name: 'Billings store', street: '2700 Rimrock Trade Center Road', city: 'Billings', state: 'MT', zip: '59102',
      building: 2_500_000, contents: 1_700_000, businessIncome: 400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1992, roofYear: 2014, stories: 1, squareFeet: 16_500,
      occupancy: 'Retail store and stockroom', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Bozeman store', street: '1925 Valley Commons Street', city: 'Bozeman', state: 'MT', zip: '59718',
      building: 1_750_000, contents: 1_150_000, businessIncome: 300_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2008, roofYear: 2008, stories: 1, squareFeet: 11_000,
      occupancy: 'Retail store', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Cody store', street: '1340 Sheridan Outfitters Row', city: 'Cody', state: 'WY', zip: '82414',
      building: 1_050_000, contents: 700_000, businessIncome: 150_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1978, roofYear: 2015, stories: 1, squareFeet: 7_500,
      occupancy: 'Retail store', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Idaho Falls store', street: '610 Snake River Plaza', city: 'Idaho Falls', state: 'ID', zip: '83402',
      building: 850_000, contents: 620_000, businessIncome: 130_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2002, roofYear: 2017, stories: 1, squareFeet: 6_200,
      occupancy: 'Retail store', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Pruitt & Sons Outdoor Supply - four stores, MT WY ID',
    body: prose`
      Morning,

      Four outdoor stores, family owned, second generation running it now. Billings, Bozeman, Cody and Idaho Falls. $11.3M in total values. Property and GL at 4/15/2027.

      Everything you usually ask me for is already in here: application, values, loss runs and the supplement on the gun counter. Gun and ammunition sales are a small part of what they do. Most of the money is in boots, coats and tents.

      Two small losses. The burglary in Billings was clothing. Nobody got near the gun vault.

      Cole Pruitt would like to keep one policy for all four stores. Please do not quote them separately.

      Colleen Dunn
      Larkspur & Dunn Insurance
      Billings, Montana
      406-555-0161
    `,
  },
  application: { layout: 'questionnaire', filename: 'Pruitt questionnaire signed.pdf', signedDate: '2026-12-18', signedBy: 'Cole Pruitt' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'Pruitt stores values.xlsx' },
  lossRuns: [
    {
      carrier: 'Wrenfield Mutual Insurance Company', policyNumber: 'WM 55 081934', from: '2022-04-15', to: '2027-04-15', valuation: '2026-12-03',
      layout: 'statement', filename: 'Pruitt loss runs.pdf',
      claims: [
        { number: 'WM-2312-0087', date: '2023-12-09', line: 'Property', description: 'Burglary, jackets and display cases, Billings', paid: 14_200, reserved: 0, status: 'Closed' },
        { number: 'WM-2503-0141', date: '2025-03-30', line: 'General Liability', description: 'Customer slip on icy entrance, Bozeman', paid: 8_900, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'operations_supplement', filename: 'Pruitt gun counter supplement.pdf', title: 'Firearms and ammunition supplement', issuer: 'Pruitt & Sons Outdoor Supply, Inc.', date: '2026-12-18',
      blocks: [
        { type: 'paragraph', text: 'Completed by the insured. Federal and state licenses are current for both stores that sell firearms.' },
        {
          type: 'fields',
          rows: [
            ['Firearms', 'Sold at Billings and Bozeman, 11 percent of sales. About 420 on hand, kept in locked racks and a vault'],
            ['Ammunition', 'Sold at all four stores, 5 percent of sales'],
            ['Loading', 'Custom ammunition is loaded in the back room at Billings, about 900 rounds a week'],
            ['Powder and primers', 'Up to 160 pounds of smokeless powder and 90,000 primers stored at Billings'],
            ['Shooting range', 'None'],
          ],
        },
        { type: 'paragraph', text: 'The loading bench is staffed by two employees with more than ten years of experience. There have been no incidents.' },
      ],
    },
  ],
  history: { received: { daysAgo: 1, time: '10:55' }, status: 'received', assistantId: null, underwriterId: null },
  expected: {
    action: 'consider_decline',
    issueCodes: [],
    rulesTriggered: ['AE-03'],
    tiv: 11_300_000,
    locationCount: 4,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** The application names the family's holding company. Every other document names the veterinary practice. */
const palouseVeterinary = defineScenario({
  id: 'palouse-valley-veterinary',
  ref: 'SUB-10485',
  insured: {
    legalName: 'Palouse Valley Veterinary Group, P.C.', street: '1320 Grand Meadow Way', city: 'Pullman', state: 'WA', zip: '99163',
    entity: 'Professional corporation', yearEstablished: 1998, naics: '541940', industry: 'Veterinary clinics',
    operations: 'Four veterinary clinics for small animals and horses, with surgery, dental and imaging services. Overnight boarding at Pullman only.',
    revenue: 11_400_000, payroll: 5_200_000, employees: 76, contact: 'Dr. Helen Marlowe', contactTitle: 'Managing Partner',
  },
  broker: BROKERS.kestrelBasin,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-05-01', expiration: '2028-05-01', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Pallister Indemnity Company',
  },
  locations: [
    {
      name: 'Pullman hospital', street: '1320 Grand Meadow Way', city: 'Pullman', state: 'WA', zip: '99163',
      building: 1_750_000, contents: 750_000, businessIncome: 400_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2007, roofYear: 2007, stories: 1, squareFeet: 6_400,
      occupancy: 'Veterinary hospital and boarding', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Moscow clinic', street: '884 Paradise Creek Street', city: 'Moscow', state: 'ID', zip: '83843',
      building: 1_300_000, contents: 500_000, businessIncome: 300_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1988, roofYear: 2012, stories: 1, squareFeet: 4_900,
      occupancy: 'Veterinary clinic', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Lewiston clinic', street: '2015 Thain Orchard Road', city: 'Lewiston', state: 'ID', zip: '83501',
      building: 1_050_000, contents: 420_000, businessIncome: 230_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 2001, roofYear: 2016, stories: 1, squareFeet: 4_000,
      occupancy: 'Veterinary clinic', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Colfax large animal clinic', street: '71 Palouse River Lane', city: 'Colfax', state: 'WA', zip: '99111',
      building: 600_000, contents: 230_000, businessIncome: 120_000,
      construction: 'Frame', isoClass: 1, yearBuilt: 1994, roofYear: 2011, stories: 1, squareFeet: 2_400,
      occupancy: 'Large animal clinic and treatment barn', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Palouse Valley Veterinary Group, property and GL',
    body: prose`
      Good morning,

      I would like to get a quote on Palouse Valley Veterinary Group. Four clinics, two in eastern Washington and two across the line in Idaho. Dogs, cats and horses mostly.

      Dr. Marlowe started the practice in 1998 and still runs it with three partners. The Pallister policy is up on May 1, 2027. Service there has slipped since their claims office moved, and that is the whole reason we are shopping.

      Total values are $7.65 million. There was one claim in five years, a dog bite in the Moscow waiting room. They keep the big dogs in a separate room now.

      Professional liability is with their association program, so all I need from you is property and general liability.

      Application, schedule and loss runs are attached.

      Wade Hollister
      Kestrel Basin Insurance, Boise
      208-555-0119
    `,
  },
  application: {
    layout: 'tarnfield', filename: 'Veterinary group application.pdf', printedInsuredName: 'Marlowe Family Holdings, LLC', signedDate: '2026-12-14', signedBy: 'Helen Marlowe',
  },
  schedule: { format: 'xlsx', layout: 'compact', filename: 'Palouse Valley clinics.xlsx' },
  lossRuns: [
    {
      carrier: 'Pallister Indemnity Company', policyNumber: 'PIC-BOP-271905', from: '2022-05-01', to: '2027-05-01', valuation: '2026-12-07',
      layout: 'statement', filename: 'Palouse Valley loss runs.pdf',
      claims: [
        { number: 'PI-24-60318', date: '2024-01-18', line: 'General Liability', description: 'Dog bite to visitor in waiting room, Moscow', paid: 11_700, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  reply: {
    body: prose`
      You are right to ask.

      Marlowe Family Holdings, LLC is the company that owns the buildings. Dr. Marlowe filled in the application with that name out of habit. The business you are insuring is Palouse Valley Veterinary Group, P.C., and that should be the first named insured. The holding company only needs to be listed as building owner.

      A corrected application is attached, signed by Dr. Marlowe. Nothing else changed.

      Wade
    `,
    application: { layout: 'tarnfield', filename: 'Palouse Valley application corrected.pdf', signedDate: '2026-12-29', signedBy: 'Helen Marlowe' },
  },
  history: { received: { daysAgo: 1, time: '09:21' }, status: 'received', assistantId: 'priya.raman', underwriterId: null },
  expected: {
    action: 'request_information',
    issueCodes: ['insured_name_mismatch'],
    rulesTriggered: [],
    tiv: 7_650_000,
    locationCount: 4,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
    afterReply: { action: 'quote_review', issueCodes: [], rulesTriggered: [], tiv: 7_650_000 },
  },
});

export const RECEIVED: Scenario[] = [kestnerLighting, fontenotHaleSupply, pruittOutdoorSupply, palouseVeterinary];
