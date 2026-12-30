/** Pairs the locations of two versions. Row numbers move when a schedule is replaced, so the address decides first. */
import type { LocationRow } from '../../../shared/domain';
import type { ParsedAddress } from '../addresses';
import { compareAddresses, parseAddress, SAME_ADDRESS } from '../addresses';
import { foldWords } from '../text';

export const fullAddress = (location: LocationRow): string => [location.address, location.city, [location.state, location.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

interface Row { location: LocationRow; name: string; address: ParsedAddress }

const toRow = (location: LocationRow): Row => ({ location, name: foldWords(location.name ?? ''), address: parseAddress(fullAddress(location)) });

/** Zero means the two rows are not the same location. */
function likeness(a: Row, b: Row): number {
  const comparable = a.address.hasStreetNumber && b.address.hasStreetNumber;
  const address = comparable ? compareAddresses(a.address, b.address, SAME_ADDRESS) : 0;
  const sameName = a.name !== '' && a.name === b.name;
  const sameId = a.location.id === b.location.id;
  // Buildings that share an address are told apart by name, then by row.
  const tieBreak = (sameName ? 0.02 : 0) + (sameId ? 0.01 : 0);
  if (address > 0) return 1 + address + tieBreak;
  if (sameName) return 0.5 + tieBreak;
  return sameId && !comparable ? 0.1 : 0;
}

export interface LocationPair { before: LocationRow | null; after: LocationRow | null }

/** Every location of either version once, in the order of the later schedule, followed by the ones it no longer lists. */
export function matchLocations(previous: LocationRow[], next: LocationRow[]): LocationPair[] {
  const earlier = previous.map(toRow);
  const candidates = next.map(toRow)
    .flatMap((after) => earlier.map((before) => ({ before: before.location, after: after.location, score: likeness(before, after) })).filter(({ score }) => score > 0))
    .sort((a, b) => b.score - a.score);
  const matched = new Map<LocationRow, LocationRow>();
  const used = new Set<LocationRow>();
  for (const { before, after } of candidates) {
    if (matched.has(after) || used.has(before)) continue;
    matched.set(after, before);
    used.add(before);
  }
  return [
    ...next.map((after) => ({ before: matched.get(after) ?? null, after })),
    ...previous.filter((before) => !used.has(before)).map((before) => ({ before, after: null })),
  ];
}
