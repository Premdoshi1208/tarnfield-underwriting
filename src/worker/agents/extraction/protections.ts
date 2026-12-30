/**
 * Class-specific questions such as refrigeration, dust and alcohol. They are
 * only asked of documents that mention the topic, and in parts, because the
 * guide wants every part documented.
 */
import type { DocClass, FactKey } from '../../../shared/domain';
import { EXTRACTION_MODEL } from '../../ai';
import { foldWords } from '../../analysis/text';
import type { ModelGateway } from '../../contracts';
import type { CaseDocument } from '../case/case-documents';
import { FACTS } from './fact-catalog';
import { groundValue } from './ground-value';
import type { Statement } from './statement';
import { isNumeric } from './statement';

interface Part {
  /** Name of the answer, chosen for the model. */
  id: string;
  label: string;
  asks: string;
}

interface Topic {
  key: FactKey;
  mentionedBy: RegExp;
  parts: Part[];
}

const TOPICS: Topic[] = [
  {
    key: 'refrigeration_protection', mentionedBy: /refrigera(?:nt|tion)|ammonia/i,
    parts: [
      { id: 'refrigerant_leak_detection', label: 'Leak detection', asks: 'how refrigerant leaks are detected' },
      { id: 'refrigerant_shut_off', label: 'Automatic shut-off', asks: 'the automatic shut-off of the refrigerant' },
      { id: 'refrigeration_maintenance', label: 'Maintenance contract', asks: 'the maintenance contract of the refrigeration system' },
    ],
  },
  { key: 'insulated_panels', mentionedBy: /(?:insulated|sandwich)(?: metal)? panel/i, parts: [{ id: 'insulated_panels', label: 'Insulated panels', asks: 'core and fire rating of the insulated panels' }] },
  {
    key: 'dust_collection', mentionedBy: /\bdust\b/i,
    parts: [
      { id: 'dust_collection_system', label: 'Collection system', asks: 'the dust collection system' },
      { id: 'spark_detection', label: 'Spark detection', asks: 'spark detection or suppression in it' },
      { id: 'dust_cleaning', label: 'Cleaning schedule', asks: 'how often dust is cleaned up' },
    ],
  },
  { key: 'liquor_receipts_percent', mentionedBy: /alcohol|liquor/i, parts: [{ id: 'alcohol_percent', label: 'Liquor receipts', asks: 'alcohol sales as percent of receipts' }] },
  { key: 'swimming_pools', mentionedBy: /\bpools?\b/i, parts: [{ id: 'swimming_pools', label: 'Swimming pools', asks: 'what is said about pools and their safety' }] },
  {
    key: 'products_critical_use', mentionedBy: /aircraft|aerospace|aviation|spacecraft|landing gear|implant|orthopedic|\bbrak(?:e|es|ing)\b|steering|critical use/i,
    parts: [{ id: 'critical_products', label: 'Products in critical uses', asks: 'products for aircraft, spacecraft, medical implants, vehicle brakes or steering, with their share of revenue' }],
  },
  {
    key: 'water_damage_remediation', mentionedBy: /water damage|burst pipe|pipe burst|supply line|remediation/i,
    parts: [
      { id: 'repairs_after_water_damage', label: 'Repairs', asks: 'what was repaired after water damage' },
      { id: 'water_leak_detection', label: 'Water leak detection', asks: 'water leak sensors or shut-off valves in place now' },
    ],
  },
];

const ASKED_OF: ReadonlySet<DocClass | null> = new Set<DocClass | null>(['application', 'supporting', 'broker_correspondence']);
/** One answer of the extraction model holds no more than this. */
const PARTS_PER_CALL = 8;
const LINES_ABOVE = 1;
const LINES_BELOW = 4;
/** A certificate is read as a whole, because its rows do not repeat what they are about. */
const SHORT_CERTIFICATE = 3_000;

const topicsIn = ({ docClass, parsed }: CaseDocument): Topic[] => (ASKED_OF.has(docClass) ? TOPICS.filter(({ mentionedBy }) => mentionedBy.test(parsed.text)) : []);

/** Protections that a form asks about, whether or not they are answered. */
export const protectionsAskedIn = (document: CaseDocument): FactKey[] => topicsIn(document).map(({ key }) => key);

function passagesAbout(topics: Topic[], { docClass, parsed: { text } }: CaseDocument): string {
  if (docClass === 'supporting' && text.length <= SHORT_CERTIFICATE) return text;
  const lines = text.split('\n');
  const isNear = (index: number) => lines.slice(Math.max(0, index - LINES_BELOW), index + LINES_ABOVE + 1).some((line) => topics.some(({ mentionedBy }) => mentionedBy.test(line)));
  return lines.filter((_line, index) => isNear(index)).join('\n');
}

/** Also returns the passages that were read, so that the answers can be checked against them. */
export async function readProtections(document: CaseDocument, models: ModelGateway): Promise<{ statements: Statement[]; passages: string }> {
  const topics = topicsIn(document);
  if (topics.length === 0) return { statements: [], passages: '' };
  const parts = topics.flatMap(({ key, parts: all }) => all.map((part) => ({ ...part, key, isOnly: all.length === 1 })));
  const batches: Array<typeof parts> = [];
  for (let start = 0; start < parts.length; start += PARTS_PER_CALL) batches.push(parts.slice(start, start + PARTS_PER_CALL));
  const passages = passagesAbout(topics, document);

  const read = await Promise.all(batches.map(async (batch) => {
    const { value, record } = await models.extract({
      purpose: `Read ${topics.map(({ key }) => FACTS[key].label.toLowerCase()).join(', ')} from ${document.record.filename}`,
      state: passages,
      fields: {
        protections: {
          type: 'object',
          instructions: `What the document says about these points. ${batch.map(({ id, asks }) => `${id}: ${asks}.`).join(' ')} Copy the words exactly as printed, and use null for a point that is not described.`,
          properties: Object.fromEntries(batch.map(({ id, key }) => [id, { type: isNumeric(key) ? 'number' as const : 'text' as const }])),
        },
      },
    });
    const answers = (value.protections?.value ?? {}) as Record<string, unknown>;
    return batch.flatMap(({ id, key, label, isOnly }): Statement[] => {
      const grounded = groundValue(document, key, answers[id], [label.toLowerCase(), ...FACTS[key].printedAs]);
      if (!grounded || repeatsItsLabel(grounded.value, key, label)) return [];
      return [{ key, value: grounded.value, sources: [grounded.source], confidence: null, method: record.model === EXTRACTION_MODEL ? 'extraction_model' : 'language_model', model: record.model, ...(isOnly ? {} : { part: label }) }];
    });
  }));
  return { statements: read.flat(), passages };
}

/** On a form the question stands where the answer should be. "Automatic shut-off" says nothing about whether there is one. */
function repeatsItsLabel(value: string | number, key: FactKey, label: string): boolean {
  if (typeof value === 'number') return false;
  const labelWords = new Set(foldWords([label, FACTS[key].label, ...FACTS[key].printedAs, 'refrigerant and system'].join(' ')).split(' '));
  return foldWords(value).split(' ').every((word) => labelWords.has(word));
}

/** Joins the parts of each protection into one answer. */
export function joinParts(statements: Statement[]): Statement[] {
  const whole = statements.filter((statement) => statement.part === undefined);
  const joined = TOPICS.filter(({ parts }) => parts.length > 1).flatMap(({ key, parts }): Statement[] => {
    const given = parts.flatMap(({ label }) => statements.find((statement) => statement.key === key && statement.part === label) ?? []);
    const [first] = given;
    if (!first) return [];
    const open = parts.map(({ label }) => label).filter((label) => !given.some((statement) => statement.part === label));
    const answers = given.map(({ part, value }) => `${part}: ${String(value).replace(/\.$/, '')}`);
    const probabilities = given.flatMap(({ confidence }) => confidence ?? []);
    const { part: _part, ...rest } = first;
    return [{
      ...rest,
      value: answers.join('. '),
      sources: given.flatMap(({ sources }) => sources),
      confidence: probabilities.length === given.length ? Math.min(...probabilities) : null,
      ...(open.length > 0 ? { openParts: open.map((label) => label.toLowerCase()) } : {}),
    }];
  });
  return [...whole, ...joined];
}
