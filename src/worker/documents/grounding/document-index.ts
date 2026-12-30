import type { ParsedDocument, SheetCell, TextLine } from '../../../shared/domain';
import { stem, wordsOf } from '../words';
import { foldText, type FoldedText, type Folding, type Span } from './folded-text';
import { findDates, findNumbers, type DateToken, type NumberToken } from './value-tokens';

type Segment = NonNullable<TextLine['segments']>[number];

/** Text of a page cell without the differences that do not matter in a search. */
export interface FoldedSegment extends FoldedText {
  segment: Segment;
}

/** A text as it is compared with a label. */
export interface LabelForm {
  folded: string;
  stems: string[];
}

export interface PlacedCell {
  sheet: string;
  cell: SheetCell;
  start: number;
  end: number;
}

/** Lookups into one document, built on first use and kept as long as the document is. */
export class DocumentIndex {
  readonly lines: TextLine[];
  /** Cells in reading order. */
  readonly cells: PlacedCell[];
  /** Canonical text in which row numbers and column letters of spreadsheets are blank. Offsets are unchanged. */
  readonly content: string;

  readonly #folded = new Map<Folding, FoldedText>();
  readonly #labelForms = new Map<string, LabelForm>();
  #segments: FoldedSegment[][] | null = null;
  #columns: Map<string, PlacedCell[]> | null = null;
  #pages: Map<number, number[]> | null = null;
  #numbers: NumberToken[] | null = null;
  #dates: DateToken[] | null = null;

  constructor(doc: ParsedDocument) {
    this.lines = doc.lines ?? [];
    this.cells = (doc.sheets ?? []).flatMap((sheet) =>
      sheet.cells.flatMap((cell) => (cell.start === undefined || cell.end === undefined ? [] : [{ sheet: sheet.name, cell, start: cell.start, end: cell.end }])),
    );
    this.cells.sort((a, b) => a.start - b.start);
    this.content = this.cells.length > 0 ? this.#cellContent(doc.text) : doc.text;
  }

  #cellContent(text: string): string {
    let content = '';
    for (const { start, end } of this.cells) content += ' '.repeat(start - content.length) + text.slice(start, end);
    return content;
  }

  folded(folding: Folding): FoldedText {
    let folded = this.#folded.get(folding);
    if (!folded) {
      folded = foldText(this.content, folding);
      this.#folded.set(folding, folded);
    }
    return folded;
  }

  /** Cells of every line, in loose folding. */
  get segments(): FoldedSegment[][] {
    this.#segments ??= this.lines.map((line) =>
      (line.segments ?? []).map((segment) => {
        const { text, offsets } = foldText(segment.text, 'loose');
        return { segment, text: text.trimEnd(), offsets };
      }),
    );
    return this.#segments;
  }

  labelForm(text: string): LabelForm {
    let form = this.#labelForms.get(text);
    if (!form) {
      form = { folded: foldText(text, 'loose').text.trim(), stems: wordsOf(text).map(stem) };
      this.#labelForms.set(text, form);
    }
    return form;
  }

  /** Cells of a sheet column, top to bottom. */
  column(sheet: string, column: number): PlacedCell[] {
    this.#columns ??= groupBy(this.cells, (placed) => `${placed.cell.c}!${placed.sheet}`);
    return this.#columns.get(`${column}!${sheet}`) ?? [];
  }

  /** Indexes of the lines of a page, top to bottom. */
  linesOnPage(page: number): number[] {
    this.#pages ??= groupBy([...this.lines.keys()], (line) => this.lines[line]!.page);
    return this.#pages.get(page) ?? [];
  }

  /** Numbers in the text. A numeric cell is one token that also answers to its stored value. */
  get numbers(): NumberToken[] {
    this.#numbers ??= this.#cellNumbers(findNumbers(this.content));
    return this.#numbers;
  }

  #cellNumbers(printed: NumberToken[]): NumberToken[] {
    const numericCells = new Map(this.cells.flatMap(({ cell, start, end }) => (typeof cell.v === 'number' ? [[start, { value: cell.v, end }]] : [])));
    const outside: NumberToken[] = [];
    const inside = new Map<number, NumberToken>();
    for (const token of printed) {
      const cellStart = this.cells[this.cellIndexAt(token.start)]?.start ?? -1;
      if (numericCells.has(cellStart)) inside.set(cellStart, token);
      else outside.push(token);
    }
    const cells = Array.from(numericCells, ([start, { value, end }]) => {
      const token = inside.get(start);
      return { start, end, values: [...(token?.values ?? []), value], unit: token?.unit ?? null };
    });
    return [...outside, ...cells].sort((a, b) => a.start - b.start);
  }

  get dates(): DateToken[] {
    this.#dates ??= findDates(this.content);
    return this.#dates;
  }

  lineIndexAt(offset: number): number {
    return lastStartingAt(this.lines, offset);
  }

  cellIndexAt(offset: number): number {
    return lastStartingAt(this.cells, offset);
  }
}

function groupBy<Item, Key>(items: Item[], keyOf: (item: Item) => Key): Map<Key, Item[]> {
  const groups = new Map<Key, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Index of the last item that starts at or before the offset, or -1. */
function lastStartingAt(items: ReadonlyArray<Span | TextLine>, offset: number): number {
  let low = 0;
  let high = items.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (items[mid]!.start <= offset) low = mid + 1;
    else high = mid - 1;
  }
  return high;
}

const indexes = new WeakMap<ParsedDocument, DocumentIndex>();

export function indexOf(doc: ParsedDocument): DocumentIndex {
  let index = indexes.get(doc);
  if (!index) {
    index = new DocumentIndex(doc);
    indexes.set(doc, index);
  }
  return index;
}
