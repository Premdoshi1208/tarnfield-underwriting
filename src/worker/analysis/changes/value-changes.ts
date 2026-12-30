/** Values that were added, changed or removed between two versions. */
import type { Analysis, ClaimRow, FactValue, LocationField, LocationRow, LossStats, SourceRef, ValueChange } from '../../../shared/domain';
import { formatMoney } from '../../../shared/format';
import { normalizeAddress } from '../addresses';
import { knownFigure } from '../amounts';
import { printDay } from '../calendar';
import { locationName, locationValue, sumOfParts, valueRef } from '../exposure';
import { claimCause, claimIncurred, claimNumberKey, claimPaid, claimReserve, uniqueClaims } from '../losses';
import { classLabel } from '../occupancy';
import { SPRINKLER_LABEL } from '../protection';
import { capitalize, excerpt, excerptsOfChange, foldWords, isBlank } from '../text';
import type { ChangeContext } from './change-source';
import { sourceOfChange } from './change-source';
import { fullAddress, matchLocations } from './match-locations';

const isEmpty = (value: FactValue | undefined): boolean => value === null || value === undefined || value === '' || (typeof value === 'number' && knownFigure(value) === null);

/** Capitals and punctuation alone are not a change. */
function isSameValue(a: FactValue | undefined, b: FactValue | undefined): boolean {
  if (isEmpty(a) || isEmpty(b)) return isEmpty(a) && isEmpty(b);
  return typeof a === 'string' && typeof b === 'string' ? a === b || (foldWords(a) !== '' && foldWords(a) === foldWords(b)) : a === b;
}

function factChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  const before = new Map(previous.facts.map((fact) => [fact.id, fact]));
  const after = new Map(next.facts.map((fact) => [fact.id, fact]));
  return [...new Set([...after.keys(), ...before.keys()])].flatMap((id): ValueChange[] => {
    const [old, current] = [before.get(id), after.get(id)];
    if (isSameValue(old?.value, current?.value)) return [];
    const [previousText, updatedText] = [isEmpty(old?.value) ? null : old!.display, isEmpty(current?.value) ? null : current!.display];
    // Amounts that differ by less than a dollar print the same, and a reader would see no change.
    if (previousText === updatedText) return [];
    const [shownBefore, shownAfter] = previousText !== null && updatedText !== null
      ? excerptsOfChange(previousText, updatedText)
      : [previousText && excerpt(previousText), updatedText && excerpt(updatedText)];
    return [{ id: `fact:${id}`, label: (current ?? old)!.label, group: 'fact', previous: shownBefore, updated: shownAfter, sourceOfChange: sourceOfChange(context, [id], current?.sources ?? []) }];
  });
}

interface FieldView { field: LocationField; label: string; show: (location: LocationRow) => string | null }

const amount = (value: number | null): string | null => (knownFigure(value) === null ? null : formatMoney(value));
const text = (value: string | null): string | null => (isBlank(value) ? null : value!.trim());
const count = (value: number | null): string | null => knownFigure(value)?.toLocaleString('en-US') ?? null;
const year = (value: number | null): string | null => knownFigure(value)?.toString() ?? null;

const LOCATION_FIELDS: FieldView[] = [
  { field: 'address', label: 'Address', show: (location) => fullAddress(location) || null },
  { field: 'building', label: 'Building value', show: (location) => amount(location.building) },
  { field: 'contents', label: 'Contents value', show: (location) => amount(location.contents) },
  { field: 'businessIncome', label: 'Business income', show: (location) => amount(location.businessIncome) },
  // The row total is only a value of its own when the schedule does not break it down.
  { field: 'statedTotal', label: 'Insured value', show: (location) => (sumOfParts(location) === null ? amount(locationValue(location)) : null) },
  { field: 'construction', label: 'Construction', show: (location) => text(location.construction) },
  { field: 'yearBuilt', label: 'Year built', show: (location) => year(location.yearBuilt) },
  { field: 'stories', label: 'Stories', show: (location) => count(location.stories) },
  { field: 'squareFeet', label: 'Square feet', show: (location) => count(location.squareFeet) },
  { field: 'occupancy', label: 'Occupancy', show: (location) => text(location.occupancy) },
  { field: 'sprinklers', label: 'Sprinklers', show: (location) => (location.sprinklers === null ? null : SPRINKLER_LABEL[location.sprinklers]) },
  { field: 'alarm', label: 'Alarm', show: (location) => text(location.alarm) },
  { field: 'coastMiles', label: 'Miles to the coast', show: (location) => count(location.coastMiles) },
  { field: 'floodZone', label: 'Flood zone', show: (location) => text(location.floodZone) },
  { field: 'roofYear', label: 'Roof year', show: (location) => year(location.roofYear) },
];

const summarizeLocation = (location: LocationRow): string => [amount(locationValue(location)) ?? 'No value stated', fullAddress(location)].filter(Boolean).join(', ');

function locationChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  return matchLocations(previous.locations, next.locations).flatMap(({ before, after }): ValueChange[] => {
    const location = (after ?? before)!;
    const name = locationName(location);
    if (before === null || after === null) {
      return [{
        id: `location:${location.id}${after === null ? '.removed' : ''}`, label: `Location: ${name}`, group: 'location',
        previous: before === null ? null : summarizeLocation(before), updated: after === null ? null : summarizeLocation(after),
        sourceOfChange: sourceOfChange(context, [], after === null ? [] : [after.sources.name, after.sources.address, valueRef(after)]),
      }];
    }
    return LOCATION_FIELDS.flatMap(({ field, label, show }): ValueChange[] => {
      const [old, current] = [show(before), show(after)];
      if (isSameValue(old, current) || (field === 'address' && normalizeAddress(old ?? '') === normalizeAddress(current ?? ''))) return [];
      return [{
        id: `location:${after.id}.${field}`, label: `${label}, ${name}`, group: 'location', previous: old, updated: current,
        sourceOfChange: sourceOfChange(context, [`${after.id}.${field}`, `${before.id}.${field}`], [after.sources[field]]),
      }];
    });
  });
}

const lossDay = (claim: ClaimRow): string | null => (isBlank(claim.dateOfLoss) ? null : printDay(claim.dateOfLoss!));

const CLAIM_FIELDS: Array<{ id: string; label: string; show: (claim: ClaimRow) => string | null }> = [
  { id: 'dateOfLoss', label: 'Date of loss', show: lossDay },
  { id: 'paid', label: 'Paid', show: (claim) => amount(claimPaid(claim)) },
  { id: 'reserved', label: 'Reserve', show: (claim) => amount(claimReserve(claim)) },
  // Shown on its own only when the report does not split it into paid and reserved.
  { id: 'incurred', label: 'Incurred', show: (claim) => (claimPaid(claim) === null || claimReserve(claim) === null ? amount(claimIncurred(claim)) : null) },
  { id: 'status', label: 'Status', show: (claim) => (claim.status === null ? null : capitalize(claim.status)) },
];

function summarizeClaim(claim: ClaimRow): string {
  const incurred = claimIncurred(claim);
  return capitalize([claimCause(claim), lossDay(claim), incurred === null ? null : `${formatMoney(incurred)} incurred`, claim.status].filter(Boolean).join(', ') || 'no details stated');
}

function claimLabel(claim: ClaimRow): string {
  if (claimNumberKey(claim) !== null) return `claim ${claim.claimNumber!.trim()}`;
  return lossDay(claim) === null ? 'claim without a number or date' : `claim dated ${lossDay(claim)}`;
}

const claimKey = (claim: ClaimRow): string => claimNumberKey(claim) ?? claim.id;

function claimChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  const before = new Map(uniqueClaims(previous.losses.claims, previous.losses.periods).map((claim) => [claimKey(claim), claim]));
  const after = new Map(uniqueClaims(next.losses.claims, next.losses.periods).map((claim) => [claimKey(claim), claim]));
  return [...new Set([...after.keys(), ...before.keys()])].flatMap((key): ValueChange[] => {
    const [old, current] = [before.get(key), after.get(key)];
    const claim = (current ?? old)!;
    if (!old || !current) {
      return [{
        id: `claim:${key}`, label: capitalize(claimLabel(claim)), group: 'claim', previous: old ? summarizeClaim(old) : null, updated: current ? summarizeClaim(current) : null,
        sourceOfChange: sourceOfChange(context, [], current ? [current.source] : []),
      }];
    }
    return CLAIM_FIELDS.filter(({ show }) => !isSameValue(show(old), show(current))).map(({ id, label, show }) => ({
      id: `claim:${key}.${id}`, label: `${label}, ${claimLabel(claim)}`, group: 'claim', previous: show(old), updated: show(current),
      sourceOfChange: sourceOfChange(context, [`${current.id}.${id}`], [current.source]),
    }));
  });
}

const LOCATION_AMOUNT = /\.(?:building|contents|businessIncome|statedTotal)$/;

/** Without a loss run nothing is known about claims, and a zero would say otherwise. */
const lossFigure = (show: (stats: LossStats) => string) => ({ losses }: Analysis): string | null =>
  (losses.periods.length === 0 && losses.claims.length === 0 ? null : show(losses.stats));

function totalChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  const valueCorrections = [...context.corrections.keys()].filter((id) => LOCATION_AMOUNT.test(id) || id === 'declared_tiv');
  const lossRefs = [...next.losses.periods.map((period) => period.source), ...next.losses.claims.map((claim) => claim.source)];
  const placeRefs = next.locations.flatMap((location) => location.sources.name ?? valueRef(location) ?? []);
  const totals: Array<{ id: string; label: string; show: (analysis: Analysis) => string | null; factIds: string[]; refs: SourceRef[] }> = [
    { id: 'tiv', label: 'Total insured value', show: ({ totals: { tiv } }) => amount(tiv), factIds: valueCorrections, refs: next.totals.tivSource },
    { id: 'locationCount', label: 'Number of locations', show: ({ totals: { locationCount } }) => count(locationCount || null), factIds: [], refs: placeRefs },
    { id: 'fiveYearCount', label: 'Claims in the last five years', show: lossFigure((stats) => String(stats.fiveYearCount)), factIds: ['effective_date'], refs: lossRefs },
    { id: 'fiveYearIncurred', label: 'Incurred in the last five years', show: lossFigure((stats) => formatMoney(stats.fiveYearIncurred)), factIds: ['effective_date'], refs: lossRefs },
    { id: 'openCount', label: 'Open claims', show: lossFigure((stats) => String(stats.openCount)), factIds: [], refs: lossRefs },
    { id: 'openReserve', label: 'Open reserves', show: lossFigure((stats) => formatMoney(stats.openReserve)), factIds: [], refs: lossRefs },
    { id: 'yearsCovered', label: 'Policy years covered by loss runs', show: lossFigure((stats) => String(stats.yearsCovered)), factIds: ['effective_date'], refs: lossRefs },
  ];
  return totals.flatMap(({ id, label, show, factIds, refs }): ValueChange[] => {
    const [old, current] = [show(previous), show(next)];
    return old === current ? [] : [{ id: `total:${id}`, label, group: 'total', previous: old, updated: current, sourceOfChange: sourceOfChange(context, factIds, refs) }];
  });
}

function classChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  const [old, current] = [previous.businessClass, next.businessClass];
  if (old?.value === current?.value) return [];
  const refs = next.facts.filter(({ key }) => key === 'naics' || key === 'business_description').flatMap(({ sources }) => sources);
  return [{
    id: 'fact:business_class', label: 'Class of business', group: 'fact',
    previous: old ? classLabel(old.value) : null, updated: current ? classLabel(current.value) : null,
    sourceOfChange: sourceOfChange(context, ['naics', 'business_description'], refs),
  }];
}

/** Totals first, because they decide what happens next, then locations, claims and single facts. */
export function valueChanges(previous: Analysis, next: Analysis, context: ChangeContext): ValueChange[] {
  return [...totalChanges(previous, next, context), ...classChanges(previous, next, context), ...locationChanges(previous, next, context), ...claimChanges(previous, next, context), ...factChanges(previous, next, context)];
}
