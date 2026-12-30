import type { SourceRef } from '../../../shared/domain';
import type { LoadedDocument } from '../../contracts';
import { readTypedValue } from '../sheet/cell-value';
import { findInColumns } from './column-flow';
import { indexOf, type DocumentIndex } from './document-index';
import { findAll, foldText, type Folding, type Span } from './folded-text';
import { Label, labelAffinity } from './label-affinity';
import { refForPieces } from './source-ref';
import { readAmount, sameAmount } from './value-tokens';

/** One place where the quote was found. Wrapped table cells have several pieces. */
type Match = Span[];

export interface GroundOptions {
  /** Labels printed next to the value. They choose between repeated matches. */
  nearLabel?: string | string[];
  /** Offset at which the value was read, when it is known. */
  hintStart?: number;
}

/** A model that reports an offset may include or leave out a currency symbol or bracket. */
const HINT_TOLERANCE = 2;
/** Shorter digit strings are too common to accept inside a longer identifier. */
const MIN_IDENTIFIER_DIGITS = 4;

/**
 * Finds the place a quote was taken from. Strict readings come first, and a more
 * lenient one is only used when nothing was found, or when none of the matches
 * so far stands next to the label. Returns null when the text is not there.
 */
export function groundQuote(doc: LoadedDocument, quote: string, opts: GroundOptions = {}): SourceRef | null {
  const index = indexOf(doc.parsed);
  const labels = [opts.nearLabel ?? []].flat().map((label) => new Label(index, label)).filter((label) => !label.isEmpty);

  let firstChoice: Match | null = null;
  for (const wanted of readingsOf(quote, index.cells.length > 0)) {
    for (const matches of matchesByStrictness(index, wanted)) {
      const best = bestMatch(index, matches, labels, opts.hintStart);
      if (!best) continue;
      if (labels.length === 0 || best.affinity > 0) return refForPieces(doc, best.match);
      firstChoice ??= best.match;
    }
  }
  return firstChoice && refForPieces(doc, firstChoice);
}

/** Models like to add quotation marks and trailing dots, and may copy the row and column markers of a sheet. */
function readingsOf(quote: string, isSheet: boolean): string[] {
  const plain = quote
    .trim()
    .replace(/^(["'\u201C\u2018])([\s\S]*)["'\u201D\u2019]$/, '$2')
    .replace(/(?:\.{3}|\u2026)$/, '');
  const withoutMarkers = isSheet ? plain.replace(/(?:^|\s)(?:Row \d+ ?)?(?:\| ?)?[A-Z]{1,3}: /g, ' ').replace(/^Row \d+$/, '') : plain;
  return [...new Set([plain.trim(), withoutMarkers.trim()])].filter(Boolean);
}

function* matchesByStrictness(index: DocumentIndex, wanted: string): Generator<Match[]> {
  const amount = readAmount(wanted);
  if (amount) {
    yield index.numbers.filter((token) => sameAmount(token, amount)).map(toMatch);
    if (/^\d+$/.test(wanted) && wanted.length >= MIN_IDENTIFIER_DIGITS) {
      const insideDate = (span: Span) => index.dates.some((date) => span.start >= date.start && span.end <= date.end);
      yield findAll(index.folded('exact'), wanted).filter((span) => !insideDate(span)).map(toMatch);
    }
    return;
  }

  for (const folding of ['exact', 'ignoreCase', 'loose'] satisfies Folding[]) {
    yield findAll(index.folded(folding), needleFor(wanted, folding)).map(toMatch);
  }
  yield findInColumns(index, needleFor(wanted, 'loose'));

  const unpunctuated = needleFor(wanted, 'loose').replace(/[\s.,]+$/, '');
  if (unpunctuated) {
    yield findAll(index.folded('loose'), unpunctuated).map(toMatch);
    yield findInColumns(index, unpunctuated);
  }

  const date = readTypedValue(wanted);
  if (date.type === 'date') yield index.dates.filter((token) => token.iso === date.value).map(toMatch);
}

function toMatch({ start, end }: Span): Match {
  return [{ start, end }];
}

function needleFor(wanted: string, folding: Folding): string {
  return foldText(wanted, folding).text.trim();
}

function bestMatch(index: DocumentIndex, matches: Match[], labels: Label[], hintStart: number | undefined): { match: Match; affinity: number } | null {
  const ranked = matches.map((match) => {
    const { start, end } = match[0]!;
    const distance = hintStart === undefined ? 0 : Math.abs(start - hintStart);
    return {
      match,
      start,
      distance,
      isHinted: hintStart !== undefined && (distance <= HINT_TOLERANCE || (hintStart >= start && hintStart < end)),
      affinity: labels.length > 0 ? labelAffinity(index, start, labels) : 0,
      fillsCell: fillsCell(index, match),
    };
  });
  const hinted = ranked.find((candidate) => candidate.isHinted);
  if (hinted) return { ...hinted, affinity: 1 };
  ranked.sort((a, b) => b.affinity - a.affinity || a.distance - b.distance || Number(b.fillsCell) - Number(a.fillsCell) || a.start - b.start);
  return ranked[0] ?? null;
}

/** A value alone in its cell is better evidence than the same words inside a sentence. */
function fillsCell(index: DocumentIndex, match: Match): boolean {
  const { start, end } = match[0]!;
  if (index.cells.length > 0) {
    const cell = index.cells[index.cellIndexAt(start)];
    return cell?.start === start && cell.end === end;
  }
  const line = index.lines[index.lineIndexAt(start)];
  return (line?.segments ?? []).some((segment) => segment.start === start && segment.end === end);
}
