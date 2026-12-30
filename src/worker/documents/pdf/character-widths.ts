/**
 * Advance widths of Helvetica for the printable ASCII range, in thousandths of
 * the font size. PDF.js reports one width for a whole run of text, so the place
 * of a word inside a run has to be estimated. Proportions are close enough
 * across text fonts to put a highlight on the right word.
 */
const HELVETICA_ASCII_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // space to /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0 to ?
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ to O
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P to _
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` to o
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // p to ~
];
const DEFAULT_WIDTH = 556;
const FIRST_CODE = 32;

/** Width of the text at font size 1. */
export function estimateWidth(text: string): number {
  let total = 0;
  for (let i = 0; i < text.length; i += 1) total += HELVETICA_ASCII_WIDTHS[text.charCodeAt(i) - FIRST_CODE] ?? DEFAULT_WIDTH;
  return total / 1000;
}

/** Estimated position of character `index` in `text`, as a fraction of the width of the text. */
export function fractionAt(text: string, index: number): number {
  const total = estimateWidth(text);
  return total === 0 ? 0 : estimateWidth(text.slice(0, index)) / total;
}
