/** Normalises the cause of a loss from a carrier's description of it. */
import { foldWords } from './text';

/** "Fire sprinkler", "fire alarm" and "no fire" are not fires. */
const FIRE = /(?<!\bno )\bfires?\b(?! (?:sprinklers?|suppression|protection|alarms?|lines?|mains?|hydrants?|pumps?|doors?|hoses?|dept|department))|\bignit\w*|\bsmoke\b|\barson\b|\bcombustion\b/;

const WATER = new RegExp([
  String.raw`\bwater (?:damage|leak|intrusion|loss|line|main|heater|tank|escape|discharge|entry|ingress)\w*`,
  String.raw`\bburst (?:\w+ ){0,2}(?:pipe|line|main|hose|sprinkler)`,
  String.raw`\b(?:pipe|plumbing|sprinkler|roof|hvac|condensate|toilet|drain|boiler|hose|faucet|valve)s? (?:\w+ ){0,2}(?:leak|burst|broke|ruptur|discharg|froze|freeze|back|overflow)\w*`,
  String.raw`\b(?:frozen|broken|ruptured|leaking|leaky) (?:\w+ )?(?:pipe|line|roof|sprinkler|main|valve|hose|faucet)`,
  String.raw`\bsprinkler (?:leakage|discharge)|\bsewer back ?up|\boverflow\w*|\bice dams?\b|\bsupply line (?:fail|leak|break|broke|burst)\w*`,
  String.raw`\bleak (?:from|in) (?:the )?(?:roof|pipe|ceiling|plumbing|upstairs|floor above)|\brain(?:water)? (?:\w+ ){0,2}(?:entered|entering|leaked|leaking|intrusion|came in)`,
].join('|'));

const PERSON = '(?:customer|guest|visitor|patron|tenant|claimant|pedestrian|resident|patient|student|employee|worker|contractor|driver|shopper|child)';
const VEHICLE = '(?:vehicle|truck|car|forklift|trailer|van|tractor)';
const BUILDING_PART = '(?:building|rack|racking|door|dock|gate|wall|pole|fence|canopy|awning)';
const MACHINE = '(?:equipment|machine(?:ry)?|boiler|compressor|motor|transformer|hvac|chiller|press|electrical|gearbox|spindle|conveyor|lathe|pump|generator|bearing)';

/** First match wins, so the cause that started the loss comes before the damage it led to. */
const CAUSES: Array<[RegExp, string]> = [
  [/\b(?:tree|limb|branch|ice|snow|rack|racking|shelf|shelving|sign|ceiling|debris|merchandise|stock|pallet|pole|object|box|carton|crate|panel|display) (?:\w+ ){0,2}fell\b|\bfall(?:en|ing) (?:\w+ )?(?:tree|limb|object|debris|merchandise|stock|ice)\b|\b(?:fell|tipped|toppled) onto\b/, 'falling object'],
  [new RegExp(String.raw`\bslip(?:s|ped|ping)?\b|\btrip(?:s|ped|ping)? (?:and|over|on)\b|\bfell (?:on|down|from|off|in|at|while|over)\b|^fall\b(?! (?:protection|of|\d{4})\b)|\bfall (?:on|down|from|off)\b|\b${PERSON} (?:\w+ ){0,3}f[ae]ll\b`), 'slip and fall'],
  [/\bspoil(?:s|ed|age|t)?\b|\btemperature (?:excursion|loss|deviation)\b|\bloss of (?:refrigeration|temperature)\b|\brefrigeration (?:failure|breakdown|outage)\b/, 'spoilage'],
  [FIRE, 'fire'],
  [/\bexplo(?:sion|ded|sive)\b|\bdeflagration\b/, 'explosion'],
  [/\bhail\w*/, 'hail'],
  [/\bwinds?\b|\bwindstorms?\b|\bhurricane\b|\btornado\b|\b(?:tropical|named) storm\b|\bderecho\b|\bmicroburst\b/, 'wind'],
  [/\blightning\b/, 'lightning'],
  [WATER, 'water damage'],
  [/\bflood(?:s|ed|ing)?\b|\bstorm surge\b|\bsurface water\b/, 'flood'],
  [/\btheft\b|\bstole(?:n)?\b|\bburglar\w*|\brobber\w*|\blarceny\b|\bembezzle\w*|\bbreak in\b|\bbroke in\w*|\bshoplift\w*/, 'theft'],
  [/\bvandal\w*|\bgraffiti\b|\bmalicious mischief\b|\briot\b/, 'vandalism'],
  [/\bcollaps\w*|\bweight of (?:snow|ice)\b/, 'collapse'],
  [/\bliquor\b|\bintoxicat\w*|\bover ?serv\w*|\bdram shop\b/, 'liquor liability'],
  [/\bassault\w*|\baltercation\b|\bbattery by\b/, 'assault'],
  [/\b(?:dog|cat|horse|animal) (?:bite|bit|attack|kick)\w*|\bbitten by\b/, 'animal bite'],
  [new RegExp(String.raw`\b${VEHICLE} (?:\w+ ){0,3}(?:struck|hit|impact|collided|backed|damaged)\b|\b(?:struck|hit) by (?:an? )?(?:\w+ )?${VEHICLE}\b|\bforklift (?:\w+ ){0,2}collision\b|\bcollision with (?:\w+ ){0,3}${BUILDING_PART}\b`), 'vehicle impact'],
  [/\bauto(?:mobile)? (?:accident|collision|liability)\b|\bcollision\b|\brear ended\b/, 'auto accident'],
  [/\b(?:ammonia|refrigerant|chemical|gas) (?:\w+ )?(?:leak|release|discharge|escape|spill)\w*/, 'chemical release'],
  [/\bforeign (?:object|material)\b|\bfood (?:borne|poisoning)\b|\bfoodborne\b|\bcontaminat\w*|\ballerg(?:en|ic)\b|\bmislabel\w*|\bdefective\b|\b(?:glass|metal|plastic) (?:fragment|shard)s?\b|\bproducts? (?:liability|defect|failure|recall)\b/, 'products liability'],
  [new RegExp(String.raw`\b${MACHINE} (?:\w+ ){0,2}(?:breakdown|fail\w*|malfunction|short\w*|arc\w*|burn ?out|crash\w*|seiz\w*)\b|\bspindle damage\b|\b(?:power|electrical|voltage) surge\b|\barcing\b|\bequipment breakdown\b`), 'equipment breakdown'],
  [/\bpower (?:outage|failure|loss|interruption)\b|\bloss of power\b/, 'power outage'],
  [/\bbroken (?:\w+ ){0,2}(?:glass|windows?)\b|\b(?:glass|window) breakage\b/, 'glass breakage'],
  [/(?<!\b(?:no|without) (?:\w+ )?)\binjur\w*|\blacerat\w*|\bfractur\w*|\bdrown\w*|\bburn(?:s|ed)?\b|\bcut (?:\w+ ){0,2}(?:hand|finger|arm|leg|foot|face|head)s?\b/, 'bodily injury'],
  [/\bdamage to (?:\w+ ){0,3}property\b|\bproperty damage\b|\boverspray\b/, 'property damage'],
];

/** Null when the description is empty or names no cause we recognize. */
export function classifyCause(description: string | null): string | null {
  const words = foldWords(description ?? '');
  return CAUSES.find(([pattern]) => pattern.test(words))?.[1] ?? null;
}
