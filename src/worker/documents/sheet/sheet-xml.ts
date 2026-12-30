import { indexOfAscii } from '../detect-type';
import { decodeText } from '../text/decode-text';

const LESS_THAN = 0x3c;
const GREATER_THAN = 0x3e;
const SLASH = 0x2f;
/** Bytes that can follow a tag name: white space, "/" and ">". */
const NAME_ENDS = [0x20, 0x09, 0x0a, 0x0d, SLASH, GREATER_THAN];

export interface SheetContent {
  /** Column settings and filled cells, as a worksheet that ExcelJS can read. */
  slim: string;
  filledCells: number;
  merges: string[];
}

/**
 * Takes the filled cells out of the XML of a sheet. Workbooks that are formatted
 * far below their data have hundreds of thousands of empty cells, and as text
 * they need more memory than the runtime has. So they are removed from the bytes
 * first, in place. Changes `xml`.
 */
export function readSheetXml(xml: Uint8Array): SheetContent {
  const prefix = tagPrefix(xml);
  const dataTag = indexOfAscii(xml, `<${prefix}sheetData`);
  const dataStart = dataTag < 0 ? xml.length : xml.indexOf(GREATER_THAN, dataTag) + 1;
  const dataLength = xml[dataStart - 2] === SLASH ? 0 : Math.max(0, indexOfAscii(xml.subarray(dataStart), `</${prefix}sheetData>`));

  const head = textOf(xml.subarray(0, Math.max(0, dataTag)), prefix);
  const tail = xml.subarray(dataStart + dataLength);
  const mergesStart = indexOfAscii(tail, `<${prefix}mergeCells`);
  const mergesLength = mergesStart < 0 ? 0 : Math.max(0, indexOfAscii(tail.subarray(mergesStart), `</${prefix}mergeCells>`));
  const merges = tagsOf(textOf(tail.subarray(mergesStart, mergesStart + mergesLength), prefix), 'mergeCell').flatMap((merge) => merge.ref ?? []);

  const { rows, filledCells } = dropEmptyCells(xml.subarray(dataStart, dataStart + dataLength), prefix);
  const format = /<sheetFormatPr\b[^>]*>/.exec(head)?.[0] ?? '';
  const columns = /<cols>[\s\S]*?<\/cols>/.exec(head)?.[0] ?? '';
  // ISO dates (t="d") would be read as the number before the first hyphen.
  const data = textOf(rows, prefix).replace(/(<c\b[^>]*\bt=)"d"/g, '$1"str"');
  return { slim: `<worksheet>${format}${columns}<sheetData>${data}</sheetData></worksheet>`, filledCells, merges };
}

/** Moves everything that is kept to the front of the buffer. */
function dropEmptyCells(xml: Uint8Array, prefix: string): { rows: Uint8Array; filledCells: number } {
  let read = 0;
  let write = 0;
  let filledCells = 0;
  let rowStart = 0;
  let rowContent = -1;
  const keepUntil = (end: number) => {
    xml.copyWithin(write, read, end);
    write += end - read;
    read = end;
  };

  for (let tag = xml.indexOf(LESS_THAN); tag >= 0; tag = xml.indexOf(LESS_THAN, read)) {
    keepUntil(tag);
    const end = xml.indexOf(GREATER_THAN, tag) + 1;
    if (end === 0) break;
    const isCell = isTag(xml, tag, `${prefix}c`);
    const isRow = isTag(xml, tag, `${prefix}row`);
    const closing = `</${prefix}c>`;
    if ((isCell || isRow) && xml[end - 2] === SLASH) {
      read = end;
    } else if (isCell && startsWith(xml, end, closing)) {
      read = end + closing.length;
    } else if (rowContent === write && isTag(xml, tag, `/${prefix}row`)) {
      write = rowStart;
      read = end;
    } else {
      if (isRow) rowStart = write;
      if (isCell) filledCells += 1;
      keepUntil(end);
      if (isRow) rowContent = write;
    }
  }
  return { rows: xml.subarray(0, write), filledCells };
}

function startsWith(bytes: Uint8Array, position: number, text: string): boolean {
  for (let i = 0; i < text.length; i += 1) if (bytes[position + i] !== text.charCodeAt(i)) return false;
  return true;
}

function isTag(xml: Uint8Array, position: number, name: string): boolean {
  return startsWith(xml, position + 1, name) && NAME_ENDS.includes(xml[position + 1 + name.length] ?? 0);
}

// ---- Text ------------------------------------------------------------------------

/** Some exporters write <x:worksheet><x:row> instead of <worksheet><row>. Gives "x:" or "". */
function tagPrefix(xml: Uint8Array): string {
  const start = String.fromCharCode(...xml.subarray(0, 2_000));
  return /<(\w+:)(?:workbook|worksheet|sst|styleSheet|Relationships)\b/.exec(start)?.[1] ?? '';
}

function textOf(xml: Uint8Array, prefix: string): string {
  const text = decodeText(xml);
  return prefix ? text.replaceAll(`<${prefix}`, '<').replaceAll(`</${prefix}`, '</') : text;
}

/** XML of a small part, without tag prefixes. */
export function readXml(xml: Uint8Array): string {
  return textOf(xml, tagPrefix(xml));
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Attributes of every tag with the given name. */
export function tagsOf(xml: string, name: string): Array<Record<string, string | undefined>> {
  return Array.from(xml.matchAll(new RegExp(`<${name}\\s([^>]*)>`, 'g')), ([, attributes]) =>
    Object.fromEntries(
      Array.from(attributes!.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), ([, key, double, single]) => [
        key!,
        (double ?? single ?? '').replace(/&(#x?[\da-f]+|\w+);/gi, (entity, code: string) => {
          if (!code.startsWith('#')) return ENTITIES[code] ?? entity;
          const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
          return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
        }),
      ]),
    ),
  );
}
