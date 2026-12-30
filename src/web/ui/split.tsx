import { useCallback, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useStoredState } from '../lib/hooks';
import { cn } from './cn';

const MIN = 32;
const MAX = 64;
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n));

/**
 * Two panes with a divider that can be dragged or moved with the arrow keys.
 * With `only` one pane fills the space, and the other one keeps its state and its scroll position out of sight.
 */
export function Split({ left, right, only, storageKey, initial = 47, label }: { left: ReactNode; right: ReactNode; only?: 'left' | 'right'; storageKey: string; initial?: number; label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [share, setShare] = useStoredState(storageKey, initial);

  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const box = root.current?.getBoundingClientRect();
      if (box) setShare(clamp(((ev.clientX - box.left) / box.width) * 100));
    };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  }, [setShare]);

  const onKeyDown = (e: KeyboardEvent) => {
    const delta = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0;
    if (delta) { e.preventDefault(); setShare(clamp(share + delta)); }
  };

  return (
    <div ref={root} className="relative flex min-h-0 flex-1">
      <div style={only ? undefined : { width: `${share}%` }} className={only ? cn('absolute inset-0', only !== 'left' && 'invisible') : 'min-w-0 shrink-0'}>{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={label}
        aria-valuenow={Math.round(share)}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={() => setShare(initial)}
        className={cn('group relative z-10 w-px shrink-0 cursor-col-resize touch-none bg-line-strong focus-visible:outline-none', only && 'hidden')}
      >
        <span aria-hidden className="absolute inset-y-0 -left-1.5 w-3" />
        <span aria-hidden className="absolute top-1/2 -left-[3px] h-9 w-[7px] -translate-y-1/2 rounded-full border border-line-strong bg-surface transition-colors group-hover:border-teal group-hover:bg-teal-tint group-focus-visible:border-teal group-focus-visible:bg-teal" />
      </div>
      <div className={only ? cn('absolute inset-0', only !== 'right' && 'invisible') : 'min-w-0 flex-1'}>{right}</div>
    </div>
  );
}
