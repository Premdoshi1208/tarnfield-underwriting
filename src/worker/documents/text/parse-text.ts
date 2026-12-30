import type { Message, ParsedDocument, TextLine } from '../../../shared/domain';
import { ParseFailure } from '../parse-failure';
import { TextMeter } from '../text-meter';
import { decodeText } from './decode-text';

export function parseTxt(bytes: Uint8Array): ParsedDocument {
  const text = decodeText(bytes).trimEnd();
  if (!text.trim()) throw new ParseFailure('empty', 'The file is empty.');
  const lines = text.split('\n');
  const meter = new TextMeter();
  for (const line of lines) meter.add(line);
  return documentFromLines(lines);
}

/**
 * The time of the message is left out on purpose. Seeded messages are moved to
 * the present when a workspace is created, so a date in this text would go stale
 * and would make every workspace pay for the same model calls again.
 */
export function parseEmail(message: Pick<Message, 'from' | 'to' | 'subject' | 'body' | 'at'>): ParsedDocument {
  const headers = [`From: ${message.from}`, `To: ${message.to}`, `Subject: ${message.subject}`].map((line) => line.replace(/\s+/g, ' ').trim());
  const body = message.body.replace(/\r\n?/g, '\n').trimEnd();
  return documentFromLines([...headers, '', ...body.split('\n')]);
}

function documentFromLines(content: string[]): ParsedDocument {
  let offset = 0;
  const lines: TextLine[] = content.map((line, index) => {
    const start = offset;
    offset += line.length + 1;
    return { id: `p1-l${index + 1}`, page: 1, text: line, start, end: start + line.length, bbox: null };
  });
  return { text: content.join('\n'), quality: 'native', lines, warnings: [] };
}
