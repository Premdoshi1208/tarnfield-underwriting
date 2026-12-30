/** Picks the lines of a form that can hold the answers, because the extraction model is paid for every line it reads. */

/** A value can stand above its label, as signatures do, or up to three lines below it. */
const LINES_ABOVE = 1;
const LINES_BELOW = 3;
/** When nearly everything is relevant, the untouched text is better than one with gaps. */
const WORTH_CUTTING = 0.85;

/**
 * The lines around the printed labels. A form that never prints one of the
 * labels words its questions differently, so then the whole text is returned.
 */
export function relevantText(text: string, labelsOfEachValue: string[][]): string {
  const lines = text.split('\n');
  const folded = lines.map((line) => line.toLowerCase());
  const isPrinted = (label: string) => folded.some((line) => line.includes(label));
  if (!labelsOfEachValue.every((labels) => labels.some(isPrinted))) return text;

  const labels = labelsOfEachValue.flat();
  const kept = new Set<number>();
  folded.forEach((line, index) => {
    if (!labels.some((label) => line.includes(label))) return;
    for (let near = Math.max(0, index - LINES_ABOVE); near <= Math.min(lines.length - 1, index + LINES_BELOW); near += 1) kept.add(near);
  });
  const indexes = [...kept].sort((a, b) => a - b);
  const part = indexes.map((index, position) => (position > 0 && indexes[position - 1] !== index - 1 ? `[...]\n${lines[index]!}` : lines[index]!)).join('\n');
  return part.length > text.length * WORTH_CUTTING ? text : part;
}
