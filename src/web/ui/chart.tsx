/** Chart building blocks. Marks use validated colors, text always uses text colors. */
import { Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge } from './badge';
import { cn } from './cn';
import { Panel, PanelHeader } from './panel';

const SOURCE = {
  history: { label: 'Synthetic history', title: 'Calculated from the seeded, fictional submissions in this demo.' },
  all: { label: 'All submissions', title: 'Counts every submission in this workspace, seeded and new.' },
  measured: { label: 'Measured here', title: 'Counted from what actually happened in this workspace.' },
  assumption: { label: 'Assumption', title: 'Based on inputs you can change, not on a measurement.' },
};

export type Source = keyof typeof SOURCE;

/** Says where a number comes from, next to the number. */
export function SourceTag({ kind }: { kind: Source }) {
  return <Badge tone={kind === 'measured' ? 'teal' : 'outline'} title={SOURCE[kind].title}>{SOURCE[kind].label}</Badge>;
}

export function ChartPanel({ title, description, source, table, children, className, actions }: {
  title: string; description?: ReactNode; source?: Source; children: ReactNode; className?: string; actions?: ReactNode;
  /** The same figures as a table, for reading exactly or with a screen reader. */
  table?: { columns: string[]; rows: Array<Array<string | number>> };
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel className={cn('flex min-w-0 flex-col', className)}>
      <PanelHeader
        title={title}
        description={description}
        actions={<>{actions}{source ? <SourceTag kind={source} /> : null}{table ? <button type="button" aria-pressed={asTable} onClick={() => setAsTable((t) => !t)} title={asTable ? 'Show chart' : 'Show as table'} aria-label={asTable ? 'Show chart' : 'Show as table'} className={cn('inline-flex size-6.5 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink', asTable && 'bg-sunken text-ink')}><Table2 size={14} strokeWidth={1.8} aria-hidden /></button> : null}</>}
      />
      <div className="min-w-0 flex-1 px-4 py-3.5">
        {asTable && table ? (
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead><tr>{table.columns.map((c, i) => <th key={c} scope="col" className={cn('border-b border-line pb-1.5 text-xs font-medium text-muted', i === 0 ? 'text-left' : 'text-right')}>{c}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={cn('border-b border-line py-1.5', j > 0 && 'num text-right')}>{c}</td>)}</tr>)}</tbody>
          </table>
        ) : children}
      </div>
    </Panel>
  );
}

export interface BarItem { key: string; label: ReactNode; value: number; display?: string; note?: string; href?: string; title?: string }

/** Ranked magnitudes: one hue, value printed at the end of every bar. */
export function BarList({ items, max, color = 'bg-chart-1', labelWidth = '9.5rem', empty = 'Nothing to show yet.' }: { items: BarItem[]; max?: number; color?: string; labelWidth?: string; empty?: string }) {
  if (items.length === 0) return <p className="py-4 text-sm text-muted">{empty}</p>;
  const top = Math.max(1, max ?? Math.max(...items.map((i) => i.value)));
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const row = (
          <span className="grid items-center gap-3" style={{ gridTemplateColumns: `minmax(0, ${labelWidth}) minmax(0, 1fr) auto` }}>
            <span className="truncate text-sm text-ink">{item.label}</span>
            <span aria-hidden className="h-2.5"><span className={cn('block h-full min-w-0.5 rounded-r-sm', color)} style={{ width: `${(item.value / top) * 100}%` }} /></span>
            <span className="num min-w-7 text-right text-sm font-medium">{item.display ?? item.value.toLocaleString('en-US')}{item.note ? <span className="ml-1.5 text-xs font-normal text-muted">{item.note}</span> : null}</span>
          </span>
        );
        return (
          <li key={item.key} title={item.title}>
            {item.href ? <Link to={item.href} className="-mx-2 block rounded-md px-2 py-1.5 transition-colors hover:bg-raised">{row}</Link> : <span className="block py-1.5">{row}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Tooltip body for Recharts. */
export function ChartTooltip({ active, label, payload }: { active?: boolean; label?: ReactNode; payload?: ReadonlyArray<{ name?: ReactNode; value?: unknown; color?: string }> }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium text-ink">{label}</p>
      {payload.map((p, i) => <p key={i} className="flex items-center gap-2 text-ink-2"><span aria-hidden className="size-2 rounded-full" style={{ background: p.color }} />{p.name}<span className="num ml-auto pl-4 font-medium text-ink">{String(p.value)}</span></p>)}
    </div>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string }> }) {
  return <ul className="flex flex-wrap gap-x-4 gap-y-1">{items.map((i) => <li key={i.label} className="flex items-center gap-1.5 text-xs text-ink-2"><span aria-hidden className="h-0.5 w-3.5 rounded-full" style={{ background: i.color }} />{i.label}</li>)}</ul>;
}
