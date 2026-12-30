/** One visual form for audit events, used on a submission and on the Audit page. */
import { Bot, BookOpenText, FileInput, FlaskConical, Gavel, Inbox, KeyRound, Mail, Plug, Quote, RotateCw, type LucideIcon } from 'lucide-react';
import type { AuditEvent, EventCategory, EventType } from '../../shared/domain';
import { ROLE_LABEL } from '../../shared/people';
import { cn } from './cn';

interface EventMeta { label: string; icon: LucideIcon }

export const CATEGORY_META: Record<EventCategory, EventMeta> = {
  submission: { label: 'Submission', icon: Inbox },
  document: { label: 'Documents', icon: FileInput },
  agent: { label: 'AI agents', icon: Bot },
  evidence: { label: 'Evidence and corrections', icon: Quote },
  correspondence: { label: 'Broker correspondence', icon: Mail },
  decision: { label: 'Decisions', icon: Gavel },
  integration: { label: 'Policy system', icon: Plug },
  guide: { label: 'Appetite guide', icon: BookOpenText },
  access: { label: 'Access, exports and demo', icon: KeyRound },
};

/** Events that would be hard to recognize by their category alone. */
const TYPE_META: Partial<Record<EventType, EventMeta>> = {
  'run.requeued': { label: 'Another attempt', icon: RotateCw },
  'demo.changed': { label: 'Demo controls', icon: FlaskConical },
};

type Kind = Pick<AuditEvent, 'category'> & Partial<Pick<AuditEvent, 'type'>>;

export const eventMeta = ({ category, type }: Kind): EventMeta => (type && TYPE_META[type]) ?? CATEGORY_META[category];

export function EventIcon({ category, type, className }: Kind & { className?: string }) {
  const { icon: Icon, label } = eventMeta({ category, type });
  return <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border', category === 'decision' ? 'border-navy bg-navy text-white' : 'border-line bg-raised text-ink-2', className)}><Icon size={13} strokeWidth={1.8} aria-label={label} /></span>;
}

export function actorLabel(event: AuditEvent): string {
  const { actor } = event;
  if (actor.kind === 'agent') return `${actor.name} (AI agent)`;
  if (actor.kind === 'system') return actor.name;
  return actor.role ? `${actor.name}, ${ROLE_LABEL[actor.role].toLowerCase()}` : actor.name;
}
