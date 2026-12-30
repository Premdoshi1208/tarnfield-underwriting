/** Matches an insured with the records already held in the policy administration system. */
import type { PolicyMatch, PolicyRecord } from '../../shared/domain';
import { formatDate } from '../../shared/format';
import type { ParsedAddress } from './addresses';
import { compareAddresses, parseAddress, SAME_ADDRESS } from './addresses';
import { nameSimilarity } from './names';

/** Names this close are worth showing on their own. */
const CLOSE_NAME = 0.82;
/** At the same address a looser likeness is enough, because businesses shorten and change their names. */
const LIKE_NAME = 0.6;

const WEIGHT = { name: 0.7, address: 0.3 };
/** An address that cannot be compared leaves a little doubt, but less than one that differs. */
const UNKNOWN_ADDRESS = 0.8;

function toMatch(insured: string, place: ParsedAddress | null, record: PolicyRecord): PolicyMatch | null {
  const name = nameSimilarity(insured, record.insured);
  const recorded = parseAddress(record.address);
  const address = place?.hasStreetNumber && recorded.hasStreetNumber ? compareAddresses(place, recorded) : null;
  const isSameAddress = address !== null && address >= SAME_ADDRESS;
  if (name < CLOSE_NAME && !(isSameAddress && name >= LIKE_NAME)) return null;

  const agreement = `${name === 1 ? 'Same name' : 'Similar name'}${address === null ? '' : isSameAddress ? ', same address' : ', different address'}`;
  const term = record.effectiveDate === null ? '' : `${formatDate(record.effectiveDate, 'short')}${record.expirationDate === null ? '' : ` to ${formatDate(record.expirationDate, 'short')}`}`;
  return {
    recordId: record.recordId,
    insured: record.insured,
    score: Math.round((WEIGHT.name * name + WEIGHT.address * (address ?? UNKNOWN_ADDRESS)) * 100) / 100,
    status: record.status,
    summary: `${[agreement, record.lines.join(', '), term, record.notes.trim().replace(/\.$/, '')].filter(Boolean).join('. ')}.`,
  };
}

/** Records that look like the same insured, best match first and the latest term first among equals. */
export function matchPolicyRecords(query: { insured: string; address: string | null }, records: PolicyRecord[]): PolicyMatch[] {
  const place = query.address === null ? null : parseAddress(query.address);
  return records
    .flatMap((record) => {
      const match = toMatch(query.insured, place, record);
      return match === null ? [] : [{ record, match }];
    })
    .sort((a, b) => b.match.score - a.match.score || (b.record.effectiveDate ?? '').localeCompare(a.record.effectiveDate ?? '') || a.record.recordId.localeCompare(b.record.recordId))
    .map(({ match }) => match);
}
