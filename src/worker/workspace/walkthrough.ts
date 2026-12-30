/** The guided walkthrough. A step is done when the audit trail or, for things only a browser can see, the browser says so. */
import type { WalkthroughStep } from '../../shared/api';
import type { AuditEvent, Person } from '../../shared/domain';
import { AUTHORITY, personById } from '../../shared/people';
import { formatMoney } from '../../shared/format';
import type { WorkspaceContext } from './context';
import { ApiError } from './errors';

export const WALKTHROUGH_SUBMISSION = 'SUB-10479';

/** Steps that leave no audit event, because looking at something is not an action. */
const VIEWED_STEPS = ['open', 'issues', 'evidence', 'changes'] as const;
type ViewedStep = (typeof VIEWED_STEPS)[number];

const isViewedStep = (step: string): step is ViewedStep => (VIEWED_STEPS as readonly string[]).includes(step);
const isUnderwriter = (person: Person | null) => person?.role === 'underwriter' || person?.role === 'senior_underwriter';

const page = (tab?: string) => `/submissions/${WALKTHROUGH_SUBMISSION}${tab ? `?tab=${tab}` : ''}`;

const STEPS: ReadonlyArray<Omit<WalkthroughStep, 'done'>> = [
  { id: 'open', title: 'Open the incomplete submission', detail: 'Orrin Cold Storage was prepared by the agents, but important information is missing.', href: page(), personaId: 'priya.raman' },
  { id: 'issues', title: 'Inspect what was detected', detail: 'Each item names the rule behind it and what would settle it.', href: page('issues'), personaId: 'priya.raman' },
  { id: 'evidence', title: 'Open the evidence for a finding', detail: 'Choose a source to see the exact line or cell in the original document.', href: page('issues'), personaId: 'priya.raman' },
  { id: 'request', title: 'Approve the request to the broker', detail: 'The draft asks only for what is missing. Change it if you like, then approve it. Nothing is really sent.', href: page('broker'), personaId: 'priya.raman' },
  { id: 'reply', title: 'Receive the simulated reply', detail: 'Deliver the prepared answer with its attachments.', href: page('broker'), personaId: 'priya.raman' },
  { id: 'reprocess', title: 'Let the agents finish', detail: 'They read the new documents and prepare a new version. The first one is kept.', href: page('briefing'), personaId: 'priya.raman' },
  { id: 'changes', title: 'Review what changed', detail: 'See which values, open items and rules are different, and why.', href: page('changes'), personaId: 'priya.raman' },
  { id: 'underwriter', title: 'Switch to the underwriter', detail: `An assistant cannot decide. Daniel Okafor can, up to ${formatMoney(AUTHORITY.underwriter)}.`, href: page('decision'), personaId: 'daniel.okafor' },
  { id: 'decision', title: 'Record a decision with a reason', detail: 'The decision is stored under his name, together with the evidence as it stands.', href: page('decision'), personaId: 'daniel.okafor' },
  { id: 'export', title: 'Export the audit record', detail: 'Download the report or the audit package from the decision.', href: page('decision'), personaId: null },
];

export function walkthrough(workspace: WorkspaceContext, person: Person): { submissionId: string; steps: WalkthroughStep[] } {
  const events = workspace.events.live(WALKTHROUGH_SUBMISSION);
  const viewed = new Set(workspace.state.value.viewed);
  const after = (from: AuditEvent | undefined, type: AuditEvent['type']) => (from ? events.find((event) => event.type === type && event.seq > from.seq) : undefined);

  const request = events.find((event) => event.type === 'broker.request_approved');
  const reply = after(request, 'broker.reply_received');
  const reprocessed = after(reply, 'analysis.recorded');
  const decision = after(reply, 'decision.recorded');
  const exported = after(decision, 'export.generated');
  const switched = reprocessed !== undefined && (isUnderwriter(person) || workspace.events.personasSince(reprocessed.seq).some((id) => isUnderwriter(personById(id))));

  const done: Record<string, boolean> = {
    open: viewed.has('open') || viewed.has('issues') || request !== undefined,
    issues: viewed.has('issues'),
    evidence: viewed.has('evidence'),
    request: request !== undefined,
    reply: reply !== undefined,
    reprocess: reprocessed !== undefined,
    changes: reprocessed !== undefined && viewed.has('changes'),
    underwriter: switched || decision !== undefined,
    decision: decision !== undefined,
    export: exported !== undefined,
  };
  return { submissionId: WALKTHROUGH_SUBMISSION, steps: STEPS.map((step) => ({ ...step, done: done[step.id] ?? false })) };
}

/** Notes that a person looked at something. Writes at most once per step. */
export function markViewed(workspace: WorkspaceContext, step: string): void {
  if (!isViewedStep(step)) throw new ApiError('invalid_request', `The walkthrough has no step "${step}" that can be reported.`);
  const { viewed } = workspace.state.value;
  if (!viewed.includes(step)) workspace.state.update({ viewed: [...viewed, step] });
}
