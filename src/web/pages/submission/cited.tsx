import { BookOpenText } from 'lucide-react';
import type { Analysis, CitedStatement } from '../../../shared/domain';
import { EvidenceChip } from '../../ui/domain';
import { Tooltip } from '../../ui/overlay';
import { cn } from '../../ui/cn';
import { placeOf, resolveCite, useEvidence, type ResolvedCite } from './evidence';
import { sameSpot } from './same-spot';
import { useSubmissionView } from './view';

/** Values from the same page share one chip. It opens the first of them, and the viewer steps through the others. */
function byPlace(cites: ResolvedCite[]): ResolvedCite[] {
  const merged = new Map<string, ResolvedCite>();
  for (const cite of cites) {
    const first = cite.refs[0];
    const place = first && !cite.ruleId ? placeOf(first) : cite.id;
    const earlier = merged.get(place);
    merged.set(place, earlier ? { ...earlier, label: `${earlier.label}, ${cite.label}`, refs: [...earlier.refs, ...cite.refs.filter((ref) => !earlier.refs.some((known) => sameSpot(known, ref)))] } : cite);
  }
  return [...merged.values()];
}

/** A model-written sentence followed by the evidence it rests on. */
export function CitedText({ analysis, statement, className }: { analysis: Analysis; statement: CitedStatement; className?: string }) {
  const cites = byPlace(statement.cites.map((id) => resolveCite(analysis, id)).filter((c): c is ResolvedCite => c !== null));
  return (
    <p className={cn('text-base text-ink', className)}>
      {statement.text}{' '}
      <span className="inline-flex flex-wrap items-center gap-1 align-[1px]">
        {cites.slice(0, 4).map((c) => <CiteChip key={c.id} cite={c} />)}
        {statement.verification === 'weak' ? (
          <Tooltip content="The verification agent found only partial support for this sentence. Check the source before relying on it.">
            <button type="button" className="cursor-help text-2xs font-medium text-amber">Check source</button>
          </Tooltip>
        ) : null}
      </span>
    </p>
  );
}

export function CiteChip({ cite }: { cite: ResolvedCite }) {
  const evidence = useEvidence();
  const view = useSubmissionView();
  if (cite.ruleId) {
    return (
      <Tooltip content={cite.detail}>
        <button type="button" onClick={() => view.go('guide', { focus: cite.ruleId! })} className="inline-flex h-5 items-center gap-1 rounded-sm border border-line bg-raised px-1.5 text-2xs font-medium text-ink-2 transition-colors hover:border-teal-line hover:bg-teal-tint hover:text-teal-hover">
          <BookOpenText size={11} strokeWidth={1.8} aria-hidden />{cite.ruleId}
        </button>
      </Tooltip>
    );
  }
  const first = cite.refs[0];
  if (!first) {
    if (!cite.issueId) return null;
    return <button type="button" onClick={() => view.go('issues', { focus: cite.issueId! })} className="inline-flex h-5 items-center rounded-sm border border-line bg-raised px-1.5 text-2xs font-medium text-ink-2 hover:border-teal-line hover:bg-teal-tint hover:text-teal-hover">Open item</button>;
  }
  return <EvidenceChip source={first} active={cite.refs.some(evidence.isActive)} onOpen={() => evidence.open(first, cite.label, cite.refs)} label={placeOf(first)} />;
}
