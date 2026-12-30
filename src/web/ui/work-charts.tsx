/** Charts of open work that the overview and the performance page share. */
import type { ReactNode } from 'react';
import type { Metrics } from '../../shared/domain';
import { formatCompactMoney } from '../../shared/format';
import { inboxLink } from '../lib/inbox';
import { BarList, ChartPanel } from './chart';

export function UnderwriterWorkload({ workload, show = 7 }: { workload: Metrics['workload']; show?: number }) {
  const busiest = workload.filter((w) => w.open > 0).sort((a, b) => b.open - a.open).slice(0, show);
  return (
    <ChartPanel title="Underwriter workload" description={`Open files, top ${busiest.length} of ${workload.length}`} source="all" table={{ columns: ['Underwriter', 'Open', 'Insured value'], rows: workload.map((w) => [w.name, w.open, formatCompactMoney(w.tiv)]) }}>
      <BarList items={busiest.map((w) => ({ key: w.personId, label: w.name, value: w.open, note: formatCompactMoney(w.tiv), href: inboxLink({ view: 'open', owner: w.personId, label: w.name }) }))} />
    </ChartPanel>
  );
}

export function AgeOfOpenWork({ aging, className, children }: { aging: Metrics['aging']; className?: string; children?: ReactNode }) {
  return (
    <ChartPanel title="Age of open work" description="In business days" source="all" className={className} table={{ columns: ['Age', 'Submissions'], rows: aging.map((a) => [a.bucket, a.count]) }}>
      <BarList color="bg-chart-3" labelWidth="7rem" items={aging.map((a) => ({ key: a.bucket, label: a.bucket, value: a.count, ...(a.count ? { href: inboxLink({ ids: a.submissionIds, label: `Open ${a.bucket.toLowerCase()}` }) } : {}) }))} />
      {children}
    </ChartPanel>
  );
}
