/** What an answer may rely on: the finished analysis, the changes between versions, and passages from the documents. */
import type { Analysis, SourceRef } from '../../../shared/domain';
import { ROLE_LABEL } from '../../../shared/people';
import { ACTION_LABEL } from '../../../shared/workflow';
import type { ModelGateway, QuestionInput } from '../../contracts';
import { refForSpan } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import { DOC_CLASS_NAME } from '../case/case-documents';
import type { EvidenceItem } from '../case/evidence';
import { evidenceItems } from '../case/evidence';
import { oneLine } from '../run/prompt';
import { createTextSearch } from '../run/text-search';
import type { ToolFinding } from '../run/tool-loop';

export function fileEvidence({ analysis, guide, changeSummary }: QuestionInput, documents: CaseDocument[]): EvidenceItem[] {
  const nameOf = (docId: string) => documents.find(({ record }) => record.id === docId)?.record.filename;
  const items = evidenceItems({ file: analysis, issues: analysis.issues, rules: analysis.rules, guide });
  return [
    // People also ask where something is stated.
    ...items.map((item) => {
      const files = [...new Set(item.refs.flatMap(({ docId }) => nameOf(docId) ?? []))];
      return files.length === 0 ? item : { ...item, text: `${item.text} (stated in ${files.join(', ')})` };
    }),
    ...documents.map(documentItem),
    ...suggestionItem(analysis),
    ...changeItems(changeSummary),
  ];
}

/** Besides what every answer may need, this many pieces of evidence that are closest to the question. */
const RELATED_ITEMS = 14;

/** A selection keeps the request short. Everything the case turns on is always a part of it. */
export async function evidenceFor(question: string, items: EvidenceItem[], { analysis: { issues, rules } }: QuestionInput, models: ModelGateway): Promise<EvidenceItem[]> {
  const core = new Set([
    SUGGESTION, 'T:tiv', 'T:losses',
    ...issues.filter(({ status }) => status === 'open').map(({ id }) => `I:${id}`),
    ...rules.filter(({ outcome }) => outcome === 'triggered').map(({ ruleId }) => `R:${ruleId}`),
  ]);
  const others = items.filter(({ id }) => !core.has(id));
  const { scores } = await createTextSearch('the file', others.map(({ label, text, ruleId }) => ({ title: label, text, id: ruleId })), models, 'question answering')(question);
  const related = others.map(({ id }, index) => ({ id, score: scores[index]!.score })).sort((a, b) => b.score - a.score).slice(0, RELATED_ITEMS).map(({ id }) => id);
  return items.filter(({ id }) => core.has(id) || related.includes(id));
}

function documentItem({ alias, docClass, record, parsed }: CaseDocument): EvidenceItem {
  const firstLine = parsed.text.trimStart().split('\n')[0]!;
  const start = parsed.text.indexOf(firstLine);
  return {
    id: `D:${record.id}`, alias, label: record.filename, text: `Document on file: ${record.filename}, ${DOC_CLASS_NAME[docClass ?? 'supporting']}`,
    refs: firstLine === '' ? [] : [refForSpan({ record, parsed }, start, start + firstLine.length)],
  };
}

function suggestionItem({ recommendation }: Analysis): EvidenceItem[] {
  if (!recommendation) return [];
  const { action, summary, requiredAuthority, rationale, nextSteps } = recommendation;
  const text = [
    `Suggested next step: ${ACTION_LABEL[action].toLowerCase()}. ${summary}`, ...rationale.map((reason) => reason.text),
    `The decision is made by ${requiredAuthority === 'underwriter' ? 'an underwriter' : `a ${ROLE_LABEL[requiredAuthority].toLowerCase()}`}.`, ...nextSteps,
  ].join(' ');
  return [{ id: SUGGESTION, alias: SUGGESTION, label: 'Suggested next step', text: oneLine(text), refs: [] }];
}

export const SUGGESTION = 'S:next_step';

/** One item for each new version, oldest first. */
const changeItems = (summary: string | null): EvidenceItem[] => (summary === null ? [] : summary.split('\n\n').map((text, index) => {
  const id = `V:${index + 2}`;
  return { id, alias: id, label: `Changes in version ${index + 2}`, text: oneLine(text), refs: [] };
}));

/** Lines of a document that are cited together. */
const LINES_PER_PASSAGE = 8;

function* passagesOf(findings: ToolFinding[]): Generator<{ document: CaseDocument; ref: SourceRef; text: string }> {
  for (const finding of findings) {
    if (finding.tool === 'search_document') for (const { document, hit } of finding.output) yield { document, ref: hit.ref, text: hit.text };
    if (finding.tool !== 'read_document') continue;
    const { document, text } = finding.output;
    const lines = text.split('\n');
    let start = document.parsed.text.indexOf(text);
    for (let first = 0; first < lines.length; first += LINES_PER_PASSAGE) {
      const passage = lines.slice(first, first + LINES_PER_PASSAGE).join('\n');
      if (passage.trim() !== '') yield { document, ref: refForSpan(document, start, start + passage.length), text: passage };
      start += passage.length + 1;
    }
  }
}

/** Everything that the tools found, each piece once. */
export function foundEvidence(findings: ToolFinding[]): EvidenceItem[] {
  const found = new Map<string, Omit<EvidenceItem, 'id' | 'alias'>>();
  for (const { document: { record }, ref, text } of passagesOf(findings)) found.set(`${record.id} ${oneLine(text)}`, { label: record.filename, text: `${record.filename}: ${oneLine(text)}`, refs: [ref] });
  const passages = [...found.values()].map((passage, index) => ({ id: `P:${index + 1}`, alias: `P:${index + 1}`, ...passage }));
  const rules = findings.flatMap((finding) => (finding.tool === 'search_appetite_guide' ? finding.output.map(({ rule }) => rule) : []));
  const guide = [...new Map(rules.map((rule) => [rule.id, rule])).values()].map(({ id, title, text }) => ({ id: `G:${id}`, alias: `G:${id}`, label: `${id} ${title}`, text: `Text of rule ${id} ${title}: ${oneLine(text)}`, refs: [], ruleId: id }));
  return [...passages, ...guide];
}
