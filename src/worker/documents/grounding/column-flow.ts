import type { BBox } from '../../../shared/domain';
import type { DocumentIndex, FoldedSegment } from './document-index';
import { cutsToken, type Span } from './folded-text';

/** Lines to look down for the rest of a wrapped cell. A taller neighbor can put other lines in between. */
const MAX_LINES_DOWN = 3;
/** Largest distance to the next line of the same cell, in line heights. */
const MAX_LINE_DISTANCE = 1.6;
const SAME_EDGE = 0.008;

/**
 * Finds text that wraps inside one column of a page. In canonical text its
 * lines are interrupted by the cells of the other columns, so an ordinary
 * search cannot see it. Returns the pieces of every match.
 */
export function findInColumns(index: DocumentIndex, needle: string): Span[][] {
  const follow = (lineIndex: number, { segment }: FoldedSegment, rest: string): Span[] | null => {
    const { page } = index.lines[lineIndex]!;
    for (let i = lineIndex + 1; i <= lineIndex + MAX_LINES_DOWN && index.lines[i]?.page === page; i += 1) {
      for (const next of index.segments[i]!) {
        if (!continues(segment.bbox, next.segment.bbox)) continue;
        const { start, end } = next.segment;
        if (next.text.startsWith(rest) && !cutsToken(next.text, 0, rest.length)) return [{ start, end: start + next.offsets[rest.length - 1]! + 1 }];
        if (!rest.startsWith(`${next.text} `)) continue;
        const remainder = follow(i, next, rest.slice(next.text.length + 1));
        if (remainder) return [{ start, end }, ...remainder];
      }
    }
    return null;
  };

  const [firstWord = ''] = needle.split(' ', 1);
  return index.segments.flatMap((cells, lineIndex) =>
    cells.flatMap((cell) => {
      const { segment, text, offsets } = cell;
      for (let at = 0; at >= 0 && at < text.length; at = nextWord(text, at)) {
        if (!text.startsWith(firstWord, at) || !needle.startsWith(`${text.slice(at)} `)) continue;
        const rest = follow(lineIndex, cell, needle.slice(text.length - at + 1));
        if (rest) return [[{ start: segment.start + offsets[at]!, end: segment.end }, ...rest]];
      }
      return [];
    }),
  );
}

function nextWord(text: string, from: number): number {
  const space = text.indexOf(' ', from);
  return space < 0 ? -1 : space + 1;
}

/** True when `below` can be the next line of the cell that contains `above`. */
function continues(above: BBox, below: BBox): boolean {
  const height = above[3] - above[1];
  if (below[1] < above[1] + height / 2 || below[1] - above[3] > height * MAX_LINE_DISTANCE) return false;
  const shared = Math.min(above[2], below[2]) - Math.max(above[0], below[0]);
  return Math.abs(above[0] - below[0]) <= SAME_EDGE || shared > 0.5 * Math.min(above[2] - above[0], below[2] - below[0]);
}
