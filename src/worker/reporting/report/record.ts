/** Sections 8 to 11: where everything came from, who did what, whether the log is intact and what this report is not. */
import type { Analysis, AuditEvent, DocumentRecord, EventType, Fact, SourceRef } from '../../../shared/domain';
import { formatDate, formatMoney, plural } from '../../../shared/format';
import { claimIncurred } from '../../analysis';
import { DOC_CLASS_LABEL, DOC_SOURCE_LABEL, actorLabel, formatInstant } from '../labels';
import type { Block, Cell, Flow } from '../pdf/flow';
import { COLOR, STYLE, tinted } from '../pdf/theme';
import { ALERT, SECTION, claimsOf, factText, muted, numbered, sentenceList, shorten, strong, unvalued, warning } from './context';
import type { DecisionReportInput } from './context';
import { sourceLabels } from './sources';

const QUOTE_LIMIT = 140;

export function evidenceSection(flow: Flow, { detail }: DecisionReportInput): void {
  flow.section(SECTION.evidence, 'Evidence');
  flow.subsection('Documents');
  if (detail.documents.length === 0) flow.text('No documents were received.');
  flow.table({
    columns: [{ header: 'Document and SHA-256 fingerprint', width: 316 }, { header: 'Type', width: 90 }, { header: 'Received', width: 110 }],
    rows: detail.documents.map((doc) => [
      [strong(doc.filename), { text: doc.sha256, style: STYLE.fingerprint }, { ...readingNote(doc), style: STYLE.detail }],
      doc.classification ? DOC_CLASS_LABEL[doc.classification.docClass] : muted('Not classified'),
      [{ text: formatInstant(doc.receivedAt, 'short') }, { text: DOC_SOURCE_LABEL[doc.source], style: STYLE.detail }],
    ]),
  });
  if (!detail.analysis) return;

  const { facts } = detail.analysis;
  flow.subsection('Where the values came from');
  flow.table({
    columns: [{ header: 'Value', width: 98 }, { header: 'Reading', width: 128 }, { header: 'Found in', width: 146 }, { header: 'Text in the document', width: 144 }],
    rows: [...facts.filter((fact) => fact.sources.length > 0 || fact.correction).map(factRow), ...tableRows(detail.analysis)],
  });
  const absent = facts.filter((fact) => fact.value === null).map((fact) => fact.label);
  if (absent.length > 0) flow.text(`Looked for and not found: ${sentenceList(absent)}.`, ALERT);
}

/** What to know before relying on text from this document. */
function readingNote({ parseStatus, parseError, textQuality }: DocumentRecord): Block {
  if (parseStatus === 'failed') return warning(parseError ?? 'Could not be read.');
  if (textQuality === 'unreadable') return warning('Some pages could not be read. Check the original.');
  return { text: textQuality === 'ocr' ? 'Contains scanned pages. Their text was recognized by software and can be wrong.' : '' };
}

function factRow(fact: Fact): Cell[] {
  const others = fact.alternates.filter((other) => other.value !== fact.value).map((other): Block => ({ ...warning(`Also stated as ${other.display} in ${sourceLabels([other.source]).join()}`), style: STYLE.detail, gap: 1 }));
  const sources = fact.correction ? (fact.original?.sources ?? fact.sources) : fact.sources;
  return [
    strong(fact.label),
    [{ text: shorten(factText(fact), QUOTE_LIMIT) }, ...(fact.correction ? [{ text: `Read as ${fact.original?.display ?? fact.correction.previousDisplay}, changed by ${fact.correction.byName}`, style: STYLE.detail, gap: 1 }] : []), ...others],
    foundIn(sources),
    quote(sources[0]),
  ];
}

/** The schedule and the loss runs are read as tables, so they are listed as tables and not cell by cell. */
function tableRows(analysis: Analysis): Cell[][] {
  const { locations, totals } = analysis;
  const rows: Cell[][] = [];
  if (totals.tiv !== null) {
    const left = unvalued(analysis).locations;
    const origin = totals.scheduleTiv === null ? 'as declared' : `the sum of ${left > 0 ? `${locations.length - left} of ` : ''}${plural(locations.length, 'location')}`;
    rows.push([strong('Total insured value used'), `${formatMoney(totals.tiv)}, ${origin}`, foundIn(totals.tivSource), totals.tivSource.length === 1 ? quote(totals.tivSource[0]) : '']);
  }
  for (const claim of claimsOf(analysis)) {
    const incurred = claimIncurred(claim);
    rows.push([
      strong(`Claim ${claim.claimNumber ?? 'without a number'}`), incurred === null ? 'No amount stated' : `${formatMoney(incurred)} incurred, ${formatDate(claim.dateOfLoss, 'short')}`,
      foundIn([claim.source]), quote(claim.source),
    ]);
  }
  return rows;
}

const foundIn = (sources: SourceRef[]): Block[] => sourceLabels(sources).map((text) => ({ text }));
const quote = (source: SourceRef | undefined): Cell => (source?.quote ? { text: `"${shorten(source.quote, QUOTE_LIMIT)}"`, style: STYLE.detail } : '');

// ---- Activity ----------------------------------------------------------------------

/** Events a reviewer needs. Automatic steps, lookups and status changes that follow from them are in the audit package. */
const REPORTED: ReadonlySet<EventType> = new Set<EventType>([
  'submission.received', 'submission.assigned', 'submission.duplicate_flagged', 'document.rejected', 'analysis.recorded', 'run.failed', 'fact.corrected', 'issue.accepted',
  'broker.request_approved', 'broker.reply_received', 'decision.recorded', 'decision.blocked', 'decision.override', 'note.added', 'policy.sync_succeeded', 'policy.sync_failed', 'export.generated',
]);

export function activitySection(flow: Flow, { detail, events }: DecisionReportInput): void {
  flow.section(SECTION.activity, 'Activity history');
  const own = events.filter((event) => event.submissionId === detail.summary.id).sort((a, b) => a.seq - b.seq);
  const shown = own.filter((event) => REPORTED.has(event.type));
  if (shown.length === 0) {
    flow.text('No activity is recorded for this submission.');
    return;
  }
  flow.introduction(
    shown.length === own.length
      ? `${own.length === 1 ? '1 event is' : `All ${own.length} events are`} listed. Times are UTC.`
      : `${shown.length} of ${own.length} events are listed. Automatic steps are left out; the audit package has every event. Times are UTC.`,
    STYLE.note,
  );
  flow.table({
    columns: [{ header: 'When (UTC)', width: 84 }, { header: 'Who', width: 112 }, { header: 'What happened', width: 236 }, { header: 'Entry and hash', width: 84 }],
    rows: shown.map((event) => [formatInstant(event.at, 'short'), actorLabel(event.actor), [{ text: event.summary }, { text: noteText(event), style: STYLE.detail, gap: 1 }], { text: `${event.seq}  ${event.hash.slice(0, 12)}`, style: STYLE.fingerprint }]),
  });
}

/** The log entry for a note says who wrote it. What it says is in the data. */
const noteText = ({ type, data }: AuditEvent): string => (type === 'note.added' && typeof data.text === 'string' ? data.text : '');

// ---- Integrity and limitations ------------------------------------------------------

export function integritySection(flow: Flow, { chain }: DecisionReportInput): void {
  flow.section(SECTION.integrity, 'Integrity of the activity log');
  const when = formatInstant(chain.verifiedAt);
  const entries = plural(chain.eventsChecked, 'entry', 'entries');
  if (chain.ok) {
    flow.introduction('Intact', tinted(STYLE.subsection, COLOR.teal));
    flow.text(`Every entry in the workspace log carries the hash of the entry before it. All ${entries} were recomputed on ${when} and every link holds.`);
    if (chain.recordsChecked > 0) {
      flow.text(`Decisions, corrections, analyses and guide versions are stored next to the log. ${plural(chain.recordsChecked, 'stored record')} made in this workspace ${chain.recordsChecked === 1 ? 'was' : 'were'} compared with the hash in the log, and nothing differs.`);
    }
  } else {
    flow.introduction('Broken', tinted(STYLE.subsection, COLOR.red));
    const found = chain.recordProblem ?? `The links between the entries hold up to entry ${chain.eventsChecked} and break at entry ${chain.brokenAtSeq}.`;
    flow.text(`The check on ${when} failed, after ${entries}. ${found} Do not rely on the activity history in section ${SECTION.activity} until this has been explained.`);
  }
  flow.text(`Hash of the last verified entry (SHA-256): ${chain.headHash}`, STYLE.fingerprint);
}

export function limitationsSection(flow: Flow): void {
  flow.section(SECTION.limitations, 'Limitations');
  flow.table({
    columns: [{ width: 516 }],
    look: 'plain',
    cellStyle: STYLE.body,
    keepTogether: true,
    rows: numbered([
      'All data is synthetic. The companies, brokers, people, documents and amounts in this report do not exist.',
      'The people named here are simulated identities. The demonstration has no sign-in, so this report cannot prove who made a decision.',
      'The activity log is tamper-evident inside this application. It is not a certified record, an electronic signature or a timestamp from an independent party.',
      'The AI suggestion comes from language models and calculations. It can be wrong or incomplete and has no authority.',
      'The appetite guide, its thresholds and the authority limits are illustrative. They are not regulation or the guidance of a real insurer.',
      'Quotes from documents are shortened. The audit package for this submission has the complete evidence, every analysis version and every event.',
    ]).map((block) => [block]),
  });
}
