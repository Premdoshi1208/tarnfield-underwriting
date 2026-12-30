/** The documents of a submission as agents see them. */
import type { DocClass } from '../../../shared/domain';
import type { LoadedDocument } from '../../contracts';
import type { DocumentText } from '../../analysis';

export interface CaseDocument extends LoadedDocument {
  /** "D1". Prompts and tools use it instead of the real id, which differs in every workspace. */
  alias: string;
  docClass: DocClass | null;
}

/** Numbered in the order given, which is the order of arrival, so documents keep their number when more arrive. */
export const caseDocuments = (documents: LoadedDocument[]): CaseDocument[] =>
  documents.map((document, index) => ({ ...document, alias: `D${index + 1}`, docClass: document.record.classification?.docClass ?? null }));

export const DOC_CLASS_NAME: Record<DocClass, string> = {
  application: 'application',
  schedule_of_values: 'schedule of values',
  loss_run: 'loss run',
  broker_correspondence: 'broker email',
  supporting: 'supporting document',
  unrelated: 'unrelated document',
};

/** "D2 application Orrin_application.pdf" */
export const describeDocument = ({ alias, docClass, record }: CaseDocument): string => [alias, docClass && DOC_CLASS_NAME[docClass], record.filename].filter(Boolean).join(' ');

export const documentText = ({ record, parsed, docClass }: CaseDocument): DocumentText =>
  ({ docId: record.id, filename: record.filename, docClass, text: parsed.text, kind: record.kind, receivedAt: record.receivedAt });

/** A document is found by its alias. Models sometimes give the file name instead. */
export const findDocument = (documents: CaseDocument[], name: string): CaseDocument | undefined =>
  documents.find((document) => document.alias.toLowerCase() === name.trim().toLowerCase()) ?? documents.find((document) => document.record.filename.toLowerCase() === name.trim().toLowerCase());
