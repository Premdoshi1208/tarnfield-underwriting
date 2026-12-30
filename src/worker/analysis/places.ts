/** United States geography used by the territory, wind and roof checks and by address parsing. */
import { foldWords } from './text';

const STATE_NAMES: Record<string, string> = {
  AL: 'alabama', AK: 'alaska', AZ: 'arizona', AR: 'arkansas', CA: 'california', CO: 'colorado', CT: 'connecticut', DE: 'delaware',
  DC: 'district of columbia', FL: 'florida', GA: 'georgia', HI: 'hawaii', ID: 'idaho', IL: 'illinois', IN: 'indiana', IA: 'iowa',
  KS: 'kansas', KY: 'kentucky', LA: 'louisiana', ME: 'maine', MD: 'maryland', MA: 'massachusetts', MI: 'michigan', MN: 'minnesota',
  MS: 'mississippi', MO: 'missouri', MT: 'montana', NE: 'nebraska', NV: 'nevada', NH: 'new hampshire', NJ: 'new jersey',
  NM: 'new mexico', NY: 'new york', NC: 'north carolina', ND: 'north dakota', OH: 'ohio', OK: 'oklahoma', OR: 'oregon',
  PA: 'pennsylvania', RI: 'rhode island', SC: 'south carolina', SD: 'south dakota', TN: 'tennessee', TX: 'texas', UT: 'utah',
  VT: 'vermont', VA: 'virginia', WA: 'washington', WV: 'west virginia', WI: 'wisconsin', WY: 'wyoming',
};

const CODE_BY_NAME = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name, code]));

export const STATE_NAME_PATTERN = Object.values(STATE_NAMES).join('|');

/** "Ohio", "OH" and "Oh." all give "OH". Null for anything that is not a US state or the District of Columbia. */
export function stateCode(text: string | null | undefined): string | null {
  if (!text) return null;
  const words = foldWords(text);
  const code = words.toUpperCase();
  return Object.hasOwn(STATE_NAMES, code) ? code : (CODE_BY_NAME.get(words) ?? null);
}

/** Canada and Mexico, the countries a US broker's schedule is most likely to include by accident. */
const NEIGHBOURING_COUNTRY = /^(?:canada|mexico|ab|bc|mb|nb|nl|ns|nt|nu|on|pe|qc|sk|yt|alberta|british columbia|manitoba|new brunswick|newfoundland(?: and labrador)?|nova scotia|ontario|prince edward island|quebec|saskatchewan|yukon)$/;

export function isOutsideUnitedStates(state: string | null): boolean {
  return state !== null && NEIGHBOURING_COUNTRY.test(foldWords(state));
}

/** States with an Atlantic or Gulf shoreline. No point in any other state is within 25 miles of either coast. */
const ATLANTIC_OR_GULF = new Set(['ME', 'NH', 'MA', 'RI', 'CT', 'NY', 'NJ', 'DE', 'MD', 'VA', 'NC', 'SC', 'GA', 'FL', 'AL', 'MS', 'LA', 'TX']);

export const hasAtlanticOrGulfCoast = (code: string): boolean => ATLANTIC_OR_GULF.has(code);
