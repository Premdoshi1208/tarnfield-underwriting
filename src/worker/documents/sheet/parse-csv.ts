import { LIMITS } from '../../../shared/api';
import type { ParsedDocument, SheetCell } from '../../../shared/domain';
import { ParseFailure } from '../parse-failure';
import { decodeText } from '../text/decode-text';
import { TextMeter } from '../text-meter';
import { cellAddress } from './cell-address';
import { readTypedValue } from './cell-value';
import { renderSheets } from './sheet-text';

const DELIMITERS = [',', ';', '\t', '|'];
const SAMPLE_RECORDS = 25;

export function parseCsv(bytes: Uint8Array, filename: string): ParsedDocument {
  const text = decodeText(bytes);
  const declared = /^sep=(.)\n/i.exec(text);
  const body = declared ? text.slice(declared[0].length) : text;
  const delimiter = declared?.[1] ?? detectDelimiter(body);
  const firstRow = declared ? 2 : 1;

  const cells: SheetCell[] = [];
  const meter = new TextMeter();
  let filled = 0;
  const quotesMatch = forEachField(body, delimiter, (field, record, column) => {
    const shown = field && field.replace(/\s+/g, ' ').trim();
    if (!shown) return;
    filled += 1;
    if (filled > LIMITS.maxSheetCells) return;
    meter.add(shown);
    const [r, c] = [firstRow + record, column + 1];
    const { type, value } = readTypedValue(shown);
    cells.push({ a: cellAddress(r, c), r, c, v: type === 'text' ? field.trim() : value, w: shown });
  });
  if (filled === 0) throw new ParseFailure('empty', 'The file has no filled cells.');
  if (filled > LIMITS.maxSheetCells) {
    throw new ParseFailure('too_many_cells', `The file has ${filled.toLocaleString('en-US')} filled cells. The limit is ${LIMITS.maxSheetCells.toLocaleString('en-US')}. Send only the rows that matter.`);
  }

  const sheet = {
    name: filename.replace(/^.*[/\\]/, '').replace(/\.[^.]*$/, '') || 'Sheet1',
    rowCount: cells.at(-1)!.r,
    colCount: cells.reduce((max, cell) => Math.max(max, cell.c), 0),
    cells,
  };
  const warnings = quotesMatch ? [] : ['A quotation mark in this file is never closed, so quotation marks were read as plain characters. Check the columns.'];
  return { text: renderSheets([sheet]), quality: 'native', sheets: [sheet], warnings };
}

/**
 * The delimiter that splits the first records into the same number of fields.
 * That most records agree counts for more than the number of fields, because
 * "Dayton;4,100,000" has more commas than semicolons, but its header has none.
 */
function detectDelimiter(text: string): string {
  let best = ',';
  let bestScore = 0;
  for (const delimiter of DELIMITERS) {
    const widths: number[] = [];
    forEachField(text, delimiter, (_, record, column) => (widths[record] = column + 1), SAMPLE_RECORDS);
    const counts = new Map<number, number>();
    for (const width of widths) counts.set(width, (counts.get(width) ?? 0) + 1);
    const score = Math.max(...[...counts].map(([width, count]) => (count / widths.length) ** 2 * Math.log2(width)));
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  return best;
}

type OnField = (field: string, record: number, column: number) => void;

/**
 * Hands over one field at a time, because a small file can hold millions of
 * them. A stray quotation mark would swallow the rest of the file. In that case
 * all quotation marks count as plain characters and the result is false.
 */
function forEachField(text: string, delimiter: string, onField: OnField, maxRecords = Infinity): boolean {
  const quotesMatch = scan(text, delimiter, true, maxRecords, () => {});
  scan(text, delimiter, quotesMatch, maxRecords, onField);
  return quotesMatch;
}

/** Quoted fields may hold delimiters, line breaks and doubled quotation marks. Stops with false at one that never ends. */
function scan(text: string, delimiter: string, readsQuotes: boolean, maxRecords: number, onField: OnField): boolean {
  let [record, column, position] = [0, 0, 0];
  while (position <= text.length && record < maxRecords) {
    let quoted = '';
    let rest = position;
    if (readsQuotes) {
      let first = position;
      while (text[first] === ' ') first += 1;
      if (text[first] === '"') {
        const closing = closingQuote(text, first + 1);
        if (closing < 0) return false;
        quoted = text.slice(first + 1, closing).replaceAll('""', '"');
        rest = closing + 1;
      }
    }
    let end = rest;
    while (end < text.length && text[end] !== delimiter && text[end] !== '\n') end += 1;
    onField(quoted + text.slice(rest, end), record, column);

    if (text[end] === delimiter) column += 1;
    else [record, column] = [record + 1, 0];
    position = end + 1;
  }
  return true;
}

function closingQuote(text: string, from: number): number {
  let at = text.indexOf('"', from);
  while (at >= 0 && text[at + 1] === '"') at = text.indexOf('"', at + 2);
  return at;
}
