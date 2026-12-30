import { OPS, type PDFOperatorList } from 'unpdf/pdfjs';
import { boxAround, compose, IDENTITY, transformPoint, type Box, type Matrix, type PageSize } from './geometry';

/** A straight horizontal or vertical stroke or edge, in page coordinates. */
export type RuledLine = Box;

export interface PageDrawing {
  /** Table rules and box edges. */
  rules: RuledLine[];
  /** Share of the page covered by pictures, from 0 to 1. Overlaps are counted twice, up to 1. */
  pictureCoverage: number;
  /** Number of drawn path pieces. High when text was converted to outlines. */
  strokes: number;
  /** True when most of the text is invisible, as on scans that a copier made searchable. */
  hidesText: boolean;
}

/** Path commands as PDF.js packs them, with the number of coordinates that follow each one. */
const COORDINATES_BY_COMMAND = [2, 2, 6, 4, 0] as const;
const MOVE_TO = 0;
const LINE_TO = 1;
const CLOSE_PATH = 4;

/** PDF text rendering mode for text that is neither filled nor outlined. */
const INVISIBLE = 3;

/** Shorter strokes are underlines of a letter, tick marks or parts of a logo. */
const MIN_RULE_LENGTH = 8;
const STRAIGHT_TOLERANCE = 0.75;

/**
 * Reads box edges, table rules and picture positions from the drawing commands
 * of a page.
 *
 * Pictures are never decoded, because a full-page scan needs more memory than
 * the runtime has. The document is opened with `maxImageSize: 0`, which makes
 * PDF.js drop the paint command but keep the transform in front of it. A picture
 * always fills the unit square, so a transform after which nothing is painted
 * is the position of a picture on the page.
 */
export function readDrawing(operators: PDFOperatorList, viewportTransform: Matrix, page: PageSize): PageDrawing {
  const rules: RuledLine[] = [];
  let strokes = 0;
  let pictureArea = 0;

  let visibleTexts = 0;
  let hiddenTexts = 0;

  let matrix = viewportTransform;
  let textMode = 0;
  const saved: Array<{ matrix: Matrix; textMode: number }> = [];
  let awaitingPaint = false;

  const closeGroup = () => {
    if (awaitingPaint) pictureArea += visibleArea(matrix, page);
    awaitingPaint = false;
  };

  const addSegment = (from: readonly [number, number], to: readonly [number, number]) => {
    const box = boxAround([from, to]);
    const width = box.x1 - box.x0;
    const height = box.y1 - box.y0;
    if (Math.min(width, height) <= STRAIGHT_TOLERANCE && Math.max(width, height) >= MIN_RULE_LENGTH) rules.push(box);
  };

  operators.fnArray.forEach((operator, index) => {
    const args: unknown = operators.argsArray[index];
    switch (operator) {
      case OPS.save:
        saved.push({ matrix, textMode });
        break;
      case OPS.transform:
        matrix = compose(matrix, args as Matrix);
        awaitingPaint = true;
        break;
      case OPS.paintFormXObjectBegin: {
        const [formMatrix] = args as [Matrix | null];
        saved.push({ matrix, textMode });
        matrix = compose(matrix, formMatrix ?? IDENTITY);
        awaitingPaint = false;
        break;
      }
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        closeGroup();
        ({ matrix, textMode } = saved.pop() ?? { matrix: viewportTransform, textMode: 0 });
        break;
      case OPS.constructPath: {
        awaitingPaint = false;
        const path = (args as [number, [ArrayLike<number> | null]])[1][0];
        if (path) strokes += walkPath(path, matrix, addSegment);
        break;
      }
      case OPS.setTextRenderingMode:
        [textMode] = args as [number];
        break;
      case OPS.showText:
        awaitingPaint = false;
        if (textMode === INVISIBLE) hiddenTexts += 1;
        else visibleTexts += 1;
        break;
      case OPS.shadingFill:
        awaitingPaint = false;
        break;
    }
  });
  closeGroup();

  return { rules, strokes, pictureCoverage: Math.min(1, pictureArea / (page.width * page.height)), hidesText: hiddenTexts > visibleTexts };
}

function visibleArea(matrix: Matrix, page: PageSize): number {
  const box = boxAround([transformPoint(matrix, 0, 0), transformPoint(matrix, 1, 0), transformPoint(matrix, 0, 1), transformPoint(matrix, 1, 1)]);
  const width = Math.min(box.x1, page.width) - Math.max(box.x0, 0);
  const height = Math.min(box.y1, page.height) - Math.max(box.y0, 0);
  return Math.max(0, width) * Math.max(0, height);
}

function walkPath(
  path: ArrayLike<number>,
  matrix: Matrix,
  onSegment: (from: readonly [number, number], to: readonly [number, number]) => void,
): number {
  let start: [number, number] = [0, 0];
  let current: [number, number] = [0, 0];
  let pieces = 0;
  let i = 0;
  while (i < path.length) {
    const command = path[i] as keyof typeof COORDINATES_BY_COMMAND & number;
    const count = COORDINATES_BY_COMMAND[command];
    if (count === undefined) break;
    if (command === CLOSE_PATH) {
      onSegment(current, start);
      current = start;
    } else {
      const next = transformPoint(matrix, path[i + count - 1] ?? 0, path[i + count] ?? 0);
      if (command === LINE_TO) onSegment(current, next);
      if (command === MOVE_TO) start = next;
      else pieces += 1;
      current = next;
    }
    i += count + 1;
  }
  return pieces;
}
