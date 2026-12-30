import type { BBox } from '../../../shared/domain';
import { stem, wordsOf } from '../words';
import type { DocumentIndex } from './document-index';
import { foldText } from './folded-text';

/**
 * How strongly a place in a document is labeled, from 0 to about 1. People read
 * a form by looking left of a value first and above it second, so that is how
 * places are ranked.
 */
const SAME_CELL = 1;
const PER_WORD_BETWEEN = 0.08;
const SAME_CELL_MINIMUM = 0.5;
const FIRST_TO_THE_LEFT = 0.95;
const PER_CELL_FURTHER_LEFT = 0.05;
const LEFT_MINIMUM = 0.6;
const DIRECTLY_ABOVE = 0.9;
const TWO_ABOVE = 0.75;
const COLUMN_HEADING = 0.6;
const LINE_ABOVE = 0.45;
const TO_THE_RIGHT = 0.3;

const PARTIAL_MATCH = 0.7;
const MIN_SHARED_WORDS = 0.6;

/** A cell that resembles a label. */
interface LabelPlace {
  /** Row in the sheet, or index of the line. */
  row: number;
  similarity: number;
  bbox: BBox | null;
}

/** One label, with what is known about it in one document. A frequent value shares this between all its matches. */
export class Label {
  readonly #index: DocumentIndex;
  readonly #phrase: string;
  readonly #stems: string[];
  readonly #similarities = new Map<string, number>();
  readonly #places = new Map<string, LabelPlace[]>();

  constructor(index: DocumentIndex, label: string) {
    this.#index = index;
    this.#phrase = foldText(label, 'loose').text.trim();
    this.#stems = wordsOf(label).map(stem);
  }

  get isEmpty(): boolean {
    return !this.#phrase;
  }

  similarity(text: string): number {
    let similarity = this.#similarities.get(text);
    if (similarity === undefined) {
      similarity = this.#compare(text);
      this.#similarities.set(text, similarity);
    }
    return similarity;
  }

  #compare(text: string): number {
    const { folded, stems } = this.#index.labelForm(text);
    if (` ${folded} `.includes(` ${this.#phrase} `)) return 1;
    if (this.#stems.length === 0) return 0;
    const shared = this.#stems.filter((word) => stems.includes(word)).length / this.#stems.length;
    return shared >= MIN_SHARED_WORDS ? shared * PARTIAL_MATCH : 0;
  }

  /** "Total insured value: $5" is labeled more clearly than "Total insured value is the sum of ... $5". */
  leadIn(text: string): number {
    const similarity = text ? this.similarity(text) : 0;
    if (similarity === 0) return 0;
    const { folded } = this.#index.labelForm(text);
    const at = folded.lastIndexOf(this.#phrase);
    const wordsBetween = at < 0 ? 0 : wordsOf(folded.slice(at + this.#phrase.length)).length;
    return Math.max(SAME_CELL_MINIMUM, SAME_CELL - PER_WORD_BETWEEN * wordsBetween) * similarity;
  }

  /** Cells of a sheet column that resemble the label, top to bottom. */
  inColumn(sheet: string, column: number): LabelPlace[] {
    return this.#placesIn(`${column}!${sheet}`, () =>
      this.#index.column(sheet, column).map(({ cell }) => ({ row: cell.r, similarity: this.similarity(cell.w), bbox: null })),
    );
  }

  /** Cells of a page that resemble the label, top to bottom. */
  onPage(page: number): LabelPlace[] {
    return this.#placesIn(String(page), () =>
      this.#index.linesOnPage(page).flatMap((row) => (this.#index.lines[row]!.segments ?? []).map(({ text, bbox }) => ({ row, similarity: this.similarity(text), bbox }))),
    );
  }

  #placesIn(area: string, read: () => LabelPlace[]): LabelPlace[] {
    let places = this.#places.get(area);
    if (!places) {
      places = read().filter(({ similarity }) => similarity > 0);
      this.#places.set(area, places);
    }
    return places;
  }
}

/**
 * Sum over all labels with falling weight, so that a row name together with a
 * column heading beats either of them, while several weak hits do not beat one
 * exact label.
 */
export function labelAffinity(index: DocumentIndex, offset: number, labels: Label[]): number {
  const affinityTo = index.cells.length > 0 ? besideCell : besideLine;
  return labels
    .map((label) => affinityTo(index, offset, label))
    .sort((a, b) => b - a)
    .reduce((sum, affinity, rank) => sum + affinity / 2 ** rank, 0);
}

const toTheLeft = (cellsBetween: number) => Math.max(LEFT_MINIMUM, FIRST_TO_THE_LEFT - PER_CELL_FURTHER_LEFT * cellsBetween);

function besideCell(index: DocumentIndex, offset: number, label: Label): number {
  const position = index.cellIndexAt(offset);
  const { sheet, cell, start } = index.cells[position]!;
  let best = label.leadIn(cell.w.slice(0, offset - start));
  for (let i = position - 1; i >= 0; i -= 1) {
    const other = index.cells[i]!;
    if (other.sheet !== sheet || other.cell.r !== cell.r) break;
    best = Math.max(best, toTheLeft(position - 1 - i) * label.similarity(other.cell.w));
  }
  for (const { row, similarity } of label.inColumn(sheet, cell.c)) {
    if (row >= cell.r) break;
    best = Math.max(best, (cell.r - row === 1 ? DIRECTLY_ABOVE : COLUMN_HEADING) * similarity);
  }
  return best;
}

function besideLine(index: DocumentIndex, offset: number, label: Label): number {
  const lineIndex = Math.max(0, index.lineIndexAt(offset));
  const line = index.lines[lineIndex]!;
  const parts = line.segments ?? [line];
  const own = Math.max(0, parts.findLastIndex((part) => part.start <= offset));
  const { text, start, bbox } = parts[own]!;

  let best = label.leadIn(text.slice(0, offset - start));
  parts.forEach((other, i) => {
    if (i < own) best = Math.max(best, toTheLeft(own - 1 - i) * label.similarity(other.text));
    if (i > own) best = Math.max(best, TO_THE_RIGHT * label.similarity(other.text));
  });

  const above = index.lines[lineIndex - 1];
  if (above?.page === line.page) best = Math.max(best, LINE_ABOVE * label.similarity(above.text));
  // Lines of plain text have no boxes and no columns.
  if (!bbox) return best;
  for (const place of label.onPage(line.page)) {
    if (place.row >= lineIndex) break;
    if (!isOver(place.bbox!, bbox)) continue;
    const distance = lineIndex - place.row;
    best = Math.max(best, (distance === 1 ? DIRECTLY_ABOVE : distance === 2 ? TWO_ABOVE : COLUMN_HEADING) * place.similarity);
  }
  return best;
}

function isOver(upper: BBox, lower: BBox): boolean {
  return Math.min(upper[2], lower[2]) > Math.max(upper[0], lower[0]);
}
