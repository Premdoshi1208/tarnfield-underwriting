/** Reads broker of record letters: which broker the insured appoints, and whether the letter is signed. */
import type { SourceRef } from '../../shared/domain';
import type { DocumentText } from './evidence';
import { refForText } from './evidence';
import { normalizeInsuredName } from './names';
import { foldWords } from './text';

export interface Appointment {
  document: DocumentText;
  signed: boolean;
  /** The sentence that appoints the broker. */
  ref: SourceRef;
}

const LETTER = /\b(?:broker|agent|producer)s?[\s-]+of[\s-]+record\b/i;

/** Brokers write about these letters in emails and applications. Only the letter itself appoints anyone. */
const NOT_A_LETTER = new Set(['broker_correspondence', 'application', 'schedule_of_values', 'loss_run']);

/** A name on a signature line. On a blank form nothing follows, or only the next label on the form. */
const NEXT_LABEL = String.raw`(?!(?:signature|signed|by|date|title|name|print|printed|position|authorized|please|here)\b)`;
const SIGNATURE_LINE = new RegExp(String.raw`(?:\/s\/|\bsigned(?:[ \t]+by|[ \t]*[:,])|\bsignature(?:[ \t]*:|[ \t]{2,}|\t))[ \t]*${NEXT_LABEL}\p{L}{2}`, 'iu');
/** A name under the closing of a letter. */
const CLOSING = new RegExp(String.raw`\b(?:sincerely|respectfully|regards|yours (?:truly|faithfully))\b[ \t]*,?\s+${NEXT_LABEL}\p{L}{2}(?![ \t]*:)`, 'iu');

/** Run on folded text in which "#" stands for the broker's name. */
const APPOINTMENTS = [
  /(?<lead>(?:\w+ ){0,3})\b(?:appoint|appoints|appointed|designate|designates|designated|name|names|named|authorize|authorizes|authorized|select|selects|selected|retain|retains|retained|engage|engages|engaged) (?<between>(?:\w+ ){0,4}?)#/,
  /(?<lead>(?:\w+ ){0,3})# (?<between>(?:\w+ ){0,6}?)(?:broker|agent|producer) of record\b/,
  /(?<lead>)\b(?:broker|agent|producer) of record (?<between>(?:\w+ ){0,4}?)#/,
];

/** Words that turn an appointment into its opposite, or into a statement about somebody else. */
const REVERSED = /\b(?:not|no|never|longer|former|formerly|previous|previously|prior|other|another|replace|replaces|replacing|instead|place|than|revoke|revokes|rescind|rescinds|terminate|terminates|terminated|cancel|cancels|cancell?ed)\b/;

function appoints(sentence: string, broker: string): boolean {
  const words = ` ${foldWords(sentence.replace(/&/g, ' and '))} `.replaceAll(` ${broker} `, ' # ');
  return APPOINTMENTS.some((pattern) => {
    const match = pattern.exec(words);
    return match !== null && !REVERSED.test(`${match.groups!.lead} ${match.groups!.between}`);
  });
}

/** Offsets of the sentence that appoints the broker, without the letterhead lines that run into it. */
function appointingPassage(text: string, broker: string): { start: number; end: number } | null {
  for (const sentence of text.matchAll(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*/g)) {
    if (!appoints(sentence[0], broker)) continue;
    const lineStarts = [...sentence[0].matchAll(/(?:^|\n)\s*(?=\S)/g)].map((line) => line.index + line[0].length);
    const start = lineStarts.findLast((offset) => appoints(sentence[0].slice(offset), broker)) ?? 0;
    return { start: sentence.index + start, end: sentence.index + sentence[0].trimEnd().length };
  }
  return null;
}

/** The letter in which the insured appoints this broker. A signed letter is preferred over an unsigned one. */
export function findAppointment(texts: DocumentText[], broker: string): Appointment | null {
  const name = normalizeInsuredName(broker);
  if (name === '') return null;
  const letters = texts.flatMap((document): Appointment[] => {
    if ((document.docClass !== null && NOT_A_LETTER.has(document.docClass)) || !LETTER.test(document.text)) return [];
    const passage = appointingPassage(document.text, name);
    if (passage === null) return [];
    return [{ document, signed: SIGNATURE_LINE.test(document.text) || CLOSING.test(document.text), ref: refForText(document, passage.start, passage.end) }];
  });
  return letters.find((letter) => letter.signed) ?? letters[0] ?? null;
}
