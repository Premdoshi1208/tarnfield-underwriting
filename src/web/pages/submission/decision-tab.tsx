import { ShieldAlert } from 'lucide-react';
import type { SubmissionDetail } from '../../../shared/domain';
import { ROLE_LABEL } from '../../../shared/people';
import { isDecided } from '../../../shared/workflow';
import { useSession } from '../../lib/session';
import { useDecisionDraft } from './decision-draft';
import { DecisionForm } from './decision-form';
import { DecisionRecord } from './decision-record';
import { PolicyPanel } from './policy-panel';

export function DecisionTab({ detail }: { detail: SubmissionDetail }) {
  const { persona } = useSession();
  const form = useDecisionDraft(detail);
  const { summary, decisions } = detail;
  const decided = isDecided(summary.status);
  const history = [...decisions].sort((a, b) => b.at.localeCompare(a.at));
  const referral = summary.status === 'referred' ? history.find((d) => d.type === 'refer') : undefined;
  // What a person has begun stays on screen while the file is prepared again.
  const isOffered = detail.allowedDecisions.some((d) => d.allowed) || (summary.status === 'processing' && form.draft.type !== null);
  const earlier = history.filter((d) => d !== referral && !(decided && d === history[0]));
  return (
    <div className="space-y-5 px-4 py-4 sm:px-5">
      {decided && history[0] ? <DecisionRecord decision={history[0]} detail={detail} /> : null}
      {referral ? <DecisionRecord decision={referral} detail={detail} compact /> : null}
      {!decided ? (isOffered ? <DecisionForm key={persona.id} detail={detail} form={form} /> : <NotAvailable detail={detail} />) : null}
      <PolicyPanel detail={detail} />
      {earlier.length ? <section><h2 className="mb-2 text-sm font-semibold">Earlier on this submission</h2><div className="space-y-2.5">{earlier.map((d) => <DecisionRecord key={d.id} decision={d} detail={detail} compact />)}</div></section> : null}
    </div>
  );
}

function NotAvailable({ detail }: { detail: SubmissionDetail }) {
  const { persona } = useSession();
  const reasons = [...new Set(detail.allowedDecisions.map((d) => d.reason).filter((r): r is string => r !== null))];
  return (
    <section className="rounded-lg border border-line bg-surface px-4 py-3.5 shadow-card">
      <h2 className="flex items-center gap-2 text-base font-semibold"><ShieldAlert size={17} strokeWidth={1.9} className="text-muted" aria-hidden />You cannot decide this submission</h2>
      <p className="mt-1 text-sm text-ink-2">{reasons.join(' ')}</p>
      <p className="mt-2 text-xs text-muted">You are acting as {persona.name}, {ROLE_LABEL[persona.role].toLowerCase()}. Switch the demo identity at the top right to see another role.</p>
    </section>
  );
}
