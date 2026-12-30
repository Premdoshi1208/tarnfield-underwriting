/**
 * Compares the class of business with the occupancies on the schedule.
 * Occupancy wording can cast doubt on a classification. It never replaces one.
 */
import type { BusinessClassification, LocationRow } from '../../shared/domain';
import type { BusinessClass } from '../../shared/guide';
import { BUSINESS_CLASSES } from '../../shared/guide';
import { locationValue } from './exposure';
import { foldWords } from './text';

/** Below this the class is a guess, and the alternatives count as well. */
export const CLEAR_CLASS_PROBABILITY = 0.6;

/** The classes the insured may belong to. Usually that is one. */
export const possibleClasses = ({ value, probability, alternatives }: BusinessClassification): string[] =>
  [value, ...(probability < CLEAR_CLASS_PROBABILITY ? alternatives.map((other) => other.value) : [])];

/**
 * Occupancies that name one kind of business. First match wins.
 * Offices, shops, warehouses and general production are left out because every class of business has them.
 */
const DISTINCTIVE_OCCUPANCIES: Array<[BusinessClass, RegExp]> = [
  ['self_storage', /\b(?:self|mini) storage\b|\bstorage units?\b/],
  ['cold_storage', /\b(?:cold|refrigerated|frozen|freezer|chilled)\b.*\b(?:storage|warehous\w*)\b/],
  ['hospitality', /\b(?:hotel|motel|resort|bed and breakfast)\b/],
  ['medical_office', /\b(?:clinic|dental|dentist|physicians?|medical (?:office|practice)|veterinary|animal hospital|surgery center)\b/],
  ['automotive', /\b(?:auto(?:motive)? (?:body|repair|service|sales|dealer\w*)|body shop|car dealer\w*|dealership|collision repair|(?:truck|vehicle) (?:repair|sales|service))\b/],
  ['woodworking', /\b(?:wood ?working|mill ?work|cabinet (?:making|shop)|carpentry shop|furniture (?:milling|making|manufactur\w*|factory|assembly|finishing))\b/],
  ['plastics', /\b(?:(?:injection|blow|rotational) mou?lding|thermoforming|plastics? (?:manufactur\w*|mou?lding|extrusion|production)|rubber (?:manufactur\w*|mou?lding))\b/],
  ['metalworking', /\b(?:cnc|machining|machine shop|metal (?:fabrication|stamping|working)|sheet metal|welding shop)\b/],
  ['printing', /\b(?:print(?:ing)? (?:shop|plant)|(?:offset|digital|commercial|screen) printing|bindery)\b/],
  ['food_processing', /\b(?:food (?:processing|production|manufactur\w*)|bottling|brewery|distillery|winery|creamery|cannery|commissary|meat (?:packing|processing))\b/],
  ['restaurant', /\b(?:restaurant|tavern|night ?club|banquet hall|event venue)\b/],
];

/** Pairs a schedule cannot tell apart, or that normally occur together. */
const RELATED: ReadonlyArray<readonly [BusinessClass, BusinessClass]> = [
  ['hospitality', 'restaurant'],
  ['food_processing', 'restaurant'],
  ['light_manufacturing', 'metalworking'],
  ['light_manufacturing', 'printing'],
];

const isRelated = (a: string, b: string): boolean => a === b || RELATED.some((pair) => (pair[0] === a && pair[1] === b) || (pair[0] === b && pair[1] === a));

/** The class of business an occupancy names, or null when many kinds of business have that occupancy. */
function classFromOccupancy(occupancy: string | null): BusinessClass | null {
  const words = foldWords(occupancy ?? '');
  return DISTINCTIVE_OCCUPANCIES.find(([, pattern]) => pattern.test(words))?.[0] ?? null;
}

export interface OccupancyConflict {
  /** The most valuable location whose occupancy names another class. */
  location: LocationRow;
  suggests: BusinessClass;
}

/** Null as soon as one location fits the class, because a business may have side operations. */
export function occupancyConflict(locations: LocationRow[], businessClass: string): OccupancyConflict | null {
  const named = locations.flatMap((location) => {
    const suggests = classFromOccupancy(location.occupancy);
    return suggests === null ? [] : [{ location, suggests }];
  });
  if (named.some(({ suggests }) => isRelated(suggests, businessClass))) return null;
  return named.reduce<OccupancyConflict | null>((top, entry) => (top === null || (locationValue(entry.location) ?? 0) > (locationValue(top.location) ?? 0) ? entry : top), null);
}

/** "cold storage or refrigerated warehousing" */
export function classLabel(businessClass: string): string {
  const label = Object.hasOwn(BUSINESS_CLASSES, businessClass) ? BUSINESS_CLASSES[businessClass as BusinessClass] : businessClass.replace(/_/g, ' ');
  return label.charAt(0).toLowerCase() + label.slice(1);
}
