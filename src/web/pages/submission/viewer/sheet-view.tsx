import { useState } from 'react';
import type { ParsedDocument } from '../../../../shared/domain';
import { cn } from '../../../ui/cn';
import type { EvidenceSelection } from '../evidence';
import { parseRange, type Mark } from './marks';
import { SheetGrid } from './sheet-grid';

/** The spreadsheet as a grid with its real cell addresses. */
export function SheetView({ parsed, selection, marks, onMark }: { parsed: ParsedDocument; selection: EvidenceSelection | null; marks: Mark[]; onMark: (mark: Mark) => void }) {
  const sheets = parsed.sheets ?? [];
  const [picked, setPicked] = useState<{ name: string; after: number } | null>(null);
  const nonce = selection?.nonce ?? 0;
  const wanted = selection?.ref.sheet;
  // A sheet chosen by hand holds until the next piece of evidence is opened.
  const name = picked && picked.after === nonce ? picked.name : wanted;
  const sheet = sheets.find((s) => s.name === name) ?? sheets[0];
  if (!sheet) return null;
  const range = selection?.ref.cell && (!wanted || wanted === sheet.name) ? parseRange(selection.ref.cell) : null;
  return (
    <div className="flex h-full flex-col bg-surface">
      <SheetGrid key={sheet.name} sheet={sheet} range={range} request={nonce} label={selection?.label ?? null} marks={marks.filter((m) => m.ref.sheet === sheet.name)} onMark={onMark} />
      {sheets.length > 1 ? (
        <div role="tablist" aria-label="Sheets" className="flex shrink-0 gap-0.5 border-t border-line bg-raised px-2 py-1">
          {sheets.map((s) => (
            <button key={s.name} type="button" role="tab" aria-selected={s.name === sheet.name} onClick={() => setPicked({ name: s.name, after: nonce })} className={cn('h-6 rounded-sm px-2 text-xs text-muted hover:text-ink', s.name === sheet.name && 'bg-surface font-medium text-ink shadow-card')}>{s.name}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
