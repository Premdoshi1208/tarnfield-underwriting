/** Files that needed senior authority before they could be quoted. */
import type { Scenario } from '../types';
import { BROKERS } from './brokers';
import { defineScenario } from './define';
import { prose } from './prose';

/** The largest account in the workspace, with one building above the single location limit. */
const brazosCrossing = defineScenario({
  id: 'brazos-crossing-distribution',
  ref: 'SUB-10459',
  insured: {
    legalName: 'Brazos Crossing Distribution, L.P.', street: '8800 Alliance Gateway Spur', city: 'Fort Worth', state: 'TX', zip: '76177',
    entity: 'Limited partnership', yearEstablished: 1999, naics: '493110', industry: 'Third-party warehousing',
    operations: 'Third-party warehousing, order picking and cross-docking of dry grocery, paper and household goods for eleven national brands. No refrigerated, hazardous or bonded storage. Trucking is contracted out.',
    revenue: 94_500_000, payroll: 26_100_000, employees: 488, contact: 'Philip Dorsey', contactTitle: 'Chief Financial Officer',
  },
  broker: BROKERS.caddoCreek,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 100_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Fairwick Fire & Marine Insurance Company',
  },
  locations: [
    {
      name: 'Fort Worth', street: '8800 Alliance Gateway Spur', city: 'Fort Worth', state: 'TX', zip: '76177',
      building: 8_900_000, contents: 5_200_000, businessIncome: 2_100_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2019, roofYear: 2019, stories: 1, squareFeet: 88_000,
      occupancy: 'Dry goods distribution center and head office', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 270, floodZone: 'X',
    },
    {
      name: 'San Antonio', street: '3615 Foster Ridge Drive', city: 'San Antonio', state: 'TX', zip: '78219',
      building: 4_900_000, contents: 2_800_000, businessIncome: 1_100_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2008, roofYear: 2008, stories: 1, squareFeet: 49_000,
      occupancy: 'Dry goods distribution center', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 125, floodZone: 'X',
    },
    {
      name: 'Oklahoma City', street: '7100 Melrose Freight Lane', city: 'Oklahoma City', state: 'OK', zip: '73127',
      building: 4_000_000, contents: 2_300_000, businessIncome: 900_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2015, roofYear: 2015, stories: 1, squareFeet: 40_000,
      occupancy: 'Dry goods distribution center', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Memphis', street: '4950 Lamar Yard Road', city: 'Memphis', state: 'TN', zip: '38118',
      building: 3_400_000, contents: 1_950_000, businessIncome: 750_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2011, roofYear: 2011, stories: 1, squareFeet: 34_000,
      occupancy: 'Dry goods distribution center', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Little Rock', street: '10200 Scott Hamilton Way', city: 'Little Rock', state: 'AR', zip: '72209',
      building: 2_250_000, contents: 1_250_000, businessIncome: 500_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2006, roofYear: 2018, stories: 1, squareFeet: 23_000,
      occupancy: 'Dry goods warehouse', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Shreveport', street: '1880 Grimmett Rail Drive', city: 'Shreveport', state: 'LA', zip: '71107',
      building: 1_350_000, contents: 750_000, businessIncome: 300_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2002, roofYear: 2014, stories: 1, squareFeet: 14_000,
      occupancy: 'Overflow warehouse', sprinklers: 'No', alarm: 'Central station', coastMiles: 190, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Brazos Crossing Distribution, L.P. | Property and GL | 3/1/2027',
    body: prose`
      Dear Tarnfield team,

      Thank you for taking a look at Brazos Crossing Distribution, L.P. They have run third-party warehouses across Texas and the mid-South since 1999 and handle dry grocery, paper and household goods for eleven national brands.

      At a glance: six buildings, $44.7M in total insured value, $94.5M in revenue, 488 employees. Property and general liability, effective March 1, 2027.

      Fort Worth will catch your eye. It carries $16.2M in one building, and I would rather explain that than have you find it. The building was finished in 2019 with ESFR sprinklers and its own fire pump. The sprinkler contractor's certificate is attached and covers all six sites.

      Two details that are not on the forms. Every warehouse agreement bars aerosols, lithium batteries and hazardous goods, and Philip Dorsey's team walks the racks for them once a quarter. And the Shreveport lease ends in 2028. They expect to fold that work into Little Rock and close the building.

      I would love to get Philip on a call with your senior underwriter once you have had time with the file.

      Warm regards,
      Whitney

      Whitney Sayles
      Vice President, Commercial Risk
      Caddo Creek Insurance Partners, Dallas, TX
      214-555-0187
    `,
  },
  application: { layout: 'agency', filename: 'Brazos Crossing Application 2027.pdf', signedDate: '2026-12-09', signedBy: 'Philip Dorsey' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Brazos Crossing Schedule of Values 2027.xlsx' },
  lossRuns: [
    {
      carrier: 'Fairwick Fire & Marine Insurance Company', policyNumber: 'FFM-C-0079268', from: '2022-03-01', to: '2027-03-01', valuation: '2026-11-19',
      layout: 'statement', filename: 'Brazos Crossing Loss Runs.pdf',
      claims: [
        { number: '22-C-32714', date: '2022-11-14', line: 'Property', description: 'Forklift struck storage rack, stock damaged, Memphis', paid: 23_800, reserved: 0, status: 'Closed' },
        { number: '24-C-47105', date: '2024-05-28', line: 'Property', description: 'Hail damage to skylights and rooftop units, Oklahoma City', paid: 88_500, reserved: 0, status: 'Closed' },
        { number: '25-C-58833', date: '2025-09-03', line: 'General Liability', description: 'Visiting driver injured on dock plate, Fort Worth', paid: 41_900, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'protection_certificate', filename: 'Brazos Crossing Sprinkler Certificate.pdf', title: 'Sprinkler and fire pump certificate', issuer: 'Cross Timbers Fire Protection, Inc.', date: '2026-11-06',
      blocks: [
        { type: 'paragraph', text: 'We inspect the sprinkler systems at the six warehouses operated by Brazos Crossing Distribution, L.P. This certificate records their condition in the fall of 2026.' },
        {
          type: 'fields',
          rows: [
            ['Fort Worth', 'Full coverage with ESFR heads, designed for storage to 35 feet'],
            ['San Antonio', 'Full coverage with ESFR heads, designed for storage to 28 feet'],
            ['Oklahoma City, Memphis and Little Rock', 'Full coverage, wet pipe systems'],
            ['Shreveport', 'Not sprinklered'],
            ['Fire pump', 'Fort Worth, diesel, 1,500 gallons a minute. Passed its annual flow test in October 2026'],
            ['Impairments', 'None open'],
          ],
        },
      ],
    },
  ],
  history: {
    received: { daysAgo: 12, time: '14:20' }, status: 'quoted', assistantId: 'sam.whitaker', underwriterId: 'rachel.stein',
    firstResponseAfterHours: 66.9,
    priorDecisions: [
      {
        type: 'refer', by: 'rachel.stein', afterHours: 72.4,
        reason: 'TIV is $44.7M, so this is not mine to decide, and Fort Worth alone carries $16.2M in one building. I like it: ESFR sprinklers in every building over $7.5M, dry goods only, and $154,200 in losses over five years against $94.5M in revenue. I recommend we quote.',
      },
    ],
    decision: {
      type: 'quote', by: 'robert.castellano', afterHours: 144.7,
      reason: 'Agree with Rachel. Fort Worth is a 2019 building with ESFR and a fire pump that passed its annual test, so I am comfortable with $16.2M under one roof. The other five buildings are spread over five states, and no single storm takes out more than one of them.',
      conditions: [
        'San Antonio roof on actual cash value with a 2 percent wind and hail deductible (CT-03)',
        'Copy of the October 2026 Fort Worth fire pump test before binding',
      ],
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['PR-01', 'PR-03', 'CT-03'],
    tiv: 44_700_000,
    locationCount: 6,
    claimCount: 3,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** Over standard authority on size alone. */
const hudsonCrestMedical = defineScenario({
  id: 'hudson-crest-medical',
  ref: 'SUB-10457',
  insured: {
    legalName: 'Hudson Crest Medical Group, PLLC', street: '40 Loudon Medical Plaza', city: 'Albany', state: 'NY', zip: '12205',
    entity: 'Professional limited liability company', yearEstablished: 1997, naics: '621111', industry: 'Physician offices',
    operations: 'Five outpatient clinics offering primary care, cardiology, imaging and physical therapy. No surgery center, no overnight stays and no pharmacy.',
    revenue: 71_800_000, payroll: 38_500_000, employees: 463, contact: 'Rosalind Keane', contactTitle: 'Chief Administrative Officer',
  },
  broker: BROKERS.nutmeg,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-15', expiration: '2028-03-15', valuation: 'Replacement cost',
    deductible: 25_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Cobalt Ridge Insurance Company',
  },
  locations: [
    {
      name: 'Albany clinic', street: '40 Loudon Medical Plaza', city: 'Albany', state: 'NY', zip: '12205',
      building: 5_300_000, contents: 2_000_000, businessIncome: 1_100_000,
      construction: 'Modified fire resistive', isoClass: 5, yearBuilt: 2009, roofYear: 2022, stories: 3, squareFeet: 17_500,
      occupancy: 'Medical offices and imaging center', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 140, floodZone: 'X',
    },
    {
      name: 'Saratoga Springs clinic', street: '215 Maple Track Avenue', city: 'Saratoga Springs', state: 'NY', zip: '12866',
      building: 3_300_000, contents: 1_200_000, businessIncome: 700_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2014, roofYear: 2014, stories: 2, squareFeet: 11_000,
      occupancy: 'Medical offices and physical therapy', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 165, floodZone: 'X',
    },
    {
      name: 'Schenectady clinic', street: '1480 Balltown Professional Park', city: 'Schenectady', state: 'NY', zip: '12309',
      building: 2_700_000, contents: 850_000, businessIncome: 550_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1992, roofYear: 2013, stories: 2, squareFeet: 9_100,
      occupancy: 'Medical offices', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 150, floodZone: 'X',
    },
    {
      name: 'Troy clinic', street: '66 Hoosick Heights Road', city: 'Troy', state: 'NY', zip: '12180',
      building: 2_100_000, contents: 650_000, businessIncome: 450_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1988, roofYear: 2010, stories: 1, squareFeet: 7_200,
      occupancy: 'Medical offices', sprinklers: 'No', alarm: 'Central station', coastMiles: 140, floodZone: 'X',
    },
    {
      name: 'Pittsfield clinic', street: '505 Dalton Meadow Road', city: 'Pittsfield', state: 'MA', zip: '01201',
      building: 1_800_000, contents: 550_000, businessIncome: 350_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 2003, roofYear: 2017, stories: 1, squareFeet: 6_100,
      occupancy: 'Medical offices', sprinklers: 'Yes', alarm: 'Central station', coastMiles: 100, floodZone: 'X',
    },
  ],
  email: {
    subject: 'Hudson Crest Medical Group, PLLC - five clinics, NY and MA',
    body: prose`
      Hi team,

      Hudson Crest Medical Group for your review:

      - Five outpatient clinics: Albany, Saratoga Springs, Schenectady and Troy in New York, and Pittsfield, Massachusetts
      - 463 employees and $71.8M in revenue
      - $23.6M total insured value, with Albany the largest at $8.4M
      - Property and general liability, effective March 15, 2027
      - Malpractice coverage is with the physicians' own program and is not part of this

      Not on the forms:

      - Albany has the only MRI. The magnet is leased and the leasing company insures it. Our values include the chiller and the shielded room but not the magnet
      - Troy may move. The lease ends in 2028 and the landlord wants the building back

      Application, schedule and loss runs are attached. The schedule is a PDF because that is all their finance team would give me. I can chase a spreadsheet if you need one.

      Steve Marchetti
      Account Manager
      Nutmeg Commercial Brokers, Hartford, CT
      860-555-0126
    `,
  },
  application: { layout: 'questionnaire', filename: 'Hudson Crest questionnaire.pdf', signedDate: '2026-12-08', signedBy: 'Rosalind Keane' },
  schedule: { format: 'pdf', layout: 'standard', filename: 'Hudson Crest property schedule.pdf' },
  lossRuns: [
    {
      carrier: 'Cobalt Ridge Insurance Company', policyNumber: 'CR-CPP-139950', from: '2022-03-15', to: '2027-03-15', valuation: '2026-11-25',
      layout: 'ledger', filename: 'Hudson Crest loss runs.pdf',
      claims: [
        { number: 'CR-230202-05', date: '2023-02-02', line: 'General Liability', description: 'Patient fall in icy parking lot, Troy', paid: 34_700, reserved: 0, status: 'Closed' },
        { number: 'CR-250708-02', date: '2025-07-08', line: 'Equipment', description: 'Power surge damaged MRI chiller, Albany', paid: 61_500, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 13, time: '11:36' }, status: 'quoted', assistantId: 'grace.kim', underwriterId: 'peter.lindqvist',
    firstResponseAfterHours: 99.3,
    priorDecisions: [
      {
        type: 'refer', by: 'peter.lindqvist', afterHours: 102.1,
        reason: 'Values come to $23.6M across five clinics, which puts it over my authority. Outpatient only, all but one building sprinklered, two small losses. Nothing here worries me apart from the MRI chiller at Albany, where I would want to see service records.',
      },
    ],
    decision: {
      type: 'quote', by: 'ingrid.sorensen', afterHours: 193.4,
      reason: 'Straightforward medical office account that needed a second signature because of its size. No single building is over $8.4M and each one stands alone. Peter is right about the chiller, so I have made the service contract a condition.',
      conditions: ['Service contract for the Albany MRI chiller on file before binding'],
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['PR-01'],
    tiv: 23_600_000,
    locationCount: 5,
    claimCount: 2,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

/** The guide says decline. A senior reads why the rule exists, checks the treaty and quotes. */
const calderTruckParts = defineScenario({
  id: 'calder-truck-parts',
  ref: 'SUB-10453',
  insured: {
    legalName: 'Calder Truck Parts & Supply, Inc.', street: '2380 Airline Junction Road', city: 'Toledo', state: 'OH', zip: '43609',
    entity: 'Corporation', yearEstablished: 1971, naics: '423120', industry: 'Truck parts distribution',
    operations: 'Wholesale and counter sales of heavy truck parts, including brake shoes, drums, steering gears, lighting, filters and belts. Parts are resold in the original packaging. No manufacturing, rebuilding or installation.',
    revenue: 44_100_000, payroll: 7_200_000, employees: 118, contact: 'Janet Calder', contactTitle: 'President',
  },
  broker: BROKERS.halden,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-03-01', expiration: '2028-03-01', valuation: 'Replacement cost',
    deductible: 10_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Ashgrove Mutual Insurance Company',
  },
  hazards: { products_critical_use: 'Yes. Resells brake shoes, brake drums and steering gears made by six US manufacturers. Makes, rebuilds and relabels nothing.' },
  locations: [
    {
      name: 'Toledo warehouse', street: '2380 Airline Junction Road', city: 'Toledo', state: 'OH', zip: '43609',
      building: 2_300_000, contents: 2_400_000, businessIncome: 500_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1994, roofYear: 2018, stories: 1, squareFeet: 21_500,
      occupancy: 'Parts warehouse, counter sales and offices', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Fort Wayne branch', street: '7215 Ardmore Freight Drive', city: 'Fort Wayne', state: 'IN', zip: '46809',
      building: 1_250_000, contents: 1_300_000, businessIncome: 250_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2005, roofYear: 2015, stories: 1, squareFeet: 12_000,
      occupancy: 'Parts warehouse and counter sales', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Grand Rapids branch', street: '5160 Clay Terminal Avenue SW', city: 'Grand Rapids', state: 'MI', zip: '49548',
      building: 1_050_000, contents: 1_150_000, businessIncome: 200_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 2002, roofYear: 2012, stories: 1, squareFeet: 10_200,
      occupancy: 'Parts warehouse and counter sales', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Kalamazoo branch', street: '930 Portage Yard Street', city: 'Kalamazoo', state: 'MI', zip: '49001',
      building: 750_000, contents: 800_000, businessIncome: 150_000,
      construction: 'Non-combustible', isoClass: 3, yearBuilt: 1999, roofYear: 2011, stories: 1, squareFeet: 7_400,
      occupancy: 'Parts counter and storage', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Calder Truck Parts & Supply, Inc.: property and GL, effective 3/1/2027',
    body: prose`
      Hi team,

      Calder Truck Parts & Supply is a third-generation distributor of heavy truck parts: a main warehouse in Toledo and branches in Fort Wayne, Grand Rapids and Kalamazoo. Total insured value is $12,100,000, effective March 1, 2027.

      I want to take the brake question head on, because I know it is in your guide. Calder sells brake shoes, drums and steering gears, and together they are 38 percent of sales. It does not make them, rebuild them, relabel them or install them. They arrive in the manufacturer's box and they leave in the manufacturer's box.

      The attached supplement describes the six manufacturers behind those lines. Each one names Calder as an additional insured on its products policy.

      Janet Calder told me two other carriers turned this down on the word "brake" alone, so somebody actually reading the file would mean a lot to her.

      You also have the signed application, the schedule and five years of loss runs with one small claim.

      Thanks,
      Dana

      Dana Whitlock
      Senior Account Executive
      Halden Brokerage, Columbus, OH
      614-555-0138
    `,
  },
  application: { layout: 'tarnfield', filename: 'Calder Truck Parts application signed.pdf', signedDate: '2026-12-03', signedBy: 'Janet Calder' },
  schedule: { format: 'xlsx', layout: 'broker_columns', filename: 'Calder Truck Parts SOV 2027.xlsx' },
  lossRuns: [
    {
      carrier: 'Ashgrove Mutual Insurance Company', policyNumber: 'AGM-CP-287145', from: '2022-03-01', to: '2027-03-01', valuation: '2026-11-23',
      layout: 'compact', filename: 'Calder Truck Parts loss runs.pdf',
      claims: [
        { number: '23-0099512', date: '2023-09-21', line: 'Property', description: 'Delivery truck backed into dock door, Toledo', paid: 12_200, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [
    {
      kind: 'operations_supplement', filename: 'Calder Truck Parts products supplement.pdf', title: 'Supplier and products supplement', issuer: 'Calder Truck Parts & Supply, Inc.', date: '2026-12-03',
      blocks: [
        { type: 'paragraph', text: "Parts are sold in the original packaging under the manufacturer's part number. Calder does not rebuild cores, machine drums or install parts. Unopened returns go back to the manufacturer and opened returns are scrapped." },
        { type: 'heading', text: 'Sales by product line' },
        {
          type: 'fields',
          rows: [
            ['Brake shoes and drums', '27 percent of sales'],
            ['Steering gears and linkage', '11 percent of sales'],
            ['Filters, belts, lighting and hardware', '62 percent of sales'],
          ],
        },
        { type: 'heading', text: 'Brake and steering suppliers' },
        {
          type: 'fields',
          rows: [
            ['Manufacturers', 'Six, all with plants in the United States'],
            ['Additional insured', 'Calder is named on the products liability policy of all six, each with limits of $10,000,000'],
            ['Direct imports', 'None'],
            ['Private label', 'None'],
            ['Recalls', 'One in 2022 by a manufacturer, 140 brake shoe kits. All were traced and returned within three weeks'],
          ],
        },
      ],
    },
  ],
  history: {
    received: { daysAgo: 15, time: '10:05' }, status: 'quoted', assistantId: 'nia.thompson', underwriterId: 'ingrid.sorensen',
    firstResponseAfterHours: 78.4,
    decision: {
      type: 'quote', by: 'ingrid.sorensen', afterHours: 172.5,
      reason: 'Good regional parts distributor with one small loss in five years. The property side is simple. On liability I am comfortable because Calder sits behind six US manufacturers that each name it as an additional insured on a $10M products policy.',
      overrideReason: 'GL-03 exists to keep us away from companies that make critical-use parts. Calder makes nothing, rebuilds nothing and has no private label, so the exposure is vicarious and the manufacturers respond first. I checked the treaty wording and a reseller with vendor coverage is not excluded.',
      conditions: [
        'Vendor endorsements from all six manufacturers in the file before binding',
        'Exclusion for private label or directly imported parts',
      ],
    },
    notes: [
      { by: 'elena.vasquez', afterHours: 196, text: 'Read this for the override review. The reason names the rule, explains the departure and points to evidence that is in the file. No follow-up needed.' },
    ],
  },
  expected: {
    action: 'consider_decline',
    issueCodes: [],
    rulesTriggered: ['GL-03'],
    tiv: 12_100_000,
    locationCount: 4,
    claimCount: 1,
    docClasses: ['application', 'schedule_of_values', 'loss_run', 'supporting'],
  },
});

/** Five claims trip the frequency rule. Together they cost less than one ordinary claim, and the referral says so. */
const mapleMainHardware = defineScenario({
  id: 'maple-main-hardware',
  ref: 'SUB-10455',
  insured: {
    legalName: 'Maple & Main Hardware, Inc.', street: '510 Boardman Mill Road', city: 'Traverse City', state: 'MI', zip: '49684',
    entity: 'Corporation', yearEstablished: 1988, naics: '444140', industry: 'Hardware stores',
    operations: 'Five retail hardware stores selling hand and power tools, paint, housewares, plumbing parts and garden supplies. No lumber yard, no equipment rental and no installation.',
    revenue: 18_600_000, payroll: 3_800_000, employees: 121, contact: 'Carl Vandenberg', contactTitle: 'Owner',
  },
  broker: BROKERS.greatLakes,
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-02-15', expiration: '2028-02-15', valuation: 'Replacement cost',
    deductible: 5_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Tamarack Rowe Insurance Company',
  },
  locations: [
    {
      name: 'Traverse City store', street: '510 Boardman Mill Road', city: 'Traverse City', state: 'MI', zip: '49684',
      building: 1_700_000, contents: 1_150_000, businessIncome: 250_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1995, roofYear: 2016, stories: 1, squareFeet: 12_000,
      occupancy: 'Hardware store and offices', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Petoskey store', street: '318 Gaslight Lane', city: 'Petoskey', state: 'MI', zip: '49770',
      building: 1_200_000, contents: 820_000, businessIncome: 180_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1976, roofYear: 2012, stories: 1, squareFeet: 8_600,
      occupancy: 'Hardware store', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Cadillac store', street: '1220 Mitchell Commons Drive', city: 'Cadillac', state: 'MI', zip: '49601',
      building: 1_050_000, contents: 700_000, businessIncome: 150_000,
      construction: 'Masonry non-combustible', isoClass: 4, yearBuilt: 1989, roofYear: 2014, stories: 1, squareFeet: 7_600,
      occupancy: 'Hardware store', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
    {
      name: 'Escanaba store', street: '2005 Ludington Dock Street', city: 'Escanaba', state: 'MI', zip: '49829',
      building: 900_000, contents: 660_000, businessIncome: 140_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1971, roofYear: 2010, stories: 1, squareFeet: 6_700,
      occupancy: 'Hardware store', sprinklers: 'No', alarm: 'Local', floodZone: 'X',
    },
    {
      name: 'Sturgeon Bay store', street: '440 Quarry Point Road', city: 'Sturgeon Bay', state: 'WI', zip: '54235',
      building: 800_000, contents: 580_000, businessIncome: 120_000,
      construction: 'Joisted masonry', isoClass: 2, yearBuilt: 1983, roofYear: 2019, stories: 1, squareFeet: 5_900,
      occupancy: 'Hardware store and garden center', sprinklers: 'No', alarm: 'Central station', floodZone: 'X',
    },
  ],
  email: {
    subject: 'Submission: Maple & Main Hardware, Inc.',
    body: prose`
      Dear Underwriting Department,

      Please find attached our submission for Maple & Main Hardware, Inc., which operates four hardware stores in northern Michigan and one in Sturgeon Bay, Wisconsin. Total insured value is $10,400,000. Coverage is requested from February 15, 2027.

      The loss run lists five claims, and I would ask you to read past the number. Together they come to $19,900, and three of them are broken storefront windows. Mr. Vandenberg has fitted laminated glass at every street-facing window since the last one in August 2025.

      Each store manager holds a small share of the company, which shows in how the stores are kept. Our office has represented the family since 1996 and I visit every store at least once a year.

      The signed questionnaire, schedule of values and loss run are attached. Kindly confirm receipt.

      Respectfully,

      Patricia Kowalczyk
      Senior Vice President
      Great Lakes Assurance Brokers, Cleveland, OH
      216-555-0181
    `,
  },
  application: { layout: 'questionnaire', filename: 'Maple and Main Hardware Questionnaire.pdf', signedDate: '2026-12-04', signedBy: 'Carl Vandenberg' },
  schedule: { format: 'csv', layout: 'standard', filename: 'maple-main-schedule-of-values.csv' },
  lossRuns: [
    {
      carrier: 'Tamarack Rowe Insurance Company', policyNumber: 'TR-CMP-847712', from: '2022-02-15', to: '2027-02-15', valuation: '2026-11-17',
      layout: 'compact', filename: 'Maple and Main Hardware Loss Runs.pdf',
      claims: [
        { number: 'TRW-2207-0142', date: '2022-07-19', line: 'Property', description: 'Broken storefront glass, Petoskey', paid: 2_850, reserved: 0, status: 'Closed' },
        { number: 'TRW-2304-0077', date: '2023-04-08', line: 'General Liability', description: 'Customer cut hand on display shelf, Cadillac', paid: 4_100, reserved: 0, status: 'Closed' },
        { number: 'TRW-2401-0203', date: '2024-01-22', line: 'Property', description: 'Broken storefront glass, Escanaba', paid: 3_300, reserved: 0, status: 'Closed' },
        { number: 'TRW-2411-0316', date: '2024-11-30', line: 'Property', description: 'Theft of power tools from display, Traverse City', paid: 6_900, reserved: 0, status: 'Closed' },
        { number: 'TRW-2508-0129', date: '2025-08-14', line: 'Property', description: 'Broken storefront glass, Sturgeon Bay', paid: 2_750, reserved: 0, status: 'Closed' },
      ],
    },
  ],
  supporting: [],
  history: {
    received: { daysAgo: 14, time: '09:45' }, status: 'quoted', assistantId: 'owen.bradley', underwriterId: 'fiona.gallagher',
    firstResponseAfterHours: 77.2,
    priorDecisions: [
      {
        type: 'refer', by: 'fiona.gallagher', afterHours: 100.6,
        reason: 'LH-03 asks for a referral at more than three claims, and this file has five. Together they come to $19,900, and three of them are broken storefront glass. I read that as maintenance, not frequency. The stores are well kept and owner managed. I recommend we quote.',
      },
    ],
    decision: {
      type: 'quote', by: 'ingrid.sorensen', afterHours: 126.1,
      reason: 'Agree with Fiona. Five stores, five small claims, the largest of them $6,900, and laminated glass at every street-facing window since August 2025. Quoting at standard terms with a $5,000 deductible, which takes all but one of the property claims out of play.',
    },
  },
  expected: {
    action: 'consider_referral',
    issueCodes: [],
    rulesTriggered: ['LH-03'],
    tiv: 10_400_000,
    locationCount: 5,
    claimCount: 5,
    docClasses: ['application', 'schedule_of_values', 'loss_run'],
  },
});

export const QUOTED_BY_SENIORS: Scenario[] = [brazosCrossing, hudsonCrestMedical, calderTruckParts, mapleMainHardware];
