import { Download, FileUp, FlaskConical, Package, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import { EmailInput, LIMITS, type CreateSubmissionResponse, type GenerateRequest } from '../../../shared/api';
import { formatBytes, plural } from '../../../shared/format';
import type { SamplePackage } from '../../../shared/seed';
import { api, ApiError, errorMessage } from '../../lib/api';
import { ACCEPTED_FILES, attachFiles, chooseFiles } from '../../lib/attach';
import { useDraft } from '../../lib/drafts';
import { useAction, useSamples } from '../../lib/queries';
import { useSession } from '../../lib/session';
import { Button, IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { DocIcon } from '../../ui/domain';
import { Callout, ErrorState, Skeleton } from '../../ui/feedback';
import { Checkbox, Field, Input, Textarea } from '../../ui/form';
import { Dialog } from '../../ui/overlay';
import { TabPanel, Tabs } from '../../ui/tabs';

type Tab = 'generate' | 'sample' | 'upload';

const TEMPLATES: Array<{ id: GenerateRequest['template']; title: string; note: string }> = [
  { id: 'random', title: 'Surprise me', note: 'Any situation, new insured and values' },
  { id: 'complete', title: 'Complete file', note: 'Nothing missing' },
  { id: 'missing_losses', title: 'Missing loss runs', note: 'A gap in the claims history' },
  { id: 'value_mismatch', title: 'Values disagree', note: 'Application and schedule differ' },
  { id: 'senior_authority', title: 'Above $20M', note: 'Needs a senior underwriter' },
  { id: 'outside_appetite', title: 'Outside appetite', note: 'A guide rule excludes it' },
  { id: 'open_claim', title: 'Open claim', note: 'A loss that is still running' },
];

const BLANK = { fromName: '', fromEmail: '', company: '', subject: '', body: '' };
interface Draft { tab: Tab; email: typeof BLANK; files: File[]; analyze: boolean }
const EMPTY: Draft = { tab: 'generate', email: BLANK, files: [], analyze: true };

/** What a person has typed and chosen. It stays until the submission was received, also when the dialog is closed in between. */
function useIntakeDraft() {
  const { persona } = useSession();
  const [draft, setDraft] = useDraft(`${persona.id}/new/intake`, EMPTY);
  return { ...draft, change: (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part })) };
}

export function IntakeDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { tab, change } = useIntakeDraft();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title="Receive a new submission" description="It lands in this private workspace and the agents prepare it with live model calls, usually in under a minute.">
      <Tabs label="Where the submission comes from" value={tab} onValueChange={(v) => change({ tab: v as Tab })} items={[{ value: 'generate', label: 'Fresh example' }, { value: 'sample', label: 'Sample packages' }, { value: 'upload', label: 'Paste or upload' }]} className="-mt-2" listClassName="-mx-5 px-4">
        <TabPanel value="generate" className="pt-4"><Generate onDone={() => onOpenChange(false)} /></TabPanel>
        <TabPanel value="sample" className="pt-4"><Samples onDone={() => onOpenChange(false)} /></TabPanel>
        <TabPanel value="upload" className="pt-4"><Upload onDone={() => onOpenChange(false)} /></TabPanel>
      </Tabs>
    </Dialog>
  );
}

/** Closes the dialog and shows the submission that was received. */
function useOpenReceived(onDone: () => void) {
  const navigate = useNavigate();
  const { change } = useIntakeDraft();
  return ({ submission }: CreateSubmissionResponse) => {
    change({ tab: EMPTY.tab });
    onDone();
    void navigate(`/submissions/${submission.id}`);
  };
}

function Generate({ onDone }: { onDone: () => void }) {
  const [template, setTemplate] = useState<GenerateRequest['template']>('random');
  const openReceived = useOpenReceived(onDone);
  const generate = useAction(() => api.post<CreateSubmissionResponse>('/api/submissions/generate', { template, analyze: true }), { success: (r) => `${r.submission.id} received from ${r.submission.broker.company}.`, onSuccess: openReceived });
  return (
    <div>
      <p className="text-sm text-ink-2">Creates a broker email with a new application, schedule of values and loss runs as real PDF and Excel files. The insured, values and layout are different every time, so the agents have not seen it before.</p>
      <div role="radiogroup" aria-label="Situation" className="mt-4 grid gap-2 sm:grid-cols-2">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={template === t.id} data-testid={`template-${t.id}`} onClick={() => setTemplate(t.id)} className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors', template === t.id ? 'border-teal bg-teal-tint/60' : 'border-line hover:border-line-strong hover:bg-raised', t.id === 'random' && 'sm:col-span-2')}>
            <span className={cn('mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border', template === t.id ? 'border-teal' : 'border-faint')}>{template === t.id ? <span className="size-1.5 rounded-full bg-teal" /> : null}</span>
            <span><span className="block text-sm font-medium">{t.title}</span><span className="block text-xs text-muted">{t.note}</span></span>
          </button>
        ))}
      </div>
      <div className="mt-5 flex justify-end"><Button variant="primary" size="lg" icon={FlaskConical} loading={generate.isPending} onClick={() => generate.mutate(undefined)} data-testid="generate">Receive and prepare</Button></div>
    </div>
  );
}

function Samples({ onDone }: { onDone: () => void }) {
  const { data, error, refetch } = useSamples();
  const openReceived = useOpenReceived(onDone);
  const load = useAction((sampleId: string) => api.post<CreateSubmissionResponse>('/api/submissions/sample', { sampleId, analyze: true }), { success: (r) => `${r.submission.id} received.`, onSuccess: openReceived });
  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div className="space-y-2.5">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>;
  return (
    <ul className="space-y-2.5">
      {data.samples.map((s: SamplePackage) => (
        <li key={s.id} data-testid="sample" className="rounded-lg border border-line px-4 py-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0"><p className="font-medium">{s.title}</p><p className="mt-0.5 text-xs text-muted">{s.insured}, from {s.broker}. {s.description}</p></div>
            <div className="flex shrink-0 gap-1.5"><a href={s.zipUrl} download className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-2.5 text-xs font-medium shadow-card hover:bg-raised"><Download size={13} aria-hidden />Files</a><Button size="sm" variant="primary" loading={load.isPending && load.variables === s.id} disabled={load.isPending} onClick={() => load.mutate(s.id)}>Receive</Button></div>
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">{s.files.map((f) => <li key={f.filename}><a href={f.url} target="_blank" rel="noreferrer" className="inline-flex h-6 items-center gap-1.5 rounded-sm border border-line bg-raised px-2 text-xs text-ink-2 hover:border-teal-line hover:bg-teal-tint"><Package size={12} className="text-muted" aria-hidden />{f.filename}</a></li>)}</ul>
        </li>
      ))}
    </ul>
  );
}

function Upload({ onDone }: { onDone: () => void }) {
  const { email, files, analyze, change } = useIntakeDraft();
  const [problems, setProblems] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [partial, setPartial] = useState<CreateSubmissionResponse | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const openReceived = useOpenReceived(onDone);
  const create = useAction(async () => {
    const form = new FormData();
    form.append('email', JSON.stringify(email));
    await attachFiles(form, files, setReading);
    return api.form<CreateSubmissionResponse>(`/api/submissions?analyze=${analyze ? 1 : 0}`, form);
  }, {
    success: (r) => `${r.submission.id} received.`,
    onSuccess: (r) => {
      change({ ...EMPTY, tab: 'upload' });
      if (r.rejectedFiles.length > 0) setPartial(r);
      else openReceived(r);
    },
    onError: (e) => setErrors(e instanceof ApiError && Object.keys(e.fields).length ? e.fields : { form: errorMessage(e) }),
  });

  const add = (incoming: File[]) => {
    const choice = chooseFiles(files, incoming);
    change({ files: choice.files });
    setProblems(choice.problems);
  };
  const submit = () => {
    const result = EmailInput.safeParse(email);
    if (!result.success) { setErrors(Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]))); return; }
    setErrors({});
    create.mutate(undefined);
  };
  const field = (name: keyof typeof BLANK, label: string, placeholder: string) => <Field label={label} required error={errors[name] ?? null}>{(p) => <Input {...p} value={email[name]} placeholder={placeholder} onChange={(e) => change({ email: { ...email, [name]: e.target.value } })} />}</Field>;

  if (partial) {
    return (
      <div className="space-y-4">
        <Callout tone="warning" title={`${partial.submission.id} was received, but ${plural(partial.rejectedFiles.length, 'file')} could not be read`}><ul className="mt-1 list-disc pl-4">{partial.rejectedFiles.map((f) => <li key={f.filename}><span className="font-medium">{f.filename}</span>: {f.reason}</li>)}</ul></Callout>
        <div className="flex justify-end"><Button variant="primary" onClick={() => openReceived(partial)}>Open the submission</Button></div>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
      <Callout tone="info">Use made-up information only. Please do not upload real customer documents to this demo.</Callout>
      {errors.form ? <Callout tone="danger" role="alert">{errors.form}</Callout> : null}
      <div className="grid gap-3 sm:grid-cols-3">{field('fromName', 'Sender', 'Jordan Ellis')}{field('fromEmail', 'Address', 'jordan@example.com')}{field('company', 'Broker company', 'Ellis Risk Advisors')}</div>
      {field('subject', 'Subject', 'New submission: Marlow Bakery, effective April 1')}
      <Field label="Email body" required error={errors.body ?? null}>{(p) => <Textarea {...p} rows={5} value={email.body} onChange={(e) => change({ email: { ...email, body: e.target.value } })} placeholder="Paste the broker's message" />}</Field>
      <div
        onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); add(Array.from(e.dataTransfer.files)); }}
        className={cn('rounded-md border border-dashed px-4 py-4 text-center transition-colors', over ? 'border-teal bg-teal-tint' : 'border-line-strong bg-raised')}
      >
        <input ref={picker} type="file" multiple hidden data-testid="file-input" accept={ACCEPTED_FILES} onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
        <p className="text-sm text-ink-2"><button type="button" onClick={() => picker.current?.click()} className="inline-flex items-center gap-1.5 rounded-xs font-medium text-teal hover:underline"><FileUp size={15} aria-hidden />Choose files</button> or drop them here</p>
        <p className="mt-0.5 text-xs text-muted">PDF, Excel, CSV or text. Up to {LIMITS.maxFilesPerSubmission} files, {formatBytes(LIMITS.maxFileBytes)} each. Scans are read in your browser.</p>
      </div>
      {problems.length ? <Callout tone="warning"><ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul></Callout> : null}
      {files.length ? <ul className="divide-y divide-line rounded-md border border-line">{files.map((f, i) => <li key={`${f.name}-${i}`} className="flex items-center gap-2 py-1 pr-1 pl-3 text-sm"><DocIcon kind={f.name.endsWith('.pdf') ? 'pdf' : f.name.endsWith('.txt') ? 'txt' : 'xlsx'} className="text-muted" /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="num text-xs text-muted">{formatBytes(f.size)}</span><IconButton icon={X} size="sm" label={`Remove ${f.name}`} onClick={() => change({ files: files.filter((_, j) => j !== i) })} /></li>)}</ul> : null}
      {reading ? <p role="status" className="text-xs text-ink-2">{reading}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3"><Checkbox label="Prepare it straight away" checked={analyze} onCheckedChange={(on) => change({ analyze: on === true })} /><Button type="submit" variant="primary" size="lg" loading={create.isPending}>Receive submission</Button></div>
    </form>
  );
}
