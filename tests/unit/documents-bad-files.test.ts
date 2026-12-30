import { createHash } from 'node:crypto';
import { strToU8, zipSync, zlibSync, type Zippable } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/shared/api';
import type { ParsedDocument } from '../../src/shared/domain';
import type { ParseResult } from '../../src/worker/contracts';
import { parseDocument } from '../../src/worker/documents';

const ascii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

function join(...parts: Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of parts) {
    joined.set(part, position);
    position += part.length;
  }
  return joined;
}

/** The same numbers on every run. */
function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state / 0x1_0000_0000;
  };
}

// ---- PDF files written by hand -----------------------------------------------------

interface PdfObject {
  dictionary: string;
  stream?: Uint8Array;
}

const plain = (dictionary: string): PdfObject => ({ dictionary });

/** Objects are numbered from 1. The first one is the catalog. */
function rawPdf(objects: PdfObject[], trailer = ''): Uint8Array {
  const parts: Uint8Array[] = [ascii('%PDF-1.4\n')];
  const offsets: number[] = [];
  objects.forEach(({ dictionary, stream }, index) => {
    offsets.push(parts.reduce((sum, part) => sum + part.length, 0));
    const body = stream ? [ascii(`<< ${dictionary} /Length ${stream.length} >>\nstream\n`), stream, ascii('\nendstream')] : [ascii(`<< ${dictionary} >>`)];
    parts.push(ascii(`${index + 1} 0 obj\n`), ...body, ascii('\nendobj\n'));
  });
  const start = parts.reduce((sum, part) => sum + part.length, 0);
  const rows = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  parts.push(ascii(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${start}\n%%EOF\n`));
  return join(...parts);
}

const FONT = plain('/Type /Font /Subtype /Type1 /BaseFont /Helvetica');
const page = (contents: string) => plain(`/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contents} /Resources << /Font << /F1 4 0 R >> >>`);
const NAMED_INSURED = ascii('BT /F1 12 Tf 72 700 Td (Named insured: Delmar Print Works, LLC) Tj ET');

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = Uint8Array.from({ length: 256 }, (_, index) => index);
  const swap = (a: number, b: number) => ([state[a], state[b]] = [state[b]!, state[a]!]);
  for (let i = 0, j = 0; i < 256; i += 1) {
    j = (j + state[i]! + key[i % key.length]!) & 255;
    swap(i, j);
  }
  let i = 0;
  let j = 0;
  return data.map((byte) => {
    i = (i + 1) & 255;
    j = (j + state[i]!) & 255;
    swap(i, j);
    return byte ^ state[(state[i]! + state[j]!) & 255]!;
  });
}

/** Standard security handler, revision 2 (40-bit RC4), the oldest and simplest kind of PDF encryption. */
function encryptedPdf(userPassword: string): Uint8Array {
  const md5 = (...parts: Uint8Array[]) => new Uint8Array(createHash('md5').update(join(...parts)).digest());
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
  const filler = Uint8Array.from(Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex'));
  const pad = (password: string) => join(ascii(password), filler).slice(0, 32);
  const id = ascii('tarnfield-tests!');
  const permissions = -4;

  const owner = rc4(md5(pad('owner')).slice(0, 5), pad(userPassword));
  const key = md5(pad(userPassword), owner, new Uint8Array(new Int32Array([permissions]).buffer), id).slice(0, 5);
  const contentKey = md5(key, new Uint8Array([5, 0, 0, 0, 0])).slice(0, 10);
  return rawPdf(
    [
      plain('/Type /Catalog /Pages 2 0 R'), plain('/Type /Pages /Kids [3 0 R] /Count 1'), page('5 0 R'), FONT,
      { dictionary: '', stream: rc4(contentKey, NAMED_INSURED) },
      plain(`/Filter /Standard /V 1 /R 2 /O <${hex(owner)}> /U <${hex(rc4(key, filler))}> /P ${permissions}`),
    ],
    `/Encrypt 6 0 R /ID [<${hex(id)}> <${hex(id)}>]`,
  );
}

const onePagePdf = (content: PdfObject) => rawPdf([plain('/Type /Catalog /Pages 2 0 R'), plain('/Type /Pages /Kids [3 0 R] /Count 1'), page('5 0 R'), FONT, content]);

async function pdfWithPages(count: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let number = 1; number <= count; number += 1) pdf.addPage().drawText(`Statement of values, sheet ${number}`, { x: 72, y: 700, size: 12, font });
  return pdf.save();
}

// ---- Workbooks written by hand -------------------------------------------------------

const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** A workbook with one sheet. `after` follows the cells, where Excel keeps merges and data validation. */
function rawWorkbook(rows: string, { after = '', prefix = '', extra = {} }: { after?: string; prefix?: string; extra?: Zippable } = {}): Uint8Array {
  const tags = (xml: string) => (prefix ? xml.replace(/<(\/?)(\w)/g, `<$1${prefix}:$2`) : xml);
  return zipSync({
    'xl/workbook.xml': strToU8(tags(`<workbook xmlns:r="${RELATIONSHIPS}"><sheets><sheet name="SOV" sheetId="1" r:id="rId1"/></sheets></workbook>`)),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships><Relationship Id="rId1" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(tags(`<worksheet><sheetData>${rows}</sheetData>${after}</worksheet>`)),
    ...extra,
  });
}

const cell = (address: string, text: string) => `<c r="${address}" t="inlineStr"><is><t>${text}</t></is></c>`;
const DAYTON = `<row r="1">${cell('A1', 'Location')}${cell('B1', 'Building')}</row><row r="2">${cell('A2', 'Dayton')}<c r="B2"><v>4100000</v></c></row>`;

/** Changes the size that the archive declares for its first file. */
function declareSize(archive: Uint8Array, size: number): Uint8Array {
  const copy = archive.slice();
  const view = new DataView(copy.buffer);
  const directory = copy.findIndex((_, index) => index < copy.length - 4 && view.getUint32(index, true) === 0x02014b50);
  view.setUint32(directory + 24, size, true);
  return copy;
}

// ---- Tests -----------------------------------------------------------------------------

function documentOf(result: ParseResult): ParsedDocument {
  if (!result.ok) throw new Error(`Expected a document, got ${result.code}: ${result.message}`);
  return result.doc;
}

const OLE_HEADER = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Uint8Array(504)]);
const randomBytes = (count: number, random = numbers(7)) => Uint8Array.from({ length: count }, () => Math.floor(random() * 256));

describe('files that cannot be used', () => {
  const cases: Array<[name: string, filename: string, bytes: () => Uint8Array | Promise<Uint8Array>, code: string, message: RegExp]> = [
    ['an empty file', 'application.pdf', () => new Uint8Array(), 'empty', /empty/],
    ['a file above the size limit', 'application.pdf', () => new Uint8Array(LIMITS.maxFileBytes + 1), 'too_large', /5\.0 MB/],
    ['random bytes named .pdf', 'application.pdf', () => randomBytes(4_000), 'malformed', /not a PDF/],
    ['a text file named .xlsx', 'values.xlsx', () => ascii('Location,Building\nDayton,4100000\n'), 'malformed', /not an Excel workbook/],
    ['a PDF that was cut off', 'loss run.pdf', async () => (await pdfWithPages(3)).slice(0, -600), 'malformed', /cut off/],
    ['a PDF header with nothing behind it', 'loss run.pdf', () => join(ascii('%PDF-1.7\n'), randomBytes(2_000), ascii('\n%%EOF')), 'malformed', /damaged/],
    ['a PDF with a password', 'application.pdf', () => encryptedPdf('secret'), 'encrypted', /password/],
    ['a workbook with a password', 'values.xlsx', () => join(OLE_HEADER, ascii(Array.from('EncryptedPackage').join('\0'))), 'encrypted', /password/],
    ['an old Excel file', 'values.xls', () => OLE_HEADER, 'unsupported_type', /\.xls/],
    ['an old Excel file named .xlsx', 'values.xlsx', () => OLE_HEADER, 'unsupported_type', /\.xls/],
    ['a workbook with macros', 'values.xlsm', () => rawWorkbook(DAYTON), 'unsupported_type', /macro/i],
    ['a workbook with macros named .xlsx', 'values.xlsx', () => rawWorkbook(DAYTON, { extra: { 'xl/vbaProject.bin': randomBytes(64) } }), 'unsupported_type', /macro/i],
    ['a binary workbook', 'values.xlsb', () => zipSync({ 'xl/workbook.bin': randomBytes(64) }), 'unsupported_type', /\.xlsb/],
    ['a Word document', 'letter.docx', () => zipSync({ 'word/document.xml': ascii('<document/>') }), 'unsupported_type', /Word/],
    ['a ZIP archive', 'files.zip', () => zipSync({ 'application.pdf': randomBytes(64) }), 'unsupported_type', /ZIP/],
    ['a photograph', 'roof.jpg', () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...randomBytes(64)]), 'unsupported_type', /picture/],
    ['an unknown type', 'notes.pages', () => ascii('hello'), 'unsupported_type', /PDF, XLSX, CSV or TXT/],
    ['a text file with binary content', 'notes.txt', () => new Uint8Array([72, 105, 0, 1, 2]), 'malformed', /binary/],
    ['a workbook that was cut off', 'values.xlsx', () => rawWorkbook(DAYTON).slice(0, -30), 'malformed', /damaged/],
    ['a workbook without cells', 'values.xlsx', () => rawWorkbook(''), 'empty', /no filled cells/],
    ['a PDF with too many pages', 'binder.pdf', () => pdfWithPages(LIMITS.maxPdfPages + 1), 'too_many_pages', /31 pages/],
  ];

  it.each(cases)('refuses %s', async (_, filename, bytes, code, message) => {
    const result = await parseDocument({ filename, bytes: await bytes() });
    expect(result).toMatchObject({ ok: false, code });
    expect(result.ok ? '' : result.message).toMatch(message);
  });

  it('accepts a file of exactly the page limit', async () => {
    expect(documentOf(await parseDocument({ filename: 'binder.pdf', bytes: await pdfWithPages(LIMITS.maxPdfPages) })).pages).toHaveLength(LIMITS.maxPdfPages);
  });

  it('counts filled cells, not formatted ones', async () => {
    const rowsOf = (count: number, content: (address: string) => string) => Array.from({ length: Math.ceil(count / 10) }, (_, r) => `<row r="${r + 1}">${Array.from('ABCDEFGHIJ', (column) => content(`${column}${r + 1}`)).join('')}</row>`).join('');
    const tooMany = await parseDocument({ filename: 'values.xlsx', bytes: rawWorkbook(rowsOf(LIMITS.maxSheetCells + 10, (address) => `<c r="${address}"><v>1</v></c>`)) });
    expect(tooMany).toMatchObject({ ok: false, code: 'too_many_cells' });

    const formatted = `${DAYTON}${rowsOf(60_000, (address) => `<c r="${address}" s="0"/>`)}`;
    expect(documentOf(await parseDocument({ filename: 'values.xlsx', bytes: rawWorkbook(formatted) })).sheets?.[0]?.cells).toHaveLength(4);
  });
});

describe('files that would use up the memory', () => {
  it('refuses a workbook that expands beyond the limit, without expanding it', async () => {
    const bomb = rawWorkbook(DAYTON, { extra: { 'xl/media/image1.bin': new Uint8Array(41 * 1024 * 1024) } });
    expect(bomb.length).toBeLessThan(100_000);
    expect(await parseDocument({ filename: 'values.xlsx', bytes: bomb })).toMatchObject({ ok: false, code: 'too_large' });
  });

  it('does not trust the size that an archive declares', async () => {
    const honest = zipSync({ 'xl/workbook.xml': strToU8(' '.repeat(3_000_000)), 'xl/other.xml': strToU8('') });
    expect(await parseDocument({ filename: 'values.xlsx', bytes: declareSize(honest, 100) })).toMatchObject({ ok: false, code: expect.stringMatching(/malformed|empty/) });
  });

  it('refuses a PDF whose content expands beyond the limit', async () => {
    const bytes = onePagePdf({ dictionary: '/Filter /FlateDecode', stream: zlibSync(new Uint8Array(20 * 1024 * 1024).fill(32)) });
    expect(bytes.length).toBeLessThan(100_000);
    expect(await parseDocument({ filename: 'drawing.pdf', bytes })).toMatchObject({ ok: false, code: 'too_large' });
  });

  it('reads the text of a very detailed drawing, without looking for box edges in it', async () => {
    const boxes = ascii('BT /F1 10 Tf 72 700 Td (Dayton) Tj ET 104 690 m 104 720 l S BT /F1 10 Tf 107 700 Td (Ohio) Tj ET\n');
    const read = async (strokes: number) => {
      const stream = zlibSync(join(ascii('10 10 m 90 90 l S\n'.repeat(strokes)), boxes));
      return documentOf(await parseDocument({ filename: 'site plan.pdf', bytes: onePagePdf({ dictionary: '/Filter /FlateDecode', stream }) })).text;
    };
    expect(await read(10)).toBe('Dayton   Ohio');
    expect(await read(60_000)).toBe('Dayton Ohio');
  });

  it('refuses a small PDF that prints more text than anyone could read', async () => {
    const line = '(The roof was replaced in spring and the insured kept the invoices for it.) Tj 0 -0.03 Td\n';
    const stream = zlibSync(ascii(`BT /F1 8 Tf 72 700 Td\n${line.repeat(20_000)}ET`));
    const bytes = onePagePdf({ dictionary: '/Filter /FlateDecode', stream });
    expect(bytes.length).toBeLessThan(100_000);
    expect(await parseDocument({ filename: 'letter.pdf', bytes })).toMatchObject({ ok: false, code: 'too_large', message: expect.stringContaining('too much text') });
  });

  it('refuses a workbook that repeats one long text in thousands of cells', async () => {
    const shared = `<sst count="1" uniqueCount="1"><si><t>${'Water damage. '.repeat(2_000)}</t></si></sst>`;
    const rows = Array.from({ length: 5_000 }, (_, r) => `<row r="${r + 1}"><c r="A${r + 1}" t="s"><v>0</v></c></row>`).join('');
    const result = await parseDocument({ filename: 'values.xlsx', bytes: rawWorkbook(rows, { extra: { 'xl/sharedStrings.xml': strToU8(shared) } }) });
    expect(result).toMatchObject({ ok: false, code: 'too_large', message: expect.stringContaining('too much text') });
  });

  it('counts the fields of a huge CSV file without keeping them', async () => {
    const result = await parseDocument({ filename: 'export.csv', bytes: ascii('1,'.repeat(1_000_000)) });
    expect(result).toMatchObject({ ok: false, code: 'too_many_cells', message: expect.stringContaining('1,000,000 filled cells') });
  });

  it('accepts a CSV file that is mostly empty', async () => {
    const doc = documentOf(await parseDocument({ filename: 'export.csv', bytes: ascii(`Location,Building${','.repeat(500_000)}\nDayton,4100000${'\n'.repeat(500_000)}`) }));
    expect(doc.text).toBe('Sheet: export\nRow 1 | A: Location | B: Building\nRow 2 | A: Dayton | B: 4100000');
  });

  it('refuses a text file with too many lines', async () => {
    expect(await parseDocument({ filename: 'log.txt', bytes: ascii('a\n'.repeat(60_000)) })).toMatchObject({ ok: false, code: 'too_large' });
    expect(documentOf(await parseDocument({ filename: 'log.txt', bytes: ascii('a\n'.repeat(40_000)) })).lines).toHaveLength(40_000);
  });

  it('reads a workbook with a drop-down list and a merge over whole columns', async () => {
    const after = '<mergeCells count="1"><mergeCell ref="D1:F1048576"/></mergeCells><dataValidations count="1"><dataValidation type="list" sqref="C1:C1048576"><formula1>"Yes,No"</formula1></dataValidation></dataValidations><drawing r:id="rId9"/>';
    const doc = documentOf(await parseDocument({ filename: 'values.xlsx', bytes: rawWorkbook(DAYTON, { after }) }));
    expect(doc.sheets?.[0]?.cells.map(({ a, w }) => [a, w])).toEqual([['A1', 'Location'], ['B1', 'Building'], ['A2', 'Dayton'], ['B2', '4100000']]);
  });
});

describe('unusual but readable files', () => {
  it('opens a PDF that only has an owner password', async () => {
    expect(documentOf(await parseDocument({ filename: 'application.pdf', bytes: encryptedPdf('') })).text).toBe('Named insured: Delmar Print Works, LLC');
  });

  it('trusts the content over the file name', async () => {
    expect(await parseDocument({ filename: 'application.txt', bytes: await pdfWithPages(1) })).toMatchObject({ ok: true, kind: 'pdf', mime: 'application/pdf' });
    expect(await parseDocument({ filename: 'values.pdf', bytes: rawWorkbook(DAYTON) })).toMatchObject({ ok: true, kind: 'xlsx' });
  });

  it('reads a workbook whose tags carry a prefix', async () => {
    const { text } = documentOf(await parseDocument({ filename: 'export.xlsx', bytes: rawWorkbook(DAYTON, { prefix: 'x' }) }));
    expect(text).toBe('Sheet: SOV\nRow 1 | A: Location | B: Building\nRow 2 | A: Dayton | B: 4100000');
  });

  it('names a damaged page and still reads the others', async () => {
    const bytes = rawPdf([plain('/Type /Catalog /Pages 2 0 R'), plain('/Type /Pages /Kids [3 0 R 9 0 R] /Count 2'), page('5 0 R'), FONT, { dictionary: '', stream: NAMED_INSURED }]);
    const doc = documentOf(await parseDocument({ filename: 'application.pdf', bytes }));
    expect(doc.text).toContain('Delmar Print Works, LLC');
    expect(doc).toMatchObject({ quality: 'unreadable', warnings: ['Page 2 is damaged and could not be read. Ask for a new copy.'] });
  });

  it('explains what to do with a form that only Adobe Reader can show', async () => {
    const notice = ascii('BT /F1 12 Tf 72 700 Td (Please wait... If this message is not eventually replaced with the proper contents of the document) Tj ET');
    const result = await parseDocument({ filename: 'form.pdf', bytes: onePagePdf({ dictionary: '', stream: notice }) });
    expect(result).toMatchObject({ ok: false, code: 'unsupported_type', message: expect.stringContaining('Print it to a new PDF') });
  });
});

describe('damaged files', () => {
  /** Overwrites, removes or repeats a few stretches of a good file. */
  function damage(good: Uint8Array, random: () => number): Uint8Array {
    const from = Math.floor(random() * good.length);
    const length = 1 + Math.floor(random() * 200);
    const [head, middle, tail] = [good.slice(0, from), good.slice(from, from + length), good.slice(from + length)];
    const kind = Math.floor(random() * 3);
    if (kind === 0) return join(head, randomBytes(middle.length, random), tail);
    return kind === 1 ? join(head, tail) : join(head, middle, middle, tail);
  }

  it('never throws, and never gives a document with wrong offsets', async () => {
    const random = numbers(20_261_230);
    const good: Array<[string, Uint8Array]> = [['a.pdf', await pdfWithPages(2)], ['b.pdf', encryptedPdf('')], ['c.xlsx', rawWorkbook(DAYTON)], ['d.csv', ascii('Location,Building\n"Dayton, OH",4100000\n')]];
    let refused = 0;
    for (let round = 0; round < 40; round += 1) {
      for (const [filename, bytes] of good) {
        const result = await parseDocument({ filename, bytes: damage(bytes, random) });
        if (!result.ok) {
          refused += 1;
          expect(result.message).toMatch(/^[A-Z].*\.$/);
          continue;
        }
        const { text, lines = [], sheets = [] } = result.doc;
        for (const line of lines) expect(text.slice(line.start, line.end)).toBe(line.text);
        for (const { cells } of sheets) for (const { start, end, w } of cells) if (start !== undefined) expect(text.slice(start, end)).toBe(w);
      }
    }
    expect(refused).toBeGreaterThan(20);
  });
});
