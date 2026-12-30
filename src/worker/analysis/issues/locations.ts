/** Facts that every scheduled location needs. */
import type { Issue, LocationRow } from '../../../shared/domain';
import { formatMoney } from '../../../shared/format';
import { locationName, locationNameAndPlace, locationValue, valueRef } from '../exposure';
import { textFact } from '../facts';
import { numberParam, ruleWithCheck } from '../guide-params';
import { premisesValues } from '../premises';
import { closingQuote, isBlank } from '../text';
import type { Detector, Inspection } from './issue';
import { createIssue } from './issue';

const place = (location: LocationRow) => location.sources.name ?? location.sources.address;

/** "this $8,600,000 location", or "this location" when it has no value. */
function thisLocation(location: LocationRow): string {
  const value = locationValue(location);
  return value === null ? 'this location' : `this ${formatMoney(value)} location`;
}

function sprinklerStatus({ file, context }: Inspection, location: LocationRow, valueAtAddress: number | null): Issue[] {
  if (location.sprinklers !== null) return [];
  const rule = ruleWithCheck(context.guide, 'sprinklers_required_over');
  const limit = numberParam(rule, 'limit');
  const required = limit !== null && valueAtAddress !== null && valueAtAddress > limit;
  const declared = textFact(file, 'declared_sprinklers');
  return [createIssue({
    code: 'sprinkler_status_missing', subject: location.id, kind: 'missing', severity: required ? 'blocking' : 'minor',
    title: `Sprinkler protection is not stated for ${locationName(location)}`,
    detail: [
      `The schedule does not say whether ${thisLocation(location)} is sprinklered.`,
      required ? `Locations above ${formatMoney(limit)} must be fully sprinklered.` : '',
      declared === null ? '' : `The application says ${closingQuote(declared)}`,
    ].filter(Boolean).join(' '),
    evidence: [location.sources.sprinklers, place(location), valueRef(location)],
    ruleIds: [rule?.id],
    brokerAsk: `Please confirm whether ${locationNameAndPlace(location)} is fully sprinklered, partly sprinklered or not sprinklered.`,
  })];
}

function construction({ context }: Inspection, location: LocationRow): Issue[] {
  if (!isBlank(location.construction)) return [];
  return [createIssue({
    code: 'construction_missing', subject: location.id, kind: 'missing', severity: 'material',
    title: `Construction is not stated for ${locationName(location)}`,
    detail: `The schedule does not give a construction type for ${thisLocation(location)}.`,
    evidence: [location.sources.construction, place(location), valueRef(location)],
    ruleIds: [ruleWithCheck(context.guide, 'iso_class_location_over')?.id],
    brokerAsk: `Please confirm the construction of ${locationNameAndPlace(location)}, for example frame, joisted masonry, masonry non-combustible or fire resistive.`,
  })];
}

function occupancy({ context }: Inspection, location: LocationRow): Issue[] {
  if (!isBlank(location.occupancy)) return [];
  return [createIssue({
    code: 'occupancy_missing', subject: location.id, kind: 'missing', severity: 'material',
    title: `Occupancy is not stated for ${locationName(location)}`,
    detail: `The schedule does not say how ${thisLocation(location)} is used.`,
    evidence: [location.sources.occupancy, place(location), valueRef(location)],
    ruleIds: context.guide.rules.filter((rule) => rule.section === 'eligibility' && rule.evaluation === 'judgement').map((rule) => rule.id),
    brokerAsk: `Please describe how ${locationNameAndPlace(location)} is used.`,
  })];
}

function insuredValue({ file, context }: Inspection, location: LocationRow): Issue[] {
  if (locationValue(location) !== null) return [];
  const total = file.totals.scheduleTiv === null ? '' : ` It is not part of the ${formatMoney(file.totals.scheduleTiv)} total, so the true total is higher.`;
  return [createIssue({
    code: 'location_value_missing', subject: location.id, kind: 'missing', severity: 'material',
    title: `No insured value is stated for ${locationName(location)}`,
    detail: `The schedule shows no building, contents or business income value for this location.${total}`,
    evidence: [valueRef(location), place(location)],
    ruleIds: [ruleWithCheck(context.guide, 'tiv_over')?.id, ruleWithCheck(context.guide, 'tiv_mismatch_over')?.id],
    brokerAsk: `Please provide building, contents and business income values for ${locationNameAndPlace(location)}.`,
  })];
}

const locationFacts: Detector = (inspection) => {
  const { locations } = inspection.file;
  const valueAtAddress = premisesValues(locations);
  return locations.flatMap((location) => [
    ...sprinklerStatus(inspection, location, valueAtAddress(location)),
    ...insuredValue(inspection, location),
    ...construction(inspection, location),
    ...occupancy(inspection, location),
  ]);
};

export const locationDetectors: Detector[] = [locationFacts];
