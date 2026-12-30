/** Reads sprinkler and alarm answers from schedules, applications and letters. */
import type { LocationRow } from '../../shared/domain';
import { foldWords, isBlank } from './text';

export type SprinklerStatus = NonNullable<LocationRow['sprinklers']>;

export const SPRINKLER_LABEL: Record<SprinklerStatus, string> = {
  full: 'Fully sprinklered',
  partial: 'Partly sprinklered',
  none: 'Not sprinklered',
};

/** A system that is planned or out of service protects nothing today, and one that nobody has confirmed is unknown. */
const NOT_IN_SERVICE = /\b(?:planned|proposed|to be installed|under construction|impaired|out of service|inoperative|not (?:operational|working|in service|confirmed|verified))\b/;
const LIMITED = /\b(?:partial(?:ly)?|partly|part|some|portion|except|excluding|excludes|other than|only|ps)\b/;
const ABSENT = /^(?:no|none|n|nil|false|0|ns)\b|\b(?:un ?sprinklered|(?:non|not) sprinklered|no (?:automatic |fire )*sprinklers?|without (?:automatic |fire )*sprinklers?)\b/;
const PRESENT = /^(?:yes|y|true|x|100|fs|full(?:y)?)\b|\b(?:sprinkler(?:s|ed)?|throughout|esfr|nfpa ?13|wet(?: pipe)?|dry pipe|pre ?action|deluge)\b/;

/** Null when the text does not settle it. Unknown is never read as "none". */
export function parseSprinklers(text: string | null | undefined): SprinklerStatus | null {
  if (isBlank(text)) return null;
  const share = /(\d{1,3}(?:\.\d+)?)\s*(?:%|percent)/i.exec(text!);
  const words = foldWords(text!);
  if (NOT_IN_SERVICE.test(words)) return null;
  if (LIMITED.test(words)) return 'partial';
  if (share) {
    const percent = Number(share[1]);
    return percent >= 100 ? 'full' : percent === 0 ? 'none' : 'partial';
  }
  if (ABSENT.test(words)) return 'none';
  return PRESENT.test(words) ? 'full' : null;
}

/** One of the usual alarm types, or null when the text does not say. */
export function parseAlarm(text: string | null | undefined): string | null {
  if (isBlank(text)) return null;
  const words = foldWords(text!);
  if (/^(?:no|none|n|nil|false)\b|\b(?:no|without) (?:\w+ )?alarms?\b/.test(words)) return 'None';
  if (/\bcentral\b|\bmonitored\b|\boff ?site monitoring\b|\bul listed station\b/.test(words)) return 'Central station';
  if (/\bproprietary\b/.test(words)) return 'Proprietary';
  if (/\bremote station\b|\b(?:police|fire department) connect/.test(words)) return 'Remote station';
  if (/\blocal\b|\bbells?\b|\bsirens?\b|\baudible\b/.test(words)) return 'Local';
  return /^(?:yes|y|true|x)\b|\balarm/.test(words) ? 'Yes, type not stated' : null;
}
