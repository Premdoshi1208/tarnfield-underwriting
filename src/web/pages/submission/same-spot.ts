import type { SourceRef } from '../../../shared/domain';

/** Whether two references point at the same place in the same document. */
export function sameSpot(a: SourceRef, b: SourceRef): boolean {
  if (a.docId !== b.docId) return false;
  if (a.cell || b.cell) return a.cell === b.cell && a.sheet === b.sheet;
  if (a.start !== undefined && b.start !== undefined) return a.start === b.start && a.end === b.end;
  return a.page === b.page && a.quote === b.quote;
}
