import { Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMediaQuery } from '../lib/hooks';
import { useSubmissions } from '../lib/queries';
import { cn } from '../ui/cn';
import { StatusPill, SubmissionName, submissionName } from '../ui/domain';

/** Jump to a submission from anywhere. "/" focuses it. */
export function QuickFind() {
  const { data } = useSubmissions();
  const navigate = useNavigate();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const isNarrow = useMediaQuery('(max-width: 639px)');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return (data?.submissions ?? []).filter((s) => `${s.id} ${submissionName(s)} ${s.broker.company} ${s.broker.contact}`.toLowerCase().includes(q)).slice(0, 7);
  }, [data, query]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || target?.closest('input, textarea, select, [contenteditable]')) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (id: string) => {
    setQuery('');
    setOpen(false);
    input.current?.blur();
    void navigate(`/submissions/${id}`);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) go(results[active].id);
    else if (e.key === 'Escape') { setQuery(''); input.current?.blur(); }
  };

  const showList = open && query.trim().length > 0;
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-sm">
      <Search size={14} aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        role="combobox"
        aria-label="Find a submission"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        aria-autocomplete="list"
        value={query}
        placeholder={isNarrow ? 'Find' : 'Find insured, broker or reference'}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
        className="h-8 w-full rounded-md border border-line bg-surface pr-2 pl-8 text-sm text-ellipsis placeholder:text-muted hover:border-line-strong focus-visible:outline-offset-0 sm:pr-8"
      />
      <kbd aria-hidden className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded-xs border border-line bg-raised px-1.5 font-mono text-[10px] leading-4 text-muted sm:block">/</kbd>
      {showList ? (
        <div id={listId} role="listbox" aria-label="Matching submissions" className="absolute top-full left-0 z-40 mt-1.5 w-[min(440px,calc(100vw-24px))] animate-rise rounded-lg border border-line bg-surface p-1 shadow-pop">
          {results.length === 0 ? <p className="px-3 py-2.5 text-sm text-muted">{data ? `No submission matches "${query.trim()}".` : 'Loading submissions'}</p> : null}
          {results.map((s, i) => (
            <div key={s.id} id={`${listId}-${i}`} role="option" tabIndex={-1} aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); go(s.id); }} onMouseEnter={() => setActive(i)} className={cn('flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5', i === active && 'bg-sunken')}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium"><SubmissionName of={s} /></span>
                <span className="block truncate text-xs text-muted"><span className="ref">{s.id}</span> · {s.broker.company}</span>
              </span>
              <StatusPill status={s.status} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
