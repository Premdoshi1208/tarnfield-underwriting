import type { ReactNode } from 'react';
import { cn } from './cn';

export type Tone = 'neutral' | 'teal' | 'amber' | 'red' | 'blue' | 'navy' | 'outline';

const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-tint text-ink-2 border-slate-line',
  teal: 'bg-teal-tint text-teal-hover border-teal-line',
  amber: 'bg-amber-tint text-amber border-amber-line',
  red: 'bg-red-tint text-red border-red-line',
  blue: 'bg-blue-tint text-blue border-blue-line',
  navy: 'bg-navy text-white border-navy',
  outline: 'bg-transparent text-muted border-line-strong',
};

const DOT: Record<Tone, string> = {
  neutral: 'bg-faint',
  teal: 'bg-teal',
  amber: 'bg-[#c07a10]',
  red: 'bg-red',
  blue: 'bg-blue',
  navy: 'bg-teal-bright',
  outline: 'bg-faint',
};

export function Badge({ tone = 'neutral', dot, children, className, title }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex h-5 shrink-0 items-center gap-1.5 rounded-sm border px-1.5 text-2xs font-medium whitespace-nowrap', TONE[tone], className)}>
      {dot ? <span aria-hidden className={cn('size-1.5 rounded-full', DOT[tone])} /> : null}
      {children}
    </span>
  );
}

export function Dot({ tone = 'neutral', className }: { tone?: Tone; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-full', DOT[tone], className)} />;
}
