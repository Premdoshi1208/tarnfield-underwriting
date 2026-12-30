import { strToU8, unzipSync, zipSync, type UnzipFileInfo } from 'fflate';
import { LIMITS } from '../../../shared/api';
import { formatBytes } from '../../../shared/format';
import { ParseFailure } from '../parse-failure';
import { decodeText } from '../text/decode-text';
import { readSheetXml, readXml, tagsOf } from './sheet-xml';

/** A small ZIP file can expand to gigabytes. */
const MAX_EXPANDED_BYTES = 40 * 1024 * 1024;
/** Texts and formats are held as objects, which takes many times their size. */
const MAX_TEXT_AND_STYLE_BYTES = 8 * 1024 * 1024;

export interface SheetEntry {
  /** Sheet number in the slim archive, which is also its ExcelJS id. */
  id: number;
  name: string;
  hidden: boolean;
  merges: string[];
}

export interface WorkbookArchive {
  /** Archive that holds only cell values and styles. */
  slim: Uint8Array;
  sheets: SheetEntry[];
}

/**
 * Checks a workbook before anything is expanded, then repacks the parts that
 * hold cells. ExcelJS never sees the original, because it
 *  - creates one object per cell for a drop-down list on a whole column, which
 *    takes more memory than the runtime has for a file of a few kilobytes,
 *  - does the same for large merged areas,
 *  - fails on drawings, tables and comments it cannot resolve,
 *  - reads files with prefixed tags such as <x:row> as empty.
 */
export function openWorkbookArchive(bytes: Uint8Array): WorkbookArchive {
  const entries = listEntries(bytes);
  rejectOtherFormats(entries.map((entry) => entry.name));
  rejectLargeContent(entries);
  const parts = new Map(entries.map((entry) => [entry.name.replace(/\\/g, '/').replace(/^\//, ''), entry]));
  /** Each part is read once, because a crafted workbook can list the same large sheet a thousand times. */
  const read = (path: string) => {
    const entry = parts.get(path);
    parts.delete(path);
    return entry && expand(bytes, entry);
  };

  const workbookPart = read('xl/workbook.xml');
  if (!workbookPart) throw damaged();
  const workbook = readXml(workbookPart);
  const links = readXml(read('xl/_rels/workbook.xml.rels') ?? new Uint8Array());
  const targets = new Map(tagsOf(links, 'Relationship').map((tag) => [tag.Id, tag.Target]));

  const slimParts: Record<string, Uint8Array> = {};
  const sheets: SheetEntry[] = [];
  let filledCells = 0;
  for (const tag of tagsOf(workbook, 'sheet')) {
    const linkId = Object.entries(tag).find(([key]) => key.endsWith(':id'))?.[1];
    const target = targets.get(linkId) ?? '';
    // Chart sheets live in another folder and have no cells.
    if (!/worksheets\/[^/]+$/.test(target)) continue;
    const xml = read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    if (!xml) continue;
    const id = sheets.length + 1;
    const content = readSheetXml(xml);
    filledCells += content.filledCells;
    if (filledCells > LIMITS.maxSheetCells) {
      throw new ParseFailure('too_many_cells', `The workbook has more than ${LIMITS.maxSheetCells.toLocaleString('en-US')} filled cells, which is the limit. Send only the sheets that matter.`);
    }
    slimParts[`xl/worksheets/sheet${id}.xml`] = strToU8(content.slim);
    sheets.push({ id, name: tag.name ?? `Sheet ${id}`, hidden: tag.state === 'hidden' || tag.state === 'veryHidden', merges: content.merges });
  }

  for (const path of ['xl/styles.xml', 'xl/sharedStrings.xml']) {
    const xml = read(path);
    if (xml) slimParts[path] = strToU8(readXml(xml));
  }
  const usesMacDates = tagsOf(workbook, 'workbookPr').some((tag) => tag.date1904 === '1' || tag.date1904 === 'true');
  Object.assign(slimParts, workbookIndex(sheets, usesMacDates));
  return { slim: zipSync(slimParts, { level: 0 }), sheets };
}

const damaged = () => new ParseFailure('malformed', 'The workbook is damaged and cannot be opened. Ask for a new copy.');

function listEntries(bytes: Uint8Array): UnzipFileInfo[] {
  const entries: UnzipFileInfo[] = [];
  try {
    unzipSync(bytes, {
      filter: (entry) => {
        entries.push(entry);
        return false;
      },
    });
  } catch {
    throw damaged();
  }
  return entries;
}

function rejectOtherFormats(names: string[]): void {
  const has = (pattern: RegExp) => names.some((name) => pattern.test(name));
  if (has(/vbaProject\.bin$/i) || has(/^xl[/\\]macrosheets[/\\]/i)) {
    throw new ParseFailure('unsupported_type', 'This is a workbook with macros. Save it as a plain .xlsx file and send it again.');
  }
  if (has(/^\/?xl[/\\]workbook\.xml$/i)) return;
  if (has(/^\/?xl[/\\]workbook\.bin$/i)) throw new ParseFailure('unsupported_type', 'This is a binary workbook (.xlsb). Save it as .xlsx and send it again.');
  if (has(/^word[/\\]/i)) throw new ParseFailure('unsupported_type', 'This is a Word document. Save it as a PDF and send it again.');
  if (has(/^ppt[/\\]/i)) throw new ParseFailure('unsupported_type', 'This is a presentation. Save it as a PDF and send it again.');
  throw new ParseFailure('unsupported_type', 'This is a ZIP archive. Send the files inside it one by one.');
}

function rejectLargeContent(entries: UnzipFileInfo[]): void {
  const sizeOf = (parts: UnzipFileInfo[]) => parts.reduce((sum, entry) => sum + entry.originalSize, 0);
  const expanded = sizeOf(entries);
  if (expanded > MAX_EXPANDED_BYTES) {
    throw new ParseFailure('too_large', `The workbook expands to ${formatBytes(expanded)} when opened. The limit is ${formatBytes(MAX_EXPANDED_BYTES)}. Send only the sheets that matter.`);
  }
  if (sizeOf(entries.filter(({ name }) => /(?:styles|sharedStrings)\.xml$/i.test(name))) > MAX_TEXT_AND_STYLE_BYTES) {
    throw new ParseFailure('too_large', 'The workbook holds too much text or formatting to be opened here. Copy the sheets that matter to a new workbook and send that.');
  }
}

/** Expands one part. It is cut at its declared size, so a false size cannot exceed the limits checked before. */
function expand(bytes: Uint8Array, wanted: UnzipFileInfo): Uint8Array {
  let content: Uint8Array | undefined;
  try {
    content = unzipSync(bytes, { filter: (entry) => entry.name === wanted.name })[wanted.name];
  } catch {
    throw damaged();
  }
  if (!content) throw damaged();
  const isUtf16 = (content[0] === 0xff && content[1] === 0xfe) || (content[0] === 0xfe && content[1] === 0xff);
  return isUtf16 ? strToU8(decodeText(content)) : content;
}

/** Sheets get plain names here, because ExcelJS rejects some names that Excel allows. */
function workbookIndex(sheets: SheetEntry[], usesMacDates: boolean): Record<string, Uint8Array> {
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const list = sheets.map(({ id }) => `<sheet name="S${id}" sheetId="${id}" r:id="rId${id}"/>`).join('');
  const links = sheets.map(({ id }) => `<Relationship Id="rId${id}" Type="${relationships}/worksheet" Target="worksheets/sheet${id}.xml"/>`).join('');
  return {
    'xl/workbook.xml': strToU8(`<workbook xmlns:r="${relationships}"><workbookPr date1904="${usesMacDates ? 1 : 0}"/><sheets>${list}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${links}</Relationships>`),
  };
}
