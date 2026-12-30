/** Says where a value was found, in words that lead a reader back to the page or cell. */
import type { SourceRef } from '../../../shared/domain';
import type { Block } from '../pdf/flow';
import { STYLE } from '../pdf/theme';
import { TIE } from '../pdf/typesetter';
import { sentenceList } from './context';

/**
 * One label per file, or per sheet of a workbook, with its pages or cells
 * gathered: "Schedule.xlsx, sheet SOV, cells H5:H11". A sum over a schedule has
 * a reference for every row, and a page is often cited more than once.
 */
export function sourceLabels(refs: SourceRef[]): string[] {
  const places = new Map<string, { noun: 'cell' | 'page'; spots: Set<string> }>();
  for (const ref of refs) {
    const file = ref.cell && ref.sheet ? `${ref.filename}, sheet ${ref.sheet}` : ref.filename;
    const place = places.get(file) ?? { noun: ref.cell ? 'cell' : 'page', spots: new Set() };
    // Emails are one page to a reader, whatever the parser made of them.
    const spot = ref.cell ?? (ref.page && ref.kind !== 'email' ? String(ref.page) : null);
    if (spot) place.spots.add(spot);
    places.set(file, place);
  }
  return [...places].map(([file, { noun, spots }]) => {
    if (spots.size === 0) return file;
    const list = noun === 'cell' ? mergeCells([...spots]) : [...spots];
    const several = list.length > 1 || list[0]!.includes(':');
    return `${file}, ${noun}${several ? 's' : ''}${TIE}${sentenceList(list)}`;
  });
}

/** One small line for issues and rules. Empty when there is nothing to point to, as with a missing document. */
export const evidenceLine = (refs: SourceRef[]): Block => ({ text: refs.length > 0 ? `Evidence: ${sourceLabels(refs).join('; ')}` : '', style: STYLE.detail, gap: 1 });

/** "H5", "H6" and "H7" become "H5:H7". Anything that is not a run down one column stays as it is. */
function mergeCells(cells: string[]): string[] {
  const runs: Array<{ column: string; from: number; to: number } | string> = [];
  for (const cell of cells) {
    const [, column, digits] = /^([A-Z]+)(\d+)$/.exec(cell) ?? [];
    const last = runs.at(-1);
    if (!column) runs.push(cell);
    else if (typeof last === 'object' && last.column === column && last.to + 1 === Number(digits)) last.to += 1;
    else runs.push({ column, from: Number(digits), to: Number(digits) });
  }
  return runs.map((run) => (typeof run === 'string' ? run : run.from === run.to ? `${run.column}${run.from}` : `${run.column}${run.from}:${run.column}${run.to}`));
}
