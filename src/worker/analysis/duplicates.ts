/** Finds other submissions for the same insured. Brokers compete, so one client can arrive twice, written differently. */
import type { DuplicateCandidate } from '../../shared/domain';
import { daysBetween, formatDate, plural } from '../../shared/format';
import type { ParsedAddress } from './addresses';
import { compareAddresses, parseAddress, SAME_ADDRESS } from './addresses';
import { toDay } from './calendar';
import { nameSimilarity, normalizeInsuredName } from './names';

export interface SubmissionProfile {
  insured: string;
  addresses: string[];
  effectiveDate: string | null;
  /** SHA-256 of each attached file. Leave out emails, which are never identical. */
  docHashes: string[];
}

export interface DuplicateTarget extends SubmissionProfile {
  /** Leaves the submission itself out of the results. */
  submissionId?: string;
}

export interface OtherSubmission extends SubmissionProfile {
  submissionId: string;
  broker: string;
}

const WEIGHT = { name: 0.6, addresses: 0.35, effectiveDate: 0.05, sharedDocuments: 0.25 };

/** A similar name below this is a coincidence and adds nothing. */
const SIMILAR_NAME = 0.7;

/** Candidates below this are not shown. A name alone stays above it, because brokers often send the locations later. */
const THRESHOLD = 0.7;
const NAME_ONLY_SCORE = 0.75;

/** The same sites under another name are usually one owner with several companies. */
const SAME_SITES_SCORE = 0.75;

/** The same client a year later is a renewal, not a duplicate. */
const SAME_TERM_DAYS = 120;
const OTHER_TERM_SCORE = 0.6;

const places = (addresses: string[]): ParsedAddress[] =>
  [...new Set(addresses.map((address) => address.trim()))].map(parseAddress).filter((address) => address.hasStreetNumber);

/** Pairs each address with at most one other. */
function sharedPlaces(a: ParsedAddress[], b: ParsedAddress[]): number {
  const remaining = [...b];
  return a.filter((address) => {
    const match = remaining.findIndex((other) => compareAddresses(address, other, SAME_ADDRESS) > 0);
    if (match < 0) return false;
    remaining.splice(match, 1);
    return true;
  }).length;
}

function describeSharedPlaces(shared: number, total: number): string {
  if (shared < total) return `${shared} of ${total} locations ${shared === 1 ? 'is' : 'are'} at the same address`;
  return total === 1 ? 'The location is at the same address' : `${total === 2 ? 'Both' : `All ${total}`} locations are at the same address`;
}

function compare(target: DuplicateTarget, here: ParsedAddress[], other: OtherSubmission): DuplicateCandidate {
  const reasons: string[] = [];
  const name = nameSimilarity(target.insured, other.insured);
  const isSimilarName = name >= SIMILAR_NAME;
  if (name === 1) reasons.push(normalizeInsuredName(target.insured) === normalizeInsuredName(other.insured) ? 'Same insured name once punctuation and legal suffixes are removed' : 'Same insured name under a stated trade name');
  else if (isSimilarName) reasons.push(`Similar insured name: ${other.insured}`);

  const there = places(other.addresses);
  const comparable = Math.min(here.length, there.length);
  const shared = sharedPlaces(here, there);
  if (shared > 0) reasons.push(describeSharedPlaces(shared, here.length));

  const [requested, theirs] = [toDay(target.effectiveDate), toDay(other.effectiveDate)];
  const daysApart = requested !== null && theirs !== null ? Math.abs(daysBetween(requested, theirs)) : null;

  const files = new Set(other.docHashes.filter((hash) => target.docHashes.includes(hash))).size;
  if (files > 0) reasons.push(`${plural(files, 'attached file')} ${files === 1 ? 'is' : 'are'} identical`);

  const isSameSites = shared >= 2 && shared === comparable;
  let score = (isSimilarName ? WEIGHT.name * name : 0) + (comparable > 0 ? WEIGHT.addresses * (shared / comparable) : 0) + (daysApart === 0 ? WEIGHT.effectiveDate : 0) + (files > 0 ? WEIGHT.sharedDocuments : 0);
  // Nothing contradicts an identical name when one side has no addresses to compare.
  if (name === 1 && comparable === 0) score = Math.max(score, NAME_ONLY_SCORE);
  if (isSameSites) score = Math.max(score, SAME_SITES_SCORE);

  if (score > 0 && daysApart === 0) reasons.push(`Same requested effective date, ${formatDate(requested)}`);
  if (daysApart !== null && daysApart > SAME_TERM_DAYS) score = Math.min(score, OTHER_TERM_SCORE);
  return { submissionId: other.submissionId, insured: other.insured, broker: other.broker, score: Math.round(Math.min(1, score) * 100) / 100, reasons };
}

/** Likely duplicates, strongest first. */
export function findDuplicates(target: DuplicateTarget, others: OtherSubmission[]): DuplicateCandidate[] {
  const here = places(target.addresses);
  return others
    .filter((other) => other.submissionId !== target.submissionId)
    .map((other) => compare(target, here, other))
    .filter((candidate) => candidate.score >= THRESHOLD)
    .sort((a, b) => b.score - a.score || a.submissionId.localeCompare(b.submissionId));
}
