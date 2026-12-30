/** Insured values, construction, sprinklers and building age. */
import type { LocationRow } from '../../../shared/domain';
import { plural } from '../../../shared/format';
import { buildingYear } from '../calendar';
import type { IsoClass } from '../construction';
import { deriveIsoClass, ISO_CLASS_LABEL } from '../construction';
import { locationName, locationValue, valueRef } from '../exposure';
import { factOf } from '../facts';
import { listParam } from '../guide-params';
import type { Premises } from '../premises';
import { groupPremises, premisesName, premisesValues } from '../premises';
import { SPRINKLER_LABEL } from '../protection';
import { joinNames } from '../text';
import type { CheckResult } from './check';
import { amountInput, money, NO_SCHEDULE, undetermined, withNumbers } from './check';

const isAre = (rows: readonly unknown[]): string => (rows.length === 1 ? 'is' : 'are');
const largestFirst = (valueOf: (location: LocationRow) => number | null) => (a: LocationRow, b: LocationRow): number => (valueOf(b) ?? 0) - (valueOf(a) ?? 0);

export const totalInsuredValue = withNumbers(['limit'], ({ limit }, { file, issues }): CheckResult => {
  const { tiv, scheduleTiv, declaredTiv, tivSource } = file.totals;
  const declared = factOf(file, 'declared_tiv')?.id;
  if (tiv === null) return undetermined(`The total insured value is not known, so it cannot be compared with the ${money(limit)} limit.`, { factIds: [declared] });

  const isDeclaredOnly = scheduleTiv === null;
  const subject = isDeclaredOnly ? 'The total declared on the application' : 'The total insured value';
  const found = { inputs: { 'Total insured value': money(tiv), Limit: money(limit) }, evidence: tivSource, factIds: isDeclaredOnly ? [declared] : [] };
  if (tiv > limit) return { ...found, outcome: 'triggered', explanation: `${subject} is ${money(tiv)}, which is ${money(tiv - limit)} above the ${money(limit)} limit.` };

  const unvalued = file.locations.filter((location) => locationValue(location) === null);
  if (!isDeclaredOnly && unvalued.length > 0) {
    return { ...found, outcome: 'undetermined', explanation: `The total is ${money(tiv)} without ${joinNames(unvalued.map(locationName))}, which ${unvalued.length === 1 ? 'has' : 'have'} no value on the schedule. The limit is ${money(limit)}.` };
  }
  const isDisputed = issues.some((issue) => issue.code === 'tiv_mismatch' && issue.status === 'open');
  if (isDisputed && declaredTiv !== null && declaredTiv > limit) {
    return { ...found, outcome: 'undetermined', factIds: [declared], explanation: `The schedule adds up to ${money(tiv)}, within the ${money(limit)} limit. The application declares ${money(declaredTiv)}, which is above it.` };
  }
  return { ...found, outcome: 'satisfied', explanation: `${subject} is ${money(tiv)}, within the ${money(limit)} limit.${isDeclaredOnly ? ' No location values are on file to confirm it.' : ''}` };
});

const describePremises = (premises: Premises): string => premises.locations.length === 1
  ? `${premisesName(premises)} is insured for ${money(premises.value ?? 0)}`
  : `${premisesName(premises)} share one address and are insured for ${money(premises.value ?? 0)} together`;

export const singleLocation = withNumbers(['limit'], ({ limit }, { file }): CheckResult => {
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const premises = groupPremises(file.locations).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const largest = premises[0]!;
  const over = premises.filter((entry) => entry.value !== null && entry.value > limit);
  const refs = (entries: Premises[]) => entries.flatMap((entry) => entry.locations.map(valueRef));
  const inputs = { 'Largest location': amountInput(largest.value), Limit: money(limit) };
  if (over.length > 0) return { outcome: 'triggered', inputs, evidence: refs(over), explanation: `${joinNames(over.map(describePremises))}, above the ${money(limit)} limit for one location.` };

  const incomplete = premises.filter((entry) => !entry.complete);
  if (incomplete.length > 0) return undetermined(`No insured value is stated for ${joinNames(incomplete.flatMap((entry) => entry.locations.filter((location) => locationValue(location) === null).map(locationName)))}. The limit for one location is ${money(limit)}.`, { inputs, evidence: refs(incomplete) });
  return { outcome: 'satisfied', inputs, evidence: refs([largest]), explanation: `${describePremises(largest)}, the most at any location. The limit for one location is ${money(limit)}.` };
});

const isoClassOf = (location: LocationRow): IsoClass | null => location.isoClass ?? deriveIsoClass(location.construction);

export const combustibleConstruction = withNumbers(['limit'], ({ limit }, { file, rule }): CheckResult => {
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const classes = listParam(rule, 'classes').map(Number);
  const kind = classes.map((isoClass) => ISO_CLASS_LABEL[isoClass as IsoClass] ?? `ISO class ${isoClass}`).join(' or ');
  const valueOf = premisesValues(file.locations);
  const isListed = (location: LocationRow) => classes.includes(isoClassOf(location) ?? 0);
  const describe = (location: LocationRow): string => {
    const value = valueOf(location);
    const isShared = value !== null && value !== locationValue(location);
    return `${locationName(location)} is ${ISO_CLASS_LABEL[isoClassOf(location)!]} and ${isShared ? 'its address is ' : ''}insured for ${value === null ? 'an unstated amount' : money(value)}`;
  };

  const listed = file.locations.filter(isListed).sort(largestFirst(valueOf));
  const over = listed.filter((location) => (valueOf(location) ?? 0) > limit);
  const refs = (locations: LocationRow[]) => locations.flatMap((location) => [location.sources.construction, valueRef(location)]);
  const inputs = { 'Largest such location': listed[0] ? amountInput(valueOf(listed[0])) : 'None', Limit: money(limit) };
  if (over.length > 0) return { outcome: 'triggered', inputs, evidence: refs(over), explanation: `${joinNames(over.map(describe))}. The limit for ${kind} is ${money(limit)}.` };

  const isUnsettled = (location: LocationRow) => (isListed(location) ? valueOf(location) === null : isoClassOf(location) === null && (valueOf(location) ?? Infinity) > limit);
  const unsettled = file.locations.filter(isUnsettled);
  if (unsettled.length > 0) {
    const reasons = unsettled.map((location) => (isListed(location) ? describe(location) : `the construction class of ${locationName(location)} is not known`));
    const text = joinNames(reasons);
    return undetermined(`${text.charAt(0).toUpperCase()}${text.slice(1)}. The limit for ${kind} is ${money(limit)}.`, { inputs, evidence: refs(unsettled) });
  }
  if (listed.length === 0) {
    const everyClassIsKnown = file.locations.every((location) => isoClassOf(location) !== null);
    return { outcome: 'not_applicable', explanation: `No location${everyClassIsKnown ? '' : ` above ${money(limit)}`} is ${kind}.` };
  }
  return { outcome: 'satisfied', inputs, evidence: refs(listed.slice(0, 1)), explanation: `${describe(listed[0]!)}, within the ${money(limit)} limit for ${kind}.` };
});

export const sprinklerProtection = withNumbers(['limit'], ({ limit }, { file }): CheckResult => {
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const valueOf = premisesValues(file.locations);
  const ranked = [...file.locations].sort(largestFirst(valueOf));
  const large = ranked.filter((location) => (valueOf(location) ?? 0) > limit);
  const unvalued = ranked.filter((location) => valueOf(location) === null);
  const undecided = unvalued.filter((location) => location.sprinklers !== 'full');
  const unprotected = large.filter((location) => location.sprinklers === 'none' || location.sprinklers === 'partial');
  const unknown = large.filter((location) => location.sprinklers === null);
  const refs = (locations: LocationRow[]) => locations.flatMap((location) => [location.sources.sprinklers, valueRef(location)]);
  const required = `Locations above ${money(limit)} must be fully sprinklered.`;
  const inputs = { 'Locations above the limit': String(large.length), Limit: money(limit) };

  const silent = unknown.length > 0 ? ` The schedule does not say whether ${joinNames(unknown.map(locationName))} ${isAre(unknown)} sprinklered.` : '';
  if (unprotected.length > 0) {
    const listed = joinNames(unprotected.map((location) => `${locationName(location)}, insured for ${money(valueOf(location)!)}, is ${SPRINKLER_LABEL[location.sprinklers!].toLowerCase()}`));
    return { outcome: 'triggered', inputs, evidence: refs(unprotected), explanation: `${listed}. ${required}${silent}` };
  }
  if (unknown.length > 0) return undetermined(`${silent.trim()} ${unknown.length === 1 ? 'It is' : 'They are'} insured for ${joinNames(unknown.map((location) => money(valueOf(location)!)))}. ${required}`, { inputs, evidence: refs(unknown) });
  if (undecided.length > 0) return undetermined(`No insured value is stated for ${joinNames(undecided.map(locationName))}, so it is not known whether sprinklers are required. ${required}`, { inputs, evidence: refs(undecided) });
  if (large.length === 0 && unvalued.length === 0) return { outcome: 'not_applicable', inputs, explanation: `No location is above ${money(limit)}. The largest is ${locationName(ranked[0]!)} at ${money(valueOf(ranked[0]!)!)}.`, evidence: refs(ranked.slice(0, 1)) };
  const explanation = [
    large.length > 0 ? `${large.length <= 4 ? joinNames(large.map(locationName)) : plural(large.length, 'location')} ${isAre(large)} above ${money(limit)} and fully sprinklered.` : '',
    unvalued.length > 0 ? `No insured value is stated for ${joinNames(unvalued.map(locationName))}, which ${isAre(unvalued)} fully sprinklered.` : '',
  ].filter(Boolean).join(' ');
  return { outcome: 'satisfied', inputs, evidence: refs([...large, ...unvalued]), explanation };
});

export const olderBuildings = withNumbers(['year'], ({ year }, { file }): CheckResult => {
  if (file.locations.length === 0) return undetermined(NO_SCHEDULE);
  const isKnown = (location: LocationRow) => buildingYear(location.yearBuilt, file.receivedAt) !== null;
  const known = file.locations.filter(isKnown).sort((a, b) => a.yearBuilt! - b.yearBuilt!);
  const old = known.filter((location) => location.yearBuilt! < year);
  const unknown = file.locations.filter((location) => !isKnown(location));
  const inputs = { 'Oldest building': known[0] ? String(known[0].yearBuilt) : 'Not provided', 'Built before': String(year) };
  if (old.length > 0) {
    const listed = joinNames(old.map((location) => `${locationName(location)} was built in ${location.yearBuilt}${buildingYear(location.roofYear, file.receivedAt) === null ? '' : ` with a roof from ${location.roofYear}`}`));
    return { outcome: 'triggered', inputs, evidence: old.flatMap((location) => [location.sources.yearBuilt, location.sources.roofYear]), explanation: `${listed}. The rule covers buildings from before ${year}.` };
  }
  if (unknown.length > 0) return undetermined(`The year built is not stated for ${joinNames(unknown.map(locationName))}. The rule covers buildings from before ${year}.`, { inputs, evidence: unknown.map(valueRef) });
  return { outcome: 'satisfied', inputs, evidence: [known[0]!.sources.yearBuilt], explanation: `The oldest building, ${locationName(known[0]!)}, was built in ${known[0]!.yearBuilt}. The rule covers buildings from before ${year}.` };
});
