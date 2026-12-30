import { zlibSync } from 'fflate';
import { PDFDocument, StandardFonts, TextRenderingMode, degrees, rgb, setTextRenderingMode, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import type { BBox, DocumentRecord, ParsedDocument, SourceRef } from '../../src/shared/domain';
import type { DocumentsModule, ExtractedTable, LoadedDocument, OcrLayer } from '../../src/worker/contracts';
import * as documents from '../../src/worker/documents';

// The annotation makes the compiler check the module against its contract.
const { extractTables, groundQuote, parseDocument, parseEmail, refForSpan, searchDocument, sha256Hex }: DocumentsModule = documents;

// ---- Drawing documents -------------------------------------------------------------

interface Pen {
  pdf: PDFDocument;
  regular: PDFFont;
  bold: PDFFont;
  /** Draws a line of text with its baseline `y` points above the bottom of the page. */
  write(page: PDFPage, text: string, x: number, y: number, options?: { size?: number; font?: PDFFont }): void;
}

const LETTER: [number, number] = [612, 792];
const LANDSCAPE: [number, number] = [792, 612];

async function draw(content: (pen: Pen) => void | Promise<void>): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const write: Pen['write'] = (page, text, x, y, { size = 9, font = regular } = {}) => page.drawText(text, { x, y, size, font });
  await content({ pdf, regular, bold, write });
  return pdf.save();
}

/** Width in points, from the font itself. */
async function widthOf(text: string, size: number, font: StandardFonts = StandardFonts.Helvetica): Promise<number> {
  const pdf = await PDFDocument.create();
  return (await pdf.embedFont(font)).widthOfTextAtSize(text, size);
}

function wrap(font: PDFFont, text: string, size: number, width: number): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (font.widthOfTextAtSize(longer, size) <= width || lines.at(-1) === '') lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

interface Column {
  heading: string;
  width: number;
  align?: 'right';
}

interface TableStyle {
  y: number;
  valign?: 'top' | 'middle' | 'bottom';
  padding?: number;
  withHeading?: boolean;
}

/** Draws a table with wrapped cells and gives the height at which it ends. */
function drawTable({ regular, bold }: Pen, page: PDFPage, columns: Column[], rows: string[][], { y, valign = 'top', padding = 4, withHeading = true }: TableStyle): number {
  const size = 8.5;
  const leading = 10.2;
  let top = y;
  const row = (cells: string[], font: PDFFont) => {
    const wrapped = cells.map((text, index) => (text ? wrap(font, text, size, columns[index]!.width - 2 * padding) : []));
    const lines = Math.max(...wrapped.map((cell) => cell.length));
    let x = 40;
    wrapped.forEach((cell, index) => {
      const { width, align } = columns[index]!;
      const spare = (lines - cell.length) * leading * { top: 0, middle: 0.5, bottom: 1 }[valign];
      cell.forEach((text, line) => {
        const start = align === 'right' ? x + width - padding - font.widthOfTextAtSize(text, size) : x + padding;
        page.drawText(text, { x: start, y: top - padding - 7.2 - spare - line * leading, size, font });
      });
      x += width;
    });
    top -= lines * leading + 2 * padding;
  };
  if (withHeading) row(columns.map((column) => column.heading), bold);
  for (const cells of rows) row(cells, regular);
  return top;
}

/** Labels beside values, in two columns, with one amount that appears three times. */
const labelValueForm = () => draw(({ pdf, regular, bold, write }) => {
  const page = pdf.addPage(LETTER);
  write(page, 'Commercial insurance application', 48, 736, { size: 16, font: bold });
  const rows = [
    ['Named insured', 'Delmar Print Works, LLC', 'Entity type', 'Limited liability company'],
    ['Proposed effective date', '03/01/2027', 'Proposed expiration date', '03/01/2028'],
    ['Total insured value', '$18,400,000', 'Number of locations', '3'],
    ['Property deductible', '$25,000', 'Liability deductible', '$25,000'],
    ['Requested blanket limit', '$18,400,000', 'Annual revenue', '$24,600,000'],
  ];
  rows.forEach((row, index) => row.forEach((text, column) => write(page, text, [48, 170, 340, 470][column]!, 700 - index * 20, { font: column % 2 ? bold : regular })));
  const operations = 'Delmar Print Works prints packaging, catalogs and labels for regional food brands. The company runs two sheet-fed presses, stores paper below 12 feet and keeps solvents in listed cabinets. The insured declares a value of $18,400,000 for all locations.';
  wrap(regular, operations, 9.5, 516).forEach((line, index) => write(page, line, 48, 560 - index * 13, { size: 9.5 }));
  page.drawText('TF-100 (2026)', { x: 24, y: 60, size: 6, font: regular, rotate: degrees(90) });
});

/** Labels above values in ruled boxes. Some values nearly touch the next box. */
const boxedForm = () => draw(({ pdf, bold, write }) => {
  const page = pdf.addPage(LETTER);
  const box = (x: number, y: number, width: number, label: string, ...lines: string[]) => {
    page.drawRectangle({ x, y, width, height: 36, borderColor: rgb(0.3, 0.3, 0.3), borderWidth: 0.6 });
    write(page, label, x + 3, y + 28, { size: 6 });
    lines.forEach((line, index) => write(page, line, x + 3, y + 16 - index * 11, { font: bold }));
  };
  write(page, 'PROPERTY APPLICATION', 36, 750, { size: 13, font: bold });
  box(36, 700, 270, 'NAMED INSURED', 'Orrin Cold Storage, Inc.');
  box(306, 700, 135, 'PROPOSED EFFECTIVE DATE', '04/01/2027');
  box(441, 700, 135, 'PROPOSED EXPIRATION DATE', '04/01/2028');
  box(36, 664, 270, 'MAILING ADDRESS', '2250 Harrison Avenue, Suite 1400,', 'Rockford, IL 61104');
  box(306, 664, 270, 'PRODUCER', 'Pike & Alder Insurance Services', 'Chicago, IL');
  box(36, 628, 92, 'POLICY NUMBER', 'NL-4410982-XY-27');
  box(128, 628, 92, 'PHONE', '(815) 555-0142 x77');
  box(220, 628, 92, 'TOTAL INSURED VALUE', '$14,200,000');
});

const CLAIM_COLUMNS: Column[] = [
  { heading: 'Claim number', width: 78 }, { heading: 'Date of loss', width: 66 }, { heading: 'Line of business', width: 84 }, { heading: 'Description', width: 178 },
  { heading: 'Paid', width: 66, align: 'right' }, { heading: 'Reserved', width: 66, align: 'right' }, { heading: 'Total incurred', width: 74, align: 'right' }, { heading: 'Status', width: 54 },
];
const CLAIMS = [
  ['CLM-20417', '05/03/2024', 'Property', 'Water damage from a sprinkler line leak in the press room, stock and one digital press replaced', '$84,250', '$0', '$84,250', 'Closed'],
  ['CLM-20988', '11/19/2025', 'General Liability', 'Visitor slipped on wet floor', '$6,100', '$12,500', '$18,600', 'Open'],
  ['CLM-21544', '02/08/2026', 'Property', 'Hail damage to roof membrane and two rooftop units', '$40,300', '$0', '$40,300', 'Closed'],
];
const CLAIM_TOTAL = ['Total (3 claims)', '', '', '', '$130,650', '$12,500', '$143,150', ''];

const claimsReport = (valign: TableStyle['valign'] = 'top') => draw((pen) => {
  const page = pen.pdf.addPage(LANDSCAPE);
  pen.write(page, 'Loss run report', 40, 570, { size: 15, font: pen.bold });
  pen.write(page, 'Carrier: Beacon Mutual Insurance Company', 40, 552);
  pen.write(page, 'Valuation date: 12/05/2026', 420, 552);
  pen.write(page, 'Policy period 03/01/2024 to 03/01/2027', 40, 530, { size: 10, font: pen.bold });
  const end = drawTable(pen, page, CLAIM_COLUMNS, [...CLAIMS, CLAIM_TOTAL], { y: 518, valign });
  pen.write(page, 'Prepared for underwriting use. Amounts are valued as of the date above.', 40, end - 24, { size: 8 });
});

/** A gray picture, written as a PNG by hand. */
function embedPicture(pdf: PDFDocument): Promise<PDFImage> {
  const [width, height] = [85, 110];
  const chunk = (name: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
    let crc = ~0;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    checksum.writeUInt32BE(~crc >>> 0);
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const pixels = new Uint8Array((width + 1) * height).map((_, index) => (index % (width + 1) === 0 ? 0 : 200 + (index % 40)));
  return pdf.embedPng(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', zlibSync(pixels)), chunk('IEND', new Uint8Array())]));
}

/** `pages` says for each page whether it is typed or scanned. */
const partlyScanned = (...pages: Array<'typed' | 'scanned'>) => draw(async ({ pdf, write }) => {
  const picture = await embedPicture(pdf);
  for (const [index, kind] of pages.entries()) {
    const page = pdf.addPage(LETTER);
    if (kind === 'typed') write(page, `Page ${index + 1} of the application was typed on a computer.`, 72, 700);
    else page.drawImage(picture, { x: 0, y: 0, width: 612, height: 792 });
  }
});

const recognized = (page: number): OcrLayer['pages'][number] => ({
  page, width: 612, height: 792,
  lines: [
    { text: 'Loss Run', bbox: [0.1, 0.05, 0.3, 0.07], confidence: 0.96 },
    { text: 'Claim Date of loss Paid Status', bbox: [0.1, 0.12, 0.82, 0.135], confidence: 0.94, segments: [
      { text: 'Claim', bbox: [0.1, 0.12, 0.16, 0.135] }, { text: 'Date of loss', bbox: [0.3, 0.12, 0.42, 0.135] }, { text: 'Paid', bbox: [0.6, 0.12, 0.64, 0.135] }, { text: 'Status', bbox: [0.75, 0.12, 0.82, 0.135] },
    ] },
    { text: 'eee', bbox: [0.1, 0.14, 0.9, 0.142], confidence: 0.22 },
    { text: '|', bbox: [0.92, 0.1, 0.93, 0.2], confidence: 0.88 },
    // Recognized as two lines, although they stand side by side.
    { text: 'SH-25-09917 09/16/2025', bbox: [0.1, 0.15, 0.42, 0.165], confidence: 0.91, segments: [{ text: 'SH-25-09917', bbox: [0.1, 0.15, 0.24, 0.165] }, { text: '09/16/2025', bbox: [0.3, 0.15, 0.42, 0.165] }] },
    { text: '$92,400 Open', bbox: [0.56, 0.151, 0.8, 0.166], confidence: 0.9, segments: [{ text: '$92,400', bbox: [0.56, 0.151, 0.64, 0.166] }, { text: 'Open', bbox: [0.75, 0.151, 0.8, 0.166] }] },
    { text: 'SH-23-04402 11/05/2023 $7,800 Closed', bbox: [0.1, 0.18, 0.82, 0.195], confidence: 0.9, segments: [
      { text: 'SH-23-04402', bbox: [0.1, 0.18, 0.24, 0.195] }, { text: '11/05/2023', bbox: [0.3, 0.18, 0.42, 0.195] }, { text: '$7,800', bbox: [0.57, 0.18, 0.64, 0.195] }, { text: 'Closed', bbox: [0.75, 0.18, 0.82, 0.195] },
    ] },
  ],
});

// ---- Reading documents ---------------------------------------------------------------

async function open(filename: string, bytes: Uint8Array, ocr?: OcrLayer): Promise<LoadedDocument> {
  const result = await parseDocument({ filename, bytes, ocr });
  if (!result.ok) throw new Error(`${filename}: ${result.message}`);
  return load(filename, result.doc, result.kind);
}

function load(filename: string, parsed: ParsedDocument, kind: DocumentRecord['kind']): LoadedDocument {
  const record: DocumentRecord = {
    id: `doc-${filename}`, submissionId: 'sub-1', filename, mime: 'application/pdf', kind, bytes: 0, sha256: '', receivedAt: '2026-12-28T09:00:00Z',
    source: 'original', messageId: null, classification: null, parseStatus: 'parsed', url: '',
  };
  return { record, parsed };
}

const linesOf = (doc: LoadedDocument) => doc.parsed.lines!.map((line) => line.text);

/** Checks the promise that all evidence rests on: every offset gives back exactly its text, and every box lies on the page. */
function expectExactPlaces({ parsed: { text, lines, pages } }: LoadedDocument): void {
  const expectBox = ([x0, y0, x1, y1]: BBox) => {
    expect(x0).toBeGreaterThanOrEqual(0);
    expect(y0).toBeGreaterThanOrEqual(0);
    expect(x1).toBeLessThanOrEqual(1);
    expect(y1).toBeLessThanOrEqual(1);
    expect(x1).toBeGreaterThan(x0);
    expect(y1).toBeGreaterThan(y0);
  };
  expect(lines!.length).toBeGreaterThan(0);
  expect(new Set(lines!.map((line) => line.id)).size).toBe(lines!.length);
  let end = -1;
  for (const line of lines!) {
    expect(text.slice(line.start, line.end)).toBe(line.text);
    expect(line.start).toBeGreaterThan(end);
    expect(pages!.map((page) => page.page)).toContain(line.page);
    expectBox(line.bbox!);
    expect(line.segments!.map((segment) => segment.text).join('   ')).toBe(line.text);
    for (const segment of line.segments!) {
      expect(text.slice(segment.start, segment.end)).toBe(segment.text);
      expectBox(segment.bbox);
    }
    end = line.end;
  }
  expect(lines!.reduce((rest, line) => rest - line.text.length, text.length)).toBe(text.replace(/[^\n\f]/g, '').length);
}

function expectRef(doc: LoadedDocument, ref: SourceRef | null, quote: string): SourceRef {
  expect(ref).not.toBeNull();
  expect(ref!.quote).toBe(quote);
  expect(ref).toMatchObject({ docId: doc.record.id, filename: doc.record.filename, kind: 'pdf' });
  if (ref!.start !== undefined) expect(doc.parsed.text.slice(ref!.start, ref!.end)).toBe(quote);
  return ref!;
}

const cellTexts = (table: ExtractedTable) => table.rows.map((row) => row.cells.map((cell) => cell?.text ?? ''));

let form: LoadedDocument;
let boxed: LoadedDocument;
let claims: LoadedDocument;

beforeAll(async () => {
  form = await open('application.pdf', await labelValueForm());
  boxed = await open('boxed.pdf', await boxedForm());
  claims = await open('loss run.pdf', await claimsReport());
});

// ---- Tests -----------------------------------------------------------------------------

describe('reading a PDF', () => {
  it('keeps the labels and values of a two-column form apart', () => {
    expect(linesOf(form).slice(0, 4)).toEqual([
      'Commercial insurance application',
      'Named insured   Delmar Print Works, LLC   Entity type   Limited liability company',
      'Proposed effective date   03/01/2027   Proposed expiration date   03/01/2028',
      'Total insured value   $18,400,000   Number of locations   3',
    ]);
  });

  it('reads boxes in rows, also when a value nearly touches the next box', () => {
    expect(linesOf(boxed)).toEqual([
      'PROPERTY APPLICATION',
      'NAMED INSURED   PROPOSED EFFECTIVE DATE   PROPOSED EXPIRATION DATE',
      'Orrin Cold Storage, Inc.   04/01/2027   04/01/2028',
      'MAILING ADDRESS   PRODUCER',
      '2250 Harrison Avenue, Suite 1400,   Pike & Alder Insurance Services',
      'Rockford, IL 61104   Chicago, IL',
      'POLICY NUMBER   PHONE   TOTAL INSURED VALUE',
      'NL-4410982-XY-27   (815) 555-0142 x77   $14,200,000',
    ]);
  });

  it('gives every line and segment its exact offsets and a box on the page', async () => {
    const more = [claimsReport('middle'), claimsReport('bottom'), partlyScanned('typed', 'typed', 'typed')];
    const opened = await Promise.all(more.map(async (bytes, index) => open(`more-${index}.pdf`, await bytes)));
    for (const doc of [form, boxed, claims, ...opened]) expectExactPlaces(doc);
  });

  it('puts boxes around the text as it is drawn', async () => {
    const width = await widthOf('$18,400,000', 9, StandardFonts.HelveticaBold);
    const value = form.parsed.lines![3]!.segments![1]!;
    expect(value.text).toBe('$18,400,000');
    // Drawn 170 points from the left with its baseline 660 points above the bottom of the page.
    expect(value.bbox[0]).toBeCloseTo(170 / 612, 3);
    expect(value.bbox[2]).toBeCloseTo((170 + width) / 612, 3);
    expect(value.bbox[1]).toBeLessThan((792 - 660 - 6) / 792);
    expect(value.bbox[1]).toBeGreaterThan((792 - 660 - 10) / 792);
    expect(value.bbox[3]).toBeGreaterThan((792 - 660) / 792);
    expect(value.bbox[3]).toBeLessThan((792 - 660 + 4) / 792);
  });

  it('reads print that runs up the margin as a line of its own', async () => {
    const margin = form.parsed.lines!.at(-1)!;
    expect(margin.text).toBe('TF-100 (2026)');
    // Starts 60 points above the bottom of the page and runs up, left of x = 24.
    const [x0, y0, x1, y1] = margin.bbox!;
    expect(y1).toBeCloseTo((792 - 60) / 792, 3);
    expect(y0).toBeCloseTo((792 - 60 - (await widthOf('TF-100 (2026)', 6))) / 792, 3);
    expect(x0).toBeGreaterThan(15 / 612);
    expect(x1).toBeLessThan(28 / 612);
  });

  it('reads a page that is stored sideways the way it is shown', async () => {
    const bytes = await draw(({ pdf, regular }) => {
      const page = pdf.addPage(LETTER);
      page.setRotation(degrees(90));
      // On screen, x runs up the stored page and y runs across it.
      [['Location', 'Building'], ['Portland', '$2,400,000']].forEach((row, line) =>
        row.forEach((text, column) => page.drawText(text, { x: 60 + line * 20, y: 40 + column * 200, size: 9, font: regular, rotate: degrees(90) })));
    });
    const doc = await open('sideways.pdf', bytes);
    expect(doc.parsed.pages).toEqual([{ page: 1, width: 792, height: 612 }]);
    expect(linesOf(doc)).toEqual(['Location   Building', 'Portland   $2,400,000']);
    expect(doc.parsed.lines![0]!.bbox![0]).toBeCloseTo(40 / 792, 2);
    expectExactPlaces(doc);
  });

  it('reads what was typed into form fields', async () => {
    const bytes = await draw(({ pdf, write }) => {
      const page = pdf.addPage(LETTER);
      const fields = pdf.getForm();
      write(page, 'Named insured', 48, 705);
      const name = fields.createTextField('insured');
      name.setText('Delmar Print Works, LLC');
      name.addToPage(page, { x: 160, y: 698, width: 220, height: 20 });
      [['Sprinklered', true], ['Vacant', false]].forEach(([label, isChecked], index) => {
        write(page, String(label), 48, 665 - index * 30);
        const box = fields.createCheckBox(String(label));
        box.addToPage(page, { x: 160, y: 660 - index * 30, width: 12, height: 12 });
        if (isChecked) box.check();
      });
    });
    const doc = await open('filled.pdf', bytes);
    expect(linesOf(doc)).toEqual(['Named insured   Delmar Print Works, LLC', 'Sprinklered   [X]', 'Vacant   [ ]']);
    expectExactPlaces(doc);
  });

  it('keeps a sentence together when the font changes inside it', async () => {
    const doc = await open('letter.pdf', await draw(({ pdf, regular, bold, write }) => {
      const page = pdf.addPage(LETTER);
      let x = 48;
      for (const [text, font] of [['The limit is ', regular], ['$2,400,000', bold], [' for each building.', regular]] as const) {
        write(page, text, x, 700, { font });
        x += font.widthOfTextAtSize(text, 9);
      }
    }));
    expect(linesOf(doc)).toEqual(['The limit is $2,400,000 for each building.']);
  });

  it('does not put columns on one line when their lines are not level', async () => {
    const doc = await open('columns.pdf', await draw(({ pdf, write }) => {
      const page = pdf.addPage(LETTER);
      ['Dayton', 'Toledo'].forEach((text, line) => write(page, text, 48, 700 - line * 12));
      ['Printing', 'Storage'].forEach((text, line) => write(page, text, 300, 694 - line * 12));
    }));
    expect(linesOf(doc)).toEqual(['Dayton', 'Printing', 'Toledo', 'Storage']);
  });

  it('drops the second copy of text that is drawn twice to look bold', async () => {
    const doc = await open('fake-bold.pdf', await draw(({ pdf, write }) => {
      const page = pdf.addPage(LETTER);
      for (const shift of [0, 0.3]) write(page, 'Total insured value', 48 + shift, 700);
    }));
    expect(linesOf(doc)).toEqual(['Total insured value']);
  });

  it('separates pages with a form feed line and numbers lines by page', async () => {
    const doc = await open('two.pdf', await partlyScanned('typed', 'typed'));
    expect(doc.parsed.text).toBe('Page 1 of the application was typed on a computer.\n\f\nPage 2 of the application was typed on a computer.');
    expect(doc.parsed.lines!.map(({ id, page }) => [id, page])).toEqual([['p1-l1', 1], ['p2-l1', 2]]);
  });

  it('leaves the bytes of the caller as they were, also in a Node buffer', async () => {
    const bytes = await claimsReport();
    for (const own of [bytes.slice(), Buffer.from(bytes)]) {
      await open('loss run.pdf', own);
      expect(own.length).toBe(bytes.length);
      expect(Buffer.compare(own, bytes)).toBe(0);
    }
  });
});

describe('scanned pages', () => {
  it('names the pages that hold only a picture', async () => {
    const { parsed } = await open('scan.pdf', await partlyScanned('typed', 'scanned', 'scanned'));
    expect(parsed.quality).toBe('unreadable');
    expect(parsed.warnings).toEqual(['Pages 2 and 3 are pictures without readable text. Ask for a digital copy or check the original.']);
    expect(parsed.text).toContain('Page 1 of the application');
  });

  it('uses recognized text for them when there is some', async () => {
    const doc = await open('scan.pdf', await partlyScanned('scanned'), { engine: 'Tesseract', pages: [recognized(1)] });
    expect(doc.parsed.quality).toBe('ocr');
    expect(doc.parsed.warnings).toEqual(['Page 1 was read from a scan. Check values against the original.']);
    expect(linesOf(doc)).toEqual(['Loss Run', 'Claim   Date of loss   Paid   Status', 'SH-25-09917   09/16/2025   $92,400   Open', 'SH-23-04402   11/05/2023   $7,800   Closed']);
    expectExactPlaces(doc);

    const ref = expectRef(doc, groundQuote(doc, '92400', { nearLabel: 'Paid' }), '$92,400');
    expect(ref).toMatchObject({ page: 1, bboxes: [[0.56, 0.151, 0.64, 0.166]] });
    expect(extractTables(doc).map(cellTexts)).toEqual([[['SH-25-09917', '09/16/2025', '$92,400', 'Open'], ['SH-23-04402', '11/05/2023', '$7,800', 'Closed']]]);
  });

  it.each([
    [TextRenderingMode.Invisible, 'ocr', ['Page 1 was read from a scan. Check values against the original.']],
    [TextRenderingMode.Fill, 'native', []],
  ])('tells a searchable scan from text on a background picture (mode %i)', async (mode, quality, warnings) => {
    const bytes = await draw(async ({ pdf, write }) => {
      const page = pdf.addPage(LETTER);
      page.drawImage(await embedPicture(pdf), { x: 0, y: 0, width: 612, height: 792 });
      page.pushOperators(setTextRenderingMode(mode));
      for (let line = 0; line < 8; line += 1) write(page, `Location ${line + 1} is a brick building of two storeys`, 72, 700 - line * 14);
    });
    const { parsed } = await open('scan.pdf', bytes);
    expect(parsed).toMatchObject({ quality, warnings });
    expect(parsed.lines).toHaveLength(8);
  });

  it('refuses recognized text that is far longer than a page', async () => {
    const line = { text: 'word '.repeat(400), bbox: [0.1, 0.1, 0.9, 0.12] satisfies BBox, confidence: 0.9, segments: Array.from({ length: 60 }, (_, index) => ({ text: 'word '.repeat(400), bbox: [index / 60, 0.1, (index + 0.9) / 60, 0.12] satisfies BBox })) };
    const ocr: OcrLayer = { engine: 'Tesseract', pages: [{ page: 1, width: 612, height: 792, lines: Array.from({ length: 20 }, () => line) }] };
    expect(await parseDocument({ filename: 'scan.pdf', bytes: await partlyScanned('scanned'), ocr })).toMatchObject({ ok: false, code: 'too_large' });
  });

  it('prefers the text of the PDF over recognized text', async () => {
    const doc = await open('typed.pdf', await partlyScanned('typed'), { engine: 'Tesseract', pages: [recognized(1)] });
    expect(doc.parsed).toMatchObject({ quality: 'native', warnings: [], text: 'Page 1 of the application was typed on a computer.' });
  });

  it('says so when a page is blank', async () => {
    const { parsed } = await open('blank.pdf', await draw(({ pdf }) => void pdf.addPage(LETTER)));
    expect(parsed).toMatchObject({ quality: 'unreadable', text: '', warnings: ['No text was found in this PDF. Its pages look blank.'] });
  });
});

describe('tables in a PDF', () => {
  it.each(['top', 'middle', 'bottom'] as const)('joins cells that run over several lines, aligned at the %s', async (valign) => {
    const [table, ...others] = extractTables(await open('loss run.pdf', await claimsReport(valign)));
    expect(others).toEqual([]);
    expect(table).toMatchObject({ title: 'Policy period 03/01/2024 to 03/01/2027', where: 'Page 1' });
    expect(table!.columns).toEqual(CLAIM_COLUMNS.map(({ heading }, index) => ({ index, header: heading })));
    expect(cellTexts(table!)).toEqual(CLAIMS);
    expect(table!.totals!.cells.map((cell) => cell?.text ?? '')).toEqual(CLAIM_TOTAL);
  });

  it('gives amounts as numbers and dates in ISO form', () => {
    const [table] = extractTables(claims);
    expect(table!.rows[1]!.cells.map((cell) => cell!.value)).toEqual(['CLM-20988', '2025-11-19', 'General Liability', 'Visitor slipped on wet floor', 6100, 12500, 18600, 'Open']);
  });

  it('points every cell at its own place', () => {
    const [table] = extractTables(claims);
    for (const row of [...table!.rows, table!.totals!]) {
      const cells = row.cells.filter((cell) => cell !== null);
      for (const cell of cells) expectRef(claims, cell.ref, cell.text);
      for (const [index, cell] of cells.entries()) {
        const next = cells[index + 1];
        if (next) expect(Math.max(...cell.ref.bboxes!.map((box) => box[2]))).toBeLessThan(Math.min(...next.ref.bboxes!.map((box) => box[0])));
      }
    }
    const description = table!.rows[0]!.cells[3]!.ref;
    expect(description.bboxes).toHaveLength(3);
    expect(description.lineIds).toHaveLength(3);
    expect(table!.rows[0]!.ref.bboxes).toHaveLength(1);
    expect(table!.rows[0]!.ref.quote).toMatch(/^CLM-20417 {3}05\/03\/2024[\s\S]*replaced$/);
  });

  it('finds each of several tables, and leaves out the paragraphs between them', async () => {
    const doc = await open('summary.pdf', await draw((pen) => {
      const page = pen.pdf.addPage(LETTER);
      [['Named insured', 'Harbor Mill Bakery, Inc.', 'Policy number', 'HX 77 120455'], ['Policy period', '03/01/2026 to 03/01/2027', 'Valuation date', '12/01/2026']]
        .forEach((row, line) => row.forEach((text, column) => pen.write(page, text, [40, 130, 330, 420][column]!, 750 - line * 14)));
      pen.write(page, 'Schedule of locations', 40, 700, { size: 11, font: pen.bold });
      const locations: Column[] = [{ heading: 'Loc', width: 34 }, { heading: 'Address', width: 180 }, { heading: 'Year built', width: 60, align: 'right' }, { heading: 'Building', width: 80, align: 'right' }, { heading: 'Contents', width: 80, align: 'right' }];
      const end = drawTable(pen, page, locations, [['1', '41 Quay Street, Portland, ME 04101', '1931', '$2,400,000', '$650,000'], ['2', '9 Foundry Lane, Westbrook, ME 04092', '1998', '$1,800,000', '$900,000'], ['', 'Total', '', '$4,200,000', '$1,550,000']], { y: 690 });
      pen.write(page, 'Values were set by the insured. The carrier has not verified them.', 40, end - 14);
      pen.write(page, 'Claims in the last five years', 40, end - 44, { size: 11, font: pen.bold });
      drawTable(pen, page, CLAIM_COLUMNS.map((column) => ({ ...column, width: column.width * 0.8 })), CLAIMS.slice(1, 2), { y: end - 52 });
    }));
    const [schedule, history, ...others] = extractTables(doc);
    expect(others).toEqual([]);
    expect(schedule).toMatchObject({ title: 'Schedule of locations' });
    expect(cellTexts(schedule!)).toEqual([['1', '41 Quay Street, Portland, ME 04101', '1931', '$2,400,000', '$650,000'], ['2', '9 Foundry Lane, Westbrook, ME 04092', '1998', '$1,800,000', '$900,000']]);
    expect(schedule!.totals!.cells[3]!.value).toBe(4_200_000);
    expect(history).toMatchObject({ title: 'Claims in the last five years', totals: null });
    expect(cellTexts(history!)).toEqual([CLAIMS[1]]);
  });

  it.each([true, false])('follows a table to the next page (heading repeated: %s)', async (withHeading) => {
    const doc = await open('long.pdf', await draw((pen) => {
      drawTable(pen, pen.pdf.addPage(LANDSCAPE), CLAIM_COLUMNS, CLAIMS.slice(0, 2), { y: 150 });
      drawTable(pen, pen.pdf.addPage(LANDSCAPE), CLAIM_COLUMNS, [CLAIMS[2]!, CLAIM_TOTAL], { y: 580, withHeading });
    }));
    const [table, ...others] = extractTables(doc);
    expect(others).toEqual([]);
    expect(table!.where).toBe('Pages 1 to 2');
    expect(cellTexts(table!)).toEqual(CLAIMS);
    expect(table!.rows.map((row) => row.ref.page)).toEqual([1, 1, 2]);
    expect(table!.totals!.cells[6]!.value).toBe(143_150);
  });

  it.each([true, false])('skips policy periods and subtotals inside a table (grand total printed: %s)', async (hasGrandTotal) => {
    const doc = await open('grouped.pdf', await draw((pen) => {
      const page = pen.pdf.addPage(LANDSCAPE);
      let y = drawTable(pen, page, CLAIM_COLUMNS, [], { y: 560 });
      for (const [period, group] of [['03/01/2024 to 03/01/2025', CLAIMS.slice(0, 1)], ['03/01/2025 to 03/01/2026', CLAIMS.slice(1)]] as const) {
        pen.write(page, `Policy period ${period}`, 44, y - 12, { font: pen.bold });
        y = drawTable(pen, page, CLAIM_COLUMNS, [...group, ['Subtotal', '', '', '', '$84,250', '$0', '$84,250', '']], { y: y - 18, withHeading: false });
      }
      if (hasGrandTotal) drawTable(pen, page, CLAIM_COLUMNS, [['Grand total', ...CLAIM_TOTAL.slice(1)]], { y, withHeading: false });
    }));
    const [table, ...others] = extractTables(doc);
    expect(others).toEqual([]);
    expect(cellTexts(table!)).toEqual(CLAIMS);
    expect(table!.totals?.cells[6]?.value ?? null).toBe(hasGrandTotal ? 143_150 : null);
  });

  it('separates columns that stand almost without a gap', async () => {
    const columns: Column[] = [{ heading: 'Claim', width: 50 }, { heading: 'Loss date', width: 47 }, { heading: 'Coverage', width: 64 }, { heading: 'Paid', width: 42, align: 'right' }, { heading: 'Reserved', width: 42, align: 'right' }, { heading: 'Incurred', width: 42, align: 'right' }, { heading: 'Status', width: 40 }];
    const rows = [['HX-40101-A', '05/03/2024', 'General liability', '$104,250', '$112,000', '$216,250', 'Closed'], ['HX-40102-B', '11/19/2025', 'Property', '$6,100', '$12,500', '$18,600', 'Open'], ['HX-40103-C', '02/08/2026', 'Inland marine', '$40,300', '$0', '$40,300', 'Closed']];
    const doc = await open('tight.pdf', await draw((pen) => void drawTable(pen, pen.pdf.addPage(LETTER), columns, rows, { y: 725, padding: 1.8 })));
    expect(doc.parsed.text).toContain('$216,250 Closed');
    const [table] = extractTables(doc);
    expect(table!.columns.map((column) => column.header)).toEqual(columns.map((column) => column.heading));
    expect(cellTexts(table!)).toEqual(rows);
    for (const row of table!.rows) for (const cell of row.cells) expectRef(doc, cell!.ref, cell!.text);
  });

  it('does not take a form for a table', () => {
    expect(extractTables(form)).toEqual([]);
    expect(extractTables(boxed)).toEqual([]);
  });
});

describe('finding a quote', () => {
  it.each([
    ['the exact text', 'Delmar Print Works, LLC', 'Delmar Print Works, LLC'],
    ['other capitals', 'DELMAR PRINT WORKS, LLC', 'Delmar Print Works, LLC'],
    ['a label and value with a single space', 'Entity type Limited liability company', 'Entity type   Limited liability company'],
    ['an amount without signs', '24600000', '$24,600,000'],
    ['an amount with decimals', '$24,600,000.00', '$24,600,000'],
    ['an amount in words', '$24.6 million', '$24,600,000'],
    ['a date in ISO form', '2028-03-01', '03/01/2028'],
    ['a sentence with a plain number', 'declares a value of 18400000 for all', expect.stringMatching(/^declares\s+a\s+value\s+of\s+\$18,400,000\s+for\s+all$/)],
    ['a sentence that runs over a line', 'stores paper below 12 feet and keeps solvents', expect.stringMatching(/^stores\s+paper\s+below\s+12\s+feet\s+and\s+keeps\s+solvents$/)],
  ])('accepts %s', (_, quote, found) => {
    const ref = groundQuote(form, quote);
    expect(ref?.quote).toEqual(found);
    expect(form.parsed.text.slice(ref!.start, ref!.end)).toBe(ref!.quote);
  });

  it.each(['Delmar Print Works, Inc.', 'Print Work', '400,000', '18,400', '98', 'Orrin', '03/01/2029', '', '   '])('gives nothing for %j, which is not there', (quote) => {
    expect(groundQuote(form, quote)).toBeNull();
  });

  it('uses a label to choose between equal values', () => {
    const lineOf = (ref: SourceRef | null) => form.parsed.lines!.find((line) => line.id === ref!.lineIds![0])!.text;
    expect(lineOf(groundQuote(form, '$18,400,000', { nearLabel: 'Total insured value' }))).toMatch(/^Total insured value/);
    expect(lineOf(groundQuote(form, '$18,400,000', { nearLabel: 'blanket limit' }))).toMatch(/^Requested blanket limit/);
    expect(lineOf(groundQuote(form, '18400000', { nearLabel: ['insured declares', 'all locations'] }))).toMatch(/\$18,400,000 for/);

    const property = groundQuote(form, '$25,000', { nearLabel: 'Property deductible' });
    const liability = groundQuote(form, '$25,000', { nearLabel: 'Liability deductible' });
    expect(property!.bboxes![0]![0]).toBeCloseTo(170 / 612, 3);
    expect(liability!.bboxes![0]![0]).toBeCloseTo(470 / 612, 3);
  });

  it('looks for the label above the value in a boxed form', async () => {
    const doc = await open('limits.pdf', await draw(({ pdf, write }) => {
      const page = pdf.addPage(LETTER);
      [['EACH OCCURRENCE', 'GENERAL AGGREGATE'], ['$1,000,000', '$1,000,000']].forEach((row, line) => row.forEach((text, column) => write(page, text, 48 + column * 200, 700 - line * 11)));
    }));
    expect(groundQuote(doc, '1,000,000', { nearLabel: 'General aggregate' })!.bboxes![0]![0]).toBeCloseTo(248 / 612, 3);
    expect(groundQuote(doc, '1,000,000', { nearLabel: 'Each occurrence' })!.bboxes![0]![0]).toBeCloseTo(48 / 612, 3);
  });

  it('marks only the quoted words inside a longer text', async () => {
    const doc = await open('letter.pdf', await draw(({ pdf, write }) => write(pdf.addPage(LETTER), 'All sprinklers were tested in March and found in good order.', 48, 700, { size: 10 })));
    const [box] = groundQuote(doc, 'tested in March')!.bboxes!;
    expect(box![0] * 612).toBeCloseTo(48 + (await widthOf('All sprinklers were ', 10)), 0);
    expect(box![2] * 612).toBeCloseTo(48 + (await widthOf('All sprinklers were tested in March', 10)), 0);
  });

  it('finds a wrapped table cell and marks each of its lines', () => {
    const ref = expectRef(claims, groundQuote(claims, CLAIMS[0]![3]!), CLAIMS[0]![3]!);
    expect(ref.start).toBeUndefined();
    expect(ref.bboxes).toHaveLength(3);
    // The description column runs from 268 to 446 points.
    for (const box of ref.bboxes!) {
      expect(box[0]).toBeGreaterThan(268 / 792);
      expect(box[2]).toBeLessThan(446 / 792);
    }
  });

  it('prefers a match beside the label over one that is spelled the same way', () => {
    const note = load('note.txt', parseEmail({ from: 'a', to: 'b', subject: 'c', body: 'It was a warehouse until 2019.\nOccupancy: WAREHOUSE', at: '' }), 'email');
    expect(groundQuote(note, 'warehouse')!.quote).toBe('warehouse');
    expect(groundQuote(note, 'warehouse', { nearLabel: 'Occupancy' })!.quote).toBe('WAREHOUSE');
    expect(groundQuote(note, 'warehouse', { nearLabel: 'Year built' })!.quote).toBe('warehouse');
  });

  it('trusts the place where a value was read, even against the label', () => {
    const [first, second] = [form.parsed.text.indexOf('$25,000'), form.parsed.text.lastIndexOf('$25,000')];
    expect(groundQuote(form, '$25,000', { hintStart: second })!.start).toBe(second);
    expect(groundQuote(form, '$25,000', { hintStart: first + 1, nearLabel: 'Liability deductible' })!.start).toBe(first);
  });

  it('gives the page and all lines of a passage, without the line breaks around it', () => {
    const [first, second] = [claims.parsed.lines![1]!, claims.parsed.lines![2]!];
    const ref = refForSpan(claims, first.start - 1, second.end + 1);
    expect(ref).toMatchObject({ page: 1, lineIds: [first.id, second.id], start: first.start, end: second.end, bboxes: [first.segments![0]!.bbox, first.segments![1]!.bbox, second.bbox] });
  });
});

describe('searching a document', () => {
  it('shows a table row together with its headings', () => {
    const [hit] = searchDocument(claims, 'hail damage to the roof');
    expect(hit!.text).toBe('Claim number: CLM-21544 | Date of loss: 02/08/2026 | Line of business: Property | Description: Hail damage to roof membrane and two rooftop units | Paid: $40,300 | Reserved: $0 | Total incurred: $40,300 | Status: Closed');
    expect(hit!.ref.quote).toMatch(/^CLM-21544/);
  });

  it('shows a line with the lines around it and points at the line', () => {
    const [hit] = searchDocument(form, 'What is the total insured value?');
    expect(hit!.text.split('\n')).toHaveLength(3);
    expect(hit!.ref.quote).toBe('Total insured value   $18,400,000   Number of locations   3');
  });

  it('ranks by the words that matter and respects the limit', () => {
    const hits = searchDocument(form, 'property deductible', 2);
    expect(hits.length).toBeLessThanOrEqual(2);
    expect(hits[0]!.ref.quote).toMatch(/^Property deductible/);
    const scores = hits.map((hit) => hit.score);
    expect(scores).toEqual(scores.toSorted((a, b) => b - a));
  });

  it('uses the lines around a passage to rank it', () => {
    const body = 'Dayton plant\nSprinklers cover all floors.\n\nToledo plant\nSprinklers cover all floors.';
    const note = load('note.txt', parseEmail({ from: 'a', to: 'b', subject: 'c', body, at: '' }), 'email');
    expect(searchDocument(note, 'Toledo sprinklers cover floors')[0]!.text).toContain('Toledo');
    expect(searchDocument(note, 'Dayton sprinklers cover floors')[0]!.text).toContain('Dayton');
  });

  it('finds an amount however it is written', () => {
    expect(searchDocument(form, '24600000')[0]!.ref.quote).toContain('$24,600,000');
  });

  it.each(['zeppelin', 'what is the', ''])('gives nothing for %j', (query) => {
    expect(searchDocument(form, query)).toEqual([]);
  });
});

describe('text and emails', () => {
  it('builds a document from an email, headers first', () => {
    const parsed = parseEmail({ from: 'Dana Whitlock <dana.whitlock@haldenbrokerage.example>', to: 'submissions@tarnfield.example', subject: 'Delmar Print Works, March 1 renewal', body: 'Hello,\r\n\r\nThe insured agreed to a deductible of $50,000.\r\n', at: '2026-12-28T09:14:00Z' });
    expect(parsed.text).toBe('From: Dana Whitlock <dana.whitlock@haldenbrokerage.example>\nTo: submissions@tarnfield.example\nSubject: Delmar Print Works, March 1 renewal\n\nHello,\n\nThe insured agreed to a deductible of $50,000.');
    for (const line of parsed.lines!) {
      expect(parsed.text.slice(line.start, line.end)).toBe(line.text);
      expect(line.bbox).toBeNull();
    }
    const ref = groundQuote(load('email.txt', parsed, 'email'), '50000', { nearLabel: 'deductible' });
    expect(ref).toMatchObject({ quote: '$50,000', kind: 'email', page: 1, lineIds: ['p1-l7'] });
    expect(ref!.bboxes).toBeUndefined();
  });

  it('reads plain text in UTF-8 and in the older Windows encoding', async () => {
    const latin = Uint8Array.from('Café Lumière\r\nLimit £5,000', (character) => character.charCodeAt(0));
    for (const bytes of [latin, new TextEncoder().encode('Café Lumière\nLimit £5,000')]) {
      const doc = await open('note.txt', bytes);
      expect(linesOf(doc)).toEqual(['Café Lumière', 'Limit £5,000']);
      expect(doc.parsed).toMatchObject({ quality: 'native', text: 'Café Lumière\nLimit £5,000' });
    }
  });

  it('hashes text and bytes alike', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe(await sha256Hex('abc'));
  });
});
