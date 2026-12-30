/** Checks that citations lead somewhere: the id exists, and each quote is still at its place in the document. */
import type { SourceRef } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { groundQuote } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import type { Tool, ToolTypes } from './tool';

function isAtItsPlace(ref: SourceRef, documents: CaseDocument[]): boolean {
  const document = documents.find(({ record }) => record.id === ref.docId);
  if (!document) return false;
  if (ref.start !== undefined && ref.end !== undefined) return document.parsed.text.slice(ref.start, ref.end) === ref.quote;
  return groundQuote(document, ref.quote) !== null;
}

const validateEvidence: Tool<ToolTypes['validate_evidence']['input'], ToolTypes['validate_evidence']['output']> = {
  description: 'Checks that citations exist and that their quotes are in the documents.',
  effect: 'read',
  allowedFor: ['verification'],
  input: { type: 'object', properties: { citations: { type: 'array', items: { type: 'string' }, maxItems: 500 } }, required: ['citations'], additionalProperties: false },
  run: ({ citations }, { documents, evidence }) => {
    const known = new Map(evidence().map((item) => [item.id, item]));
    return citations.map((citation) => {
      const refs = known.get(citation)?.refs ?? [];
      return { citation, isKnown: known.has(citation), sources: refs.length, broken: refs.filter((ref) => !isAtItsPlace(ref, documents)).length };
    });
  },
  answer: (checks) => checks.map(({ citation, isKnown, broken }) => `${citation}: ${!isKnown ? 'unknown' : broken > 0 ? 'quote not found' : 'valid'}`).join('\n'),
  describe: ({ citations }) => plural(citations.length, 'citation'),
  summarize: (checks) => {
    const invalid = checks.filter(({ isKnown, broken }) => !isKnown || broken > 0);
    const sources = checks.reduce((sum, check) => sum + check.sources, 0);
    return invalid.length === 0 ? `all valid, ${plural(sources, 'quote')} found in the documents` : `not valid: ${invalid.map(({ citation }) => citation).join(', ')}`;
  },
};

export const evidenceTools = { validate_evidence: validateEvidence };
