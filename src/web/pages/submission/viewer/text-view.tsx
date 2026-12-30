import { useEffect, useMemo, useRef } from 'react';
import type { ParsedDocument } from '../../../../shared/domain';
import { cn } from '../../../ui/cn';
import type { EvidenceSelection } from '../evidence';

/** The canonical text: exactly what the agents read, with the cited passage marked. */
export function TextView({ parsed, selection, email }: { parsed: ParsedDocument; selection: EvidenceSelection | null; email?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const start = selection?.ref.start;
  const end = selection?.ref.end;
  const lines = useMemo(() => {
    let offset = 0;
    return parsed.text.split('\n').map((text) => {
      const line = { text, start: offset, end: offset + text.length };
      offset += text.length + 1;
      return line;
    });
  }, [parsed.text]);

  useEffect(() => {
    root.current?.querySelector('mark')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [selection?.nonce]);

  return (
    <div ref={root} data-testid="text-view" className="scroll-slim relative h-full overflow-auto bg-surface px-5 py-4">
      <div className={cn('mx-auto max-w-[72ch] text-ink', email ? 'text-base leading-relaxed' : 'font-mono text-xs leading-relaxed')}>
        {lines.map((line) => {
          const from = start === undefined || end === undefined ? -1 : Math.max(start, line.start) - line.start;
          const to = start === undefined || end === undefined ? -1 : Math.min(end, line.end) - line.start;
          const marked = from >= 0 && to > from;
          return (
            <div key={line.start} className={cn('min-h-[1.2em] break-words whitespace-pre-wrap', email && /^(From|To|Subject|Date|Attachments?):/.test(line.text) && 'text-sm leading-6 text-muted')}>
              {marked ? <>{line.text.slice(0, from)}<mark data-testid="evidence-highlight" className="animate-mark rounded-xs bg-[#ffe08a] px-0.5 text-ink ring-1 ring-[#d79a1e]">{line.text.slice(from, to)}</mark>{line.text.slice(to)}</> : line.text}
            </div>
          );
        })}
      </div>
    </div>
  );
}
