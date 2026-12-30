import type { Analysis, DocumentRecord, SubmissionSummary } from '../../shared/domain';
import type { OtherSubmission } from '../analysis';

/** The few facts about a submission that duplicate detection compares. Kept apart, so that no analysis has to be loaded for it. */
export function similarityProfile(summary: SubmissionSummary, analysis: Analysis | null, documents: DocumentRecord[]): OtherSubmission {
  const requested = analysis?.facts.find((fact) => fact.key === 'effective_date')?.value;
  return {
    submissionId: summary.id,
    insured: summary.insured,
    broker: summary.broker.company,
    addresses: (analysis?.locations ?? []).map((l) => [l.address, l.city, l.state, l.zip].filter(Boolean).join(', ')).filter(Boolean),
    effectiveDate: typeof requested === 'string' ? requested : summary.effectiveDate,
    docHashes: documents.filter((document) => document.kind !== 'email').map((document) => document.sha256),
  };
}
