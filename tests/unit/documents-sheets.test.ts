import ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { SheetCell } from '../../src/shared/domain';
import type { ExtractedTable, LoadedDocument } from '../../src/worker/contracts';
import { extractTables, groundQuote, parseDocument, refForSpan, searchDocument } from '../../src/worker/documents';

// ---- Building and reading files --------------------------------------------------------

type Content = string | number | boolean | Date | null;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Writes rows from the given row number down. */
function fill(sheet: ExcelJS.Worksheet, firstRow: number, rows: Content[][]): void {
  rows.forEach((row, r) => row.forEach((value, c) => {
    if (value !== null) sheet.getCell(firstRow + r, c + 1).value = value;
  }));
}

function format(sheet: ExcelJS.Worksheet, range: string, numFmt: string): void {
  const [from, to] = range.split(':').map((address) => sheet.getCell(address!));
  for (let r = Number(from!.row); r <= Number(to!.row); r += 1) for (let c = Number(from!.col); c <= Number(to!.col); c += 1) sheet.getCell(r, c).numFmt = numFmt;
}

async function openWorkbook(build: (workbook: ExcelJS.Workbook) => void): Promise<LoadedDocument> {
  const workbook = new ExcelJS.Workbook();
  build(workbook);
  return open('values.xlsx', new Uint8Array(await workbook.xlsx.writeBuffer()));
}

const openSheet = (rows: Content[][], adjust: (sheet: ExcelJS.Worksheet) => void = () => {}) =>
  openWorkbook((workbook) => {
    const sheet = workbook.addWorksheet('SOV');
    fill(sheet, 1, rows);
    adjust(sheet);
  });

const openCsv = (text: string, filename = 'values.csv') => open(filename, new TextEncoder().encode(text));

async function open(filename: string, bytes: Uint8Array): Promise<LoadedDocument> {
  const result = await parseDocument({ filename, bytes });
  if (!result.ok) throw new Error(`${filename}: ${result.message}`);
  return {
    parsed: result.doc,
    record: {
      id: 'doc-1', submissionId: 'sub-1', filename, mime: result.mime, kind: result.kind, bytes: bytes.length, sha256: '', receivedAt: '2026-12-28T09:00:00Z',
      source: 'original', messageId: null, classification: null, parseStatus: 'parsed', url: '',
    },
  };
}

function cellAt(doc: LoadedDocument, address: string, sheetIndex = 0): SheetCell {
  const cell = doc.parsed.sheets![sheetIndex]!.cells.find(({ a }) => a === address);
  if (!cell) throw new Error(`No cell ${address}`);
  return cell;
}

/** Every displayed cell stands in the text exactly where it says, and the text holds nothing else. */
function expectExactPlaces({ parsed: { text, sheets } }: LoadedDocument): void {
  const expected = sheets!.map(({ name, cells }) => {
    const lines = [`Sheet: ${name}`];
    for (const row of new Set(cells.map((cell) => cell.r))) {
      const shown = cells.filter((cell) => cell.r === row && cell.w);
      if (shown.length > 0) lines.push([`Row ${row}`, ...shown.map((cell) => `${cell.a.replace(/\d/g, '')}: ${cell.w}`)].join(' | '));
      for (const cell of shown) expect(text.slice(cell.start, cell.end)).toBe(cell.w);
    }
    return lines.join('\n');
  });
  expect(text).toBe(expected.join('\n\n'));
}

const headersOf = (table: ExtractedTable) => table.columns.map((column) => column.header);
const cellTexts = (table: ExtractedTable) => table.rows.map((row) => row.cells.map((cell) => cell?.text ?? null));
const totalTexts = (table: ExtractedTable) => table.totals?.cells.map((cell) => cell?.text ?? null);

// ---- A schedule as brokers send it -----------------------------------------------------

const buildSchedule = (workbook: ExcelJS.Workbook) => {
  const schedule = workbook.addWorksheet('SOV');
  schedule.mergeCells('A1:J1');
  fill(schedule, 1, [['Statement of values'], ['Insured: Delmar Print Works, LLC'], ['Valuation date', day('2026-12-01')]]);
  fill(schedule, 5, [
    ['Loc #', 'Location', 'Address', 'Year built', 'Building', 'Contents', 'Business income', 'Total', 'Sprinklered share', 'Last inspected'],
    [1, 'Dayton', '1180 Webster Street, Dayton, OH 45404', 1987, 4_100_000, 2_200_000, 900_000, null, 1, day('2026-06-14')],
    [2, 'Toledo', '455 Matzinger Road, Toledo, OH 43612', 1994, 3_500_000, 1_900_000, 700_000, null, 0.65, day('2026-05-02')],
    [3, 'Akron', '900 Triplett Boulevard, Akron, OH 44306', 2003, 2_900_000, 1_600_000, 600_000, null, 1, day('2026-07-21')],
    [null, 'Total'],
  ]);
  [7_200_000, 6_100_000, 5_100_000].forEach((result, index) => (schedule.getCell(6 + index, 8).value = { formula: `SUM(E${6 + index}:G${6 + index})`, result }));
  Object.entries({ E: 10_500_000, F: 5_700_000, G: 2_200_000, H: 18_400_000 }).forEach(([column, result]) => (schedule.getCell(`${column}9`).value = { formula: `SUM(${column}6:${column}8)`, result }));
  schedule.getCell('A11').value = 'Values are replacement cost and were reviewed by the insured on December 1, 2026.';
  format(schedule, 'B3:B3', 'mm/dd/yyyy');
  format(schedule, 'E6:H9', '$#,##0');
  format(schedule, 'I6:I8', '0%');
  format(schedule, 'J6:J8', 'mm-dd-yy');
  schedule.getRow(5).font = { bold: true };
  schedule.getColumn(3).width = 42;

  const contacts = workbook.addWorksheet('Contacts');
  fill(contacts, 1, [['Name', 'Phone', 'Employees'], ['Maria Ostrom', '(937) 555-0117', 140]]);

  const calculation = workbook.addWorksheet('Calc', { state: 'hidden' });
  calculation.getCell('A1').value = 0.0825;
  calculation.getCell('A1').numFmt = '0.00%';
  calculation.getCell('B1').value = { formula: 'A1/0', result: { error: '#DIV/0!' } };
  calculation.getCell('C1').value = { formula: 'A1*2' };
  calculation.getCell('D1').value = { richText: [{ text: 'Rich ' }, { text: 'text', font: { bold: true } }] };
  calculation.getCell('E1').value = 'Line one\nline two';
  calculation.getCell('F1').value = true;
  calculation.getRow(1).hidden = true;
};

let schedule: LoadedDocument;

beforeAll(async () => {
  schedule = await openWorkbook(buildSchedule);
});

describe('reading a workbook', () => {
  it('writes one line per row, with the values as Excel shows them', () => {
    const lines = schedule.parsed.text.split('\n');
    expect(lines.slice(0, 4)).toEqual(['Sheet: SOV', 'Row 1 | A: Statement of values', 'Row 2 | A: Insured: Delmar Print Works, LLC', 'Row 3 | A: Valuation date | B: 12/01/2026']);
    expect(lines[6]).toBe('Row 7 | A: 2 | B: Toledo | C: 455 Matzinger Road, Toledo, OH 43612 | D: 1994 | E: $3,500,000 | F: $1,900,000 | G: $700,000 | H: $6,100,000 | I: 65% | J: 5/2/2026');
    expect(lines).toContain('Sheet: Contacts');
    expect(lines.at(-1)).toBe('Row 1 | A: 8.25% | B: #DIV/0! | D: Rich text | E: Line one line two | F: TRUE');
  });

  it('gives every cell its exact offsets', () => expectExactPlaces(schedule));

  it('keeps raw values, formulas and formatting', () => {
    expect(cellAt(schedule, 'E6')).toMatchObject({ r: 6, c: 5, v: 4_100_000, w: '$4,100,000' });
    expect(cellAt(schedule, 'H9')).toMatchObject({ v: 18_400_000, w: '$18,400,000', f: 'SUM(H6:H8)' });
    expect(cellAt(schedule, 'I7')).toMatchObject({ v: 0.65, w: '65%' });
    expect(cellAt(schedule, 'J7')).toMatchObject({ v: '2026-05-02', w: '5/2/2026' });
    expect(cellAt(schedule, 'B5').bold).toBe(true);
    expect(cellAt(schedule, 'B6').bold).toBeUndefined();
    expect(cellAt(schedule, 'F1', 2)).toMatchObject({ v: true, w: 'TRUE' });
    expect(cellAt(schedule, 'B1', 2)).toMatchObject({ v: null, w: '#DIV/0!' });
    expect(schedule.parsed.sheets![0]).toMatchObject({ name: 'SOV', rowCount: 11, colCount: 10, merges: ['A1:J1'] });
    expect(schedule.parsed.sheets![0]!.colWidths![2]).toBe(42);
  });

  it('warns about everything a reader of the open workbook would not see', () => {
    expect(schedule.parsed).toMatchObject({
      quality: 'native',
      warnings: [
        "Sheet 'Calc' is hidden in the workbook. Its values were read.",
        "Sheet 'Calc' has hidden rows: 1. Their values were read.",
        "Sheet 'Calc' shows an error instead of a value in B1.",
        "Sheet 'Calc' has formulas without a saved result in C1. Open the workbook in Excel, save it and send it again.",
      ],
    });
  });

  it.each([
    ['#,##0.00', 1234.5, '1,234.50'],
    ['"$"#,##0_);("$"#,##0)', -2500, '($2,500)'],
    ['_($* #,##0_);_($* (#,##0);_($* "-"??_);_(@_)', 84_250, '$84,250'],
    ['_($* #,##0_);_($* (#,##0);_($* "-"??_);_(@_)', 0, '$-'],
    ['0.0%', 0.284, '28.4%'],
    ['0.0,,"M"', 18_400_000, '18.4M'],
    ['00000', 1085, '01085'],
    ['General', 0.1 + 0.2, '0.3'],
  ])('shows %s as Excel does', async (numFmt, value, shown) => {
    const doc = await openSheet([[value]], (sheet) => (sheet.getCell('A1').numFmt = numFmt));
    expect(cellAt(doc, 'A1')).toMatchObject({ v: value, w: shown });
  });

  it.each([
    ['d-mmm-yy', '1-Mar-27'],
    ['mmmm d, yyyy', 'March 1, 2027'],
    ['yyyy-mm-dd', '2027-03-01'],
  ])('shows dates as %s', async (numFmt, shown) => {
    const doc = await openSheet([[day('2027-03-01')]], (sheet) => (sheet.getCell('A1').numFmt = numFmt));
    expect(cellAt(doc, 'A1')).toMatchObject({ v: '2027-03-01', w: shown });
  });
});

describe('tables in a workbook', () => {
  it('finds the header below title rows and leaves out the note', () => {
    const [table, contacts, ...others] = extractTables(schedule);
    expect(others).toEqual([]);
    expect(table).toMatchObject({ docId: 'doc-1', title: 'Statement of values', where: "Sheet 'SOV', rows 6 to 8" });
    expect(headersOf(table!)).toEqual(['Loc #', 'Location', 'Address', 'Year built', 'Building', 'Contents', 'Business income', 'Total', 'Sprinklered share', 'Last inspected']);
    expect(table!.columns.map((column) => column.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(table!.rows.map((row) => row.cells[1]!.text)).toEqual(['Dayton', 'Toledo', 'Akron']);
    expect(table!.rows[1]!.cells.map((cell) => cell!.value)).toEqual([2, 'Toledo', '455 Matzinger Road, Toledo, OH 43612', 1994, 3_500_000, 1_900_000, 700_000, 6_100_000, 0.65, '2026-05-02']);
    expect(totalTexts(table!)).toEqual([null, 'Total', null, null, '$10,500,000', '$5,700,000', '$2,200,000', '$18,400,000', null, null]);
    expect(contacts).toMatchObject({ where: "Sheet 'Contacts', row 2", totals: null });
  });

  it('points every cell and row at its place in the sheet', () => {
    const [table] = extractTables(schedule);
    for (const row of [...table!.rows, table!.totals!]) {
      for (const cell of row.cells) {
        if (!cell) continue;
        expect(cell.ref.quote).toBe(cell.text);
        expect(schedule.parsed.text.slice(cell.ref.start, cell.ref.end)).toBe(cell.text);
        expect(cellAt(schedule, cell.ref.cell!).w).toBe(cell.text);
      }
    }
    expect(table!.rows[0]!.cells[4]!.ref).toMatchObject({ kind: 'xlsx', filename: 'values.xlsx', sheet: 'SOV', cell: 'E6', row: 6 });
    expect(table!.rows[2]!.ref).toMatchObject({ sheet: 'SOV', cell: 'A8:J8', row: 8, quote: expect.stringMatching(/^Row 8 \| A: 3 \| B: Akron .* \| J: 7\/21\/2026$/) });
    expect(table!.totals!.ref).toMatchObject({ cell: 'B9:H9', row: 9 });
  });

  it('separates two tables on one sheet', async () => {
    const doc = await openSheet([
      ['Buildings'], ['Location', 'Building', 'Contents'], ['Dayton', 4_100_000, 2_200_000], ['Toledo', 3_500_000, 1_900_000], [], [],
      ['Losses'], ['Claim', 'Date of loss', 'Paid'], ['CLM-20417', day('2024-05-03'), 84_250],
    ]);
    const tables = extractTables(doc);
    expect(tables.map((table) => [table.title, table.where, table.rows.length])).toEqual([['Buildings', "Sheet 'SOV', rows 3 to 4", 2], ['Losses', "Sheet 'SOV', row 9", 1]]);
    expect(tables[1]!.rows[0]!.cells.map((cell) => cell!.value)).toEqual(['CLM-20417', '2024-05-03', 84_250]);
  });

  it('reads a location that is merged over several rows for each of them', async () => {
    const doc = await openSheet([['Location', 'Building', 'Value'], ['Dayton', 'Plant', 4_100_000], [null, 'Warehouse', 900_000], ['Toledo', 'Plant', 3_500_000]], (sheet) => sheet.mergeCells('A2:A3'));
    const [table] = extractTables(doc);
    expect(cellTexts(table!)).toEqual([['Dayton', 'Plant', '4100000'], ['Dayton', 'Warehouse', '900000'], ['Toledo', 'Plant', '3500000']]);
    expect(table!.rows[1]!.cells[0]!.ref.cell).toBe('A2');
  });

  it('skips subtotals and takes the last total for the whole table', async () => {
    const [table] = extractTables(await openSheet([
      ['State', 'Location', 'Building'], ['Ohio', 'Dayton', 4_100_000], ['Ohio', 'Toledo', 3_500_000], ['Ohio total', null, 7_600_000], ['Maine', 'Portland', 2_400_000], ['Maine total', null, 2_400_000], ['Grand total', null, 10_000_000],
    ]));
    expect(table!.rows.map((row) => row.cells[1]!.text)).toEqual(['Dayton', 'Toledo', 'Portland']);
    expect(totalTexts(table!)).toEqual(['Grand total', null, '10000000']);
  });

  it('has no total when the last one only covers a part', async () => {
    const [table] = extractTables(await openSheet([['State', 'Location', 'Building'], ['Ohio', 'Dayton', 4_100_000], ['Ohio', 'Toledo', 3_500_000], ['Ohio total', null, 7_600_000], ['Maine', 'Portland', 2_400_000]]));
    expect(table!.rows).toHaveLength(3);
    expect(table!.totals).toBeNull();
  });

  it('takes an unlabeled sum below the values for the total', async () => {
    const [table] = extractTables(await openSheet([['Location', 'Building', 'Contents'], ['Dayton', 4_100_000, 2_200_000], ['Toledo', 3_500_000, 1_900_000], [null, 7_600_000, 4_100_000]]));
    expect(table!.rows).toHaveLength(2);
    expect(totalTexts(table!)).toEqual([null, '7600000', '4100000']);
  });

  it('takes a location called Total Wine for a location', async () => {
    const [table] = extractTables(await openSheet([['Location', 'Building', 'Contents'], ['Total Wine & More', 4_100_000, 2_200_000], ['Toledo', 3_500_000, 1_900_000], ['Total', 7_600_000, 4_100_000]]));
    expect(table!.rows.map((row) => row.cells[0]!.text)).toEqual(['Total Wine & More', 'Toledo']);
    expect(totalTexts(table!)).toEqual(['Total', '7600000', '4100000']);
  });

  it('adds the group heading to columns that would have the same name', async () => {
    const [table] = extractTables(await openSheet([[null, 'Building', null, 'Contents', null], ['Location', 'Limit', 'Rate', 'Limit', 'Rate'], ['Dayton', 4_100_000, 0.2, 2_200_000, 0.3], ['Toledo', 3_500_000, 0.2, 1_900_000, 0.3]]));
    expect(headersOf(table!)).toEqual(['Location', 'Building Limit', 'Building Rate', 'Contents Limit', 'Contents Rate']);
  });

  it('does not take labels and values for a table', async () => {
    expect(extractTables(await openSheet([['Named insured', 'Delmar Print Works, LLC'], ['Effective date', day('2027-03-01')], ['Total insured value', 18_400_000]]))).toEqual([]);
  });
});

describe('finding a value in a workbook', () => {
  it.each<[quote: string, nearLabel: string | string[] | undefined, cell: string, found: string]>([
    ['$4,100,000', undefined, 'E6', '$4,100,000'],
    ['4100000', undefined, 'E6', '$4,100,000'],
    ['$18.4 million', undefined, 'H9', '$18,400,000'],
    ['0.65', undefined, 'I7', '65%'],
    ['2026-05-02', undefined, 'J7', '5/2/2026'],
    ['100%', 'Dayton', 'I6', '100%'],
    ['100%', 'Akron', 'I8', '100%'],
    ['100%', ['Sprinklered share', 'Akron'], 'I8', '100%'],
    ['$2,200,000', 'Contents', 'F6', '$2,200,000'],
    ['$2,200,000', ['Business income', 'Total'], 'G9', '$2,200,000'],
    ['toledo', undefined, 'B7', 'Toledo'],
    ['Line one line two', undefined, 'E1', 'Line one line two'],
    ['Row 7 | A: 2 | B: Toledo', undefined, 'A7:B7', '2 | B: Toledo'],
  ])('finds %s near %s in %s', (quote, nearLabel, cell, found) => {
    const ref = groundQuote(schedule, quote, { nearLabel });
    expect(ref).toMatchObject({ cell, quote: found });
    expect(schedule.parsed.text.slice(ref!.start, ref!.end)).toBe(found);
    expect(ref!.page).toBeUndefined();
  });

  it.each(['$4,100,001', '100,000', 'Cincinnati', 'Row 7', 'E:'])('gives nothing for %s', (quote) => {
    expect(groundQuote(schedule, quote)).toBeNull();
  });

  it('finds one of thousands of equal values by its row', async () => {
    const rows = Array.from({ length: 4_900 }, (_, index) => `Site ${index + 1},Fire,${(index + 1) * 10_000},OH`);
    const doc = await openCsv(['Site,Line of business,Building,State', ...rows].join('\n'));
    expect(groundQuote(doc, 'Fire', { nearLabel: ['Line of business', 'Site 4711'] })).toMatchObject({ cell: 'B4712', row: 4712 });
    expect(searchDocument(doc, 'site 4711', 1)[0]).toMatchObject({ ref: { row: 4712 }, text: 'Site: Site 4711 | Line of business: Fire | Building: 47110000 | State: OH' });
  });

  it('gives the range of cells for a longer passage', () => {
    const [first, last] = [cellAt(schedule, 'B6'), cellAt(schedule, 'C7')];
    expect(refForSpan(schedule, first.start!, last.end!)).toMatchObject({ sheet: 'SOV', cell: 'A6:J7' });
  });

  it('shows found rows with their headings', () => {
    const [hit] = searchDocument(schedule, 'Matzinger Road');
    expect(hit!.ref).toMatchObject({ sheet: 'SOV', row: 7 });
    expect(hit!.text).toMatch(/^Loc #: 2 \| Location: Toledo \| Address: 455 Matzinger Road, Toledo, OH 43612 \| Year built: 1994 \| Building: \$3,500,000/);
  });
});

describe('CSV files', () => {
  it('reads quoted commas, quotation marks and line breaks', async () => {
    const doc = await openCsv('Location,Address,Building,Contents\r\n"Dayton","1180 Webster Street, Dayton, OH 45404","$4,100,000",2200000\r\n"Toledo ""North""","455 Matzinger Road\r\nSuite 4","$3,500,000",1900000\r\nTotal,,"$7,600,000",4100000\r\n', 'locations.csv');
    expect(doc.parsed.text).toBe([
      'Sheet: locations', 'Row 1 | A: Location | B: Address | C: Building | D: Contents',
      'Row 2 | A: Dayton | B: 1180 Webster Street, Dayton, OH 45404 | C: $4,100,000 | D: 2200000',
      'Row 3 | A: Toledo "North" | B: 455 Matzinger Road Suite 4 | C: $3,500,000 | D: 1900000', 'Row 4 | A: Total | C: $7,600,000 | D: 4100000',
    ].join('\n'));
    expectExactPlaces(doc);
    expect(doc.parsed.warnings).toEqual([]);
    expect(cellAt(doc, 'C2')).toMatchObject({ v: 4_100_000, w: '$4,100,000' });

    const [table] = extractTables(doc);
    expect(table!.rows[1]!.cells.map((cell) => cell!.value)).toEqual(['Toledo "North"', '455 Matzinger Road Suite 4', 3_500_000, 1_900_000]);
    expect(totalTexts(table!)).toEqual(['Total', null, '$7,600,000', '4100000']);
    expect(groundQuote(doc, '1180 Webster Street, Dayton, OH')).toMatchObject({ kind: 'csv', sheet: 'locations', cell: 'B2' });
  });

  it.each([
    ['semicolons', 'Location;Building\nDayton;4,100,000\nToledo;3,500,000\n'],
    ['tabs', 'Location\tBuilding\nDayton\t4,100,000\nToledo\t3,500,000\n'],
    ['bars', 'Location|Building\nDayton|4,100,000\nToledo|3,500,000\n'],
    ['a declared separator', 'sep=;\nLocation;Building\nDayton;4,100,000\n'],
    ['quoted commas', '"Location","Building"\n"Dayton","4,100,000"\n'],
  ])('recognizes %s', async (_, text) => {
    const { cells } = (await openCsv(text)).parsed.sheets![0]!;
    expect(cells.slice(0, 4).map((cell) => cell.w)).toEqual(['Location', 'Building', 'Dayton', '4,100,000']);
    expect(cells[3]).toMatchObject({ c: 2, v: 4_100_000 });
  });

  it('keeps row numbers as a spreadsheet would show them', async () => {
    const doc = await openCsv('Statement of values\n\nLocation,Building,Contents\nDayton,4100000,2200000\n');
    expect(doc.parsed.text).toContain('Row 3 | A: Location');
    expect(extractTables(doc)[0]).toMatchObject({ title: 'Statement of values', where: "Sheet 'values', row 4" });
  });

  it('leaves identifiers with leading zeros as they are', async () => {
    const doc = await openCsv('Location,ZIP,Building\nAgawam,01001,4100000\n');
    expect(cellAt(doc, 'B2')).toMatchObject({ v: '01001', w: '01001' });
  });

  it('reads the older Windows encoding', async () => {
    const doc = await open('values.csv', Uint8Array.from('Location,Occupancy\nDayton,Café\n', (character) => character.charCodeAt(0)));
    expect(cellAt(doc, 'B2').w).toBe('Café');
  });

  it('is not thrown off by a stray quotation mark', async () => {
    const doc = await openCsv('Location,Remarks,Building\nDayton,"12 inch pipe,4100000\nToledo,none,3500000\n');
    expect(cellAt(doc, 'C3').v).toBe(3_500_000);
    expect(doc.parsed.warnings).toEqual([expect.stringContaining('never closed')]);
    expectExactPlaces(doc);
  });
});
