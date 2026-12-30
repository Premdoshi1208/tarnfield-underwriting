/**
 * Ties stored records to the audit trail. The event about a decision, a correction, an analysis or
 * a version of the guide holds the hash of its content, so a later change to the record shows, even
 * if it was made directly in the database.
 */
import type { Analysis, AuditEvent, Decision, FactCorrection, GuideVersion } from '../../shared/domain';
import { DECISION_LABEL } from '../../shared/workflow';
import { hashOf } from './canonical';

export interface Fingerprint {
  key: string;
  hash: string;
}

/** A stored record with a name that a person recognizes. */
export interface StoredRecord extends Fingerprint {
  title: string;
}

const analysisKey = (submissionId: string | null, version: unknown) => `analysis ${submissionId} ${version}`;
const guideKey = (version: unknown) => `guide ${version}`;

export const decisionRecord = (decision: Decision): StoredRecord => ({
  key: decision.id, hash: hashOf(decision), title: `The decision "${DECISION_LABEL[decision.type].toLowerCase()}" of ${decision.decidedByName} on ${decision.submissionId}`,
});

export const correctionRecord = (submissionId: string, correction: FactCorrection): StoredRecord => ({
  key: correction.id, hash: hashOf(correction), title: `A correction by ${correction.byName} on ${submissionId}`,
});

export const analysisRecord = (submissionId: string, analysis: Analysis): StoredRecord => ({
  key: analysisKey(submissionId, analysis.version), hash: hashOf(analysis), title: `Version ${analysis.version} of ${submissionId}`,
});

export const guideRecord = ({ version, rules }: GuideVersion): StoredRecord => ({ key: guideKey(version), hash: hashOf(rules), title: `Version ${version} of the appetite guide` });

/** The record an event vouches for, with the hash it had when the event was written. */
export function recordNamedBy({ type, submissionId, data }: Pick<AuditEvent, 'type' | 'submissionId' | 'data'>): Fingerprint | null {
  const hash = String(data.hash ?? data.contentHash);
  switch (type) {
    case 'decision.recorded': return { key: String(data.decisionId), hash };
    case 'fact.corrected': return { key: String(data.correctionId), hash };
    case 'analysis.recorded': return { key: analysisKey(submissionId, data.analysisVersion), hash };
    case 'guide.version_published': return { key: guideKey(data.version), hash };
    default: return null;
  }
}
