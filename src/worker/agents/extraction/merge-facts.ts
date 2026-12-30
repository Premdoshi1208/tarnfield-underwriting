/** Combines what the documents state into one fact for each key. Every other answer stays visible next to it. */
import type { DocClass, Fact, FactAlternate, FactKey } from '../../../shared/domain';
import { isSameInsuredName } from '../../analysis';
import { compareStatedValue } from '../../analysis/competing-values';
import type { CaseDocument } from '../case/case-documents';
import { FACTS } from './fact-catalog';
import { protectionsAskedIn } from './protections';
import type { Reading, Statement } from './statement';
import { displayValue, isDoubtful, missingFact } from './statement';

interface Stated extends Statement {
  document: CaseDocument;
}

/** The documents that may answer, the most reliable first. Loss runs print the dates of old policies, so they say nothing about the new one. */
const BROKER_WORDS: DocClass[] = ['application', 'broker_correspondence'];
const ANSWERED_BY: Partial<Record<FactKey, DocClass[]>> = {
  named_insured: ['application', 'schedule_of_values', 'loss_run', 'broker_correspondence'],
  year_established: ['application'],
  declared_losses: ['application'],
  declared_open_claims: ['application'],
  application_signed_date: ['application'],
};
const ABOUT_PROTECTION: DocClass[] = ['supporting', 'application', 'broker_correspondence'];

const answeredBy = (key: FactKey): DocClass[] => (FACTS[key].group === 'hazards' ? ABOUT_PROTECTION : ANSWERED_BY[key] ?? BROKER_WORDS);

/** What an email calls the insured can be a short form, so for the name the type of document matters more than its age. */
const TYPE_BEFORE_AGE: ReadonlySet<FactKey> = new Set<FactKey>(['named_insured']);

/** Facts to report as missing even when nobody sent an application. */
const ALWAYS_EXPECTED: FactKey[] = ['named_insured', 'effective_date', 'declared_tiv'];

/** "Missing" means looked for and not found, so nothing is missing that an unread document may state. */
export function mergeFacts(readings: Reading[], documents: CaseDocument[], unread: ReadonlySet<DocClass>): Fact[] {
  const stated = readings.flatMap(({ document, statements }) => statements.map((statement): Stated => ({ ...statement, document })));
  const hasApplication = documents.some(({ docClass }) => docClass === 'application');
  const askedOnForms = new Set(documents.filter(({ docClass }) => docClass === 'application').flatMap(protectionsAskedIn));
  const isExpected = (key: FactKey): boolean => !answeredBy(key).some((docClass) => unread.has(docClass))
    && (FACTS[key].group === 'hazards' ? askedOnForms.has(key) : hasApplication || ALWAYS_EXPECTED.includes(key));
  return (Object.keys(FACTS) as FactKey[]).flatMap((key) => {
    const ranked = rank(key, key === 'application_signed_date' ? fromLatestApplication(stated, documents) : stated);
    return ranked.length > 0 ? [toFact(key, ranked)] : isExpected(key) ? [missingFact(key)] : [];
  });
}

function rank(key: FactKey, stated: Stated[]): Stated[] {
  const order = answeredBy(key);
  const typeOf = ({ document }: Stated) => order.indexOf(document.docClass!);
  const byAge = (a: Stated, b: Stated) => b.document.record.receivedAt.localeCompare(a.document.record.receivedAt);
  const byType = (a: Stated, b: Stated) => typeOf(a) - typeOf(b);
  const ranked = stated
    .filter((statement) => statement.key === key && typeOf(statement) >= 0)
    .sort((a, b) => (a.openParts?.length ?? 0) - (b.openParts?.length ?? 0) || (TYPE_BEFORE_AGE.has(key) ? byType(a, b) || byAge(a, b) : byAge(a, b) || byType(a, b)));
  return withPrintedAmountFirst(ranked);
}

/** A signature is on the form that was signed. An older form with one does not make a newer form signed. */
function fromLatestApplication(stated: Stated[], documents: CaseDocument[]): Stated[] {
  const latest = documents.filter(({ docClass }) => docClass === 'application').map(({ record }) => record.receivedAt).sort().at(-1);
  return stated.filter(({ document }) => document.record.receivedAt === latest);
}

/** People round amounts in emails. When a form gives the exact amount and the two agree, the form is quoted. */
function withPrintedAmountFirst(ranked: Stated[]): Stated[] {
  const [first] = ranked;
  if (first?.document.docClass !== 'broker_correspondence') return ranked;
  const printed = ranked.find((other) => other.document.docClass === 'application' && other.value !== first.value && isAlike(first, other));
  return printed ? [printed, ...ranked.filter((other) => other !== printed)] : ranked;
}

const isAlike = (a: Stated, b: Stated): boolean => compareStatedValue(toFact(a.key, [a]), b.value) === 'same';

function toFact(key: FactKey, [used, ...others]: Stated[]): Fact {
  const { value, confidence, openParts, isConfirmed, sources, method, model, document } = used!;
  const display = displayValue(key, value);
  const { confirming, alternates } = compareWith(key, display, others);
  const needsLook = confidence === null ? confirming.length === 0 : isDoubtful({ confidence, isConfirmed });
  return {
    id: key, key, label: FACTS[key].label, group: FACTS[key].group, valueType: FACTS[key].valueType, value,
    display: openParts ? `${display}. Not stated: ${openParts.join(', ')}` : display, ...(openParts ? { openParts } : {}),
    status: needsLook ? 'uncertain' : 'found', confidence, quality: document.parsed.quality === 'native' ? 'high' : 'medium',
    sources: [...sources, ...confirming.map((other) => other.sources[0]!)], alternates, method, model,
  };
}

/** The same value in another document is a further source. Everything else is an alternate, also when it only words the same thing differently. */
function compareWith(key: FactKey, display: string, others: Stated[]): { confirming: Stated[]; alternates: FactAlternate[] } {
  const isSame = (other: Stated): boolean => displayValue(key, other.value) === display || (key === 'named_insured' && isSameInsuredName(display, String(other.value)));
  return {
    confirming: others.filter(isSame),
    alternates: others.filter((other) => !isSame(other)).map(({ value, sources, confidence }) => ({ value, display: displayValue(key, value), source: sources[0]!, confidence })),
  };
}
