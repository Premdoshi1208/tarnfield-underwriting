/** Reads FEMA flood zone codes from a schedule cell such as "AE", "Zone X (shaded)" or "X / AE". */
import { foldText, isBlank } from './text';

const CODES = /\b(?:AE|AH|AO|AR|A99|A30|A[12]\d|A[1-9]|VE|V30|V[12]\d|V[1-9]|X500|X|B|C|D)\b/g;
/** A single A or V is a zone only when it stands where a code belongs. Elsewhere "a" is an article. */
const BARE_CODES = /(?:^|\bZONES? |[/,;&(] ?)([AV])(?=$| ?[/,;&()]| ZONE)/g;
const NOT_IN_A_ZONE = /^(?:NO|NONE|N|NOT)\b|\b(?:NOT (?:IN|WITHIN)|OUTSIDE|NON FLOOD)\b/;
/** "Outside Zone AE (Zone X)" negates AE and leaves X. */
const NEGATED_ZONE = /\b(?:NOT (?:IN |WITHIN )?|OUTSIDE )(?:FLOOD )?(?:ZONES? )?(?:AE|AH|AO|AR|A99|A30|A[12]\d|A[1-9]|VE|V30|V[12]\d|V[1-9]|X500|X|[ABCDV])\b/g;

/** Zone codes in the text. Empty when it says that the location is outside any zone. Null when it does not say. */
export function parseFloodZones(text: string | null): string[] | null {
  if (isBlank(text)) return null;
  const raw = foldText(text!).toUpperCase().replace(/\b([AV])-(?=\d)/g, '$1').replace(/[-_.:]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cell = raw.replace(NEGATED_ZONE, ' ').replace(/\s+/g, ' ').trim();
  const codes = [...(cell.match(CODES) ?? []), ...[...cell.matchAll(BARE_CODES)].map((match) => match[1]!)];
  if (codes.length > 0) return [...new Set(codes)];
  return NOT_IN_A_ZONE.test(raw) ? [] : null;
}
