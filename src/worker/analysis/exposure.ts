/** What is insured and for how much. Totals are always computed from the rows, never copied from a document. */
import type { ExposureTotals, LocationRow, SourceRef } from '../../shared/domain';
import { knownFigure, sumKnown } from './amounts';
import { uniqueRefs } from './evidence';
import { stateCode } from './places';
import { foldWords, isBlank } from './text';

/** An insured value has to be positive. Anything else is an empty or damaged cell. */
function insuredAmount(value: number | null): number | null {
  const amount = knownFigure(value);
  return amount !== null && amount > 0 ? amount : null;
}

/** Sum of the values stated for a location, without the total printed on its row. Null when no part is stated. */
export const sumOfParts = (location: LocationRow): number | null => sumKnown([location.building, location.contents, location.businessIncome].map(insuredAmount));

/** Building, contents and business income added up. A row that prints only its total counts at that total. Null when the row has no value. */
export function locationValue(location: LocationRow): number | null {
  return sumOfParts(location) ?? insuredAmount(location.statedTotal) ?? insuredAmount(location.computedTotal);
}

const cityAndState = (location: LocationRow): string => [location.city, location.state].filter((part) => !isBlank(part)).join(', ');

/** "Turlock cold annex", or "Location 4 (Turlock, CA)" when the schedule gives no name. */
export function locationName(location: LocationRow): string {
  if (!isBlank(location.name)) return location.name!.trim();
  const place = cityAndState(location);
  return place ? `Location ${location.number} (${place})` : `Location ${location.number}`;
}

/** The name followed by the city and state, unless the name already includes the city. */
export function locationNameAndPlace(location: LocationRow): string {
  const name = locationName(location);
  if (isBlank(location.city) || foldWords(name).includes(foldWords(location.city!))) return name;
  return `${name} in ${cityAndState(location)}`;
}

/** Where the value of a location is printed. */
export function valueRef(location: LocationRow): SourceRef | null {
  const { statedTotal, building, contents, businessIncome } = location.sources;
  return statedTotal ?? building ?? contents ?? businessIncome ?? null;
}

export interface TotalsInput {
  locations: LocationRow[];
  /** Total stated on the application. */
  declaredTiv: number | null;
  /** Grand total printed on the schedule. */
  scheduleStatedTiv: number | null;
  /** Where the application states its total. */
  declaredSource?: SourceRef | null;
}

export function computeTotals({ locations, declaredTiv, scheduleStatedTiv, declaredSource }: TotalsInput): ExposureTotals {
  const valued = locations
    .map((location) => ({ location, value: locationValue(location) }))
    .filter((entry): entry is { location: LocationRow; value: number } => entry.value !== null);
  const column = (part: 'building' | 'contents' | 'businessIncome') => sumKnown(locations.map((location) => insuredAmount(location[part])));
  const scheduleTiv = sumKnown(valued.map((entry) => entry.value));
  const declared = insuredAmount(declaredTiv);
  const largest = valued.reduce<(typeof valued)[number] | null>((top, entry) => (top === null || entry.value > top.value ? entry : top), null);
  return {
    scheduleTiv,
    scheduleStatedTiv: insuredAmount(scheduleStatedTiv),
    declaredTiv: declared,
    tiv: scheduleTiv ?? declared,
    building: column('building'),
    contents: column('contents'),
    businessIncome: column('businessIncome'),
    locationCount: locations.length,
    largestLocation: largest ? { id: largest.location.id, name: locationName(largest.location), total: largest.value } : null,
    states: [...new Set(locations.map((location) => stateCode(location.state) ?? location.state?.trim()).filter((state): state is string => Boolean(state)))],
    tivSource: scheduleTiv !== null ? uniqueRefs(valued.map((entry) => valueRef(entry.location))) : uniqueRefs([declared === null ? null : declaredSource]),
  };
}
