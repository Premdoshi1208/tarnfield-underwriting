import type { BBox, SourceRef, TextLine } from '../../../shared/domain';
import type { LoadedDocument } from '../../contracts';
import { fractionAt } from '../pdf/character-widths';
import { formatRange } from '../sheet/cell-address';
import { indexOf, type DocumentIndex, type PlacedCell } from './document-index';
import type { Span } from './folded-text';

/** Points at a span of canonical text. Whitespace at either end is left out. */
export function refForSpan(doc: LoadedDocument, start: number, end: number): SourceRef {
  const { text } = doc.parsed;
  let from = Math.min(Math.max(0, start), text.length);
  let to = Math.min(Math.max(from, end), text.length);
  while (from < to && /\s/.test(text[from]!)) from += 1;
  while (to > from && /\s/.test(text[to - 1]!)) to -= 1;
  return refForPieces(doc, [{ start: from, end: to }]);
}

/**
 * Points at one or more pieces of text that belong together, such as the lines
 * of a wrapped table cell. `start` and `end` are only set for a single piece,
 * because the text between two pieces belongs to other columns. When they are
 * set, `text.slice(start, end)` is the quote.
 */
export function refForPieces(doc: LoadedDocument, pieces: Span[]): SourceRef {
  const { record, parsed } = doc;
  const index = indexOf(parsed);
  const [first] = pieces;
  const ref: SourceRef = {
    docId: record.id,
    filename: record.filename,
    kind: record.kind,
    quote: pieces.map(({ start, end }) => parsed.text.slice(start, end)).join(' '),
    ...(index.cells.length > 0 ? cellPosition(index, pieces) : linePosition(index, pieces, parsed.pages)),
  };
  return pieces.length === 1 ? { ...ref, start: first!.start, end: first!.end } : ref;
}

type Position = Pick<SourceRef, 'page' | 'lineIds' | 'bboxes' | 'sheet' | 'cell' | 'row'>;

function cellPosition(index: DocumentIndex, pieces: Span[]): Position {
  const covered = pieces.flatMap(({ start, end }) => cellsWithin(index, start, end));
  // A sheet heading or row number has no cell of its own; the next cell is on the same sheet.
  const first = covered[0] ?? index.cells.find((cell) => cell.start >= pieces[0]!.start) ?? index.cells.at(-1)!;
  const cells = covered.filter((cell) => cell.sheet === first.sheet).map(({ cell }) => cell);
  if (cells.length === 0) return { sheet: first.sheet };
  const rows = cells.map((cell) => cell.r);
  const columns = cells.map((cell) => cell.c);
  const range = { top: Math.min(...rows), left: Math.min(...columns), bottom: Math.max(...rows), right: Math.max(...columns) };
  return { sheet: first.sheet, cell: formatRange(range), ...(range.top === range.bottom ? { row: range.top } : {}) };
}

function cellsWithin(index: DocumentIndex, start: number, end: number): PlacedCell[] {
  const cells: PlacedCell[] = [];
  for (let i = Math.max(0, index.cellIndexAt(start)); i < index.cells.length && index.cells[i]!.start < end; i += 1) {
    if (index.cells[i]!.end > start) cells.push(index.cells[i]!);
  }
  return cells;
}

function linePosition(index: DocumentIndex, pieces: Span[], pages: LoadedDocument['parsed']['pages']): Position {
  const first = index.lines[Math.max(0, index.lineIndexAt(pieces[0]!.start))];
  if (!first) return {};
  const size = pages?.find((page) => page.page === first.page);
  const lineIds: string[] = [];
  const bboxes: BBox[] = [];
  for (const { start, end } of pieces) {
    for (let i = Math.max(0, index.lineIndexAt(start)); i < index.lines.length && index.lines[i]!.start < end; i += 1) {
      const line = index.lines[i]!;
      // Boxes are relative to one page, so a passage that runs over is shown where it begins.
      if (line.page !== first.page || line.end <= start) continue;
      if (!lineIds.includes(line.id)) lineIds.push(line.id);
      if (size) bboxes.push(...boxesWithin(line, start, end, size.height / size.width));
    }
  }
  return { page: first.page, lineIds, ...(bboxes.length > 0 ? { bboxes } : {}) };
}

function boxesWithin(line: TextLine, start: number, end: number, pageRatio: number): BBox[] {
  const segments = line.segments ?? (line.bbox ? [{ text: line.text, start: line.start, end: line.end, bbox: line.bbox }] : []);
  return segments.flatMap((segment) => {
    if (segment.start >= end || segment.end <= start) return [];
    const [x0, y0, x1, y1] = segment.bbox;
    const isSideways = segment.text.length > 3 && (y1 - y0) * pageRatio > x1 - x0;
    if ((start <= segment.start && end >= segment.end) || isSideways) return [segment.bbox];
    const place = (offset: number) => x0 + (x1 - x0) * fractionAt(segment.text, Math.min(Math.max(offset, segment.start), segment.end) - segment.start);
    return [[round(place(start)), y0, round(place(end)), y1] satisfies BBox];
  });
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;
