import { stem, wordsOf } from '../words';

/** Words that name columns in schedules, loss runs and the summaries around them, with the abbreviations carriers print. */
const HEADING_WORDS = new Set(
  `account address adjuster age agency agent aggregate alae alarm amount amt applicant area attachment basement basis bi bldg bpp broker building carrier category
  cause city claim claimant class closed clm coast code comments company const construction contact contents cost count county coverage date deductible desc
  description distance dol dt effective email employees entity equipment exp expense expiration exposure fax feet fein flood floors gross id incurred
  indemnity income insured interruption inventory iso item kind limit line lob loc location loss mailing medical miles name naics nbr net no notes num number
  occ occupancy occupied occurred occurrence open os outstanding owned owner paid payments payroll pct pd percent period phone policy position premises premium
  producer product property protection qty quantity rate rcv reason receipts recoveries ref reference remarks rent replacement reported res reserve reserved
  reserves revenue roof rsv sales section sf share site size sprinkler sprinklered sprinklers sprk sq square stat state status stock stories storeys story street
  sum term tiv tot total type unit units use valuation value values year yr zip zone`
    .split(/\s+/)
    .map(stem),
);

/** True for "Date of loss", "Building ($)" and "#", false for "Dayton" and "1180 Webster Street". */
export function isHeading(text: string): boolean {
  if (/^[#%$]$/.test(text.trim())) return true;
  if (/^\d+ \p{L}/u.test(text.trim())) return false;
  const words = wordsOf(text);
  return words.length > 0 && words.length <= 8 && words.some((word) => HEADING_WORDS.has(stem(word)));
}

export function headingShare(texts: string[]): number {
  return texts.length === 0 ? 0 : texts.filter(isHeading).length / texts.length;
}

const TOTAL = /^((?:[^\s-]+[\s-]+){0,4}?(?:sub[\s-]?)?)totals?\b[\s:.\u2013-]*(.*)$/i;
const NOTHING_BUT_A_REMARK = /^(?:$|\(|\d|for\b)/i;
const WHAT_IS_TOTALLED = /^(?:all|of|insured|values?|tiv|incurred|paid|reserved?|claims?|losses|locations?|buildings?|contents|premises|this|to|usd)\b/i;

/** "Total", "Term total" and "Total insured value", but not a location called "Total Wine" or a claim for "Total loss by fire". */
export function isTotalLabel(text: string): boolean {
  if (!/totals?\b/i.test(text)) return false;
  const match = TOTAL.exec(text.trim());
  if (!match) return false;
  const [, before, after] = match;
  return NOTHING_BUT_A_REMARK.test(after!) || (!before && WHAT_IS_TOTALLED.test(after!));
}

export interface TotalRow<T> {
  row: T;
  label: string;
  /** Number of data rows above it. */
  position: number;
}

/**
 * The total of a whole table, given all its total rows in order. A total with
 * more data below it, or one that repeats the label of an earlier group, only
 * sums up a part.
 */
export function tableTotal<T>(totals: Array<TotalRow<T>>, dataRows: number): T | null {
  const last = totals.at(-1);
  if (!last || last.position < dataRows) return null;
  const name = (label: string) => wordsOf(label).filter((word) => !/\d/.test(word)).join(' ');
  const closesGroup = totals.some((other) => other.position < last.position && name(other.label) === name(last.label)) && totals.at(-2)!.position < last.position;
  return closesGroup ? null : last.row;
}
