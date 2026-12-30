/** Turns the many ways brokers write construction into an ISO construction class. */
import type { LocationRow } from '../../shared/domain';
import { foldWords, isBlank } from './text';

export type IsoClass = NonNullable<LocationRow['isoClass']>;

export const ISO_CLASS_LABEL: Record<IsoClass, string> = {
  1: 'frame',
  2: 'joisted masonry',
  3: 'non-combustible',
  4: 'masonry non-combustible',
  5: 'modified fire resistive',
  6: 'fire resistive',
};

/** Standard names and abbreviations. Each match is removed before the next pattern runs, so "masonry non combustible" is not also "non combustible". */
const NAMED_CLASSES: Array<[RegExp, IsoClass]> = [
  [/\b(?:modified|mod|semi) (?:fire ?resist(?:ive|ant)|f ?r)\b|\bmfr\b/g, 5],
  [/\bmasonry (?:non ?comb(?:ustible)?|n ?c)\b|\bmnc\b/g, 4],
  [/\bjoisted masonry\b|\bmasonry joisted\b|\bj ?m\b|\bheavy timber\b|\bmill construction\b|\bordinary(?: construction)?\b|\bbrick (?:and )?joist(?:ed)?\b/g, 2],
  [/\bfire ?resist(?:ive|ant)\b|\bf ?r\b/g, 6],
  [/\bnon ?comb(?:ustible)?\b|\bn ?c\b/g, 3],
  // Building code types that map to a single ISO class. Type II depends on the walls, so it is left to a person.
  [/\btype (?:v|5) ?[ab]\b|\btype v\b|\bv ?[ab]\b/g, 1],
  [/\btype (?:iii|3) ?[ab]\b|\btype (?:iii|iv)\b/g, 2],
  [/\btype (?:i|1) ?[ab]\b|\btype i\b/g, 6],
];

const VENEER = /\b(?:brick|stone|masonry) veneer\b/;
const METAL = /\b(?:steel|metal|aluminum|imp|pre ?engineered|quonset|bar joists?)\b/;
const TILT_UP = /\btilt ?(?:up|wall|slab)\b/;
const MASONRY = /\b(?:masonry|brick|cmu|cinder ?blocks?|concrete blocks?|block|stone)\b/;
const CAST_CONCRETE = /\b(?:reinforced|poured|cast)(?: in place)? concrete\b|\bconcrete frame\b|\bcast in place\b/;
const METAL_FRAME = /\b(?:steel|metal|rigid|moment|concrete) frames?\b/g;
const WOOD_FRAME = /\b(?:frame|log|pole (?:barn|building)|stick built)\b/;
const WOOD = /\b(?:wood(?:en)?|timber|lumber)\b/;

/** Reads wall and roof materials when no standard class name is given. Masonry walls alone are ambiguous: the roof decides. */
function classFromMaterials(text: string): IsoClass | null {
  const metal = METAL.test(text);
  const woodFrame = WOOD_FRAME.test(text.replace(METAL_FRAME, ' '));
  const wood = woodFrame || WOOD.test(text);
  if (VENEER.test(text)) return metal ? 3 : 1;
  if (TILT_UP.test(text) || MASONRY.test(text)) {
    if (wood) return 2;
    return metal || TILT_UP.test(text) ? 4 : null;
  }
  if (wood) return metal && !woodFrame ? null : 1;
  if (CAST_CONCRETE.test(text)) return 6;
  return metal ? 3 : null;
}

/** "ISO 4", "class 4" and "CC 4" are explicit. A bare digit counts only when nothing else is written. */
function printedClass(text: string): IsoClass | null {
  const match = /\b(?:iso|class|cc|code)(?: (?:class|code|type))?(?: no)? ?([1-6])\b/.exec(text) ?? /^([1-6])$/.exec(text);
  return match ? (Number(match[1]) as IsoClass) : null;
}

/**
 * ISO construction class from 1 (frame) to 6 (fire resistive).
 * Null when the text is blank, contradicts itself, or mixes combustible and non-combustible construction,
 * because the class then depends on the share of each and a person has to decide.
 */
export function deriveIsoClass(construction: string | null): IsoClass | null {
  if (isBlank(construction)) return null;
  const text = foldWords(construction!);
  const printed = printedClass(text);

  let rest = text;
  const named = new Set<IsoClass>();
  for (const [pattern, isoClass] of NAMED_CLASSES) {
    rest = rest.replace(pattern, () => {
      named.add(isoClass);
      return ' ';
    });
  }
  if (named.size === 0 || /\bframe\b/.test(rest)) {
    const fromMaterials = classFromMaterials(named.size === 0 ? text : rest);
    if (fromMaterials !== null) named.add(fromMaterials);
  }

  const classes = [...named].sort((a, b) => a - b);
  const lowest = classes[0];
  if (lowest === undefined) return printed;
  const mixed = lowest <= 2 && classes[classes.length - 1]! >= 3;
  if (mixed || (printed !== null && printed !== lowest)) return null;
  return lowest;
}
