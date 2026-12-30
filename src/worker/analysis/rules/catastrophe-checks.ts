/** Coastal wind, flood zones and roof age. */
import type { LocationRow } from '../../../shared/domain';
import { formatDate, plural } from '../../../shared/format';
import { knownFigure } from '../amounts';
import { addYears, buildingYear, yearIsBefore } from '../calendar';
import { locationName, locationNameAndPlace, valueRef } from '../exposure';
import { dayFact, factOf } from '../facts';
import { parseFloodZones } from '../flood-zones';
import { listParam } from '../guide-params';
import { hasAtlanticOrGulfCoast, stateCode } from '../places';
import { joinNames } from '../text';
import type { Check, CheckResult } from './check';
import { NO_SCHEDULE, undetermined, withNumbers } from './check';

/** "TX, OK or CO" */
const either = (names: readonly string[]): string => joinNames(names).replace(/ and (?=[^ ]+$)/, ' or ');

/** False only for a state that has no Atlantic or Gulf shoreline. An unreadable state might have one. */
function mayBeCoastal(location: LocationRow): boolean {
  const code = stateCode(location.state);
  return code === null || hasAtlanticOrGulfCoast(code);
}

export const coastalWind = withNumbers(['miles'], ({ miles }, { file }): CheckResult => {
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const coastal = file.locations.filter(mayBeCoastal);
  const isStated = (location: LocationRow) => (knownFigure(location.coastMiles) ?? -1) >= 0;
  const stated = coastal.filter(isStated).sort((a, b) => a.coastMiles! - b.coastMiles!);
  const near = stated.filter((location) => location.coastMiles! <= miles);
  const unknown = coastal.filter((location) => !isStated(location));
  const refs = (locations: LocationRow[]) => locations.map((location) => location.sources.coastMiles ?? location.sources.address);
  const inputs = { 'Closest location': stated[0] ? plural(stated[0].coastMiles!, 'mile') : 'Not provided', Limit: plural(miles, 'mile') };

  if (near.length > 0) {
    const listed = joinNames(near.map((location) => `${locationName(location)} is ${plural(location.coastMiles!, 'mile')}`));
    return { outcome: 'triggered', inputs, evidence: refs(near), explanation: `${listed} from the coast. The rule covers locations within ${plural(miles, 'mile')} of the Atlantic or Gulf coast.` };
  }
  if (unknown.length > 0) return undetermined(`The distance to the coast is not stated for ${joinNames(unknown.map(locationNameAndPlace))}. The rule covers locations within ${plural(miles, 'mile')}.`, { inputs, evidence: refs(unknown) });
  if (coastal.length === 0) return { outcome: 'satisfied', explanation: 'No location is in a state with an Atlantic or Gulf coast.', evidence: refs(file.locations.slice(0, 1)) };
  return { outcome: 'satisfied', inputs, evidence: refs(stated.slice(0, 1)), explanation: `The closest location, ${locationName(stated[0]!)}, is ${plural(stated[0]!.coastMiles!, 'mile')} from the coast. The rule covers locations within ${plural(miles, 'mile')}.` };
});

export const floodZones: Check = ({ rule, file }) => {
  const prefixes = listParam(rule, 'prefixes').map((prefix) => prefix.toUpperCase());
  if (prefixes.length === 0) return undetermined('The guide does not name any flood zones for this rule.');
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const read = file.locations.map((location) => ({ location, zones: parseFloodZones(location.floodZone) }));
  const hazardous = read.filter(({ zones }) => zones?.some((zone) => prefixes.some((prefix) => zone.startsWith(prefix))));
  const unknown = read.filter(({ zones }) => zones === null).map(({ location }) => location);
  const stated = [...new Set(read.flatMap(({ zones }) => zones ?? []))];
  const refs = (locations: LocationRow[]) => locations.map((location) => location.sources.floodZone ?? location.sources.address);
  const inputs = { 'Zones on the schedule': stated.join(', ') || 'Not provided', 'Zones covered': `Starting with ${either(prefixes)}` };

  if (hazardous.length > 0) {
    const listed = joinNames(hazardous.map(({ location, zones }) => `${locationName(location)} is in zone ${zones!.filter((zone) => prefixes.some((prefix) => zone.startsWith(prefix))).join(' and ')}`));
    return { outcome: 'triggered', inputs, evidence: refs(hazardous.map(({ location }) => location)), explanation: `${listed}. Zones starting with ${either(prefixes)} are special flood hazard areas.` };
  }
  if (unknown.length > 0) return undetermined(`The flood zone is not stated for ${joinNames(unknown.map(locationNameAndPlace))}.`, { inputs, evidence: refs(unknown) });
  return {
    outcome: 'satisfied', inputs, evidence: refs(file.locations.slice(0, 3)),
    explanation: stated.length === 0 ? 'The schedule places every location outside a flood zone.' : `The schedule shows ${stated.length === 1 ? 'zone' : 'zones'} ${joinNames(stated)} and none that starts with ${either(prefixes)}.`,
  };
};

export const roofAge = withNumbers(['years'], ({ years }, { rule, file }): CheckResult => {
  const states = listParam(rule, 'states');
  if (states.length === 0) return undetermined('The guide does not name any states for this rule.');
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const effective = dayFact(file, 'effective_date');
  const asOf = effective ?? file.receivedAt.slice(0, 10);
  const cutoff = addYears(asOf, -years);
  // A roof cannot be older than its building, so a recent building settles the question without a roof year.
  const read = file.locations.filter((location) => states.includes(stateCode(location.state) ?? '')).map((location) => {
    const [roof, built] = [buildingYear(location.roofYear, file.receivedAt), buildingYear(location.yearBuilt, file.receivedAt)];
    const isRecent = built !== null && yearIsBefore(built, cutoff) === 'no';
    return { location, roof, isOld: roof !== null ? yearIsBefore(roof, cutoff) : isRecent ? 'no' : null };
  });
  const unplaced = file.locations.filter((location) => stateCode(location.state) === null);
  const refs = (locations: LocationRow[]) => locations.map((location) => location.sources.roofYear ?? valueRef(location));
  const factIds = effective === null ? [] : [factOf(file, 'effective_date')?.id];
  const oldest = read.filter(({ roof }) => roof !== null).sort((a, b) => a.roof! - b.roof!)[0]?.location;
  const inputs = { 'Oldest roof': oldest ? String(oldest.roofYear) : 'Not provided', Limit: plural(years, 'year'), 'Measured on': formatDate(asOf, 'short') };
  const describe = (location: LocationRow) => `${locationName(location)} (${stateCode(location.state)})`;

  const old = read.filter(({ isOld }) => isOld === 'yes').map(({ location }) => location);
  if (old.length > 0) {
    const listed = joinNames(old.map((location) => `The roof of ${describe(location)} is from ${location.roofYear}`)).replace(/(?<=, |and )The/g, 'the');
    return { outcome: 'triggered', inputs, factIds, evidence: refs(old), explanation: `${listed}, more than ${plural(years, 'year')} before ${formatDate(asOf)}.` };
  }
  const borderline = read.filter(({ isOld }) => isOld === 'unclear').map(({ location }) => location);
  if (borderline.length > 0) return undetermined(`The roof of ${joinNames(borderline.map(describe))} turns ${years} within a year of ${formatDate(asOf)}, so the month it was replaced decides.`, { inputs, factIds, evidence: refs(borderline) });
  const unknown = read.filter(({ isOld }) => isOld === null).map(({ location }) => location);
  if (unknown.length > 0) return undetermined(`The roof year is not stated for ${joinNames(unknown.map(describe))}.`, { inputs, factIds, evidence: refs(unknown) });
  if (unplaced.length > 0) return undetermined(`No state could be read for ${joinNames(unplaced.map(locationName))}. The rule applies in ${either(states)}.`, { evidence: refs(unplaced) });
  if (read.length === 0) return { outcome: 'not_applicable', explanation: `No location is in ${either(states)}.` };
  return {
    outcome: 'satisfied', inputs, factIds, evidence: refs(read.map(({ location }) => location)),
    explanation: oldest ? `The oldest roof in these states, ${describe(oldest)}, is from ${oldest.roofYear}. That is within ${plural(years, 'year')} of ${formatDate(asOf)}.` : `Every building in these states is less than ${plural(years, 'year')} old.`,
  };
});
