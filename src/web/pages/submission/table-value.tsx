/** What the tables of locations and claims share: values that open their source and can be corrected, and rows that a link can point to. */
import { Pencil } from 'lucide-react';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import type { FactCorrection, SourceRef } from '../../../shared/domain';
import { IconButton } from '../../ui/button';
import { cn } from '../../ui/cn';
import { Explained } from '../../ui/explained';
import { Tr } from '../../ui/table';
import { correctionNote, correctionTitle, type Correctable } from './correctable';
import { useEvidence } from './evidence';
import { useSubmissionView } from './view';

/** A value that opens the place it was read from. */
export function SourceValue({ source, label, children }: { source: SourceRef | undefined; label: string; children: ReactNode }) {
  const evidence = useEvidence();
  const shape = 'inline-block max-w-full truncate align-bottom';
  if (!source) return <span className={shape}>{children}</span>;
  return <button type="button" onClick={() => evidence.open(source, label)} className={cn(shape, 'rounded-xs text-inherit decoration-line-strong underline-offset-3 hover:underline', evidence.isActive(source) && 'bg-amber-mark')}>{children}</button>;
}

export interface Corrections {
  /** What people changed, by the id of the value. */
  applied: ReadonlyMap<string, FactCorrection>;
  /** Missing when this person may not correct, or the file cannot change now. */
  onCorrect?: ((target: Correctable) => void) | undefined;
}

/**
 * A value of a table row. The pencil sits in the space between two columns, so it covers nothing
 * and the columns keep their width. The surrounding cell needs the class `group/cell`.
 */
export function CorrectableValue({ target, source, required, corrections: { applied, onCorrect }, children }: {
  target: Correctable; source?: SourceRef | undefined; corrections: Corrections; children: ReactNode;
  /** A blank is then a gap that somebody has to fill. */
  required?: boolean;
}) {
  const correction = applied.get(target.id);
  const missing = target.value === null;
  if (missing && required) {
    if (!onCorrect) return <span className="text-xs font-medium text-amber">Blank</span>;
    return <button type="button" title={correctionTitle(target)} onClick={() => onCorrect(target)} className="inline-flex items-center gap-1 rounded-sm border border-dashed border-amber-line bg-amber-tint px-1.5 text-2xs leading-5 font-medium text-amber hover:border-amber"><Pencil size={10} aria-hidden />Blank</button>;
  }
  return (
    <>
      <span className="relative inline-flex max-w-full align-middle">
        {missing ? <span className="text-xs text-muted">Blank</span> : <SourceValue source={source} label={target.label}>{children}</SourceValue>}
        {onCorrect ? <IconButton icon={Pencil} size="sm" label={correctionTitle(target)} onClick={() => onCorrect(target)} className="absolute top-1/2 left-full size-5 -translate-y-1/2 opacity-0 transition-opacity group-focus-within/cell:opacity-100 group-hover/cell:opacity-100 group-data-focused/row:opacity-100 max-lg:opacity-100 pointer-coarse:opacity-100 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-2.5 [&>svg]:size-3" /> : null}
      </span>
      {correction ? <Explained note={correctionNote(correction)} className="block text-2xs font-medium text-teal">Corrected</Explained> : null}
    </>
  );
}

/** A row that a link can point to by its id. It is marked, and the first one comes into view. */
export function LinkedRow({ ids, className, ...props }: ComponentProps<'tr'> & { ids: string[] }) {
  const { focus } = useSubmissionView();
  const row = useRef<HTMLTableRowElement>(null);
  const linked = focus?.split(',') ?? [];
  const focused = ids.some((id) => linked.includes(id));
  const isFirst = ids.includes(linked[0] ?? '');
  useEffect(() => { if (isFirst) row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [isFirst]);
  return <Tr ref={row} data-focused={focused || undefined} className={cn('group/row', className, focused && 'bg-teal-tint')} {...props} />;
}
