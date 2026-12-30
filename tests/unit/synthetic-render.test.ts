import ExcelJS from 'exceljs';
import { getDocumentProxy } from 'unpdf';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_RECEIVED_ON, randomScenario } from '../../src/synthetic/random';
import { buildPackage, buildReply } from '../../src/synthetic/render';
import type {
  GeneratedFile, Scenario, ScenarioApplication, ScenarioClaim, ScenarioLocation, ScenarioLossRun, ScenarioSchedule, ScenarioSupporting, SupportingKind, TemplateId,
} from '../../src/synthetic/types';

const NOTICE = 'Synthetic document for demonstration. Not a real submission.';

// ---- A hand-written submission ---------------------------------------------

const hotel = (name: string, street: string, city: string, state: string, zip: string, building: number, contents: number, businessIncome: number, rest: Partial<ScenarioLocation> = {}): ScenarioLocation => ({
  name, street, city, state, zip, building, contents, businessIncome,
  construction: 'Fire resistive', isoClass: 6, yearBuilt: 1992, roofYear: 2017, stories: 5, squareFeet: 61_000,
  occupancy: 'Hotel with restaurant', sprinklers: 'Yes', alarm: 'Central station', floodZone: 'X', ...rest,
});

const claim = (number: string, date: string, line: ScenarioClaim['line'], description: string, paid: number, reserved = 0): ScenarioClaim =>
  ({ number, date, line, description, paid, reserved, status: reserved > 0 ? 'Open' : 'Closed' });

const lossRun: ScenarioLossRun = {
  carrier: 'Fennimore Indemnity', policyNumber: 'FI-HOS-2208814', from: '2022-04-15', to: '2027-04-15', valuation: '2026-11-30', layout: 'ledger', filename: 'losses.pdf',
  claims: [
    claim('22-10442', '2022-08-21', 'General Liability', 'Guest slipped on wet tile at the pool deck. Wrist fracture.', 38_500),
    claim('23-11907', '2023-02-03', 'Property', 'Kitchen hood fire, put out by the hood system. Smoke cleanup in the restaurant and corridor.', 64_000),
    claim('23-12115', '2023-07-14', 'General Liability', 'Guest alleges injury from a falling shelf.', 4_250),
    claim('24-13310', '2024-10-02', 'Property', 'Wind damage to roof membrane and three rooms.', 27_500),
    claim('25-14028', '2025-05-19', 'Products', 'Allergic reaction to banquet food.', 11_800, 22_000),
    claim('26-15206', '2026-09-08', 'Property', 'Burst pipe on the fourth floor. Eleven rooms affected.', 41_300, 85_000),
  ],
};

const certificate: ScenarioSupporting = {
  kind: 'protection_certificate', filename: 'certificate.pdf', title: 'Certificate of Sprinkler Inspection', issuer: 'Palmetto Fire Protection', date: '2026-10-22',
  blocks: [
    { type: 'paragraph', text: 'We inspected and tested the systems listed below and found them in service.' },
    { type: 'heading', text: 'Findings' },
    { type: 'fields', rows: [['System type', 'Wet pipe, full coverage'], ['Deficiencies', 'None open']] },
  ],
};

const lanternHotels: Scenario = {
  id: 'lantern-hotels', ref: 'SUB-00001',
  insured: {
    legalName: 'Lantern Bay Hotels, LLC', street: '300 King Street, Suite 410', city: 'Charleston', state: 'SC', zip: '29401', entity: 'Limited liability company',
    yearEstablished: 2004, naics: '721110', industry: 'Hotels', revenue: 48_200_000, payroll: 15_600_000, employees: 1_486, contact: 'Whitney Oyelaran', contactTitle: 'Chief Operating Officer',
    operations: 'Owner and operator of five full-service hotels in the southeastern United States. Each property has a restaurant and bar, and three have banquet rooms. Outside caterers must carry their own liability insurance. Kitchen hoods are cleaned every quarter, sprinklers and alarms are inspected every year, and every incident report is reviewed within one business day.',
  },
  broker: { company: 'Harbor Street Brokers', contact: 'Danielle Fournier', email: 'danielle.fournier@harborstreetbrokers.example', city: 'Atlanta, GA' },
  coverage: {
    lines: ['Commercial Property', 'General Liability'], effective: '2027-04-15', expiration: '2028-04-15', valuation: 'Replacement cost',
    deductible: 50_000, glOccurrence: 1_000_000, glAggregate: 2_000_000, currentCarrier: 'Fennimore Indemnity',
  },
  hazards: { liquor_receipts_percent: '28 percent of receipts', swimming_pools: 'Yes. Two outdoor pools, fenced, no diving boards.' },
  locations: [
    hotel('Harborview Inn', '18 Prioleau Street', 'Charleston', 'SC', '29401', 7_900_000, 1_900_000, 2_600_000, { coastMiles: 4 }),
    hotel('Riverfront Suites', '612 Congress Avenue', 'Savannah', 'GA', '31401', 6_200_000, 1_500_000, 2_100_000, { coastMiles: 14 }),
    hotel('Blue Ridge Lodge', '240 Montford Avenue', 'Asheville', 'NC', '28801', 4_600_000, 1_050_000, 1_450_000, { sprinklers: 'Partial', alarm: 'Local' }),
    hotel('Reedy River Hotel', '77 Falls Park Drive', 'Greenville', 'SC', '29601', 4_400_000, 1_000_000, 1_500_000, { sprinklers: null }),
    hotel('Market Square Hotel', '9 Wall Avenue', 'Knoxville', 'TN', '37902', 3_500_000, 800_000, 1_100_000),
  ],
  email: { subject: 'Lantern Bay Hotels, 4/15 renewal', body: 'Hello,\n\nOur submission is attached.\n\nDanielle' },
  application: { layout: 'tarnfield', filename: 'application.pdf', signedDate: '2026-12-08', signedBy: 'Whitney Oyelaran' },
  schedule: { format: 'xlsx', layout: 'standard', filename: 'values.xlsx' },
  lossRuns: [lossRun],
  supporting: [certificate],
  history: { received: { daysAgo: 1, time: '09:14' }, status: 'received', assistantId: null, underwriterId: null },
  expected: { action: 'consider_referral', issueCodes: [], rulesTriggered: [], tiv: 41_600_000, locationCount: 5, claimCount: 6, facts: {}, docClasses: [] },
};
const TOTAL = 41_600_000;

const LONG_TEXT = Array.from({ length: 90 }, (_, index) => `Sentence ${index + 1} describes one more part of the business in plain words.`).join(' ');

const withApplication = (application: Partial<ScenarioApplication>, rest: Partial<Scenario> = {}): Scenario =>
  ({ ...lanternHotels, ...rest, application: { ...lanternHotels.application!, ...application }, schedule: null, lossRuns: [], supporting: [], reply: { body: '', lossRuns: [lossRun] } });
const withSchedule = (schedule: Partial<ScenarioSchedule>, rest: Partial<Scenario> = {}): Scenario =>
  ({ ...lanternHotels, ...rest, application: null, schedule: { ...lanternHotels.schedule!, ...schedule }, lossRuns: [], supporting: [] });
const withLossRun = (changes: Partial<ScenarioLossRun>): Scenario =>
  ({ ...lanternHotels, application: null, schedule: null, lossRuns: [{ ...lossRun, ...changes }], supporting: [] });
const withDocument = (document: Partial<ScenarioSupporting>): Scenario =>
  ({ ...lanternHotels, application: null, schedule: null, lossRuns: [], supporting: [{ ...certificate, ...document }] });

const onlyFile = async (scenario: Scenario): Promise<GeneratedFile> => {
  const { files } = await buildPackage(scenario);
  expect(files).toHaveLength(1);
  return files[0]!;
};

// ---- Reading the files back -------------------------------------------------

interface PrintedText { text: string; left: number; right: number; bottom: number; top: number }
interface PrintedPage { width: number; height: number; items: PrintedText[]; text: string }

async function readPdf(bytes: Uint8Array): Promise<PrintedPage[]> {
  // The reader takes over the buffer it is given, so it gets a copy.
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  return Promise.all(Array.from({ length: pdf.numPages }, async (_, index) => {
    const page = await pdf.getPage(index + 1);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = content.items.flatMap((item): PrintedText[] => {
      if (!('str' in item) || !item.str.trim()) return [];
      const [, , , size, x, baseline] = item.transform as [number, number, number, number, number, number];
      return [{ text: item.str, left: x, right: x + item.width, bottom: baseline - size * 0.15, top: baseline + size * 0.68 }];
    });
    return { width, height, items, text: items.map((item) => item.text).join(' ').replace(/\s+/g, ' ') };
  }));
}

/** Every page must keep its text inside the edges and apart, carry the notice and be numbered. */
function expectCleanPages(pages: PrintedPage[]): void {
  pages.forEach(({ width, height, items, text }, index) => {
    const outside = items.filter((item) => item.left < 14 || item.right > width - 14 || item.bottom < 14 || item.top > height - 10);
    const overlapping = items.flatMap((a, position) => items.slice(position + 1)
      .filter((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom) > 0.3)
      .map((b) => `"${a.text}" and "${b.text}"`));
    expect(outside.map((item) => item.text)).toEqual([]);
    expect(overlapping).toEqual([]);
    expect(text).toContain(NOTICE);
    expect(text).toContain(`Page ${index + 1} of ${pages.length}`);
  });
}

/** Checks the pages of a PDF and returns its text without the footers, so that text can be followed across pages. */
async function cleanText(file: GeneratedFile): Promise<string> {
  const pages = await readPdf(file.bytes);
  expectCleanPages(pages);
  return pages.map((page) => page.text).join(' ');
}

async function readWorkbook(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.slice().buffer);
  return workbook;
}

/** A table in a worksheet, addressed by header and location. */
function tableIn(sheet: ExcelJS.Worksheet, firstHeader: string) {
  const headerRow = Array.from({ length: 10 }, (_, index) => index + 1).find((row) => sheet.getCell(row, 1).value === firstHeader)!;
  const headers = (sheet.getRow(headerRow).values as unknown[]).slice(1).map(String);
  const cell = (header: string, location: number) => {
    expect(headers).toContain(header);
    return sheet.getCell(headerRow + location, headers.indexOf(header) + 1);
  };
  return { headerRow, headers, cell };
}

const money = (amount: number) => `$${amount.toLocaleString('en-US')}`;
const locationTotal = (location: ScenarioLocation) => location.building + location.contents + location.businessIncome;
const sumOf = (locations: readonly ScenarioLocation[]) => locations.reduce((total, location) => total + locationTotal(location), 0);

afterEach(() => { vi.useRealTimers(); });

// ---- Applications -----------------------------------------------------------

describe.each([
  { layout: 'tarnfield', dates: ['04/15/2027', '04/15/2028', '12/08/2026'], beginLabel: 'Proposed effective date', deductibleLabel: 'Property deductible', mark: 'Form TCI-100' },
  { layout: 'agency', dates: ['Apr 15, 2027', 'Apr 15, 2028', 'Dec 8, 2026'], beginLabel: 'Policy term from', deductibleLabel: 'Deductible, property', mark: 'What the business does' },
  { layout: 'questionnaire', dates: ['April 15, 2027', 'April 15, 2028', 'December 8, 2026'], beginLabel: 'When should coverage begin?', deductibleLabel: 'What deductible do you want on property claims?', mark: 'Part A. About the business' },
] as const)('application, $layout layout', ({ layout, dates, beginLabel, deductibleLabel, mark }) => {
  it('states every fact in the scenario on two pages', async () => {
    const file = await onlyFile(withApplication({ layout }));
    expect(file).toMatchObject({ filename: 'application.pdf', mime: 'application/pdf', docClass: 'application' });
    expect(await readPdf(file.bytes)).toHaveLength(2);
    const text = await cleanText(file);
    const { insured, broker } = lanternHotels;
    for (const fact of [
      mark, beginLabel, ...dates,
      insured.legalName, '300 King Street, Suite 410, Charleston, SC 29401', insured.entity, '2004', insured.naics, insured.industry, insured.operations,
      '$48,200,000', '$15,600,000', '1,486', 'Whitney Oyelaran, Chief Operating Officer',
      broker.company, broker.contact, broker.email, broker.city,
      'Commercial Property, General Liability', 'Replacement cost', '$50,000', '$1,000,000', '$2,000,000', 'Fennimore Indemnity',
      '$41,600,000', 'Fully sprinklered: Harborview Inn, Riverfront Suites, Market Square Hotel. Partly sprinklered: Blue Ridge Lodge. See schedule of values: Reedy River Hotel.',
      'Local alarm only: Blue Ridge Lodge.', 'Yes. 6 losses, $294,350 total incurred', 'Yes. 2 open claims',
      '28 percent of receipts', 'Yes. Two outdoor pools, fenced, no diving boards.',
    ]) expect(text).toContain(fact);
  });

  it('prints the label and nothing else for a field left blank', async () => {
    const text = await cleanText(await onlyFile(withApplication({ layout, blank: ['effective_date', 'property_deductible', 'swimming_pools', 'dust_collection'] })));
    expect(text).toContain(beginLabel);
    expect(text).toContain(deductibleLabel);
    expect(text).toMatch(/dust/i);
    for (const answer of [dates[0], '$50,000', 'Two outdoor pools']) expect(text).not.toContain(answer);
  });

  it('prints declared figures in place of the true ones', async () => {
    const text = await cleanText(await onlyFile(withApplication({ layout, printedTiv: 36_200_000, printedLocationCount: 4, printedInsuredName: 'Lantern Bay Hospitality Group' })));
    expect(text).toContain('$36,200,000');
    expect(text).toContain('Lantern Bay Hospitality Group');
    for (const truth of [money(TOTAL), 'Lantern Bay Hotels', 'Market Square Hotel']) expect(text).not.toContain(truth);
  });

  it('leaves the signature and its date empty when nobody signed', async () => {
    const signed = await cleanText(await onlyFile(withApplication({ layout, signedBy: 'Rosa Delgado' })));
    const unsigned = await cleanText(await onlyFile(withApplication({ layout, signedBy: 'Rosa Delgado', signedDate: null })));
    expect(signed.split('Rosa Delgado')).toHaveLength(3);
    expect(unsigned.split('Rosa Delgado')).toHaveLength(2);
    expect(unsigned).not.toContain(dates[2]);
  });

  it('asks every class-specific question that has an answer', async () => {
    const hazards = {
      refrigeration_protection: 'Answer about ammonia', insulated_panels: 'Answer about panels', dust_collection: 'Answer about dust', liquor_receipts_percent: 'Answer about alcohol',
      swimming_pools: 'Answer about pools', products_critical_use: 'Answer about aircraft', water_damage_remediation: 'Answer about water',
    };
    const text = await cleanText(await onlyFile(withApplication({ layout }, { hazards })));
    for (const answer of Object.values(hazards)) expect(text).toContain(answer);
  });

  it('continues a long description on further pages', async () => {
    const scenario = withApplication({ layout }, { insured: { ...lanternHotels.insured, operations: LONG_TEXT } });
    const file = await onlyFile(scenario);
    expect((await readPdf(file.bytes)).length).toBeGreaterThan(2);
    const text = await cleanText(file);
    for (const number of [1, 30, 60, 90]) expect(text).toContain(`Sentence ${number} describes`);
  });
});

// ---- Loss runs --------------------------------------------------------------

describe.each([
  { layout: 'ledger', headers: ['Claim No.', 'Date of Loss', 'Paid', 'Reserved', 'Total Incurred', 'Status'], date: '05/19/2025', period: '04/15/2022 to 04/15/2027', valued: '11/30/2026', amount: money },
  { layout: 'statement', headers: ['Claim', 'Occurred', 'Payments', 'Outstanding', 'Incurred', 'Position'], date: 'May 19, 2025', period: 'April 15, 2022 to April 15, 2027', valued: 'November 30, 2026', amount: money },
  { layout: 'compact', headers: ['CLM #', 'DOL', 'PD', 'O/S RSV', 'TOT INC', 'STAT'], date: '05/19/2025', period: '04/15/2022 - 04/15/2027', valued: '11/30/2026', amount: (value: number) => value.toLocaleString('en-US') },
] as const)('loss run, $layout layout', ({ layout, headers, date, period, valued, amount }) => {
  it('lists the policy, every claim and the totals', async () => {
    const file = await onlyFile(withLossRun({ layout }));
    expect(file).toMatchObject({ docClass: 'loss_run', mime: 'application/pdf' });
    expect(file).not.toHaveProperty('scanned');
    const text = await cleanText(file);
    expect(text.toLowerCase()).toContain('fennimore indemnity');
    for (const detail of ['Lantern Bay Hotels, LLC', 'FI-HOS-2208814', period, valued, date, ...headers]) expect(text).toContain(detail);
    for (const row of lossRun.claims) {
      for (const value of [row.number, row.description, amount(row.paid), amount(row.paid + row.reserved)]) expect(text).toContain(value);
    }
    expect(text).toContain(amount(187_350));
    expect(text).toContain(amount(107_000));
    expect(text).toContain(amount(294_350));
  });

  it('says so when there are no losses', async () => {
    const text = await cleanText(await onlyFile(withLossRun({ layout, claims: [] })));
    expect(text).toMatch(/No losses have been reported for the policy period (April 15, 2022|04\/15\/2022) to/);
    for (const header of headers.slice(1, 3)) expect(text).not.toContain(` ${header} `);
  });

  it('repeats the column headers on every page of a long list and drops no claim', async () => {
    const claims = Array.from({ length: 60 }, (_, index) => claim(`LONG-${100 + index}`, `202${2 + (index % 5)}-0${5 + (index % 4)}-1${index % 9}`, 'General Liability', index % 9 === 0 ? LONG_TEXT.slice(0, 700) : 'Short description.', 1_000 + index));
    const file = await onlyFile(withLossRun({ layout, claims }));
    const pages = await readPdf(file.bytes);
    expect(pages.length).toBeGreaterThan(2);
    expectCleanPages(pages);
    for (const page of pages.filter(({ text }) => text.includes('LONG-'))) expect(page.text).toContain(headers[1]);
    const text = pages.map((page) => page.text).join(' ');
    for (const { number } of claims) expect(text).toContain(number);
  });
});

it('passes the scanned flag through without changing the file', async () => {
  const plain = await onlyFile(withLossRun({}));
  const scanned = await onlyFile(withLossRun({ scanned: true }));
  expect(scanned.scanned).toBe(true);
  expect(scanned.bytes).toEqual(plain.bytes);
});

// ---- Schedules of values ----------------------------------------------------

const SCHEDULE_LAYOUTS = ['standard', 'broker_columns', 'compact'] as const;
const COLUMNS = {
  standard: { first: 'Loc #', name: 'Location Name', use: 'Occupancy', building: 'Building Value', total: 'Total Insured Value' },
  broker_columns: { first: 'Loc', name: 'Bldg / Site', use: 'Use', building: 'Bldg RCV', total: 'TIV' },
  compact: { first: 'No.', name: 'Premises', use: 'Occupancy', building: 'Building', total: 'Total Value' },
};

describe('schedule of values as a spreadsheet', () => {
  it.each([
    { layout: 'standard', first: 'Loc #', headers: ['Location Name', 'Street Address', 'City', 'State', 'ZIP', 'Building Value', 'Contents Value', 'Business Income', 'Total Insured Value', 'Construction', 'ISO Class', 'Year Built', 'Occupancy', 'Sprinklered', 'Miles to Coast'], building: 'Building Value', total: 'Total Insured Value', sprinklers: 'Sprinklered', formula: 'SUM(G6:I6)' },
    { layout: 'broker_columns', first: 'Loc', headers: ['Property Address', 'Const.', 'Yr Blt', 'Sprk', 'Dist. to coast (mi)', 'Bldg RCV', 'BPP / Contents', 'BI & EE', 'TIV'], building: 'Bldg RCV', total: 'TIV', sprinklers: 'Sprk', formula: 'SUM(N4:P4)' },
    { layout: 'compact', first: 'No.', headers: ['Premises', 'Street', 'City, State', 'Building', 'Contents', 'Total Value', 'Sprinklers'], building: 'Building', total: 'Total Value', sprinklers: 'Sprinklers', formula: 'E3+F3+G3' },
  ] as const)('$layout layout has one row per location and totals that are formulas', async ({ layout, first, headers, building, total, sprinklers, formula }) => {
    const file = await onlyFile(withSchedule({ layout }));
    expect(file.docClass).toBe('schedule_of_values');
    const workbook = await readWorkbook(file.bytes);
    const sheet = workbook.worksheets[0]!;
    const table = tableIn(sheet, first);
    expect(table.headers).toEqual(expect.arrayContaining([...headers]));
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: table.headerRow });
    lanternHotels.locations.forEach((location, index) => {
      expect(table.cell(building, index + 1).value).toBe(location.building);
      expect(table.cell(total, index + 1).result).toBe(locationTotal(location));
    });
    expect(table.cell(total, 1).formula).toBe(formula);

    const grandTotal = table.cell(total, 6);
    const column = grandTotal.address.replace(/\d+/, '');
    expect(grandTotal.formula).toBe(`SUM(${column}${table.headerRow + 1}:${column}${table.headerRow + 5})`);
    expect(grandTotal.result).toBe(TOTAL);
    expect(table.cell(building, 6).result).toBe(26_600_000);

    expect(table.cell(sprinklers, 1).value).toBe(layout === 'broker_columns' ? 'Y' : 'Yes');
    expect(table.cell(sprinklers, 3).value).toBe('Partial');
    expect(table.cell(sprinklers, 4).value).toBeNull();
    expect(sheet.getColumn(1).values).toContain(NOTICE);
  });

  it('writes addresses the way each layout does', async () => {
    const cells = async (layout: ScenarioSchedule['layout'], first: string, headers: string[]) => {
      const table = tableIn((await readWorkbook((await onlyFile(withSchedule({ layout }))).bytes)).worksheets[0]!, first);
      return headers.map((header) => table.cell(header, 2).value);
    };
    expect(await cells('standard', 'Loc #', ['Street Address', 'City', 'State', 'ZIP'])).toEqual(['612 Congress Avenue', 'Savannah', 'GA', '31401']);
    expect(await cells('broker_columns', 'Loc', ['Property Address', 'Dist. to coast (mi)'])).toEqual(['612 Congress Avenue, Savannah, GA 31401', 14]);
    expect(await cells('compact', 'No.', ['Street', 'City, State'])).toEqual(['612 Congress Avenue', 'Savannah, GA']);
  });

  it('explains the broker abbreviations on a second sheet', async () => {
    const workbook = await readWorkbook((await onlyFile(withSchedule({ layout: 'broker_columns' }))).bytes);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['SOV', 'Notes']);
    expect(String(workbook.getWorksheet('Notes')!.getColumn(1).values)).toContain('BI & EE is twelve months of business income');
  });

  it.each(SCHEDULE_LAYOUTS)('%s layout prints a wrong total as a plain number', async (layout) => {
    const sheet = (await readWorkbook((await onlyFile(withSchedule({ layout, printedTotal: 36_200_000 }))).bytes)).worksheets[0]!;
    expect(tableIn(sheet, COLUMNS[layout].first).cell(COLUMNS[layout].total, 6).value).toBe(36_200_000);
  });

  it.each(SCHEDULE_LAYOUTS)('%s layout makes room for long names and large amounts, and wraps very long text', async (layout) => {
    const name = 'Harborview Inn, conference center and annex';
    const locations = [{ ...lanternHotels.locations[0]!, name, building: 1_250_000_000, occupancy: LONG_TEXT.slice(0, 150) }];
    const sheet = (await readWorkbook((await onlyFile(withSchedule({ layout }, { locations }))).bytes)).worksheets[0]!;
    const { first, use, building, name: nameHeader } = COLUMNS[layout];
    const { cell } = tableIn(sheet, first);
    const widthOf = (header: string) => sheet.getColumn(cell(header, 1).col).width;
    expect(widthOf(nameHeader)).toBeGreaterThan(name.length);
    expect(widthOf(building)).toBeGreaterThan('$1,250,000,000'.length);
    expect(widthOf(use)).toBe(60);
    expect(cell(use, 1).alignment.wrapText).toBe(true);
  });

  it.each(SCHEDULE_LAYOUTS)('%s layout describes the line between two rows alike in both', async (layout) => {
    const sheet = (await readWorkbook((await onlyFile(withSchedule({ layout }))).bytes)).worksheets[0]!;
    const { headerRow } = tableIn(sheet, COLUMNS[layout].first);
    const totalRow = headerRow + lanternHotels.locations.length + 1;
    for (let row = headerRow; row < totalRow; row += 1) expect(sheet.getCell(row, 2).border.bottom).toEqual(sheet.getCell(row + 1, 2).border.top);
    expect(sheet.getCell(totalRow, 2).border.top).toMatchObject({ style: 'medium' });
  });
});

describe('schedule of values in other formats', () => {
  it('writes a CSV with quoted addresses, empty unknown cells and a total row', async () => {
    const file = await onlyFile(withSchedule({ format: 'csv', layout: 'broker_columns', filename: 'values.csv' }));
    expect(file.mime).toBe('text/csv');
    const lines = new TextDecoder().decode(file.bytes).split('\r\n');
    expect(lines[1]).toBe('Loc,Property Address,Bldg / Site,Use,Const.,Yr Blt,Roof,# Sty,Area (SF),Sprk,Alarm,Dist. to coast (mi),FEMA Zone,Bldg RCV,BPP / Contents,BI & EE,TIV');
    expect(lines[5]).toBe('4,"77 Falls Park Drive, Greenville, SC 29601",Reedy River Hotel,Hotel with restaurant,Fire resistive (ISO 6),1992,2017,5,61000,,Central station,,X,4400000,1000000,1500000,6900000');
    expect(lines[7]).toBe(',Total,,,,,,,,,,,,26600000,6250000,8750000,41600000');
    expect(lines).toContain(NOTICE);
  });

  it.each(SCHEDULE_LAYOUTS)('prints the %s layout as a PDF table over as many pages as it needs', async (layout) => {
    const locations = Array.from({ length: 40 }, (_, index) => ({ ...lanternHotels.locations[index % 5]!, name: `Hotel number ${index + 1}` }));
    const file = await onlyFile(withSchedule({ format: 'pdf', layout, filename: 'values.pdf' }, { locations }));
    const pages = await readPdf(file.bytes);
    expect(pages.length).toBeGreaterThan(1);
    expectCleanPages(pages);
    const text = pages.map((page) => page.text).join(' ');
    for (const { name } of locations) expect(text).toContain(name);
    expect(text).toContain('612 Congress Avenue');
    expect(text).toContain(money(sumOf(locations)));
    for (const page of pages.filter((candidate) => candidate.text.includes('Hotel number'))) expect(page.text).toMatch(/Construction|Const\./);
  });

  it('prints a wrong total in place of the sum', async () => {
    for (const format of ['csv', 'pdf'] as const) {
      const file = await onlyFile(withSchedule({ format, filename: `values.${format}`, printedTotal: 36_200_000 }));
      const text = format === 'pdf' ? await cleanText(file) : new TextDecoder().decode(file.bytes);
      expect(text.replace(/[$,]/g, '')).toContain('36200000');
      expect(text.replace(/[$,]/g, '')).not.toContain(String(TOTAL));
    }
  });
});

// ---- Supporting documents ---------------------------------------------------

describe('supporting documents', () => {
  const kinds: SupportingKind[] = ['protection_certificate', 'refrigeration_certificate', 'risk_control_letter', 'claim_status_letter', 'operations_supplement', 'dust_collection_report', 'broker_of_record_letter', 'valuation_memo'];

  it.each(kinds)('%s shows its issuer, date, subject and every block', async (kind) => {
    const file = await onlyFile(withDocument({ kind }));
    expect(file.docClass).toBe('supporting');
    const text = await cleanText(file);
    for (const part of ['Certificate of Sprinkler Inspection', 'Palmetto Fire Protection', 'October 22, 2026', 'Lantern Bay Hotels, LLC', 'We inspected and tested the systems listed below and found them in service.', 'Findings', 'System type', 'Wet pipe, full coverage', 'None open']) expect(text).toContain(part);
  });

  it.each(['protection_certificate', 'risk_control_letter', 'dust_collection_report'] as const)('%s continues on further pages', async (kind) => {
    const rows = Array.from({ length: 30 }, (_, index): [string, string] => [`Field ${index + 1}`, index % 6 === 0 ? LONG_TEXT.slice(0, 300) : 'Value']);
    const file = await onlyFile(withDocument({ kind, title: 'A long title that has to continue on a second line because it says more than most', blocks: [{ type: 'paragraph', text: LONG_TEXT }, { type: 'fields', rows }, { type: 'paragraph', text: 'The last line.' }] }));
    const text = await cleanText(file);
    for (const part of ['Sentence 90', 'Field 1 ', 'Field 30', 'The last line.']) expect(text).toContain(part);
  });
});

// ---- Whole packages ---------------------------------------------------------

describe('buildPackage and buildReply', () => {
  it('sends the broker email with files in a fixed order', async () => {
    const { scenarioId, email, files } = await buildPackage(lanternHotels);
    expect(scenarioId).toBe('lantern-hotels');
    expect(email).toEqual({
      from: 'danielle.fournier@harborstreetbrokers.example', fromName: 'Danielle Fournier', company: 'Harbor Street Brokers',
      to: 'submissions@tarnfield.example', ...lanternHotels.email,
    });
    expect(files.map((file) => [file.filename, file.docClass])).toEqual([
      ['application.pdf', 'application'], ['values.xlsx', 'schedule_of_values'], ['losses.pdf', 'loss_run'], ['certificate.pdf', 'supporting'],
    ]);
  });

  it('has no reply when the scenario has none', async () => {
    expect(await buildReply(lanternHotels)).toBeNull();
  });

  it('sends corrected documents as a reply to the first email', async () => {
    const locations = lanternHotels.locations.slice(0, 4);
    const reply = await buildReply({
      ...lanternHotels,
      reply: { body: 'Corrected files attached.', application: { ...lanternHotels.application!, filename: 'application 2.pdf' }, schedule: { format: 'csv', layout: 'standard', filename: 'values 2.csv' }, locations },
    });
    expect(reply!.email).toMatchObject({ subject: 'Re: Lantern Bay Hotels, 4/15 renewal', body: 'Corrected files attached.', to: 'submissions@tarnfield.example' });
    const [application, schedule] = reply!.files;
    const text = await cleanText(application!);
    expect(text).toContain('Revised');
    expect(text).toContain(money(sumOf(locations)));
    const csv = new TextDecoder().decode(schedule!.bytes);
    expect(csv).toContain('Statement of Values (revised)');
    expect(csv).not.toContain('Market Square Hotel');
  });

  it('produces the same bytes whenever it runs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-12-30T10:00:00Z');
    const first = await buildPackage(lanternHotels);
    vi.setSystemTime('2027-06-14T21:31:07Z');
    const second = await buildPackage(lanternHotels);
    expect(second).toEqual(first);
  });

  it('replaces characters the PDF fonts cannot print and keeps the rest', async () => {
    const insured = {
      ...lanternHotels.insured,
      legalName: 'Żółć & Søndergård “Grand” Hôtels – Übersee 東京, LLC 🏨',
      operations: 'Rooms from −5\u202f°C storage\u00a0areas to ½-acre gardens…\tTabs,\u200b zero-width spaces\r\nand line breaks. ≤ 3 floors → lift ✓ — ﬁne \u0007 text.',
    };
    const scenario: Scenario = { ...lanternHotels, insured, lossRuns: (['ledger', 'statement', 'compact'] as const).map((layout) => ({ ...lossRun, layout, filename: `${layout}.pdf` })) };
    const { files } = await buildPackage(scenario);
    for (const file of files.filter(({ mime }) => mime === 'application/pdf')) {
      const text = await cleanText(file);
      expect(text).toContain('Søndergård “Grand” Hôtels – Übersee');
    }
    const application = await cleanText(files[0]!);
    expect(application).toContain('½-acre gardens…');
    expect(application).toContain('zero-width spaces and line breaks.');
    // A spreadsheet can hold any character, so nothing is replaced there.
    expect((await readWorkbook(files[1]!.bytes)).worksheets[0]!.getCell('A2').value).toBe(insured.legalName);
  });

  it('shortens nothing important when names are very long', async () => {
    const insured = { ...lanternHotels.insured, legalName: 'Lantern Bay and Harborview Hospitality, Conference and Banqueting Holdings of the Southeastern United States, LLC' };
    const broker = { ...lanternHotels.broker, company: 'Harbor Street, Whitcombe, Prendergast and Associates Insurance Brokers' };
    for (const layout of ['tarnfield', 'agency', 'questionnaire'] as const) {
      const text = await cleanText(await onlyFile(withApplication({ layout }, { insured, broker })));
      expect(text).toContain(insured.legalName);
      expect(text).toContain(broker.company);
    }
  });
});

// ---- Random scenarios -------------------------------------------------------

const TEMPLATES: TemplateId[] = ['complete', 'missing_losses', 'value_mismatch', 'senior_authority', 'outside_appetite', 'open_claim'];
const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);
const DAY = 86_400_000;
const daysFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Days in the five years before the effective date, up to the latest valuation, for which no loss run speaks. */
function uncoveredDays({ coverage }: Scenario, lossRuns: readonly ScenarioLossRun[]): number {
  const start = Date.parse(coverage.effective.replace(/^\d{4}/, (year) => String(Number(year) - 5)));
  const end = Math.max(...lossRuns.map((run) => Date.parse(run.valuation)));
  let days = 0;
  for (let day = start; day < end; day += DAY) if (!lossRuns.some((run) => day >= Date.parse(run.from) && day < Date.parse(run.to))) days += 1;
  return days;
}

describe('randomScenario', () => {
  it('gives the same scenario for the same seed and different ones for others', () => {
    for (const template of TEMPLATES) {
      const scenarios = SEEDS.map((seed) => randomScenario(seed, template));
      expect(SEEDS.map((seed) => randomScenario(seed, template))).toEqual(scenarios);
      expect(new Set(scenarios.map(({ insured }) => insured.legalName)).size).toBeGreaterThan(55);
    }
    expect(randomScenario(1_798_594_200_000)).not.toEqual(randomScenario(1_798_594_200_001));
    expect(randomScenario(0.25)).not.toEqual(randomScenario(0.75));
  });

  it('varies the trade, the layouts and the outcome when no template is given', () => {
    const scenarios = SEEDS.map((seed) => randomScenario(seed));
    expect(new Set(scenarios.map(({ insured }) => insured.industry)).size).toBeGreaterThan(9);
    expect(new Set(scenarios.map(({ application }) => application!.layout)).size).toBe(3);
    expect(new Set(scenarios.map(({ schedule }) => `${schedule!.format} ${schedule!.layout}`)).size).toBeGreaterThan(6);
    expect(new Set(scenarios.flatMap(({ lossRuns }) => lossRuns.map(({ layout }) => layout))).size).toBe(3);
    expect(new Set(scenarios.map(({ expected }) => expected.action))).toEqual(new Set(['quote_review', 'request_information', 'consider_referral', 'consider_decline']));
  });

  it('tells the story of its template', () => {
    for (const seed of SEEDS) {
      const { complete, missing_losses, value_mismatch, senior_authority, outside_appetite, open_claim } =
        Object.fromEntries(TEMPLATES.map((template) => [template, randomScenario(seed, template)])) as Record<TemplateId, Scenario>;

      expect(complete.expected).toMatchObject({ action: 'quote_review', issueCodes: [] });
      expect(complete.reply).toBeUndefined();

      expect(missing_losses.expected.action).toBe('request_information');
      expect(missing_losses.expected.rulesTriggered).toContain('LH-01');
      expect(missing_losses.expected.afterReply).toMatchObject({ action: 'quote_review', issueCodes: [] });

      expect(value_mismatch.expected).toMatchObject({ action: 'request_information', afterReply: { issueCodes: [] } });
      expect(value_mismatch.expected.issueCodes).toContain('tiv_mismatch');

      expect(senior_authority.expected).toMatchObject({ action: 'consider_referral', issueCodes: [] });
      expect(senior_authority.expected.rulesTriggered).toContain('PR-01');

      expect(outside_appetite.expected).toMatchObject({ action: 'consider_decline', issueCodes: [] });
      expect(outside_appetite.expected.rulesTriggered.some((rule) => rule === 'AE-03' || rule === 'GL-03')).toBe(true);

      expect(open_claim.expected.action).toBe('consider_referral');
      expect(open_claim.expected.issueCodes).toContain('open_claim');
      expect(open_claim.expected.rulesTriggered).toContain('LH-05');
      expect(Boolean(open_claim.reply)).toBe(open_claim.expected.issueCodes.includes('open_claim_narrative_missing'));
    }
  });

  it.each(TEMPLATES)('%s: expected issues and rules follow from the documents', (template) => {
    for (const seed of SEEDS) {
      const scenario = randomScenario(seed, template);
      const { application, schedule, locations, lossRuns, supporting, email, reply, coverage, hazards, expected } = scenario;
      const total = sumOf(locations);
      const claims = lossRuns.flatMap((run) => run.claims);
      const open = claims.filter(({ status }) => status === 'Open');
      const declared = application!.printedTiv ?? total;
      const issue = (code: string) => expected.issueCodes.includes(code);
      const rule = (id: string) => expected.rulesTriggered.includes(id);

      expect(expected).toMatchObject({ tiv: total, locationCount: locations.length, claimCount: claims.length });
      expect(expected.facts).toMatchObject({ declared_tiv: declared, named_insured: scenario.insured.legalName, effective_date: coverage.effective });
      expect(expected.docClasses).toEqual((['application', 'schedule_of_values', ...lossRuns.map(() => 'loss_run'), ...supporting.map(() => 'supporting')]));

      expect(issue('tiv_mismatch')).toBe(Math.abs(declared - total) > total * 0.01);
      expect(issue('schedule_total_error')).toBe(schedule!.printedTotal !== undefined && schedule!.printedTotal !== total);
      expect(issue('location_count_mismatch')).toBe((application!.printedLocationCount ?? locations.length) !== locations.length);
      expect(issue('loss_runs_missing')).toBe(lossRuns.length === 0);
      expect(issue('loss_runs_incomplete')).toBe(lossRuns.length > 0 && uncoveredDays(scenario, lossRuns) > 60);
      expect(issue('open_claim_narrative_missing')).toBe(open.some(({ number }) => !JSON.stringify([email, supporting]).includes(number)));

      expect(rule('PR-01')).toBe(total > 20_000_000);
      expect(rule('CT-01')).toBe(locations.some(({ coastMiles }) => coastMiles !== undefined && coastMiles <= 25));
      expect(rule('PR-07')).toBe(locations.some(({ yearBuilt }) => yearBuilt < 1970));
      expect(rule('GL-01')).toBe(coverage.glOccurrence > 1_000_000 || coverage.glAggregate > 2_000_000);
      expect(rule('GL-02')).toBe(parseInt(hazards?.liquor_receipts_percent ?? '0', 10) > 25);
      expect(rule('LH-03')).toBe(claims.length > 3);
      expect(rule('LH-04')).toBe(claims.reduce((sum, { paid, reserved }) => sum + paid + reserved, 0) > 250_000);
      // These would change the story, so the generator must stay clear of them.
      for (const unwanted of ['AE-04', 'PR-02', 'PR-03', 'PR-04', 'PR-06', 'PR-08', 'PR-09', 'CT-02', 'LH-06']) expect(rule(unwanted)).toBe(false);

      const unresolved = expected.issueCodes.filter((code) => code !== 'open_claim');
      expect(Boolean(reply)).toBe(unresolved.length > 0);
      if (reply) {
        expect(expected.afterReply!.issueCodes.filter((code) => code !== 'open_claim')).toEqual([]);
        expect(uncoveredDays(scenario, [...lossRuns, ...(reply.lossRuns ?? [])])).toBeLessThanOrEqual(60);
        expect(reply.application?.printedTiv).toBeUndefined();
        expect(reply.schedule?.printedTotal).toBeUndefined();
      }
    }
  });

  it.each(TEMPLATES)('%s: dates, people and buildings are plausible', (template) => {
    for (const seed of SEEDS) {
      const { insured, broker, coverage, locations, lossRuns, reply, application } = randomScenario(seed, template);
      const lead = daysFrom(DEFAULT_RECEIVED_ON, coverage.effective);
      expect(lead).toBeGreaterThanOrEqual(45);
      expect(lead).toBeLessThanOrEqual(120);
      expect(application!.signedDate! < DEFAULT_RECEIVED_ON).toBe(true);
      expect(insured.contact).not.toBe(broker.contact);
      expect(insured.payroll / insured.employees).toBeGreaterThan(25_000);
      expect(insured.payroll / insured.employees).toBeLessThan(115_000);
      for (const run of [...lossRuns, ...(reply?.lossRuns ?? [])]) {
        expect(run.valuation < DEFAULT_RECEIVED_ON).toBe(true);
        for (const { date } of run.claims) expect(date >= run.from && date <= run.valuation && date < run.to).toBe(true);
      }
      for (const location of locations) {
        expect(Math.min(location.building, location.contents, location.businessIncome)).toBeGreaterThan(0);
        expect(location.roofYear ?? location.yearBuilt).toBeGreaterThanOrEqual(location.yearBuilt);
        expect(location.building / location.squareFeet).toBeGreaterThan(60);
        expect(location.building / location.squareFeet).toBeLessThan(420);
      }
      // The description names every city, except one the applicant forgot to declare.
      const declared = application!.printedLocationCount ?? locations.length;
      locations.forEach(({ city }, index) => expect(insured.operations.includes(city)).toBe(index < declared));
      if (/facilities in|clinics in|stores in|hotels in|restaurants in/i.test(insured.operations)) expect(locations.length).toBeGreaterThan(1);
    }
  });

  it('moves every date with the day of receipt, on any day of a leap year', () => {
    for (let day = Date.parse('2028-01-01'); day < Date.parse('2029-01-01'); day += DAY) {
      const receivedOn = new Date(day).toISOString().slice(0, 10);
      const { coverage, lossRuns, application } = randomScenario(day, undefined, receivedOn);
      const lead = daysFrom(receivedOn, coverage.effective);
      expect(lead).toBeGreaterThanOrEqual(45);
      expect(lead).toBeLessThanOrEqual(120);
      expect(coverage.expiration.slice(4)).toBe(coverage.effective.slice(4));
      for (const written of [application!.signedDate!, ...lossRuns.map(({ valuation }) => valuation)]) {
        expect(daysFrom(written, receivedOn)).toBeGreaterThan(0);
        expect(daysFrom(written, receivedOn)).toBeLessThan(35);
      }
    }
  });

  it.each(TEMPLATES)('%s: the files show what the scenario expects', async (template) => {
    for (const seed of [3, 14, 27]) {
      const scenario = randomScenario(seed, template);
      const sent = await buildPackage(scenario);
      const reply = await buildReply(scenario);
      expect(sent.files.map((file) => file.docClass)).toEqual(scenario.expected.docClasses);
      expect(new Set([...sent.files, ...(reply?.files ?? [])].map((file) => file.filename)).size).toBe(sent.files.length + (reply?.files.length ?? 0));

      const application = await cleanText(sent.files[0]!);
      expect(application).toContain(money(scenario.expected.facts.declared_tiv as number));
      expect(application).toContain(scenario.insured.operations);
      for (const file of [...sent.files.slice(1), ...(reply?.files ?? [])].filter(({ mime }) => mime === 'application/pdf')) await cleanText(file);
      for (const run of scenario.lossRuns) {
        const text = await cleanText(sent.files.find((file) => file.filename === run.filename)!);
        for (const { number, description } of run.claims) {
          expect(text).toContain(number);
          expect(text).toContain(description);
        }
      }
    }
  });
});
