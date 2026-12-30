/**
 * The audit trail: an append-only chain of events.
 *
 * Every event stores the hash of the one before it, so changing, removing or
 * inserting an event anywhere breaks every hash after it. Seeded history forms
 * the start of the chain. It is computed from the seed files, not stored, and
 * live events continue from its head.
 */
import type { AuditEvent, ChainVerification, EventCategory, EventType, Person } from '../../shared/domain';
import type { SeedEvent } from '../../shared/seed';
import { canonicalJson, sha256 } from './canonical';
import type { SqlStore } from './sql';

export type Actor = AuditEvent['actor'];

export const EVENT_CATEGORY: Record<EventType, EventCategory> = {
  'submission.received': 'submission',
  'submission.assigned': 'submission',
  'submission.status_changed': 'submission',
  'submission.duplicate_flagged': 'submission',
  'document.received': 'document',
  'document.classified': 'document',
  'document.rejected': 'document',
  'run.started': 'agent',
  'run.step_completed': 'agent',
  'run.completed': 'agent',
  'run.requeued': 'agent',
  'run.failed': 'agent',
  'analysis.recorded': 'agent',
  'fact.corrected': 'evidence',
  'issue.accepted': 'evidence',
  'broker.draft_generated': 'correspondence',
  'broker.draft_edited': 'correspondence',
  'broker.request_approved': 'correspondence',
  'broker.reply_received': 'correspondence',
  'decision.recorded': 'decision',
  'decision.blocked': 'decision',
  'decision.override': 'decision',
  'task.created': 'submission',
  'task.reassigned': 'submission',
  'task.completed': 'submission',
  'note.added': 'submission',
  'policy.lookup': 'integration',
  'policy.sync_requested': 'integration',
  'policy.sync_succeeded': 'integration',
  'policy.sync_failed': 'integration',
  'guide.version_published': 'guide',
  'export.generated': 'access',
  'question.answered': 'access',
  'persona.switched': 'access',
  'demo.changed': 'access',
  'workspace.created': 'access',
  'workspace.reset': 'access',
};

export const SYSTEM_ACTOR: Actor = { kind: 'system', id: 'tarnfield', name: 'Tarnfield', role: null };
export const humanActor = (person: Person): Actor => ({ kind: 'human', id: person.id, name: person.name, role: person.role });

export interface EventDraft {
  type: EventType;
  actor: Actor;
  /** One sentence a person can read without knowing the system. */
  summary: string;
  submissionId?: string | null;
  insured?: string | null;
  data?: Record<string, unknown>;
}

export interface ChainHead {
  length: number;
  hash: string;
}

export const EMPTY_CHAIN: ChainHead = { length: 0, hash: '0'.repeat(64) };

type EventContent = Omit<AuditEvent, 'prevHash' | 'hash'>;

export function hashEvent(prevHash: string, content: EventContent): string {
  return sha256(`${prevHash}\n${canonicalJson(content)}`);
}

/** Puts seeded events in time order and links them. The same input always gives the same chain. */
export function chainSeedEvents(events: SeedEvent[]): AuditEvent[] {
  let head = EMPTY_CHAIN;
  return events
    .map((event, position) => ({ event, position }))
    .sort((a, b) => (a.event.at === b.event.at ? a.position - b.position : a.event.at < b.event.at ? -1 : 1))
    .map(({ event }) => {
      const content: EventContent = { ...event, seq: head.length + 1, origin: 'seed' };
      const linked: AuditEvent = { ...content, prevHash: head.hash, hash: hashEvent(head.hash, content) };
      head = { length: linked.seq, hash: linked.hash };
      return linked;
    });
}

/** Recomputes every hash from the first event on and reports the first one that does not fit. */
export function verifyChain(events: AuditEvent[], verifiedAt: Date): Omit<ChainVerification, 'recordsChecked' | 'recordProblem'> {
  let head = EMPTY_CHAIN;
  for (const { prevHash, hash, ...content } of events) {
    const expectedSeq = head.length + 1;
    if (content.seq !== expectedSeq || prevHash !== head.hash || hash !== hashEvent(prevHash, content)) {
      return { ok: false, eventsChecked: head.length, headHash: head.hash, brokenAtSeq: expectedSeq, verifiedAt: verifiedAt.toISOString() };
    }
    head = { length: content.seq, hash };
  }
  return { ok: true, eventsChecked: head.length, headHash: head.hash, brokenAtSeq: null, verifiedAt: verifiedAt.toISOString() };
}

type EventRow = { seq: number; body: string; prev_hash: string; hash: string };

/** Live events. Appending is synchronous, so an event always commits together with the change it describes. */
export class EventLog {
  constructor(private readonly sql: SqlStore, private readonly seedHead: ChainHead, private readonly now: () => Date) {}

  head(): ChainHead {
    const [last] = this.sql.query<{ seq: number; hash: string }>('SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1');
    return last ? { length: last.seq, hash: last.hash } : this.seedHead;
  }

  append(...drafts: EventDraft[]): AuditEvent[] {
    const at = this.now().toISOString();
    return this.sql.transaction(() => {
      let head = this.head();
      return drafts.map((draft) => {
        const seq = head.length + 1;
        const content: EventContent = {
          seq,
          id: `evt-live-${seq}`,
          at,
          category: EVENT_CATEGORY[draft.type],
          type: draft.type,
          submissionId: draft.submissionId ?? null,
          insured: draft.insured ?? null,
          actor: draft.actor,
          summary: draft.summary,
          data: draft.data ?? {},
          origin: 'live',
        };
        const hash = hashEvent(head.hash, content);
        this.sql.run('INSERT INTO events (seq, body, prev_hash, hash) VALUES (?, ?, ?, ?)', seq, canonicalJson(content), head.hash, hash);
        const event = { ...content, prevHash: head.hash, hash };
        head = { length: seq, hash };
        return event;
      });
    });
  }

  /** Ids of the people whom the visitor switched to after an event. */
  personasSince(seq: number): string[] {
    return this.sql
      .query<{ id: string }>("SELECT json_extract(body, '$.data.personaId') AS id FROM events WHERE seq > ? AND json_extract(body, '$.type') = 'persona.switched' ORDER BY seq", seq)
      .map((row) => row.id);
  }

  /** Stored events in order, optionally for one submission. */
  live(submissionId?: string): AuditEvent[] {
    const rows = submissionId === undefined
      ? this.sql.query<EventRow>('SELECT seq, body, prev_hash, hash FROM events ORDER BY seq')
      : this.sql.query<EventRow>("SELECT seq, body, prev_hash, hash FROM events WHERE json_extract(body, '$.submissionId') = ? ORDER BY seq", submissionId);
    return rows.map((row) => ({ ...(JSON.parse(row.body) as EventContent), prevHash: row.prev_hash, hash: row.hash }));
  }
}

export interface EventFilter {
  text?: string;
  category?: string;
  /** A person or agent id, or a kind of actor: human, agent or system. */
  actor?: string;
  submissionId?: string;
  /** Inclusive. A date without a time covers that whole UTC day. The interface sends the ends of a local day as timestamps. */
  from?: string;
  to?: string;
}

export function matchesFilter(event: AuditEvent, filter: EventFilter): boolean {
  if (filter.category && event.category !== filter.category) return false;
  if (filter.actor && event.actor.id !== filter.actor && event.actor.kind !== filter.actor) return false;
  if (filter.submissionId && event.submissionId !== filter.submissionId) return false;
  if (filter.from && event.at < filter.from) return false;
  if (filter.to && event.at.slice(0, filter.to.length) > filter.to) return false;
  if (!filter.text) return true;
  const needle = filter.text.toLowerCase();
  return [event.summary, event.insured, event.submissionId, event.actor.name, event.type].some((field) => field?.toLowerCase().includes(needle));
}
