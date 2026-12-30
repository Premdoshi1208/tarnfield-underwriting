/** Tools that read the documents of the submission. */
import { plural } from '../../../shared/format';
import type { ExtractedTable } from '../../contracts';
import { extractTables, searchDocument } from '../../documents';
import type { CaseDocument } from '../case/case-documents';
import { findDocument } from '../case/case-documents';
import { LIMITS } from '../run/limits';
import { quoteDocument } from '../run/prompt';
import type { Tool, ToolEnvironment, ToolTypes } from './tool';
import { ToolInputError } from './tool';

type DocumentTool<Name extends keyof ToolTypes> = Tool<ToolTypes[Name]['input'], ToolTypes[Name]['output']>;

const DOCUMENT_NAME = { type: 'string', description: 'Document number, for example D2', maxLength: 200 };

function documentNamed(name: string, { documents }: ToolEnvironment): CaseDocument {
  const document = findDocument(documents, name);
  if (!document) throw new ToolInputError(`There is no document ${name}. The documents are ${documents.map(({ alias }) => alias).join(', ')}.`);
  return document;
}

const readDocument: DocumentTool<'read_document'> = {
  description: 'Reads the text of one document from a given line on.',
  effect: 'read',
  allowedFor: ['extraction', 'questions'],
  input: { type: 'object', properties: { document: DOCUMENT_NAME, from_line: { type: 'integer', minimum: 1, description: 'First line to read, 1 by default' } }, required: ['document'], additionalProperties: false },
  run: ({ document: name, from_line: fromLine = 1 }, environment) => {
    const document = documentNamed(name, environment);
    const lines = document.parsed.text.split('\n');
    const read: string[] = [];
    let length = 0;
    for (const line of lines.slice(fromLine - 1)) {
      // One line longer than the limit is cut later. Leaving it out would stop the model from ever getting past it.
      if (read.length > 0 && length + line.length > LIMITS.toolOutputCharacters - 300) break;
      read.push(line);
      length += line.length + 1;
    }
    const next = fromLine + read.length;
    return { document, text: read.join('\n'), nextLine: next <= lines.length ? next : null };
  },
  answer: ({ document, text, nextLine }) => `${quoteDocument(`${document.alias} ${document.record.filename}`, text)}${nextLine === null ? '' : `\nThe document goes on at line ${nextLine}.`}`,
  describe: ({ document, from_line: fromLine }) => (fromLine && fromLine > 1 ? `${document} from line ${fromLine}` : document),
  summarize: ({ document, text, nextLine }) => `${plural(text.split('\n').length, 'line')} of ${document.record.filename}${nextLine === null ? '' : ', more to read'}`,
};

const PASSAGES = 6;
/** A hit that shares only a common word with the query is noise. */
const LEAST_SCORE = 0.15;

const searchDocuments: DocumentTool<'search_document'> = {
  description: 'Finds the passages that contain the given words, in one document or in all of them. Use words that are likely to be printed there.',
  effect: 'read',
  allowedFor: ['extraction', 'questions'],
  input: { type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 200 }, document: DOCUMENT_NAME }, required: ['query'], additionalProperties: false },
  run: ({ query, document }, environment) => {
    const searched = document ? [documentNamed(document, environment)] : environment.documents;
    return searched
      .flatMap((each) => searchDocument(each, query, PASSAGES).map((hit) => ({ document: each, hit })))
      .filter(({ hit }) => hit.score >= LEAST_SCORE)
      .sort((a, b) => b.hit.score - a.hit.score)
      .slice(0, PASSAGES);
  },
  answer: (passages) => (passages.length === 0 ? 'No passage contains these words.' : passages.map(({ document, hit }) => quoteDocument(`${document.alias} ${document.record.filename}`, hit.text)).join('\n')),
  describe: ({ query, document }) => `"${query}"${document ? ` in ${document}` : ''}`,
  summarize: (passages) => (passages.length === 0 ? 'nothing found' : `${plural(passages.length, 'passage')}, best in ${passages[0]!.document.record.filename}${passages[0]!.hit.ref.page ? `, page ${passages[0]!.hit.ref.page}` : ''}`),
};

const printTable = ({ where, columns, rows }: ExtractedTable): string =>
  [`${where}: ${columns.map(({ header }) => header).join(' | ')}`, ...rows.map(({ cells }) => cells.map((cell) => cell?.text ?? '').join(' | '))].join('\n');

const extractSpreadsheetRows: DocumentTool<'extract_spreadsheet_rows'> = {
  description: 'Lists the rows of every table in a document, with their column headings.',
  effect: 'read',
  allowedFor: ['extraction'],
  input: { type: 'object', properties: { document: DOCUMENT_NAME }, required: ['document'], additionalProperties: false },
  run: ({ document }, environment) => extractTables(documentNamed(document, environment)),
  answer: (tables) => (tables.length === 0 ? 'The document has no table.' : quoteDocument('tables', tables.map(printTable).join('\n\n'))),
  describe: ({ document }) => document,
  summarize: (tables) => (tables.length === 0 ? 'no table' : tables.map(({ where, columns, rows }) => `${plural(rows.length, 'row')} and ${plural(columns.length, 'column')} in ${where}`).join('; ')),
};

export const documentTools = { read_document: readDocument, search_document: searchDocuments, extract_spreadsheet_rows: extractSpreadsheetRows };
