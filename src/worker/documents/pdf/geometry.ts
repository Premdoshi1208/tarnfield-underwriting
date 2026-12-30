/** PDF transformation matrix [a b c d e f]. */
export type Matrix = readonly [number, number, number, number, number, number];

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PageSize {
  width: number;
  height: number;
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that applies `inner` first and `outer` second. */
export function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [ia, ib, ic, id, ie, iff] = inner;
  return [a * ia + c * ib, b * ia + d * ib, a * ic + c * id, b * ic + d * id, a * ie + c * iff + e, b * ie + d * iff + f];
}

export function transformPoint([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] {
  return [a * x + c * y + e, b * x + d * y + f];
}

export function boxAround(points: ReadonlyArray<readonly [number, number]>): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * Clockwise quarter turns between the page and the direction a text run reads in.
 * Form numbers in a margin and tables printed sideways have a turn other than 0.
 * Layout always works in the reading frame, where text runs left to right and
 * lines go top to bottom, and boxes are mapped back to the page afterwards.
 */
export type Turn = 0 | 1 | 2 | 3;

export function toReadingFrame(turn: Turn, page: PageSize, x: number, y: number): [number, number] {
  switch (turn) {
    case 0: return [x, y];
    case 1: return [y, page.width - x];
    case 2: return [page.width - x, page.height - y];
    case 3: return [page.height - y, x];
  }
}

function toPagePoint(turn: Turn, page: PageSize, x: number, y: number): [number, number] {
  switch (turn) {
    case 0: return [x, y];
    case 1: return [page.width - y, x];
    case 2: return [page.width - x, page.height - y];
    case 3: return [y, page.height - x];
  }
}

export function toPageBox(turn: Turn, page: PageSize, box: Box): Box {
  return boxAround([toPagePoint(turn, page, box.x0, box.y0), toPagePoint(turn, page, box.x1, box.y1)]);
}
