/** Decides which values for the same fact still disagree with the one in use. */
import type { DocClass, Fact, FactAlternate, FactValue } from '../../shared/domain';
import type { CaseFile } from '../contracts';
import { toDay } from './calendar';
import type { DocumentText } from './evidence';

export type Agreement = 'same' | 'different' | 'not comparable';

interface Arrival { docClass: DocClass | null; at: number }

/** The broker's own word, in an application or an email, settles what any earlier document said. */
const SETTLES_ANY_DOCUMENT: ReadonlySet<DocClass | null> = new Set<DocClass | null>(['application', 'broker_correspondence']);

/**
 * Alternates that disagree with the value in use and have not been replaced since.
 *
 * A later document of the same type replaces an earlier one, and a later application or email from
 * the broker settles what any earlier document said. A later loss run or letter that happens to
 * repeat a value settles nothing. Documents that arrived together never replace each other.
 *
 * Without arrival times only the first rule applies, and the order of the document list decides.
 */
export function competingValues(file: Pick<CaseFile, 'documents'>, texts: DocumentText[], fact: Fact, compare: (alternate: FactAlternate) => Agreement): FactAlternate[] {
  // A person has ruled on the value.
  if (fact.status === 'corrected') return [];

  const times = file.documents.map((document) => Date.parse(texts.find((text) => text.docId === document.id)?.receivedAt ?? ''));
  const isDated = times.every((time) => !Number.isNaN(time));
  const arrivals = new Map(file.documents.map(({ id, docClass }, index): [string, Arrival] => [id, { docClass, at: isDated ? times[index]! : index }]));

  const confirming = [
    ...fact.sources.map((source) => source.docId),
    ...fact.alternates.filter((alternate) => compare(alternate) === 'same').map((alternate) => alternate.source.docId),
  ].flatMap((docId) => arrivals.get(docId) ?? []);
  const isReplaced = (stated: Arrival | undefined): boolean => stated !== undefined && confirming.some((later) =>
    later.at > stated.at && (later.docClass === stated.docClass || (isDated && SETTLES_ANY_DOCUMENT.has(later.docClass))));

  return fact.alternates.filter((alternate) => compare(alternate) === 'different' && !isReplaced(arrivals.get(alternate.source.docId)));
}

/** Emails round amounts: "$22.7M" and "$22,710,000" agree. Counts, years and percentages must match exactly. */
const ROUNDED_AMOUNT_SHARE = 0.01;

/** Whether another value for a number or a date says the same thing. Text needs its own comparison. */
export function compareStatedValue(fact: Fact, value: FactValue): Agreement {
  if (typeof fact.value === 'number' && typeof value === 'number') {
    if (!Number.isFinite(value)) return 'not comparable';
    const allowed = fact.valueType === 'money' ? Math.max(Math.abs(fact.value), Math.abs(value)) * ROUNDED_AMOUNT_SHARE : 0;
    return Math.abs(fact.value - value) > allowed ? 'different' : 'same';
  }
  if (fact.valueType !== 'date') return 'not comparable';
  const [used, other] = [toDay(String(fact.value)), toDay(String(value))];
  if (used === null || other === null) return 'not comparable';
  return used === other ? 'same' : 'different';
}
