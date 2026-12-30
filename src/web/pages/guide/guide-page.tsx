import { FilePenLine, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { GuideResponse, GuideSearchResponse, PublishGuideRequest } from '../../../shared/api';
import type { GuideRule, GuideVersion, Role, RuleSectionId } from '../../../shared/domain';
import { formatDate, plural } from '../../../shared/format';
import { SECTION_LABEL, SECTION_ORDER } from '../../../shared/guide';
import { personName, ROLE_LABEL } from '../../../shared/people';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';
import { keys, queryClient, useAction, useGuide, useGuideVersion } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { formatDay } from '../../lib/time';
import { Badge } from '../../ui/badge';
import { Button, IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { EFFECT_META } from '../../ui/domain';
import { Callout, EmptyState, ErrorState, Skeleton, Spinner } from '../../ui/feedback';
import { Field, Input, Select, Textarea } from '../../ui/form';
import { Dialog } from '../../ui/overlay';
import { Page, PageHeader, Panel } from '../../ui/panel';
import { isMoney, paramHint, paramLabel, readParam, showParam } from './params';

/** What a person changed in one rule. A number is null while its box holds nothing that can be read. */
interface RuleEdit { text?: string; params?: Record<string, number | null> }
type Edits = Record<string, RuleEdit>;

/** The server takes no less and no more. */
const WORDING = { min: 20, max: 2000 } as const;
const isTooShort = (text: string) => text.trim().length < WORDING.min;
const isComplete = ({ text, params = {} }: RuleEdit) => (text === undefined || !isTooShort(text)) && Object.values(params).every((value) => value !== null);

export function GuidePage() {
  usePageTitle('Appetite guide');
  const { data, error, refetch } = useGuide();
  const { can } = useSession();
  const [picked, setPicked] = useState<string | null>(null);
  const older = useGuideVersion(picked && picked !== data?.current.version ? picked : null);
  const [edits, setEdits] = useState<Edits | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [query, setQuery] = useState('');
  const search = useAction((q: string) => api.post<GuideSearchResponse>('/api/guide/search', { query: q }));

  if (error && !data) return <ErrorState className="py-24" message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <Page><Skeleton className="h-10 w-60" /><Skeleton className="h-[560px]" /></Page>;
  const isCurrent = !picked || picked === data.current.version;
  const guide: GuideVersion | undefined = isCurrent ? data.current : older.data?.version;
  const changed = edits ? Object.keys(edits).length : 0;
  const incomplete = edits ? Object.keys(edits).filter((id) => !isComplete(edits[id]!)) : [];
  const hits = search.data && query ? search.data.hits : null;
  const clear = () => { setQuery(''); search.reset(); };

  return (
    <Page>
      <PageHeader
        title="Appetite guide"
        description="Fictional rules for this demonstration. Agents retrieve them, code evaluates the thresholds, and every decision keeps the version it was made under."
        actions={<>
          <Select aria-label="Guide version" value={picked ?? data.current.version} onChange={(e) => { setPicked(e.target.value); setEdits(null); clear(); }}>{data.versions.map((v) => <option key={v.version} value={v.version}>Version {v.version}{v.version === data.current.version ? ', current' : ''}</option>)}</Select>
          {can('guide.publish') && isCurrent && !edits ? <Button icon={FilePenLine} onClick={() => { setEdits({}); clear(); }} data-testid="edit-guide">Propose changes</Button> : null}
        </>}
      />

      {edits ? (
        <Callout
          tone="info"
          title={changed === 0 ? 'Edit thresholds or wording below' : incomplete.length > 0 ? `Complete ${incomplete.join(', ')} before you publish` : `${plural(changed, 'rule')} changed`}
          actions={<><Button size="sm" onClick={() => setEdits(null)}>Discard</Button><Button size="sm" variant="primary" disabled={changed === 0 || incomplete.length > 0} onClick={() => setPublishing(true)}>Publish</Button></>}
        >
          Publishing creates a new version. Open submissions are marked out of date until they are prepared again. Past decisions keep their version.
        </Callout>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[208px_minmax(0,1fr)]">
        <aside aria-label="Sections and version" className="space-y-5 lg:sticky lg:top-5">
          <nav aria-label="Sections" className="hidden lg:block">
            <ul className="space-y-0.5">{SECTION_ORDER.map((s) => { const n = guide?.rules.filter((r) => r.section === s).length ?? 0; return <li key={s}><a href={`#${s}`} className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-sm text-ink-2 hover:bg-sunken hover:text-ink">{SECTION_LABEL[s]}<span className="num text-xs text-muted">{n}</span></a></li>; })}</ul>
          </nav>
          {guide ? <VersionCard guide={guide} decisions={data.versions.find((v) => v.version === guide.version)?.decisions ?? 0} /> : null}
        </aside>

        <div className="min-w-0 space-y-6">
          {!edits && isCurrent ? (
            <form role="search" onSubmit={(e) => { e.preventDefault(); if (query.trim().length >= 3) search.mutate(query.trim()); }}>
              <div className="flex items-center gap-1 rounded-md border border-line-strong bg-surface pr-1 shadow-card focus-within:border-teal">
                <Search size={15} aria-hidden className="ml-3 text-muted" />
                <input value={query} onChange={(e) => { setQuery(e.target.value); if (!e.target.value) search.reset(); }} aria-label="Search the guide in your own words" placeholder="Ask in your own words: old wooden building near the coast" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ellipsis outline-none placeholder:text-muted" />
                {query ? <IconButton icon={X} size="sm" label="Clear search" onClick={clear} /> : null}
                <Button type="submit" size="sm" disabled={query.trim().length < 3} loading={search.isPending}>Search</Button>
              </div>
              {hits ? <p className="mt-1.5 text-xs text-muted" role="status">{plural(hits.length, 'rule')} found by {search.data!.mode === 'semantic' ? 'meaning and keyword' : 'keyword'} in {search.data!.latencyMs} ms. This is the same search the agents use.</p> : null}
            </form>
          ) : null}
          {!guide ? <Panel className="p-8 text-center">{older.error ? <ErrorState message={older.error.message} onRetry={() => void older.refetch()} /> : <Spinner label="Opening version" />}</Panel>
            : hits ? (hits.length === 0 ? <EmptyState title="No rule is close to that">Try other words, or browse the sections.</EmptyState> : <Panel className="divide-y divide-line">{hits.map((h) => { const rule = guide.rules.find((r) => r.id === h.ruleId); return rule ? <RuleRow key={h.ruleId} rule={rule} score={h.score} /> : null; })}</Panel>)
            : SECTION_ORDER.map((s) => <Section key={s} id={s} rules={guide.rules.filter((r) => r.section === s)} edits={edits} setEdits={setEdits} />)}
        </div>
      </div>
      {edits && guide && publishing ? <PublishDialog onOpenChange={setPublishing} guide={guide} edits={edits} onPublished={() => { setPublishing(false); setEdits(null); setPicked(null); }} /> : null}
    </Page>
  );
}

function VersionCard({ guide, decisions }: { guide: GuideVersion; decisions: number }) {
  return (
    <dl className="space-y-2.5 rounded-lg border border-line bg-surface p-3.5 text-xs shadow-card max-lg:grid max-lg:grid-cols-2 max-lg:gap-3 max-lg:space-y-0">
      <div><dt className="text-muted">Version {guide.version}</dt><dd className="mt-0.5 text-sm font-medium">In force from {formatDate(guide.effectiveFrom, 'short')}</dd></div>
      <div><dt className="text-muted">Published by</dt><dd className="mt-0.5">{personName(guide.publishedBy, guide.publishedBy)}, {formatDay(guide.publishedAt)}</dd></div>
      <div><dt className="text-muted">What changed</dt><dd className="mt-0.5">{guide.changeNote}</dd></div>
      <div><dt className="text-muted">Decisions made under it</dt><dd className="num mt-0.5">{decisions}</dd></div>
      <div><dt className="text-muted">Fingerprint</dt><dd className="ref mt-0.5 truncate" title={guide.contentHash}>{guide.contentHash.slice(0, 20)}</dd></div>
    </dl>
  );
}

function Section({ id, rules, edits, setEdits }: { id: RuleSectionId; rules: GuideRule[]; edits: Edits | null; setEdits: (e: Edits) => void }) {
  if (rules.length === 0) return null;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-5">
      <h2 id={`${id}-title`} className="mb-2 text-base font-semibold">{SECTION_LABEL[id]}</h2>
      <Panel className="divide-y divide-line">{rules.map((r) => <RuleRow key={r.id} rule={r} {...(edits ? { edits, setEdits } : {})} />)}</Panel>
    </section>
  );
}

function RuleRow({ rule, score, edits, setEdits }: { rule: GuideRule; score?: number; edits?: Edits; setEdits?: (e: Edits) => void }) {
  const meta = EFFECT_META[rule.effect];
  const numbers = Object.entries(rule.check?.params ?? {}).filter((p): p is [string, number] => typeof p[1] === 'number');
  const mine = edits?.[rule.id];
  const update = (next: RuleEdit) => {
    if (!edits || !setEdits) return;
    const merged = { ...mine, ...next };
    if (merged.text === rule.text) delete merged.text;
    if (merged.params) for (const [k, v] of Object.entries(merged.params)) if (rule.check?.params[k] === v) delete merged.params[k];
    if (merged.params && Object.keys(merged.params).length === 0) delete merged.params;
    const all = { ...edits };
    if (Object.keys(merged).length === 0) delete all[rule.id]; else all[rule.id] = merged;
    setEdits(all);
  };
  return (
    <article data-testid="guide-rule" data-rule={rule.id} className={cn('grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[52px_minmax(0,1fr)_auto]', mine && 'bg-amber-tint/50')}>
      <span className="ref pt-0.5 text-muted">{rule.id}</span>
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{rule.title}</h3>
        {edits ? <Wording rule={rule} text={mine?.text ?? rule.text} onChange={(text) => update({ text })} /> : <p className="mt-0.5 max-w-[76ch] text-sm text-ink-2">{rule.text}</p>}
        {numbers.length === 0 ? null : edits ? (
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {numbers.map(([name, value]) => <ParamField key={name} ruleId={rule.id} name={name} published={value} onChange={(next) => update({ params: { ...mine?.params, [name]: next } })} />)}
          </div>
        ) : (
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {numbers.map(([name, value]) => <div key={name} className="text-xs"><dt className="text-muted">{paramLabel(name)}</dt><dd className="num mt-0.5 font-medium">{showParam(name, value)}</dd></div>)}
          </dl>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-1.5 sm:flex-col sm:items-end">
        <Badge tone={meta.tone}>{meta.label}</Badge>
        <span className="text-2xs text-muted">{rule.evaluation === 'deterministic' ? 'Calculated in code' : rule.evaluation === 'judgement' ? 'Judged by a model' : 'Reference'}{rule.authority ? `, ${ROLE_LABEL[rule.authority as Role].toLowerCase()}` : ''}</span>
        {score !== undefined ? <span className="num text-2xs text-muted">Match {Math.round(score * 100)}%</span> : null}
      </div>
    </article>
  );
}

function Wording({ rule, text, onChange }: { rule: GuideRule; text: string; onChange: (text: string) => void }) {
  const tooShort = isTooShort(text);
  return (
    <>
      <Textarea aria-label={`Text of ${rule.id}`} aria-invalid={tooShort || undefined} className="mt-1.5" rows={3} maxLength={WORDING.max} value={text} onChange={(e) => onChange(e.target.value)} />
      {tooShort ? <p role="alert" className="text-xs font-medium text-red">Write at least {WORDING.min} characters.</p> : null}
    </>
  );
}

/** People type "25M" as well as "$25,000,000", so the field says what the text comes to. While somebody is typing, an unfinished value is not an error yet. */
function ParamField({ ruleId, name, published, onChange }: { ruleId: string; name: string; published: number; onChange: (value: number | null) => void }) {
  const [text, setText] = useState(() => showParam(name, published));
  const [typing, setTyping] = useState(false);
  const value = readParam(name, text);
  const reading = value !== null && isMoney(name) && showParam(name, value) !== text.trim() ? showParam(name, value) : null;
  return (
    <Field
      className="w-42"
      label={<>{paramLabel(name)}<span className="sr-only"> for {ruleId}</span></>}
      hint={value !== null ? reading : typing ? paramHint(name) : null}
      error={value === null && !typing ? paramHint(name) : null}
    >
      {(p) => <Input {...p} className="num" value={text} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(e) => { setText(e.target.value); onChange(readParam(name, e.target.value)); }} />}
    </Field>
  );
}

function PublishDialog({ onOpenChange, guide, edits, onPublished }: { onOpenChange: (o: boolean) => void; guide: GuideVersion; edits: Edits; onPublished: () => void }) {
  const { persona } = useSession();
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const changes = useMemo(() => Object.entries(edits).map(([id, { text, params = {} }]) => {
    const rule = guide.rules.find((r) => r.id === id)!;
    return { rule, text, numbers: Object.entries(params).map(([name, to]) => ({ name, from: rule.check!.params[name] as number, to: to! })) };
  }), [edits, guide]);
  const publish = useAction(() => {
    const body: PublishGuideRequest = {
      baseVersion: guide.version, changeNote: note,
      edits: changes.map(({ rule, text, numbers }) => ({ ruleId: rule.id, ...(text ? { text } : {}), ...(numbers.length > 0 ? { params: Object.fromEntries(numbers.map(({ name, to }) => [name, to])) } : {}) })),
    };
    return api.post<GuideResponse>('/api/guide/versions', body);
  }, {
    success: (r) => `Guide version ${r.current.version} is in force.`,
    onSuccess: (r) => { queryClient.setQueryData(keys.guide, r); void queryClient.invalidateQueries({ queryKey: ['submission'] }); onPublished(); },
    onError: () => undefined,
  });
  const submit = () => (note.trim().length < 8 ? setNoteError('Describe what changed and why.') : publish.mutate(undefined));
  return (
    <Dialog open onOpenChange={onOpenChange} title="Publish a new guide version" description={`Published by ${persona.name}. This is recorded in the audit trail.`} footer={<><Button onClick={() => onOpenChange(false)}>Go back</Button><Button variant="primary" loading={publish.isPending} onClick={submit} data-testid="publish-guide">Publish version</Button></>}>
      {publish.error ? <Callout tone="danger" role="alert" className="mb-3">{publish.error.message}</Callout> : null}
      <ul className="divide-y divide-line rounded-md border border-line">
        {changes.map(({ rule, text, numbers }) => (
          <li key={rule.id} className="px-3.5 py-2.5 text-sm">
            <p className="font-medium"><span className="ref mr-2 text-muted">{rule.id}</span>{rule.title}</p>
            {numbers.map(({ name, from, to }) => <p key={name} className="num mt-0.5 text-ink-2">{paramLabel(name)}: from {showParam(name, from)} to <span className="font-semibold text-ink">{showParam(name, to)}</span></p>)}
            {text ? <p className="mt-0.5 text-xs text-ink-2">New wording: {text}</p> : null}
          </li>
        ))}
      </ul>
      {changes.some(({ text, numbers }) => numbers.length > 0 && !text) ? <p className="mt-2 text-xs text-muted">A number that changes is updated in the wording of its rule too.</p> : null}
      <Field className="mt-4" label="What changed and why" required error={noteError}>{(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => { setNote(e.target.value); setNoteError(null); }} />}</Field>
    </Dialog>
  );
}
