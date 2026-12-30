import { ArrowRight, CircleCheck, FilePlus2, UserRound } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { ChangeSet, Issue, RuleFinding, SubmissionDetail, SuggestedAction, ValueChange } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL } from '../../../shared/workflow';
import { useChanges } from '../../lib/queries';
import { formatDateTime } from '../../lib/time';
import { useWalkthrough } from '../../shell/walkthrough';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { DOC_CLASS_LABEL, EFFECT_META, ISSUE_META } from '../../ui/domain';
import { EmptyState, ErrorState, Skeleton } from '../../ui/feedback';
import { Select } from '../../ui/form';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { Sources, useEvidence } from './evidence';
import { hasEarlierVersion, versionBefore } from './versions';
import { useSubmissionView } from './view';

const TRIGGER = { initial: 'First preparation', rerun: 'Run again', new_documents: 'New documents', correction: 'Correction', guide_change: 'Guide change', issue_accepted: 'Item accepted' } as const;

export function ChangesTab({ detail }: { detail: SubmissionDetail }) {
  const { report, submissionId } = useWalkthrough();
  const latest = detail.analysis?.version ?? 0;
  const [picked, setPicked] = useState<{ from: number; to: number } | null>(null);
  const { from, to } = picked ?? { from: versionBefore(detail, latest) ?? 0, to: latest };
  const { data, error, refetch } = useChanges(detail.summary.id, from, to);
  useEffect(() => { if (data && submissionId === detail.summary.id) report('changes'); }, [data, report, submissionId, detail.summary.id]);
  if (!hasEarlierVersion(detail)) return <EmptyState title="Only one version so far">When documents, corrections or guide rules change, the differences appear here.</EmptyState>;
  const options = detail.analysisVersions;
  return (
    <div className="space-y-5 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        Compare
        <Select aria-label="Earlier version" value={from} onChange={(e) => setPicked({ from: Number(e.target.value), to })}>{options.filter((v) => v.version < to).map((v) => <option key={v.version} value={v.version}>Version {v.version}, {TRIGGER[v.trigger].toLowerCase()}</option>)}</Select>
        with
        <Select aria-label="Later version" value={to} onChange={(e) => { const next = Number(e.target.value); setPicked({ to: next, from: Math.min(from, versionBefore(detail, next) ?? from) }); }}>{options.slice(1).map((v) => <option key={v.version} value={v.version}>Version {v.version}, {TRIGGER[v.trigger].toLowerCase()}</option>)}</Select>
      </div>
      {data ? <Changes change={data} /> : error ? <ErrorState message={error.message} onRetry={() => void refetch()} /> : <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>}
    </div>
  );
}

function Changes({ change }: { change: ChangeSet }) {
  const view = useSubmissionView();
  const evidence = useEvidence();
  const nothing = change.values.length + change.issuesResolved.length + change.issuesOpened.length + change.rulesTriggered.length + change.rulesCleared.length === 0 && !change.action.changed;
  return (
    <>
      <section data-testid="change-headline" className="rounded-lg border border-line bg-surface p-4 shadow-card">
        <h2 className="text-lg font-semibold">{change.headline}</h2>
        <p className="mt-0.5 text-xs text-muted">{change.triggerDetail} Prepared {formatDateTime(change.at)}.</p>
        <div className="mt-3.5 grid gap-3 border-t border-line pt-3.5 sm:grid-cols-2">
          <Transition label="Suggested next step" changed={change.action.changed} before={<ActionName action={change.action.previous} />} after={<ActionName action={change.action.updated} />} />
          <Transition label="Authority needed" changed={change.authority.changed} before={change.authority.previous ? ROLE_LABEL[change.authority.previous] : 'Not set'} after={change.authority.updated ? ROLE_LABEL[change.authority.updated] : 'Not set'} />
        </div>
      </section>

      {change.newDocuments.length ? (
        <Section title="New documents">
          <ul className="space-y-1.5">{change.newDocuments.map((d) => <li key={d.docId}><button type="button" onClick={() => evidence.openDocument(d.docId)} className="inline-flex items-center gap-2 rounded-xs text-sm hover:text-teal"><FilePlus2 size={14} className="text-teal" aria-hidden />{d.docClass ? DOC_CLASS_LABEL[d.docClass] : 'Document'}<span className="ref text-muted">{d.filename}</span></button></li>)}</ul>
        </Section>
      ) : null}

      {change.issuesResolved.length ? <Section title={`${plural(change.issuesResolved.length, 'item')} resolved`}><IssueList issues={change.issuesResolved} resolved /></Section> : null}
      {change.issuesOpened.length ? <Section title={`${plural(change.issuesOpened.length, 'new item')}`}><IssueList issues={change.issuesOpened} /></Section> : null}

      {change.values.length ? (
        <Section title="Values that changed">
          <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
            <TableWrap>
              <Table>
                <TableCaption>Previous and updated values with the source of each change</TableCaption>
                <thead><tr><Th>Field</Th><Th>Before</Th><Th>Now</Th><Th>Because of</Th></tr></thead>
                <tbody>{change.values.map((v) => <ValueRow key={v.id} change={v} isIncomplete={change.isIncomplete} />)}</tbody>
              </Table>
            </TableWrap>
          </div>
        </Section>
      ) : null}

      {change.rulesTriggered.length ? <Section title="Guide rules that now apply"><RuleList rules={change.rulesTriggered} /></Section> : null}
      {change.rulesCleared.length ? <Section title="Guide rules that no longer apply"><RuleList rules={change.rulesCleared} cleared /></Section> : null}
      {nothing ? <p className="text-sm text-ink-2">Nothing changed between these versions. The same evidence led to the same values, issues and suggestion.</p> : null}
      {change.issuesRemaining.length ? <Section title={`${plural(change.issuesRemaining.length, 'item')} still open`}><IssueList issues={change.issuesRemaining} /></Section> : null}

      {change.remainingHumanActions.length ? (
        <Section title="Left for a person">
          <ul className="space-y-1.5">{change.remainingHumanActions.map((a) => <li key={a} className="flex items-start gap-2 text-sm"><UserRound size={14} className="mt-0.5 shrink-0 text-muted" aria-hidden />{a}</li>)}</ul>
          <Button className="mt-3" onClick={() => view.go('decision')} iconRight={ArrowRight}>Go to decision</Button>
        </Section>
      ) : null}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="mb-2 text-sm font-semibold">{title}</h3>{children}</section>;
}

function Transition({ label, before, after, changed }: { label: string; before: ReactNode; after: ReactNode; changed: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        {changed ? <><span className="text-muted line-through decoration-faint">{before}</span><ArrowRight size={13} className="text-muted" aria-label="changed to" /></> : null}
        <span className="font-semibold">{after}</span>
        {!changed ? <span className="text-xs text-muted">Unchanged</span> : null}
      </p>
    </div>
  );
}

function ActionName({ action }: { action: SuggestedAction | null }) {
  return <>{action ? ACTION_LABEL[action] : 'None'}</>;
}

function ValueRow({ change, isIncomplete }: { change: ValueChange; isIncomplete?: boolean }) {
  const { sourceOfChange: s } = change;
  return (
    <Tr>
      <Td className="min-w-36 font-medium">{change.label}</Td>
      <Td className={cn('num max-w-48 break-words', change.previous === null ? 'text-muted' : 'text-muted line-through decoration-faint')}>{change.previous ?? 'Not provided'}</Td>
      <Td className="num max-w-56 font-medium break-words">{change.updated ?? (isIncomplete ? 'Not read' : 'Removed')}</Td>
      <Td className="min-w-40"><span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">{s.kind === 'correction' ? `Corrected${s.by ? ` by ${s.by}` : ''}` : s.kind === 'document' ? null : 'Reprocessing'}{s.ref ? <Sources refs={[s.ref]} label={change.label} withFile /> : s.kind === 'document' ? s.label : null}</span></Td>
    </Tr>
  );
}

function IssueList({ issues, resolved }: { issues: Issue[]; resolved?: boolean }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
      {issues.map((i) => {
        const Icon = resolved ? CircleCheck : ISSUE_META[i.kind].icon;
        return (
          <li key={i.id} className="flex items-start gap-2.5 px-3.5 py-2 text-sm">
            <Icon size={15} strokeWidth={1.9} aria-hidden className={cn('mt-0.5 shrink-0', resolved ? 'text-teal' : 'text-amber')} />
            <span className="min-w-0"><span className="block font-medium">{i.title}</span>{resolved && i.resolution ? <span className="block text-xs text-muted">{i.resolution.note}</span> : null}</span>
          </li>
        );
      })}
    </ul>
  );
}

function RuleList({ rules, cleared }: { rules: RuleFinding[]; cleared?: boolean }) {
  const view = useSubmissionView();
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
      {rules.map((r) => (
        <li key={r.ruleId} className="px-3.5 py-2 text-sm">
          <button type="button" onClick={() => view.go('guide', { focus: r.ruleId })} className="rounded-xs text-left font-medium hover:text-teal"><span className="ref mr-2 text-muted">{r.ruleId}</span>{r.title}</button>
          <p className="text-xs text-muted">{cleared ? `Was: ${EFFECT_META[r.effect].label.toLowerCase()}. ` : ''}{r.explanation}</p>
        </li>
      ))}
    </ul>
  );
}
