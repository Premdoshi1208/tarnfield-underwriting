import type { ParsedDocument } from '../../shared/domain';
import type { LoadedDocument, SearchHit } from '../contracts';
import { indexOf } from './grounding/document-index';
import { refForSpan } from './grounding/source-ref';
import { extractTables } from './tables/extract-tables';
import { stem, wordsOf } from './words';

/** A line of text or a table row, whichever a reader would point at. */
interface Passage {
  start: number;
  end: number;
  /** What a hit shows: a row with its column headings, or a line with the lines around it. */
  text: string;
  /** Range of the document that `text` prints. */
  shown: { start: number; end: number };
  words: string[];
  /** Words of the headings or of the lines around it. They help to rank a passage but are no match by themselves. */
  context: string[];
}

interface PassageIndex {
  passages: Passage[];
  averageLength: number;
  /** Number of passages that contain each word. */
  frequency: Map<string, number>;
}

const DEFAULT_LIMIT = 8;
const CONTEXT_WEIGHT = 0.35;
/** The usual BM25 constants, with less weight on length because passages are short. */
const SATURATION = 1.2;
const LENGTH_WEIGHT = 0.4;

/**
 * Keyword search with BM25 ranking. A score of about 1 means that a passage
 * has every word of the query. Words that are missing from the whole document
 * lower the score, so hits from several documents can be ranked together.
 */
export function searchDocument(doc: LoadedDocument, query: string, limit: number = DEFAULT_LIMIT): SearchHit[] {
  const terms = [...new Set(wordsOf(query).map(stem))];
  if (terms.length === 0) return [];
  const index = passagesOf(doc);
  const weights = new Map(terms.map((term) => [term, rarity(index, term)]));
  const best = [...weights.values()].reduce((sum, weight) => sum + weight, 0);

  const ranked = index.passages
    .map((passage) => ({ passage, score: scoreOf(passage, weights, index.averageLength) / best }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.passage.start - b.passage.start);

  const chosen: typeof ranked = [];
  for (const hit of ranked) {
    if (chosen.length >= limit) break;
    // A neighbor of a better hit is already printed with it.
    if (!chosen.some(({ passage }) => passage.shown.start <= hit.passage.start && passage.shown.end >= hit.passage.end)) chosen.push(hit);
  }
  return chosen.map(({ passage, score }) => ({
    ref: refForSpan(doc, passage.start, passage.end),
    score: Math.round(score * 1000) / 1000,
    text: passage.text,
  }));
}

function rarity({ passages, frequency }: PassageIndex, term: string): number {
  const found = frequency.get(term) ?? 0;
  return Math.log(1 + (passages.length - found + 0.5) / (found + 0.5));
}

function scoreOf({ words, context }: Passage, weights: Map<string, number>, averageLength: number): number {
  if (!words.some((word) => weights.has(word))) return 0;
  const lengthFactor = SATURATION * (1 - LENGTH_WEIGHT + (LENGTH_WEIGHT * words.length) / averageLength);
  let score = 0;
  for (const [term, weight] of weights) {
    const count = words.filter((word) => word === term).length + CONTEXT_WEIGHT * Math.min(1, context.filter((word) => word === term).length);
    score += (weight * count * (SATURATION + 1)) / (count + lengthFactor);
  }
  return score;
}

// ---- Passages -------------------------------------------------------------------

const indexes = new WeakMap<ParsedDocument, PassageIndex>();

function passagesOf(doc: LoadedDocument): PassageIndex {
  const known = indexes.get(doc.parsed);
  if (known) return known;

  const rows = rowPassages(doc);
  const passages = [...rows, ...linePassages(doc, rows)];
  const frequency = new Map<string, number>();
  for (const { words } of passages) for (const word of new Set(words)) frequency.set(word, (frequency.get(word) ?? 0) + 1);
  const averageLength = passages.reduce((sum, { words }) => sum + words.length, 0) / Math.max(1, passages.length);
  const index = { passages, frequency, averageLength };
  indexes.set(doc.parsed, index);
  return index;
}

const stemsOf = (text: string) => wordsOf(text).map(stem);

function rowPassages(doc: LoadedDocument): Passage[] {
  return extractTables(doc).flatMap((table) => {
    const headings = table.columns.map((column) => column.header);
    return [...table.rows, ...(table.totals ? [table.totals] : [])].map(({ cells, ref }) => ({
      start: ref.start!,
      end: ref.end!,
      shown: { start: ref.start!, end: ref.end! },
      text: cells.flatMap((cell, index) => (cell ? [headings[index] ? `${headings[index]}: ${cell.text}` : cell.text] : [])).join(' | '),
      words: cells.flatMap((cell) => (cell ? stemsOf(cell.text) : [])),
      context: headings.flatMap(stemsOf),
    }));
  });
}

/** Lines outside tables. Each one is shown with its neighbors on the same page or sheet or in the same paragraph. */
function linePassages(doc: LoadedDocument, rows: Passage[]): Passage[] {
  const { content } = indexOf(doc.parsed);
  const inOrder = [...rows].sort((a, b) => a.start - b.start);
  let row = 0;
  const isInRow = ({ start, end }: { start: number; end: number }) => {
    while (row < inOrder.length && inOrder[row]!.end < end) row += 1;
    return row < inOrder.length && inOrder[row]!.start <= start;
  };
  return [...doc.parsed.text.matchAll(/[^\n\f]+(?:\n[^\n\f]+)*/g)].flatMap((block) => {
    const lines = [...block[0].matchAll(/[^\n]+/g)].map(({ 0: text, index }) => {
      const start = block.index + index;
      const end = start + text.length;
      return { text, start, end, words: stemsOf(content.slice(start, end)) };
    });
    return lines.flatMap((line, i) => {
      if (line.words.length === 0 || isInRow(line)) return [];
      const printed = lines.slice(Math.max(0, i - 1), i + 2);
      return [{
        ...line,
        text: printed.map(({ text }) => text).join('\n'),
        shown: { start: printed[0]!.start, end: printed.at(-1)!.end },
        context: printed.filter((other) => other !== line).flatMap((other) => other.words),
      }];
    });
  });
}
