import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { GuideRule, RuleFinding, RuleOutcome, SubmissionDetail } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { useGuideVersion } from '../../lib/queries';
import { Badge } from '../../ui/badge';
import { cn } from '../../ui/cn';
import { EFFECT_META } from '../../ui/domain';
import { EmptyState } from '../../ui/feedback';
import { Sources } from './evidence';
import { useSubmissionView } from './view';

const EFFECT_RANK = { decline: 0, refer: 1, information: 2, condition: 3, eligible: 4 } as const;

export function GuideTab({ detail }: { detail: SubmissionDetail }) {
  const { analysis } = detail;
  const { data } = useGuideVersion(analysis?.guideVersion ?? null);
  if (!analysis) return <EmptyState title="Not checked yet">The submission is checked against the appetite guide during preparation.</EmptyState>;
  const by = (o: RuleOutcome) => analysis.rules.filter((r) => r.outcome === o).sort((a, b) => EFFECT_RANK[a.effect] - EFFECT_RANK[b.effect] || a.ruleId.localeCompare(b.ruleId));
  const triggered = by('triggered');
  const undetermined = by('undetermined');
  const satisfied = by('satisfied');
  const na = by('not_applicable');
  const text = (id: string) => data?.version.rules.find((r) => r.id === id);
  return (
    <div className="space-y-5 px-4 py-4 sm:px-5">
      <div className="text-sm text-ink-2">
        <h2 className="inline font-medium text-ink">{triggered.length === 0 ? 'No guide rule applies against this submission.' : `${plural(triggered.length, 'guide rule')} ${triggered.length === 1 ? 'applies' : 'apply'}.`}</h2>{' '}
        <p className="inline">{plural(satisfied.length, 'rule')} satisfied{undetermined.length ? `, ${undetermined.length} cannot be confirmed yet` : ''}. Checked against <Link to="/guide" className="font-medium text-teal hover:underline">guide version {analysis.guideVersion}</Link>.</p>
      </div>
      {triggered.length ? <div className="space-y-2.5">{triggered.map((r) => <Finding key={r.ruleId} finding={r} rule={text(r.ruleId)} />)}</div> : null}
      {undetermined.length ? <section><h2 className="mb-1.5 text-sm font-semibold">Cannot be confirmed yet</h2><div className="space-y-2.5">{undetermined.map((r) => <Finding key={r.ruleId} finding={r} rule={text(r.ruleId)} />)}</div></section> : null}
      <Quiet title="Satisfied" findings={satisfied} rules={text} />
      <Quiet title="Not applicable" findings={na} rules={text} />
    </div>
  );
}

function Finding({ finding, rule }: { finding: RuleFinding; rule: GuideRule | undefined }) {
  const view = useSubmissionView();
  const card = useRef<HTMLElement>(null);
  const focused = view.focus === finding.ruleId;
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? focused;
  useEffect(() => { if (focused) card.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [focused]);
  const meta = EFFECT_META[finding.effect];
  return (
    <article ref={card} data-testid="rule" data-rule={finding.ruleId} data-outcome={finding.outcome} className={cn('rounded-lg border bg-surface px-4 py-3 shadow-card', focused ? 'border-teal ring-2 ring-teal/20' : 'border-line')}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold"><span className="ref mr-2 font-medium text-muted">{finding.ruleId}</span>{finding.title}</h3>
        <Badge tone={finding.outcome === 'triggered' ? meta.tone : 'outline'}>{finding.outcome === 'triggered' ? meta.label : 'Cannot confirm'}</Badge>
      </div>
      <p className="mt-1 text-sm text-ink-2">{finding.explanation}</p>
      {finding.inputs && Object.keys(finding.inputs).length > 0 ? (
        <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1.5">
          {Object.entries(finding.inputs).map(([k, v]) => <div key={k}><dt className="text-2xs text-muted">{k}</dt><dd className="num text-sm font-medium">{v}</dd></div>)}
        </dl>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Sources refs={finding.evidence} label={finding.title} withFile max={3} />
        <span className="num text-2xs text-muted">{finding.method === 'deterministic' ? 'Calculated in code' : `Model judgment${finding.probability !== undefined ? `, ${Math.round(finding.probability * 100)}% probability` : ''}`}</span>
        {rule ? <button type="button" aria-expanded={open} onClick={() => setToggled(!open)} className="ml-auto inline-flex items-center gap-1 rounded-xs text-xs font-medium text-teal hover:text-teal-hover">Guide text<ChevronDown size={12} aria-hidden className={cn('transition-transform', open && 'rotate-180')} /></button> : null}
      </div>
      {open && rule ? <blockquote className="mt-2.5 animate-rise border-t border-line pt-2.5 text-sm text-ink-2">{rule.text}</blockquote> : null}
    </article>
  );
}

/** Rules that raise nothing stay out of the way but remain checkable. */
function Quiet({ title, findings, rules }: { title: string; findings: RuleFinding[]; rules: (id: string) => GuideRule | undefined }) {
  const view = useSubmissionView();
  const contains = findings.some((f) => f.ruleId === view.focus);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? contains;
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (contains) row.current?.scrollIntoView({ block: 'center' }); }, [contains, view.focus]);
  if (findings.length === 0) return null;
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={() => setToggled(!open)} className="flex items-center gap-1.5 rounded-xs text-sm font-medium text-ink-2 hover:text-ink"><ChevronDown size={14} aria-hidden className={cn('transition-transform', !open && '-rotate-90')} />{title} ({findings.length})</button>
      {open ? (
        <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-surface">
          {findings.map((f) => (
            <li key={f.ruleId} ref={f.ruleId === view.focus ? row : undefined} className={cn('px-4 py-2', f.ruleId === view.focus && 'bg-teal-tint/50')} title={rules(f.ruleId)?.text}>
              <p className="text-sm"><span className="ref mr-2 text-muted">{f.ruleId}</span>{f.title}</p>
              <p className="text-xs text-muted">{f.explanation}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
