import { ArrowUp, MessageCircleQuestion } from 'lucide-react';
import { useState } from 'react';
import type { AskResponse } from '../../../shared/api';
import { api } from '../../lib/api';
import { useAction } from '../../lib/queries';
import { IconButton } from '../../ui/button';
import { EvidenceChip } from '../../ui/domain';
import { Spinner } from '../../ui/feedback';
import { placeOf, useEvidence } from './evidence';
import { useSubmissionView } from './view';

const EXAMPLES = ['What sprinkler protection is documented?', 'Which locations are more than 30 years old?', 'What is still missing?'];

/** Questions answered only from this submission and the guide, with sources. */
export function AskPanel({ submissionId }: { submissionId: string }) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const ask = useAction((q: string) => api.post<AskResponse>(`/api/submissions/${submissionId}/ask`, { question: q }));
  const submit = (q: string) => {
    const text = q.trim();
    if (text.length < 3 || ask.isPending) return;
    setAsked(text);
    setQuestion('');
    ask.mutate(text);
  };
  return (
    <section aria-label="Ask about this submission" className="border-t border-line pt-4">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold"><MessageCircleQuestion size={15} strokeWidth={1.9} className="text-muted" aria-hidden />Ask about this submission</h2>
      <p className="mt-0.5 text-xs text-muted">Answers come only from these documents and the guide, with sources. It cannot make a decision.</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(question); }} className="mt-2.5 flex items-center gap-1 rounded-md border border-line-strong bg-surface pr-1 shadow-card focus-within:border-teal">
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={500} aria-label="Your question" placeholder="Ask a question about the file" className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted" />
        <IconButton type="submit" icon={ArrowUp} label="Ask" size="sm" disabled={question.trim().length < 3 || ask.isPending} className="bg-teal text-white hover:bg-teal-hover hover:text-white disabled:bg-sunken disabled:text-muted" />
      </form>
      {!asked ? <div className="mt-2 flex flex-wrap gap-1.5">{EXAMPLES.map((q) => <button key={q} type="button" onClick={() => submit(q)} className="rounded-sm border border-line bg-raised px-2 py-1 text-xs text-ink-2 hover:border-teal-line hover:bg-teal-tint">{q}</button>)}</div> : null}
      {asked ? (
        <div className="mt-3 rounded-md border border-line bg-raised px-3.5 py-3" aria-live="polite">
          <p className="text-xs font-medium text-muted">{asked}</p>
          {ask.isPending ? <div className="mt-2"><Spinner label="Reading the file" /></div> : ask.data ? <Answer answer={ask.data} /> : <p className="mt-1.5 text-sm text-ink-2">No answer was returned. Try again in a moment.</p>}
        </div>
      ) : null}
    </section>
  );
}

function Answer({ answer }: { answer: AskResponse }) {
  const evidence = useEvidence();
  const view = useSubmissionView();
  return (
    <div className="mt-1.5 space-y-1.5">
      {answer.statements.map((s, i) => (
        <p key={i} className="text-sm text-ink">
          {s.text}{' '}
          <span className="inline-flex flex-wrap gap-1 align-[1px]">
            {s.cites.map((id) => {
              const source = answer.sources.find((x) => x.id === id);
              if (!source) return null;
              if (source.ref) return <EvidenceChip key={id} source={source.ref} active={evidence.isActive(source.ref)} onOpen={(r) => evidence.open(r, source.label)} label={placeOf(source.ref)} />;
              if (source.ruleId) return <button key={id} type="button" onClick={() => view.go('guide', { focus: source.ruleId! })} className="inline-flex h-5 items-center rounded-sm border border-line bg-surface px-1.5 text-2xs font-medium text-ink-2 hover:border-teal-line hover:bg-teal-tint">{source.ruleId}</button>;
              const tab = id.startsWith('V:') ? { tab: 'changes' as const, label: 'What changed' } : id === 'S:next_step' ? { tab: 'decision' as const, label: 'Decision' } : id.startsWith('I:') ? { tab: 'issues' as const, focus: id.slice(2), label: 'Issues' } : null;
              if (tab) return <button key={id} type="button" onClick={() => view.go(tab.tab, tab.focus ? { focus: tab.focus } : {})} className="inline-flex h-5 items-center rounded-sm border border-line bg-surface px-1.5 text-2xs font-medium text-ink-2 hover:border-teal-line hover:bg-teal-tint">{tab.label}</button>;
              return null;
            })}
          </span>
        </p>
      ))}
      {!answer.answered ? <p className="text-xs text-muted">The file does not contain an answer to this.</p> : null}
    </div>
  );
}
