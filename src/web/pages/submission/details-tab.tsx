import { Pencil } from 'lucide-react';
import { useState } from 'react';
import type { Fact, FactGroup, SubmissionDetail } from '../../../shared/domain';
import { isDecided } from '../../../shared/workflow';
import { useSession } from '../../lib/session';
import { Badge } from '../../ui/badge';
import { IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Confidence } from '../../ui/domain';
import { EmptyState } from '../../ui/feedback';
import { Segmented } from '../../ui/form';
import { ClaimsView } from './claims-view';
import { appliedCorrections, correctionNote, correctionTitle, type Correctable } from './correctable';
import { CorrectionDialog } from './correction-dialog';
import { Sources, useEvidence } from './evidence';
import { LocationsView } from './locations-view';
import type { Corrections } from './table-value';
import { useSubmissionView, type DetailView } from './view';

const GROUPS: Array<{ id: FactGroup; label: string }> = [
  { id: 'insured', label: 'Insured' },
  { id: 'coverage', label: 'Coverage requested' },
  { id: 'exposure', label: 'Exposure stated on the application' },
  { id: 'hazards', label: 'Protection and special hazards' },
  { id: 'losses', label: 'Loss declarations' },
  { id: 'broker', label: 'Broker' },
];

export function DetailsTab({ detail }: { detail: SubmissionDetail }) {
  const { analysis } = detail;
  const { can } = useSession();
  const view = useSubmissionView();
  const [target, setTarget] = useState<Correctable | null>(null);
  if (!analysis) return <EmptyState title="No details yet">Extracted values and their sources appear here once the submission has been prepared.</EmptyState>;
  const part: DetailView = view.part === 'locations' || view.part === 'claims' ? view.part : 'facts';
  const editable = can('fact.correct') && !isDecided(detail.summary.status) && detail.summary.status !== 'processing';
  const corrections: Corrections = { applied: appliedCorrections(detail), onCorrect: editable ? setTarget : undefined };
  return (
    <div className="px-4 py-4 sm:px-5">
      <Segmented
        label="Details"
        value={part}
        onChange={(p) => view.go('details', { part: p })}
        options={[
          { value: 'facts', label: 'Facts' },
          { value: 'locations', label: 'Locations', count: analysis.locations.length },
          { value: 'claims', label: 'Claims', count: analysis.losses.stats.claimCount },
        ]}
      />
      <div className="mt-4">
        {part === 'facts' ? <Facts facts={analysis.facts} {...(editable ? { onCorrect: setTarget } : {})} /> : null}
        {part === 'locations' ? <LocationsView analysis={analysis} corrections={corrections} /> : null}
        {part === 'claims' ? <ClaimsView analysis={analysis} corrections={corrections} /> : null}
      </div>
      <CorrectionDialog detail={detail} target={target} onClose={() => setTarget(null)} />
    </div>
  );
}

function Facts({ facts, onCorrect }: { facts: Fact[]; onCorrect?: (fact: Correctable) => void }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-muted">Select a value to see it in the document. Values read with less certainty are marked.</p>
      {GROUPS.map((g) => {
        const rows = facts.filter((f) => f.group === g.id);
        if (rows.length === 0) return null;
        return (
          <section key={g.id} aria-label={g.label}>
            <h2 className="mb-1.5 text-sm font-semibold">{g.label}</h2>
            <div className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
              {rows.map((f) => <FactRow key={f.id} fact={f} {...(onCorrect ? { onCorrect } : {})} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function FactRow({ fact, onCorrect }: { fact: Fact; onCorrect?: (fact: Correctable) => void }) {
  const evidence = useEvidence();
  const first = fact.sources[0];
  const active = fact.sources.some(evidence.isActive);
  const differing = fact.alternates.filter((a) => a.display !== fact.display);
  return (
    <div data-testid="fact" data-fact={fact.id} className={cn('group relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 px-3.5 py-2 sm:grid-cols-[170px_minmax(0,1fr)_auto]', active && 'bg-[#fffaf0]')}>
      <span className="col-span-2 text-xs leading-5 text-muted sm:col-span-1">{fact.label}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {first ? (
            <button type="button" onClick={() => evidence.open(first, fact.label, fact.sources)} className={cn('rounded-xs text-left text-sm break-words decoration-line-strong underline-offset-3 hover:underline', fact.status === 'missing' ? 'text-muted' : 'text-ink', fact.valueType !== 'text' && 'num font-medium')}>{fact.display}</button>
          ) : <span className={cn('text-sm', fact.status === 'missing' ? 'text-muted' : 'text-ink')}>{fact.status === 'missing' ? 'Not found in the documents' : fact.display}</span>}
          {fact.status === 'uncertain' ? <Badge tone="blue">Uncertain</Badge> : null}
          {fact.status === 'conflict' ? <Badge tone="red">Conflict</Badge> : null}
          {fact.status === 'corrected' ? <Badge tone="teal">Corrected</Badge> : null}
          {fact.confidence !== null && fact.confidence < 0.9 && fact.status !== 'corrected' ? <Confidence value={fact.confidence} /> : null}
        </div>
        {fact.correction ? <p className="mt-0.5 text-xs text-muted">{correctionNote(fact.correction)}</p> : null}
        {differing.length > 0 ? (
          <ul className="mt-1 space-y-0.5">
            {differing.slice(0, 3).map((a, i) => <li key={i} className="flex flex-wrap items-center gap-1.5 text-xs text-muted">Also stated as <span className="num font-medium text-ink-2">{a.display}</span><Sources refs={[a.source]} label={fact.label} withFile /></li>)}
          </ul>
        ) : null}
      </div>
      <div className="flex items-center gap-1">
        <Sources refs={fact.sources} label={fact.label} max={2} />
        {onCorrect ? <IconButton icon={Pencil} size="sm" label={correctionTitle(fact)} onClick={() => onCorrect(fact)} className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-lg:opacity-100 pointer-coarse:opacity-100" /> : <span className="w-6.5" />}
      </div>
    </div>
  );
}
