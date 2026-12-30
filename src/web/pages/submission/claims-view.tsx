import { Fragment, type ReactNode } from 'react';
import type { Analysis, ClaimRow, LossPeriod, SourceRef } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { Badge } from '../../ui/badge';
import { cn } from '../../ui/cn';
import { EmptyState } from '../../ui/feedback';
import { Table, TableCaption, TableWrap, Td, Th, Tr } from '../../ui/table';
import { Tooltip } from '../../ui/overlay';
import { listClaims, type ListedClaim } from './claims';
import { claimCell, type ClaimCell } from './correctable';
import { Sources, useEvidence } from './evidence';
import { CorrectableValue, LinkedRow, type Corrections } from './table-value';

export function ClaimsView({ analysis, corrections }: { analysis: Analysis; corrections: Corrections }) {
  const { periods, stats } = analysis.losses;
  const claims = listClaims(analysis.losses);
  if (periods.length === 0 && claims.length === 0) return <EmptyState title="No loss history on file">No carrier loss run has been received for this submission.</EmptyState>;
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line shadow-card sm:grid-cols-4">
        <Stat label="Claims in five years" value={String(stats.fiveYearCount)} />
        <Stat label="Incurred in five years" value={formatMoney(stats.fiveYearIncurred)} />
        <Stat label="Open claims" value={stats.openCount === 0 ? 'None' : `${stats.openCount}, ${formatMoney(stats.openReserve)} reserved`} alert={stats.openCount > 0} />
        <Stat label="Latest valuation" value={stats.latestValuation ? formatDate(stats.latestValuation, 'short') : 'Not stated'} />
      </dl>
      <CoverageTimeline analysis={analysis} claims={claims.map(({ claim }) => claim)} />
      {claims.length === 0 ? <p className="text-sm text-ink-2">The loss runs on file report no claims.</p> : <ClaimsTable claims={claims} corrections={corrections} />}
      <Periods periods={periods} />
    </div>
  );
}

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return <div className="bg-surface px-3.5 py-2.5"><dt className="text-xs text-muted">{label}</dt><dd className={cn('num mt-0.5 text-base font-semibold', alert && 'text-amber')}>{value}</dd></div>;
}

const DAY = 86_400_000;
const time = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/** Five years before the requested effective date: what the loss runs cover, what they leave out, and when claims happened. */
function CoverageTimeline({ analysis, claims }: { analysis: Analysis; claims: ClaimRow[] }) {
  const evidence = useEvidence();
  const { periods, stats } = analysis.losses;
  const effective = analysis.facts.find((f) => f.id === 'effective_date')?.value;
  if (typeof effective !== 'string') return null;
  const end = time(effective);
  const startDate = new Date(end);
  startDate.setUTCFullYear(startDate.getUTCFullYear() - 5);
  const start = startDate.getTime();
  const at = (t: number) => Math.max(0, Math.min(100, ((t - start) / (end - start)) * 100));
  const covered = periods.filter((p) => p.from && p.to && time(p.to) > start && time(p.from) < end);
  const years = Array.from({ length: 6 }, (_, i) => { const d = new Date(start); d.setUTCFullYear(d.getUTCFullYear() + i); return d.getTime(); });
  return (
    <section aria-label="Loss run coverage">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">Loss run coverage</h2>
        <p className={cn('text-xs', stats.gaps.length ? 'font-medium text-amber' : 'text-muted')}>{stats.gaps.length ? `Not covered: ${stats.gaps.map((g) => g.label).join('; ')}` : 'All five years are covered'}</p>
      </div>
      <div className="relative h-7">
        <div className="absolute inset-x-0 top-1.5 h-4 rounded-sm border border-line bg-sunken" />
        {stats.gaps.map((g) => <div key={g.from} title={`No loss run for ${g.label}`} style={{ left: `${at(time(g.from))}%`, width: `${at(time(g.to)) - at(time(g.from))}%`, backgroundImage: 'repeating-linear-gradient(135deg, var(--color-amber-line) 0 3px, var(--color-amber-tint) 3px 7px)' }} className="absolute top-1.5 h-4 rounded-sm border border-amber-line" />)}
        {covered.map((p, i) => (
          <button key={i} type="button" onClick={() => evidence.open(p.source, `${p.carrier ?? 'Carrier'} loss run`)} title={`${p.carrier ?? 'Carrier'}, ${formatDate(p.from, 'short')} to ${formatDate(p.to, 'short')}`} aria-label={`${p.carrier ?? 'Carrier'} loss run, ${formatDate(p.from)} to ${formatDate(p.to)}`} style={{ left: `calc(${at(time(p.from!))}% + 1px)`, width: `calc(${at(time(p.to!)) - at(time(p.from!))}% - 2px)` }} className="absolute top-1.5 h-4 rounded-sm bg-teal/85 hover:bg-teal" />
        ))}
        {claims.filter((c) => c.dateOfLoss && time(c.dateOfLoss) >= start && time(c.dateOfLoss) <= end + DAY).map((c) => (
          <Tooltip key={c.id} content={`${formatDate(c.dateOfLoss, 'short')}: ${c.description ?? c.cause ?? 'Claim'}, ${formatMoney(c.incurred)}`}>
            <button type="button" onClick={() => evidence.open(c.source, `Claim ${c.claimNumber ?? ''}`)} aria-label={`Claim ${c.claimNumber ?? ''} on ${formatDate(c.dateOfLoss)}`} style={{ left: `${at(time(c.dateOfLoss!))}%` }} className="absolute top-0.5 z-10 h-6 w-3 -translate-x-1/2 after:absolute after:inset-x-[4px] after:inset-y-0 after:rounded-full after:bg-navy after:ring-2 after:ring-white" />
          </Tooltip>
        ))}
      </div>
      <div aria-hidden className="relative mt-0.5 h-4">
        {years.map((t, i) => <span key={t} style={{ left: `${at(t)}%` }} className={cn('num absolute text-2xs whitespace-nowrap text-muted', i === 0 ? '' : i === years.length - 1 ? '-translate-x-full' : '-translate-x-1/2', (i === 1 || i === years.length - 2) && 'max-sm:hidden')}>{formatDate(new Date(t).toISOString(), 'short').replace(/ \d+,/, '')}</span>)}
      </div>
      <p className="sr-only">{plural(covered.length, 'loss run period')} on file.</p>
    </section>
  );
}

/** Amounts that were added up from several lines are corrected on those lines. */
const READ_ONLY: Corrections = { applied: new Map() };

function ClaimsTable({ claims, corrections }: { claims: ListedClaim[]; corrections: Corrections }) {
  const newestFirst = [...claims].sort((a, b) => (b.claim.dateOfLoss ?? '').localeCompare(a.claim.dateOfLoss ?? ''));
  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
        <TableWrap>
          <Table>
            <TableCaption>Claims reported on the loss runs</TableCaption>
            <thead><tr><Th>Date of loss</Th><Th>Description</Th><Th align="right">Paid</Th><Th align="right">Reserved</Th><Th align="right">Incurred</Th><Th>Status</Th><Th>Source</Th></tr></thead>
            <tbody>
              {newestFirst.map(({ claim, lines, rows, sources }) => (
                <Fragment key={claim.id}>
                  <LinkedRow ids={rows.map((row) => row.id)} data-testid="claim-row">
                    <Cells claim={claim} sources={sources} corrections={lines.length > 1 ? READ_ONLY : corrections}>
                      <span className="block">{claim.description ?? claim.cause ?? 'Not described'}</span>
                      <span className="block text-xs text-muted"><span className="ref">{claim.claimNumber}</span>{sources.length > 1 ? `${claim.claimNumber ? ', on' : 'On'} ${sources.length} loss runs` : null}</span>
                    </Cells>
                  </LinkedRow>
                  {lines.length > 1 ? lines.map((line) => (
                    <Tr key={line.id} data-testid="claim-line" className="bg-raised">
                      <Cells claim={line} sources={[line.source]} corrections={corrections}><span className="block pl-3 text-xs text-muted">{line.line ?? line.description ?? 'Part of this claim'}</span></Cells>
                    </Tr>
                  )) : null}
                </Fragment>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </div>
      {claims.some(({ sources }) => sources.length > 1) ? <p className="mt-2 text-xs text-muted">A claim on several loss runs is listed and counted once, with the amounts of its latest valuation.</p> : null}
    </div>
  );
}

function Cells({ claim, sources, corrections, children }: { claim: ClaimRow; sources: SourceRef[]; corrections: Corrections; children: ReactNode }) {
  const value = (field: ClaimCell, shown: ReactNode) => <CorrectableValue target={claimCell(claim, field)} corrections={corrections}>{shown}</CorrectableValue>;
  return (
    <>
      <Td className="group/cell num whitespace-nowrap">{value('dateOfLoss', formatDate(claim.dateOfLoss, 'short'))}</Td>
      <Td className="min-w-44">{children}</Td>
      <Td align="right" className="group/cell">{value('paid', formatMoney(claim.paid))}</Td>
      <Td align="right" className="group/cell">{value('reserved', formatMoney(claim.reserved))}</Td>
      <Td align="right" className="group/cell font-semibold">{value('incurred', formatMoney(claim.incurred))}</Td>
      <Td className="group/cell">{value('status', <Badge tone={claim.status === 'open' ? 'amber' : 'neutral'} dot={claim.status === 'open'}>{claim.status === 'open' ? 'Open' : 'Closed'}</Badge>)}</Td>
      <Td><Sources refs={sources} label={`Claim ${claim.claimNumber ?? ''}`.trim()} />{claim.verified ? null : <span className="block text-2xs font-medium text-amber">Check figures</span>}</Td>
    </>
  );
}

function Periods({ periods }: { periods: LossPeriod[] }) {
  if (periods.length === 0) return null;
  return (
    <section aria-label="Loss runs on file">
      <h2 className="mb-1.5 text-sm font-semibold">Loss runs on file</h2>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
        {periods.map((p, i) => (
          <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2 text-sm">
            <span><span className="font-medium">{p.carrier ?? 'Carrier not stated'}</span>{p.policyNumber ? <span className="ref ml-2 text-muted">{p.policyNumber}</span> : null}<span className="block text-xs text-muted">{formatDate(p.from, 'short')} to {formatDate(p.to, 'short')}{p.valuationDate ? `, valued ${formatDate(p.valuationDate, 'short')}` : ''}</span></span>
            <Sources refs={[p.source]} label={`${p.carrier ?? 'Carrier'} loss run`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
