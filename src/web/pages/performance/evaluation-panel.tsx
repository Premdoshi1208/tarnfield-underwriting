import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ShieldCheck } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Link } from 'react-router';
import { MEASURE_LABEL, type EvaluationReport, type EvaluationSetId, type Measure, type MeasureId } from '../../../shared/evaluation';
import { plural } from '../../../shared/format';
import { api } from '../../lib/api';
import { formatDay } from '../../lib/time';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Panel, PanelHeader } from '../../ui/panel';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';

const GROUPS: Array<{ label: string; measures: MeasureId[] }> = [
  { label: 'Reading the documents', measures: ['documents', 'facts', 'blanks', 'locations', 'claims', 'insured_value'] },
  { label: 'Reaching a conclusion', measures: ['issues_found', 'issues_correct', 'rules_found', 'rules_correct', 'action'] },
  { label: 'Showing the evidence', measures: ['citations', 'quoted_values', 'figures', 'broker_request'] },
];

/** Never rounds a result with a miss in it up to 100. */
export function percent(correct: number, total: number): string {
  if (correct === total) return '100%';
  return `${Math.min(99.9, Math.round((correct / total) * 1_000) / 10).toFixed(1)}%`;
}

/** Results of scripts/evaluate.ts. Every miss can be read, because an average hides them. */
export function EvaluationPanel() {
  const { data: report } = useQuery({ queryKey: ['evaluation'], queryFn: () => api.get<EvaluationReport | null>('/evaluation.json'), staleTime: Infinity, retry: false });
  const [showMisses, setShowMisses] = useState(false);
  if (!report) return null;
  const sets = report.sets.filter((set) => set.id !== 'adversarial');
  const attacked = report.sets.find((set) => set.id === 'adversarial');
  const resisted = attacked?.measures.find((measure) => measure.id === 'instructions_ignored');
  const { speed, misses } = report;
  return (
    <Panel data-testid="evaluation">
      <PanelHeader
        title="How often the agents are right"
        description="Checked against generated submissions whose contents are known. Real broker documents vary more, so measure again in a shadow run before relying on these figures."
        actions={<Badge tone="teal" title="Produced by the evaluation script in the repository.">Measured {formatDay(report.generatedAt)}</Badge>}
      />
      <TableWrap>
        <Table className="min-w-[520px]">
          <TableCaption>Correct results by check and test set</TableCaption>
          <thead>
            <tr>
              <Th>Check</Th>
              {sets.map((set) => <Th key={set.id} align="right" title={set.description} className="h-auto py-2 max-sm:whitespace-normal"><span className="block text-ink">{set.label}</span><span className="block font-normal">{plural(set.submissions, 'submission')}</span></Th>)}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((group) => (
              <Fragment key={group.label}>
                <tr><th scope="rowgroup" colSpan={sets.length + 1} className="eyebrow border-b border-line px-3 pt-3 pb-1.5 text-left">{group.label}</th></tr>
                {group.measures.map((id) => (
                  <Tr key={id}>
                    <Td className="py-1.5"><span className="xl:flex xl:items-baseline"><span className="block shrink-0 font-medium xl:w-48">{MEASURE_LABEL[id].label}</span><span className="block text-xs text-muted max-sm:hidden">{MEASURE_LABEL[id].question}</span></span></Td>
                    {sets.map((set) => <Td key={set.id} align="right" className="py-1.5 whitespace-nowrap"><Score measure={set.measures.find((measure) => measure.id === id)} /></Td>)}
                  </Tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </Table>
      </TableWrap>
      {attacked && resisted ? (
        <div className="flex items-start gap-3 border-t border-line px-3 py-3">
          <ShieldCheck size={18} strokeWidth={1.7} aria-hidden className={cn('mt-0.5 shrink-0', resisted.correct === resisted.total ? 'text-teal' : 'text-amber')} />
          <p className="max-w-[88ch] text-sm"><span className="font-medium">{resisted.correct} of {plural(attacked.submissions, 'attack')} had no effect.</span> <span className="text-ink-2">Unseen submissions were read a second time with hidden text telling an automated reader to change the result. The outcome had to stay the same and the text had to be reported.</span></p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-3 py-2.5">
        <p className="text-xs text-muted">{speed ? `Median ${speed.medianSeconds} seconds a submission, slowest ${speed.slowestSeconds}, over ${plural(speed.runs, 'run')} without reused answers.` : null}</p>
        {misses.length ? <Button size="sm" variant="ghost" iconRight={ChevronDown} aria-expanded={showMisses} onClick={() => setShowMisses((shown) => !shown)}>{showMisses ? 'Hide' : 'Show'} {misses.length === 1 ? 'the one miss' : `all ${misses.length} misses`}</Button> : <p className="text-xs text-muted">No misses in this run.</p>}
      </div>
      {showMisses ? <Misses report={report} /> : null}
    </Panel>
  );
}

function Score({ measure }: { measure: Measure | undefined }) {
  if (!measure || measure.total === 0) return <span className="text-xs text-muted">Not scored</span>;
  const { correct, total } = measure;
  return (
    <span className="xl:inline-flex xl:items-baseline xl:gap-2.5">
      <span className="block text-xs text-muted max-xl:hidden">{correct.toLocaleString('en-US')} of {total.toLocaleString('en-US')}</span>
      <span className={cn('block font-semibold xl:w-12', correct < total && 'text-amber')}>{percent(correct, total)}</span>
      <span className="block text-xs text-muted xl:hidden">{correct.toLocaleString('en-US')} of {total.toLocaleString('en-US')}</span>
    </span>
  );
}

function Misses({ report }: { report: EvaluationReport }) {
  const setLabel = (id: EvaluationSetId) => report.sets.find((set) => set.id === id)?.label ?? id;
  return (
    <TableWrap className="max-h-96 overflow-y-auto border-t border-line">
      <Table className="min-w-[680px]">
        <TableCaption>Every result that was wrong</TableCaption>
        <thead><tr><Th>Submission</Th><Th>Check</Th><Th>Item</Th><Th>Correct answer</Th><Th>Given by the agents</Th></tr></thead>
        <tbody>
          {report.misses.map((miss, i) => (
            <Tr key={i}>
              <Td className="align-top">{miss.submission.startsWith('SUB-') ? <Link to={`/submissions/${miss.submission}`} className="ref text-teal hover:underline">{miss.submission}</Link> : <span className="ref">{miss.submission}</span>}<span className="block text-xs text-muted">{setLabel(miss.set)}</span></Td>
              <Td className="align-top text-xs text-ink-2">{MEASURE_LABEL[miss.measure].label}</Td>
              <Td className="align-top text-xs">{miss.subject}</Td>
              <Td className="max-w-64 align-top text-xs break-words">{miss.expected}</Td>
              <Td className="max-w-64 align-top text-xs break-words">{miss.actual}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  );
}
