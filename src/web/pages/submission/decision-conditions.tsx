import { Plus, X } from 'lucide-react';
import type { Analysis } from '../../../shared/domain';
import { Button, IconButton } from '../../ui/button';
import { Field, Input } from '../../ui/form';
import { MAX_CONDITIONS, withCondition, type DecisionDraftState } from './decision-draft';

/** The conditions of a quote. One that was typed and not added counts too: the form adds it before the confirmation. */
export function Conditions({ analysis, form, error }: { analysis: Analysis | null; form: DecisionDraftState; error: string | null }) {
  const { draft: { conditions, nextCondition }, change } = form;
  const isFull = conditions.length >= MAX_CONDITIONS;
  const suggested = (analysis?.rules ?? []).filter((rule) => rule.effect === 'condition' && rule.outcome === 'triggered').map((rule) => `${rule.title} (${rule.ruleId})`).filter((condition) => !conditions.includes(condition));
  const add = () => { if (!isFull) change({ conditions: withCondition(conditions, nextCondition), nextCondition: '' }); };
  return (
    <div>
      <Field label="Conditions" error={error} hint={isFull ? `This quote has ${MAX_CONDITIONS} conditions, which is the limit.` : 'Optional. For example: Sprinkler inspection report before binding.'}>
        {(p) => <span className="flex gap-2"><Input {...p} value={nextCondition} maxLength={300} onChange={(e) => change({ nextCondition: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><Button icon={Plus} disabled={isFull || !nextCondition.trim()} onClick={add}>Add</Button></span>}
      </Field>
      {suggested.length > 0 && !isFull ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">From the guide:</span>
          {suggested.map((condition) => <button key={condition} type="button" onClick={() => change({ conditions: withCondition(conditions, condition) })} className="inline-flex items-center gap-1 rounded-sm border border-line bg-raised px-1.5 py-0.5 text-left text-xs text-ink-2 hover:border-teal-line hover:bg-teal-tint"><Plus size={11} aria-hidden className="shrink-0" />{condition}</button>)}
        </div>
      ) : null}
      {conditions.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {conditions.map((condition) => (
            <li key={condition} className="flex items-center justify-between gap-2 rounded-md border border-line bg-raised py-0.5 pr-1 pl-2.5 text-sm">
              <span className="min-w-0 break-words">{condition}</span>
              <IconButton icon={X} size="sm" label={`Remove condition: ${condition}`} onClick={() => change({ conditions: conditions.filter((other) => other !== condition) })} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
