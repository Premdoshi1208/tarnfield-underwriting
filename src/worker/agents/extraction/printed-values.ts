/**
 * Reads an application by its layout alone. A form prints a value beside its
 * label, below it, or under the question that asks for it. This finds what the
 * extraction model overlooked, and it is all there is when no model answers.
 */
import type { FactKey } from '../../../shared/domain';
import { parseFactValue, readTypedValue } from '../../../shared/format';
import { foldWords, isBlank } from '../../analysis/text';
import { refForSpan } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import { FACTS } from './fact-catalog';
import { withoutTitle } from './ground-value';
import type { Statement } from './statement';

/** What the models read, completed with the numbers and dates that they overlooked or read differently. */
export function completeStatements(read: Statement[], printed: Statement[]): Statement[] {
  const isSame = (a: Statement, b: Statement) => a.key === b.key && a.value === b.value;
  const others = printed.filter((statement) => FACTS[statement.key].valueType !== 'text' && !read.some((other) => isSame(statement, other)));
  return [...read.map((statement) => (printed.some((other) => isSame(statement, other)) ? { ...statement, isConfirmed: true } : statement)), ...others];
}

/** When two values of one form compete, the check decides between them. */
export const mostProbable = (statements: Statement[]): Statement[] =>
  statements.filter((statement) => statement.part !== undefined || !statements.some((other) => other.key === statement.key && (other.confidence ?? 0) > (statement.confidence ?? 0)));

interface Cell {
  text: string;
  /** The words of the text between spaces, so that a label is only found as whole words. */
  words: string;
  /** Position in the text of the document. */
  start: number;
}

/** Descriptions of a protection run over several lines, so only a share counts among them. */
const KEYS = (Object.keys(FACTS) as FactKey[]).filter((key) => FACTS[key].group !== 'hazards' || FACTS[key].valueType === 'percent');
const LABELS = new Map(KEYS.map((key) => [key, FACTS[key].printedAs.map((label) => ` ${foldWords(label)} `)]));

/** Longer texts are sentences that only mention the words of a label. */
const LONGEST_LABEL = 90;
const hasLabel = ({ text, words }: Cell, labels: string[]): boolean =>
  text.length <= LONGEST_LABEL && labels.some((label) => (label === ' agency ' ? words === label : words.includes(label)));

/** Readers of PDF files leave at least three spaces between two columns. */
const COLUMN_GAP = / {3,}/g;

function linesOf(text: string): Cell[][] {
  let offset = 0;
  return text.split('\n').flatMap((line) => {
    const cells: Cell[] = [];
    let start = 0;
    for (const gap of [...line.matchAll(COLUMN_GAP), null]) {
      const cell = line.slice(start, gap?.index);
      if (cell.trim() !== '') cells.push({ text: cell.trim(), words: ` ${foldWords(cell)} `, start: offset + start + cell.length - cell.trimStart().length });
      if (gap) start = gap.index + gap[0].length;
    }
    offset += line.length + 1;
    return cells.length > 0 ? [cells] : [];
  });
}

/** Where a form prints the value that belongs to a label. One form keeps to one way. */
type Layout = (lines: Cell[][], line: number, cell: number) => { cell: Cell | undefined; isAnswer?: boolean };

const isQuestion = (cell: Cell): boolean => cell.text.endsWith('?');
const inColumn = (lines: Cell[][], from: number, to: number, cell: number): Cell | undefined => (lines[to]?.length === lines[from]!.length ? lines[to]![cell] : undefined);

const LAYOUTS: Layout[] = [
  (lines, line, cell) => ({ cell: lines[line]![cell + 1] }),
  (lines, line, cell) => ({ cell: isQuestion(lines[line]![cell]!) ? undefined : inColumn(lines, line, line + 1, cell) }),
  // The line under a question is the answer, whatever words it uses. A signature and its date stand above their labels.
  (lines, line, cell) => (isQuestion(lines[line]![cell]!)
    ? { cell: lines[line + 1]?.[0], isAnswer: true }
    : { cell: lines[line]!.length > 1 ? inColumn(lines, line, line - 1, cell) : undefined }),
];

interface Printed {
  key: FactKey;
  value: string | number;
  start: number;
  end: number;
}

export function readPrintedValues(document: CaseDocument): Statement[] {
  const lines = linesOf(document.parsed.text);
  const readings = LAYOUTS.map((layout) => KEYS.flatMap((key) => findValue(lines, key, layout) ?? []));
  const countNumbers = (values: Printed[]): number => values.filter(({ value }) => typeof value === 'number').length;
  const best = readings.reduce((most, values) => (countNumbers(values) > countNumbers(most) ? values : most));
  return best.map(({ key, value, start, end }) => ({ key, value, sources: [refForSpan(document, start, end)], confidence: null, method: 'form_layout', model: null }));
}

function findValue(lines: Cell[][], key: FactKey, layout: Layout): Printed | null {
  const labelsOfOthers = [...LABELS].flatMap(([other, labels]) => (other === key ? [] : labels));
  for (const label of LABELS.get(key)!) {
    for (const [line, cells] of lines.entries()) {
      for (const [index, cell] of cells.entries()) {
        if (!hasLabel(cell, [label])) continue;
        const { cell: found, isAnswer = false } = layout(lines, line, index);
        // An empty field is followed by the next label.
        const value = !found || (!isAnswer && hasLabel(found, labelsOfOthers)) ? null : readValue(key, found.text);
        if (!found || value === null) continue;
        const at = typeof value === 'string' ? Math.max(0, found.text.indexOf(value)) : 0;
        return { key, value, start: found.start + at, end: found.start + at + (at > 0 ? String(value).length : found.text.length) };
      }
    }
  }
  return null;
}

/** The whole cell is the value, or a sentence with a date or exactly one number in it. */
function readValue(key: FactKey, text: string): string | number | null {
  if (isBlank(text)) return null;
  const { valueType } = FACTS[key];
  if (valueType === 'text') return (IN_TEXT[key] ?? ((whole: string) => whole))(text);
  const value = readTypedValue(valueType, text) ?? (valueType === 'date' || hasOneNumber(text) ? parseFactValue(valueType, text) : null);
  return typeof value === 'boolean' ? null : value;
}

const hasOneNumber = (text: string): boolean => text.match(/\d[\d,.]*/g)?.length === 1;

/** The part of a longer answer that is the value. */
const IN_TEXT: Partial<Record<FactKey, (text: string) => string>> = {
  naics: withoutTitle,
  // "Lindgren Commercial Insurance, Sacramento, CA"
  broker_company: (text) => text.replace(/,[^,]+, [A-Z]{2}$/, ''),
  // "We are currently insured with Cobalt Ridge Insurance Company."
  current_carrier: (text) => /\binsured (?:with|by) (.+?)\.?$/i.exec(text)?.[1] ?? text,
};
