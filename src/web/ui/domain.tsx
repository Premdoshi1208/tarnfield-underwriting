/** Shared vocabulary: how statuses, suggestions, issues, evidence and people always look. */
import {
  Ban, CircleCheck, CircleHelp, CornerUpRight, FileQuestion, FileSpreadsheet, FileText, Mail, MessageSquareMore, Scale, Sparkles, TriangleAlert, Unlink,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { DocClass, DocKind, IssueKind, IssueSeverity, Person, RuleEffect, RuleOutcome, SourceRef, SubmissionStatus, SubmissionSummary, SuggestedAction } from '../../shared/domain';
import { formatCompactMoney, formatMoney } from '../../shared/format';
import { personById } from '../../shared/people';
import { ACTION_LABEL, STATUS_LABEL } from '../../shared/workflow';
import { Badge, type Tone } from './badge';
import { cn } from './cn';

// ---- Submission status --------------------------------------------------------

const STATUS_TONE: Record<SubmissionStatus, Tone> = {
  received: 'blue',
  processing: 'blue',
  needs_info: 'amber',
  awaiting_broker: 'neutral',
  ready: 'teal',
  referred: 'navy',
  returned: 'amber',
  quoted: 'outline',
  declined: 'outline',
  failed: 'red',
};

export function StatusPill({ status, className }: { status: SubmissionStatus; className?: string }) {
  return <Badge tone={STATUS_TONE[status]} dot={status !== 'quoted' && status !== 'declined'} className={cn(status === 'processing' && '[&>span]:animate-pulse', className)}>{STATUS_LABEL[status]}</Badge>;
}

// ---- Suggestion ---------------------------------------------------------------

export const ACTION_META: Record<SuggestedAction, { label: string; tone: Tone; icon: LucideIcon }> = {
  quote_review: { label: ACTION_LABEL.quote_review, tone: 'teal', icon: CircleCheck },
  consider_referral: { label: ACTION_LABEL.consider_referral, tone: 'blue', icon: CornerUpRight },
  consider_decline: { label: ACTION_LABEL.consider_decline, tone: 'red', icon: Ban },
  request_information: { label: ACTION_LABEL.request_information, tone: 'amber', icon: MessageSquareMore },
};

/** Always reads as a suggestion, never as a decision. */
export function SuggestionTag({ action, className }: { action: SuggestedAction | null; className?: string }) {
  if (!action) return <span className={cn('text-xs text-muted', className)}>Not prepared</span>;
  const meta = ACTION_META[action];
  const Icon = meta.icon;
  const color = { teal: 'text-teal', blue: 'text-blue', red: 'text-red', amber: 'text-amber' }[meta.tone as 'teal' | 'blue' | 'red' | 'amber'];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-ink', className)}>
      <Icon size={14} strokeWidth={2} className={cn('shrink-0', color)} aria-hidden />
      {meta.label}
    </span>
  );
}

/** Marks content written or judged by a model. */
export function AiMark({ children = 'AI suggestion', title }: { children?: ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-flex items-center gap-1 text-2xs font-medium text-muted">
      <Sparkles size={11} aria-hidden />
      {children}
    </span>
  );
}

// ---- Issues -------------------------------------------------------------------

export const ISSUE_META: Record<IssueKind, { label: string; plural: string; icon: LucideIcon; tone: Tone }> = {
  missing: { label: 'Missing', plural: 'Missing', icon: FileQuestion, tone: 'amber' },
  conflict: { label: 'Conflict', plural: 'Conflicting', icon: Unlink, tone: 'red' },
  uncertain: { label: 'Uncertain', plural: 'Uncertain', icon: CircleHelp, tone: 'blue' },
  attention: { label: 'Attention', plural: 'Attention', icon: TriangleAlert, tone: 'neutral' },
};

export const SEVERITY_LABEL: Record<IssueSeverity, string> = {
  blocking: 'Blocks a suggestion',
  material: 'Material',
  minor: 'Minor',
};

export function IssueTag({ kind, className }: { kind: IssueKind; className?: string }) {
  const meta = ISSUE_META[kind];
  return <Badge tone={meta.tone} className={className}>{meta.label}</Badge>;
}

/** Compact issue summary for table rows. */
/** "None" is a finding, so a file that nobody has checked yet says that instead. */
export function IssueSummary({ issues, checked, none = 'None' }: { issues: SubmissionSummary['issues']; checked: boolean; none?: string }) {
  const parts = (['conflict', 'missing', 'uncertain', 'attention'] as const).filter((k) => issues[k] > 0);
  if (parts.length === 0) return <span className="text-xs text-muted">{checked ? none : 'Not checked'}</span>;
  return (
    <span className="inline-flex items-center gap-2.5">
      {parts.map((k) => {
        const meta = ISSUE_META[k];
        const Icon = meta.icon;
        const color = { missing: 'text-amber', conflict: 'text-red', uncertain: 'text-blue', attention: 'text-ink-2' }[k];
        return (
          <span key={k} title={`${issues[k]} ${meta.plural.toLowerCase()}`} className="inline-flex items-center gap-1 text-xs text-ink-2">
            <Icon size={13} strokeWidth={2} className={color} aria-hidden />
            <span className="num">{issues[k]}</span>
            <span className="sr-only">{meta.plural.toLowerCase()}</span>
          </span>
        );
      })}
    </span>
  );
}

// ---- Rules --------------------------------------------------------------------

export const EFFECT_META: Record<RuleEffect, { label: string; tone: Tone; icon: LucideIcon }> = {
  decline: { label: 'Outside appetite', tone: 'red', icon: Ban },
  refer: { label: 'Needs referral', tone: 'blue', icon: CornerUpRight },
  information: { label: 'Needs information', tone: 'amber', icon: MessageSquareMore },
  condition: { label: 'Condition', tone: 'neutral', icon: Scale },
  eligible: { label: 'In appetite', tone: 'teal', icon: CircleCheck },
};

export const OUTCOME_LABEL: Record<RuleOutcome, string> = {
  triggered: 'Applies',
  satisfied: 'Satisfied',
  undetermined: 'Cannot confirm',
  not_applicable: 'Not applicable',
};

// ---- Documents and evidence -----------------------------------------------------

export const DOC_CLASS_LABEL: Record<DocClass, string> = {
  application: 'Application',
  schedule_of_values: 'Schedule of values',
  loss_run: 'Loss run',
  broker_correspondence: 'Broker email',
  supporting: 'Supporting document',
  unrelated: 'Unrelated',
};

export function DocIcon({ kind, size = 14, className }: { kind: DocKind; size?: number; className?: string }) {
  const Icon = kind === 'xlsx' || kind === 'csv' ? FileSpreadsheet : kind === 'email' ? Mail : FileText;
  return <Icon size={size} strokeWidth={1.8} aria-hidden className={cn('shrink-0', className)} />;
}

/** "p. 2", "F7", "Email" */
export function sourcePosition(ref: SourceRef): string {
  if (ref.cell) return ref.sheet ? `${ref.sheet} ${ref.cell}` : ref.cell;
  if (ref.kind === 'email') return 'Email';
  if (ref.page) return `p. ${ref.page}`;
  return 'Text';
}

/** The signature control: a small citation that opens the source at the exact spot. */
export function EvidenceChip({ source, onOpen, active, label, className }: { source: SourceRef; onOpen: (ref: SourceRef) => void; active?: boolean; label?: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      data-evidence
      aria-pressed={active}
      title={`Open ${source.filename}, ${sourcePosition(source)}: "${source.quote.slice(0, 140)}"`}
      onClick={(e) => { e.stopPropagation(); onOpen(source); }}
      className={cn(
        'inline-flex h-5 max-w-full items-center gap-1 rounded-sm border px-1.5 text-2xs font-medium whitespace-nowrap transition-colors',
        active ? 'border-[#d9b25a] bg-amber-mark text-ink' : 'border-line bg-raised text-ink-2 hover:border-teal-line hover:bg-teal-tint hover:text-teal-hover',
        className,
      )}
    >
      <DocIcon kind={source.kind} size={11} />
      <span className="truncate">{label ?? sourcePosition(source)}</span>
    </button>
  );
}

// ---- People -------------------------------------------------------------------

/** The server's words for an insured that no document has named yet. */
const UNIDENTIFIED = 'Not yet identified';

/** What people know a submission by: the insured, or the subject of the email while the insured is not identified. */
export const submissionName = ({ insured, subject }: Pick<SubmissionSummary, 'insured' | 'subject'>): string => (insured === UNIDENTIFIED ? subject : insured);

/** The subject is only a stand-in, so it is set in a quieter weight. */
export function SubmissionName({ of }: { of: Pick<SubmissionSummary, 'insured' | 'subject'> }) {
  return of.insured === UNIDENTIFIED ? <span title={of.subject} className="font-normal">{of.subject}</span> : of.insured;
}

const AVATAR_TONES = ['bg-[#dfe8e4] text-[#24544c]', 'bg-[#e4e6f0] text-[#3a4a7a]', 'bg-[#f0e6d8] text-[#7a5218]', 'bg-[#ecdfe2] text-[#7c3a4a]', 'bg-[#e2e6ea] text-[#3b4b63]'];

/** Stands next to the name. The initials are drawn, not written, so that nothing reads them out or takes them for a label. */
export function Avatar({ person, size = 22 }: { person: Person | null; size?: number }) {
  if (!person) return <span aria-hidden style={{ width: size, height: size }} className="inline-block shrink-0 rounded-full border border-dashed border-line-strong" />;
  const tone = AVATAR_TONES[[...person.id].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return <span aria-hidden data-initials={person.initials} style={{ width: size, height: size, fontSize: size * 0.41 }} className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-semibold before:content-[attr(data-initials)]', tone)} />;
}

export function PersonTag({ id, fallback = 'Unassigned', size = 20 }: { id: string | null | undefined; fallback?: string; size?: number }) {
  const person = personById(id);
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Avatar person={person} size={size} />
      <span className={cn('truncate', !person && 'text-muted')}>{person?.name ?? fallback}</span>
    </span>
  );
}

// ---- Figures ------------------------------------------------------------------

export function Money({ value, compact, className }: { value: number | null | undefined; compact?: boolean; className?: string }) {
  const missing = value === null || value === undefined;
  return <span className={cn('num whitespace-nowrap', missing && 'text-muted', className)} title={missing ? undefined : formatMoney(value)}>{compact ? formatCompactMoney(value) : formatMoney(value)}</span>;
}

/** Model probability in words first, number second. */
export function Confidence({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined) return null;
  const pct = Math.round(value * 100);
  const word = value >= 0.9 ? 'High' : value >= 0.7 ? 'Medium' : 'Low';
  return <span className={cn('num text-2xs text-muted', value < 0.7 && 'font-medium text-amber', className)} title="Model probability for this value">{word} {pct}%</span>;
}

