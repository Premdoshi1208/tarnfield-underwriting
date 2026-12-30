/**
 * Some seeded values are made from timestamps: the fingerprints of decisions,
 * corrections and analyses in their audit events, and the decision date inside
 * a policy record together with the key that identifies its content. They are
 * made again once the timestamps have moved. Otherwise every seeded record
 * would look changed.
 */
import { formatDate, officeDay } from '../../shared/format';
import type { SeedCase } from '../../shared/seed';
import { analysisRecord, correctionRecord, decisionRecord, recordNamedBy } from './fingerprints';
import { policyIdempotencyKey } from './policy-client';
import type { PasSubmission } from './policy-system';

export type SeedWorkflow = Omit<SeedCase, 'parsed'>;

export function deriveAgain(original: SeedWorkflow, moved: SeedWorkflow): SeedWorkflow {
  const printed = (at: string) => formatDate(officeDay(at), 'numeric');
  const decisionDates = new Map(original.decisions.map(({ at }, index) => [printed(at), printed(moved.decisions[index]!.at)]));
  const keys = new Map<unknown, string>();
  const policyAttempts = (moved.policyAttempts ?? []).map((attempt) => {
    const sent = attempt.request.body as PasSubmission;
    const date = decisionDates.get(sent.UW_DCSN_DT ?? '');
    if (!date) return attempt;
    const body: PasSubmission = { ...sent, UW_DCSN_DT: date };
    const idempotencyKey = attempt.idempotencyKey.replace(policyIdempotencyKey(sent), policyIdempotencyKey(body));
    keys.set(attempt.idempotencyKey, idempotencyKey);
    const headers = { ...(attempt.request.headers as Record<string, string>), 'idempotency-key': idempotencyKey };
    return { ...attempt, idempotencyKey, request: { ...attempt.request, headers, body } };
  });

  const { id } = moved.summary;
  const records = [...moved.analyses.map((analysis) => analysisRecord(id, analysis)), ...moved.decisions.map(decisionRecord), ...moved.corrections.map((item) => correctionRecord(id, item))];
  const fingerprints = new Map(records.map(({ key, hash }) => [key, hash]));
  const events = moved.events.map((event) => {
    const hash = fingerprints.get(recordNamedBy(event)?.key ?? '');
    const idempotencyKey = keys.get(event.data.idempotencyKey);
    return hash || idempotencyKey ? { ...event, data: { ...event.data, ...(hash ? { hash } : {}), ...(idempotencyKey ? { idempotencyKey } : {}) } } : event;
  });
  return { ...moved, policyAttempts, events };
}
