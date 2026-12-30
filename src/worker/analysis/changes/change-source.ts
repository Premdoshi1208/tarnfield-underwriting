/** What could have caused a difference between two versions: new documents, corrections by a person, or reprocessing. */
import type { Analysis, DocumentRecord, FactCorrection, SourceRef, ValueChange } from '../../../shared/domain';
import { uniqueRefs } from '../evidence';

export interface ChangeContext {
  /** Documents that the later version read and the earlier one did not. */
  arrived: DocumentRecord[];
  /** The latest correction for each fact id, among those made since the earlier version. */
  corrections: Map<string, FactCorrection>;
  /** Set when the later version was run because of one correction and nothing else came in between. */
  correctionRun: string | null;
}

export function changeContext(previous: Analysis, next: Analysis, documents: DocumentRecord[], corrections: FactCorrection[]): ChangeContext {
  const seen = new Set(previous.documentIds);
  const made = [...corrections, ...next.facts.flatMap((fact) => fact.correction ?? [])];
  const recent = made
    .filter((correction) => Date.parse(correction.at) > Date.parse(previous.createdAt) && Date.parse(correction.at) <= Date.parse(next.createdAt))
    .sort((a, b) => a.at.localeCompare(b.at));
  return {
    arrived: documents.filter((document) => next.documentIds.includes(document.id) && !seen.has(document.id)),
    corrections: new Map(recent.map((correction) => [correction.factId, correction])),
    correctionRun: next.trigger === 'correction' && next.version === previous.version + 1 ? next.triggerDetail : null,
  };
}

/**
 * Attributes a changed value. A correction by a person comes first, then a new document
 * that states the value. Anything else was read differently from the same documents.
 */
export function sourceOfChange(context: ChangeContext, factIds: string[], refs: ReadonlyArray<SourceRef | null | undefined>): ValueChange['sourceOfChange'] {
  const correction = factIds.map((id) => context.corrections.get(id)).filter((found) => found !== undefined).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (correction) return { kind: 'correction', label: correction.reason, ref: null, by: correction.byName };

  const stated = uniqueRefs(refs);
  const arrivedIds = new Set(context.arrived.map((document) => document.id));
  const ref = stated.find((candidate) => arrivedIds.has(candidate.docId));
  if (ref) return { kind: 'document', label: ref.filename, ref };
  if (context.correctionRun !== null) return { kind: 'correction', label: context.correctionRun, ref: null };
  return { kind: 'reprocessing', label: 'Read again from the documents on file', ref: stated[0] ?? null };
}
