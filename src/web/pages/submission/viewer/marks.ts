import type { Analysis, ParsedDocument, SourceRef } from '../../../../shared/domain';
import { locationName } from '../locations';

/** A value the agents read from a document, drawn quietly on top of it. */
export interface Mark { key: string; label: string; ref: SourceRef; siblings: SourceRef[] }

/** Every extracted value found in one document, so the document links back to the facts. */
export function marksFor(analysis: Analysis | null, docId: string): Mark[] {
  if (!analysis) return [];
  const marks: Mark[] = [];
  const seen = new Set<string>();
  const add = (label: string, ref: SourceRef | undefined, siblings: SourceRef[]) => {
    if (!ref || ref.docId !== docId) return;
    const key = ref.cell ? `${ref.sheet}!${ref.cell}` : `${ref.start}-${ref.end}`;
    if (seen.has(key)) return;
    seen.add(key);
    marks.push({ key, label, ref, siblings });
  };
  for (const fact of analysis.facts) {
    for (const ref of fact.sources) add(`${fact.label}: ${fact.display}`, ref, fact.sources);
    for (const alt of fact.alternates) add(`${fact.label}: ${alt.display}`, alt.source, [alt.source, ...fact.sources]);
  }
  for (const claim of analysis.losses.claims) add(`Claim ${claim.claimNumber ?? ''}`.trim(), claim.source, [claim.source]);
  for (const row of analysis.locations) {
    const name = locationName(row);
    for (const [field, ref] of Object.entries(row.sources)) if (field === 'building' || field === 'contents' || field === 'businessIncome' || field === 'statedTotal') add(`${name}: ${FIELD[field]}`, ref, [ref]);
  }
  return marks;
}

const FIELD = { building: 'building value', contents: 'contents value', businessIncome: 'business income', statedTotal: 'total' } as const;

/** Boxes for a reference on PDF pages: its own boxes, or the boxes of the lines it names. */
export function boxesFor(ref: SourceRef, parsed: ParsedDocument): Array<{ page: number; box: [number, number, number, number] }> {
  const page = ref.page ?? 1;
  if (ref.bboxes?.length) return ref.bboxes.map((box) => ({ page, box }));
  const lines = parsed.lines?.filter((l) => l.bbox && (ref.lineIds ? ref.lineIds.includes(l.id) : ref.start !== undefined && ref.end !== undefined && l.start < ref.end && l.end > ref.start)) ?? [];
  return lines.map((l) => ({ page: l.page, box: l.bbox! }));
}

// ---- Spreadsheet addresses -------------------------------------------------------

export interface CellRange { r1: number; c1: number; r2: number; c2: number }

function parseAddress(a: string): { r: number; c: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(a.trim().toUpperCase());
  if (!m) return null;
  let c = 0;
  for (const ch of m[1]!) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: Number(m[2]), c };
}

export function parseRange(range: string): CellRange | null {
  const [from, to] = range.split(':');
  const a = parseAddress(from ?? '');
  const b = to ? parseAddress(to) : a;
  if (!a || !b) return null;
  return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) };
}

export const inRange = (range: CellRange | null, r: number, c: number): boolean => range !== null && r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2;

export function columnName(c: number): string {
  let name = '';
  for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
