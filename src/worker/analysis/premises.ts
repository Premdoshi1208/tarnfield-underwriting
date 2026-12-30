/**
 * Groups schedule rows by street address. Brokers list each building on its own
 * row, but the guide's limits apply to a location, so buildings at one address
 * are measured together.
 */
import type { LocationRow } from '../../shared/domain';
import { normalizeAddress, parseAddress } from './addresses';
import { sumKnown } from './amounts';
import { locationName, locationValue } from './exposure';
import { joinNames } from './text';

export interface Premises {
  locations: LocationRow[];
  /** Combined value of the rows that state one. Null when none does. */
  value: number | null;
  /** False when a row has no value, which makes the combined value a minimum. */
  complete: boolean;
}

/** Suites in one building share its address. A row without a street number is never grouped with another. */
function addressKey(location: LocationRow): string {
  const address = [location.address, location.city, location.state, location.zip].filter(Boolean).join(', ');
  return parseAddress(address).hasStreetNumber ? normalizeAddress(address).replace(/ ste \S+/, '') : location.id;
}

export function groupPremises(locations: LocationRow[]): Premises[] {
  const byAddress = new Map<string, LocationRow[]>();
  for (const location of locations) {
    const key = addressKey(location);
    byAddress.set(key, [...(byAddress.get(key) ?? []), location]);
  }
  return [...byAddress.values()].map((rows) => {
    const values = rows.map(locationValue);
    return { locations: rows, value: sumKnown(values), complete: !values.includes(null) };
  });
}

/** Gives the value of everything at the address of a row. Null when any row at that address has no value. */
export function premisesValues(locations: LocationRow[]): (location: LocationRow) => number | null {
  const values = new Map(groupPremises(locations).flatMap((premises) => premises.locations.map((location) => [location, premises.complete ? premises.value : null] as const)));
  return (location) => values.get(location) ?? null;
}

export const premisesName = (premises: Premises): string => joinNames(premises.locations.map(locationName));
