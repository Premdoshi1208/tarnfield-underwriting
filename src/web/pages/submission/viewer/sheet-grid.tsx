import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { SheetCell, SheetData } from '../../../../shared/domain';
import { plural } from '../../../../shared/format';
import { Button } from '../../../ui/button';
import { cn } from '../../../ui/cn';
import { columnName, inRange, parseRange, type CellRange, type Mark } from './marks';
import { rowBlocks, rowsIn, ROWS_AT_A_TIME } from './sheet-rows';

const MAX_COLUMNS = 60;

interface SheetGridProps {
  sheet: SheetData;
  range: CellRange | null;
  /** Changes whenever a source is opened, also when it is the same one again. */
  request: number;
  label: string | null;
  marks: Mark[];
  onMark: (mark: Mark) => void;
}

export function SheetGrid({ sheet, range, request, label, marks, onMark }: SheetGridProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(ROWS_AT_A_TIME);
  const { cells, spans, covered, rowCount, columnCount } = useMemo(() => layoutOf(sheet), [sheet]);
  const markAt = useMemo(() => new Map(marks.filter((m) => m.ref.cell && !m.ref.cell.includes(':')).map((m) => [m.ref.cell!, m])), [marks]);
  const blocks = rowBlocks(rowCount, limit, range?.r1 ?? null);
  const columns = Array.from({ length: Math.min(columnCount, MAX_COLUMNS) }, (_, i) => i + 1);

  const target = range ? `${columnName(range.c1)}${range.r1}` : null;
  useEffect(() => {
    const frame = scroller.current;
    const cell = target ? frame?.querySelector<HTMLElement>(`[data-cell="${target}"]`) : null;
    if (!frame || !cell) return;
    const frameRect = frame.getBoundingClientRect();
    const cellRect = cell.getBoundingClientRect();
    const top = frame.scrollTop + (cellRect.top - frameRect.top) - (frame.clientHeight - cellRect.height) / 2;
    const left = frame.scrollLeft + (cellRect.left - frameRect.left) - (frame.clientWidth - cellRect.width) / 2;
    const isFar = Math.abs(cellRect.top - frameRect.top) > 3 * frame.clientHeight;
    frame.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: isFar ? 'instant' : 'smooth' });
  }, [request, target]);

  return (
    <>
      {/* The padding keeps a cell clear of the row numbers and leaves room for its label. */}
      <div ref={scroller} data-testid="sheet-view" className="scroll-slim relative min-h-0 flex-1 scroll-pr-20 scroll-pl-9 overflow-auto">
        <table className="border-separate border-spacing-0 text-xs">
          <caption className="sr-only">Sheet {sheet.name}</caption>
          <thead>
            <tr>
              <td aria-hidden className="sticky top-0 left-0 z-20 h-6 w-9 border-r border-b border-line-strong bg-sunken" />
              {columns.map((c) => (
                <th key={c} scope="col" style={{ minWidth: Math.max(56, Math.min(260, (sheet.colWidths?.[c - 1] ?? 12) * 7 + 12)) }} className={cn('sticky top-0 z-10 h-6 border-r border-b border-line-strong bg-sunken px-2 text-2xs font-medium text-muted', range && c >= range.c1 && c <= range.c2 && 'bg-amber-mark text-ink')}>{columnName(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {blocks.map(({ from, to }, i) => (
              <Fragment key={from}>
                {i > 0 ? <tr><td colSpan={columns.length + 1} className="h-7 border-b border-line-strong bg-raised px-3 text-muted"><span className="sticky left-3">Rows {count(blocks[i - 1]!.to + 1)} to {count(from - 1)} are not shown.</span></td></tr> : null}
                {Array.from({ length: to - from + 1 }, (_, n) => from + n).map((r) => (
                  <tr key={r}>
                    <th scope="row" className={cn('num sticky left-0 z-10 h-7 border-r border-b border-line-strong bg-sunken px-1.5 text-center text-2xs font-medium text-muted', range && r >= range.r1 && r <= range.r2 && 'bg-amber-mark text-ink')}>{r}</th>
                    {columns.map((c) => {
                      const address = `${columnName(c)}${r}`;
                      if (covered.has(address)) return null;
                      const cell = cells.get(address);
                      const hit = inRange(range, r, c);
                      const mark = markAt.get(address);
                      const numeric = typeof cell?.v === 'number';
                      return (
                        <td
                          key={address}
                          data-cell={address}
                          data-testid={hit ? 'evidence-highlight' : undefined}
                          colSpan={spans.get(address)}
                          title={cell?.f ? `=${cell.f}` : mark?.label}
                          onClick={mark ? () => onMark(mark) : undefined}
                          className={cn(
                            'relative h-7 max-w-72 truncate border-r border-b border-line px-2 text-ink',
                            numeric && 'num text-right',
                            cell?.bold && 'font-semibold',
                            mark && !hit && 'cursor-pointer shadow-[inset_0_-2px_0_rgb(95_192_179/0.7)] hover:bg-teal-tint',
                            hit && 'animate-mark overflow-visible bg-[#fff0c2] font-medium outline-2 -outline-offset-1 outline-[#d79a1e]',
                          )}
                        >
                          {cell?.w ?? ''}
                          {hit && label && r === range!.r1 && c === range!.c1 ? <span className="absolute -top-1 left-0 z-20 max-w-60 -translate-y-full truncate rounded-sm bg-navy px-1.5 py-0.5 text-2xs font-medium text-white shadow-pop">{label}</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Extent rows={rowsIn(blocks)} rowCount={rowCount} columns={columns.length} columnCount={columnCount} onMore={() => setLimit((n) => n + ROWS_AT_A_TIME)} />
    </>
  );
}

/** Says what is left out of a large sheet. */
function Extent({ rows, rowCount, columns, columnCount, onMore }: { rows: number; rowCount: number; columns: number; columnCount: number; onMore: () => void }) {
  const left = rowCount - rows;
  if (left === 0 && columns === columnCount) return null;
  return (
    <div data-testid="sheet-extent" className="flex min-h-9 shrink-0 items-center justify-between gap-3 border-t border-line bg-raised px-3 py-1 text-xs text-muted">
      <p role="status" className="num">
        Showing {left > 0 ? `${count(rows)} of ${count(rowCount)} rows` : null}{left > 0 && columns < columnCount ? ' and ' : null}{columns < columnCount ? `${count(columns)} of ${count(columnCount)} columns` : null}
      </p>
      {left > 0 ? <Button size="sm" onClick={onMore}>Show {plural(Math.min(left, ROWS_AT_A_TIME), 'more row')}</Button> : null}
    </div>
  );
}

const count = (n: number): string => n.toLocaleString('en-US');

function layoutOf(sheet: SheetData) {
  const cells = new Map<string, SheetCell>();
  let rowCount = 1;
  let columnCount = 1;
  for (const cell of sheet.cells) {
    cells.set(cell.a, cell);
    const at = parseRange(cell.a);
    if (at) { rowCount = Math.max(rowCount, at.r2); columnCount = Math.max(columnCount, at.c2); }
  }
  const spans = new Map<string, number>();
  const covered = new Set<string>();
  for (const merge of sheet.merges ?? []) {
    const r = parseRange(merge);
    if (!r || r.r1 !== r.r2) continue;
    spans.set(`${columnName(r.c1)}${r.r1}`, r.c2 - r.c1 + 1);
    for (let c = r.c1 + 1; c <= r.c2; c++) covered.add(`${columnName(c)}${r.r1}`);
  }
  return { cells, spans, covered, rowCount, columnCount };
}
