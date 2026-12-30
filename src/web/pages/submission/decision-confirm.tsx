import type { ReactNode } from 'react';
import type { DecisionType, SubmissionDetail } from '../../../shared/domain';
import { formatMoney, plural } from '../../../shared/format';
import { ROLE_LABEL } from '../../../shared/people';
import { DECISION_LABEL, DECISION_STATUS, isDecided } from '../../../shared/workflow';
import { useSession } from '../../lib/session';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/overlay';
import type { DecisionDraft } from './decision-draft';

interface Props {
  type: DecisionType;
  draft: DecisionDraft;
  isOverride: boolean;
  /** The file as it was when this opened. That is what the person has reviewed, so nothing here follows a later change. */
  file: SubmissionDetail;
  isPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDecision({ type, draft, isOverride, file, isPending, onConfirm, onClose }: Props) {
  const { persona } = useSession();
  const { summary, analysis, documents } = file;
  const openItems = analysis?.issues.filter((issue) => issue.status === 'open').length ?? 0;
  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open && !isPending) onClose(); }}
      title={`Confirm: ${DECISION_LABEL[type].toLowerCase()}`}
      description={isDecided(DECISION_STATUS[type]) ? 'This is a final decision. It cannot be edited afterwards.' : 'This is recorded with your name and the evidence as it stands now.'}
      footer={<><Button disabled={isPending} onClick={onClose}>Go back</Button><Button variant="primary" loading={isPending} onClick={onConfirm} data-testid="confirm-decision">Record decision</Button></>}
    >
      <dl className="divide-y divide-line text-sm [&>div]:grid [&>div]:grid-cols-[132px_minmax(0,1fr)] [&>div]:gap-3 [&>div]:py-2 [&_dt]:text-muted">
        <Row label="Submission">{summary.insured} <span className="ref text-muted">{summary.id}</span></Row>
        <Row label="Decision"><span className="font-semibold">{DECISION_LABEL[type]}</span></Row>
        <Row label="Decided by">{persona.name}, {ROLE_LABEL[persona.role].toLowerCase()}</Row>
        <Row label="Insured value">{formatMoney(summary.tiv)}{persona.authorityLimit ? <span className="text-muted"> against authority of {formatMoney(persona.authorityLimit)}</span> : null}</Row>
        <Row label="Reason">{draft.reason}</Row>
        {isOverride ? <Row label="Override">{draft.overrideReason}</Row> : null}
        {type === 'quote' && draft.conditions.length > 0 ? <Row label="Conditions"><ul className="list-disc pl-4">{draft.conditions.map((condition) => <li key={condition}>{condition}</li>)}</ul></Row> : null}
        <Row label="Evidence kept">{plural(documents.length, 'document')} with fingerprints, analysis version {analysis?.version ?? 0}, guide {analysis?.guideVersion ?? 'not used'}, {plural(openItems, 'open item')}</Row>
      </dl>
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd className="min-w-0 break-words whitespace-pre-line">{children}</dd></div>;
}
