import { CircleSlash2, CornerUpLeft, CornerUpRight, Gavel, MessageSquareMore, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DecisionResponse } from '../../../shared/api';
import type { DecisionAvailability, DecisionType, SubmissionDetail, SuggestedAction } from '../../../shared/domain';
import { formatCompactMoney } from '../../../shared/format';
import { ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL, DECISION_LABEL, FINAL_DECISIONS, isOverride, MIN_REASON_LENGTH } from '../../../shared/workflow';
import { api, ApiError, errorMessage, isRefusal, newKey } from '../../lib/api';
import { keys, queryClient, useAction } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { SuggestionTag } from '../../ui/domain';
import { Checkbox, Field, Textarea } from '../../ui/form';
import { Conditions } from './decision-conditions';
import { ConfirmDecision } from './decision-confirm';
import { MAX_CONDITIONS, withCondition, type DecisionDraftState } from './decision-draft';
import { Notice } from './notice';
import { useSubmissionView } from './view';

const CHOICE: Record<DecisionType, { icon: LucideIcon; note: string }> = {
  quote: { icon: Gavel, note: 'Accept the risk for quoting, with conditions if needed.' },
  refer: { icon: CornerUpRight, note: 'Create a task for a senior underwriter.' },
  decline: { icon: CircleSlash2, note: 'Close the submission as declined.' },
  request_information: { icon: MessageSquareMore, note: 'Send it back for broker follow-up.' },
  return_to_assistant: { icon: CornerUpLeft, note: 'Ask an assistant to complete or fix the file.' },
};

/** The outcome that is the suggestion itself. Others can be free of an override and still not be what was suggested. */
const SUGGESTED_OUTCOME: Partial<Record<SuggestedAction, DecisionType>> = { quote_review: 'quote', consider_referral: 'refer', consider_decline: 'decline' };

/** Opens with the file as the person reviewed it. The key makes one confirmation count only once. */
interface Confirmation { file: SubmissionDetail; key: string }

export function DecisionForm({ detail, form }: { detail: SubmissionDetail; form: DecisionDraftState }) {
  const { persona } = useSession();
  const { summary, analysis, allowedDecisions } = detail;
  const { draft, change, clear } = form;
  const { type, reason, overrideReason, conditions, nextCondition } = draft;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const root = useRef<HTMLElement>(null);
  // The button is at the end of the form. What is missing may be out of sight above it.
  useEffect(() => { root.current?.querySelector<HTMLElement>('[aria-invalid]')?.focus(); }, [errors]);

  const suggestion = analysis?.recommendation?.action ?? null;
  const isPreparing = summary.status === 'processing';
  const isAvailable = allowedDecisions.some((decision) => decision.type === type && decision.allowed);
  const override = type !== null && isOverride(type, suggestion, persona.role);
  const isFinal = type !== null && FINAL_DECISIONS.includes(type);
  const mustAcknowledge = isFinal ? (analysis?.issues ?? []).filter((issue) => issue.status === 'open' && issue.severity !== 'minor') : [];
  const acknowledged = mustAcknowledge.map((issue) => issue.id).filter((id) => draft.acknowledged.includes(id));

  const record = useAction(
    ({ file, key }: Confirmation) => api.post<DecisionResponse>(`/api/submissions/${summary.id}/decision`, {
      type, reason, conditions: type === 'quote' ? conditions : [], acknowledgedIssueIds: acknowledged, ...(override ? { overrideReason } : {}),
      analysisVersion: file.analysis?.version ?? 1, submissionVersion: file.summary.version, confirmed: true,
    }, key),
    {
      success: ({ decision }) => `${DECISION_LABEL[decision.type]} recorded under ${decision.decidedByName}.`,
      onSuccess: ({ detail: next }) => {
        setConfirmation(null);
        queryClient.setQueryData(keys.submission(summary.id), next);
        void queryClient.invalidateQueries({ queryKey: ['submission', summary.id] });
        clear();
      },
      onError: async (error) => {
        const fields = error instanceof ApiError ? error.fields : {};
        // The server turned it down, mostly because the file has changed. The newest state is fetched first, so that the notice stands beside it.
        const isRefused = isRefusal(error);
        if (isRefused) await queryClient.refetchQueries({ queryKey: keys.submission(summary.id), exact: true });
        setConfirmation(null);
        setErrors(fields);
        if (Object.keys(fields).length === 0) change({ refusal: `${errorMessage(error)} ${isRefused ? 'This page has already been refreshed, and everything' : 'Everything'} you entered is still here.` });
      },
    },
  );

  const review = () => {
    const allConditions = type === 'quote' ? withCondition(conditions, nextCondition) : conditions;
    const next: Record<string, string> = {};
    if (reason.trim().length < MIN_REASON_LENGTH) next.reason = `Give a reason of at least ${MIN_REASON_LENGTH} characters. It becomes part of the permanent record.`;
    if (override && overrideReason.trim().length < MIN_REASON_LENGTH) next.overrideReason = `Explain why you are departing from the suggestion, in at least ${MIN_REASON_LENGTH} characters.`;
    if (acknowledged.length < mustAcknowledge.length) next.acknowledgedIssueIds = 'Confirm that you have considered each open item.';
    if (allConditions.length > MAX_CONDITIONS) next.conditions = `A quote takes up to ${MAX_CONDITIONS} conditions. Remove one, or clear this field.`;
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    change({ knownVersion: analysis?.version ?? 0, refusal: null, ...(type === 'quote' ? { conditions: allConditions, nextCondition: '' } : {}) });
    setConfirmation({ file: detail, key: newKey() });
  };

  const tick = (id: string, isOn: boolean) => change({ acknowledged: isOn ? [...acknowledged, id] : acknowledged.filter((other) => other !== id) });

  return (
    <section ref={root} aria-label="Record a decision" className="rounded-lg border border-line-strong bg-surface shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-4 py-3">
        <h2 className="text-base font-semibold">Your decision</h2>
        <span className="flex items-center gap-2 text-xs text-muted">AI suggestion:<SuggestionTag action={suggestion} className="text-xs" /></span>
      </header>
      <div className="space-y-4 px-4 py-4">
        <FileNotice detail={detail} form={form} />
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-ink-2">Outcome <span className="font-normal text-muted">(required)</span></legend>
          <div role="radiogroup" aria-label="Outcome" className="divide-y divide-line overflow-hidden rounded-md border border-line-strong">
            {allowedDecisions.map((decision) => (
              <Outcome
                key={decision.type}
                decision={decision}
                isSelected={decision.type === type}
                isSuggested={suggestion !== null && SUGGESTED_OUTCOME[suggestion] === decision.type}
                isPreparing={isPreparing}
                onSelect={() => { change({ type: decision.type, refusal: null }); setErrors({}); }}
              />
            ))}
          </div>
        </fieldset>

        {type ? (
          <>
            {override && suggestion ? (
              <div className="rounded-md border border-amber-line bg-amber-tint px-3.5 py-3">
                <p className="text-sm font-medium">This departs from the suggestion</p>
                <p className="mb-2.5 text-xs text-ink-2">The suggestion was "{ACTION_LABEL[suggestion].toLowerCase()}". Overrides are allowed and are recorded with your explanation.</p>
                <Field label="Why you disagree with the suggestion" required error={errors.overrideReason ?? null}>{(p) => <Textarea {...p} data-testid="override-reason" rows={2} value={overrideReason} onChange={(e) => change({ overrideReason: e.target.value })} />}</Field>
              </div>
            ) : null}
            {mustAcknowledge.length > 0 ? (
              <fieldset className="rounded-md border border-line bg-raised px-3.5 py-3">
                <legend className="sr-only">Open items</legend>
                <p className="mb-2 text-xs font-medium text-ink-2">I have considered these open items</p>
                <div className="space-y-2">{mustAcknowledge.map((issue) => <Checkbox key={issue.id} label={issue.title} checked={acknowledged.includes(issue.id)} aria-invalid={errors.acknowledgedIssueIds && !acknowledged.includes(issue.id) ? true : undefined} onCheckedChange={(on) => tick(issue.id, on === true)} />)}</div>
                {errors.acknowledgedIssueIds ? <p role="alert" className="mt-2 text-xs font-medium text-red">{errors.acknowledgedIssueIds}</p> : null}
              </fieldset>
            ) : null}
            <Field label="Reason for the record" required error={errors.reason ?? null}>{(p) => <Textarea {...p} data-testid="decision-reason" rows={4} value={reason} onChange={(e) => change({ reason: e.target.value })} placeholder="What in the file led you to this decision" />}</Field>
            {type === 'quote' ? <Conditions analysis={analysis} form={form} error={errors.conditions ?? null} /> : null}
          </>
        ) : null}
      </div>
      <footer className="flex items-center justify-between gap-3 rounded-b-lg border-t border-line bg-raised px-4 py-2.5">
        <p className="text-xs text-muted">Recorded as {persona.name}, {ROLE_LABEL[persona.role].toLowerCase()}{persona.authorityLimit ? `, authority ${formatCompactMoney(persona.authorityLimit)}` : ''}.</p>
        <Button variant="primary" disabled={!isAvailable} onClick={review} data-testid="review-decision">Review and confirm</Button>
      </footer>
      {type && confirmation ? <ConfirmDecision type={type} draft={draft} isOverride={override} file={confirmation.file} isPending={record.isPending} onConfirm={() => record.mutate(confirmation)} onClose={() => setConfirmation(null)} /> : null}
    </section>
  );
}

function Outcome({ decision: { type, allowed, reason }, isSelected, isSuggested, isPreparing, onSelect }: { decision: DecisionAvailability; isSelected: boolean; isSuggested: boolean; isPreparing: boolean; onSelect: () => void }) {
  const { icon: Icon, note } = CHOICE[type];
  const isBlocked = !allowed && !isPreparing;
  return (
    <button type="button" role="radio" aria-checked={isSelected} disabled={!allowed} data-testid={`decide-${type}`} onClick={onSelect} className={cn('flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors outline-offset-[-2px] enabled:hover:bg-raised disabled:bg-raised', isSelected && 'bg-teal-tint/60 enabled:hover:bg-teal-tint')}>
      <span className={cn('mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border', isSelected ? 'border-teal' : 'border-faint', !allowed && 'opacity-50')}>{isSelected ? <span className="size-1.5 rounded-full bg-teal" /> : null}</span>
      <span className={cn('min-w-0 flex-1', !allowed && 'text-muted')}>
        <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium"><Icon size={14} strokeWidth={1.9} aria-hidden className="text-muted" />{DECISION_LABEL[type]}{isSuggested && allowed ? <Badge tone="teal">In line with suggestion</Badge> : null}</span>
        <span className={cn('block text-xs', isSelected && isBlocked ? 'font-medium text-amber' : 'text-muted')}>{isBlocked ? reason : note}</span>
      </span>
    </button>
  );
}

/** Says at the top of the form why nothing was recorded, or that the file has moved on. */
function FileNotice({ detail: { summary, analysis }, form: { draft, change } }: { detail: SubmissionDetail; form: DecisionDraftState }) {
  const { go } = useSubmissionView();
  const { knownVersion, refusal } = draft;
  const box = useRef<HTMLDivElement>(null);
  // The confirmation is opened at the end of the form, and this stands at its start.
  useEffect(() => { if (refusal) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [refusal]);

  const version = analysis?.version ?? 0;
  const isPreparing = summary.status === 'processing';
  const isBehind = draft.type !== null && version > knownVersion;
  if (refusal === null && !isPreparing && !isBehind) return null;

  const title = refusal ? 'The decision was not recorded' : isPreparing ? 'This submission is being prepared again' : knownVersion > 0 ? `Version ${version} has replaced version ${knownVersion}` : `Version ${version} is ready`;
  const text = refusal ?? `${isPreparing ? 'You can decide when that has finished.' : 'Read it before you decide.'} Everything you entered is still here.`;
  const read = () => {
    change({ knownVersion: version, refusal: null });
    go(knownVersion > 0 ? 'changes' : 'briefing');
  };
  return (
    <div ref={box} data-testid="decision-notice" className="scroll-my-4">
      <Notice
        tone={refusal ? 'danger' : isPreparing ? 'info' : 'warning'}
        role={refusal ? 'alert' : 'status'}
        title={title}
        actions={isBehind ? <Button size="sm" onClick={read}>{knownVersion > 0 ? 'What changed' : 'Open the briefing'}</Button> : null}
      >
        {text}
      </Notice>
    </div>
  );
}
