/** Small helpers for working with pointers into documents. */
import type { DocClass, DocKind, SourceRef } from '../../shared/domain';

/** Text of one document, as the deterministic checks receive it. */
export interface DocumentText {
  docId: string;
  filename: string;
  docClass: DocClass | null;
  /** Canonical text. Offsets in a `SourceRef` refer to it. */
  text: string;
  kind?: DocKind;
  /** When the document arrived. Lets a later document replace an earlier one of the same type. */
  receivedAt?: string;
}

/** Drops gaps and repeated pointers to the same spot, keeping the order. */
export function uniqueRefs(refs: ReadonlyArray<SourceRef | null | undefined>): SourceRef[] {
  const seen = new Map<string, SourceRef>();
  for (const ref of refs) {
    if (!ref) continue;
    const spot = ref.cell !== undefined ? [ref.sheet, ref.cell] : ref.start !== undefined ? [ref.start, ref.end] : [ref.page, ref.quote];
    const key = JSON.stringify([ref.docId, ...spot]);
    if (!seen.has(key)) seen.set(key, ref);
  }
  return [...seen.values()];
}

function kindOf(document: DocumentText): DocKind {
  if (document.kind) return document.kind;
  const extension = /\.(pdf|xlsx|csv|txt)$/i.exec(document.filename)?.[1]?.toLowerCase();
  return (extension as DocKind | undefined) ?? 'email';
}

export function refForText(document: DocumentText, start: number, end: number): SourceRef {
  return { docId: document.docId, filename: document.filename, kind: kindOf(document), quote: document.text.slice(start, end), start, end };
}
