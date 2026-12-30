/** How long submissions have been waiting where they are now. */
import type { AuditEvent, EventType, SubmissionStatus, SubmissionSummary } from '../../shared/domain';
import { businessDaysBetween } from '../../shared/format';
import { STATUS_LABEL, TRANSITIONS, isOpen } from '../../shared/workflow';

/** What brings a submission into each stage, for stages that were entered without a status event. */
const ENTERED_BY: Partial<Record<SubmissionStatus, EventType[]>> = {
  processing: ['run.started'],
  needs_info: ['run.completed'],
  awaiting_broker: ['broker.request_approved'],
  ready: ['run.completed'],
  referred: ['decision.recorded'],
  returned: ['decision.recorded'],
  failed: ['run.failed', 'run.completed'],
};

export interface StageWait {
  stage: SubmissionStatus;
  label: string;
  count: number;
  averageDays: number;
}

/** Average wait per stage with open submissions in it, longest first. */
export function stageWaits(summaries: SubmissionSummary[], events: AuditEvent[], now: Date): StageWait[] {
  const history = new Map<string, AuditEvent[]>(summaries.map((summary) => [summary.id, []]));
  for (const event of [...events].sort((a, b) => a.seq - b.seq)) if (event.submissionId) history.get(event.submissionId)?.push(event);
  return (Object.keys(TRANSITIONS) as SubmissionStatus[])
    .filter(isOpen)
    .flatMap((stage) => {
      const waits = summaries.filter((s) => s.status === stage).map((s) => businessDaysBetween(new Date(enteredStageAt(s, history.get(s.id) ?? [])), now));
      return waits.length === 0 ? [] : [{ stage, label: STATUS_LABEL[stage], count: waits.length, averageDays: waits.reduce((sum, days) => sum + days, 0) / waits.length }];
    })
    .sort((a, b) => b.averageDays - a.averageDays);
}

/** Preparing a submission again does not restart its clock when it comes back to the stage it was in. */
function enteredStageAt(summary: SubmissionSummary, history: AuditEvent[]): string {
  const { status } = summary;
  if (status === 'received') return summary.receivedAt;
  const changes = history.filter((event) => event.type === 'submission.status_changed' && (status === 'processing' || event.data.to !== 'processing'));
  const otherStage = changes.findLastIndex((event) => event.data.to !== status);
  const entered = changes[otherStage + 1] ?? history.findLast((event) => ENTERED_BY[status]?.includes(event.type));
  return entered?.at ?? summary.updatedAt;
}
